/**
 * The chat's database setup, safe to re-run: the chat schema and the PostgresSaver checkpoint
 * tables. On Cloud SQL the migration job runs it from each new image before the service takes it
 * (infra/gcp/ask-maple/migrate.tf); against a local Postgres, run it by hand:
 *   yarn --cwd chat-agent setup-db
 *
 * With DB_OWNER_ROLE it also keeps the database's roles right. That role cannot log in and owns
 * every table; CHAT_DB_USER, the chat's login, may only read and write rows. Whatever this login
 * has no right to do (create the role or the extension, take over tables someone else owns, as
 * on dev, where postgres made them) it does as the user in POSTGRES_URL, and without that URL it
 * stops before changing the schema and says what it needed.
 */
import { readFileSync } from "fs"
import { join } from "path"
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres"
import { AuthTypes } from "@google-cloud/cloud-sql-connector"
import { escapeIdentifier, escapeLiteral, Pool, type PoolConfig } from "pg"
import {
  closePool,
  cloudSqlConnection,
  embeddingConfig,
  poolConfig
} from "../src/db"

/** Tables and free-standing sequences in public that `$1` does not own. A sequence a column owns moves with its table. */
export const NOT_OWNED_SQL = `select c.relname as name,
       case c.relkind when 'S' then 'sequence' else 'table' end as kind,
       pg_get_userbyid(c.relowner) as owner
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind in ('r', 'p', 'S')
   and pg_get_userbyid(c.relowner) <> $1
   and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_class'::regclass and d.objid = c.oid
                      and d.deptype in ('a', 'i'))
 order by 1`

export type Owned = { name: string; kind: "table" | "sequence"; owner: string }

/** Statements that make the owner role, and let every cloudsqlsuperuser (the migration job, manual logins) act as it. */
export function ownerRoleSql(owner: string) {
  return {
    create: `do $$ begin
  if not exists (select from pg_roles where rolname = ${escapeLiteral(
    owner
  )}) then
    create role ${escapeIdentifier(owner)} nologin;
  end if;
end $$`,
    isGranted: `select exists (select 1 from pg_auth_members m
  join pg_roles r on r.oid = m.roleid join pg_roles g on g.oid = m.member
  where r.rolname = ${escapeLiteral(
    owner
  )} and g.rolname = 'cloudsqlsuperuser') as granted`,
    grant: `grant ${escapeIdentifier(owner)} to cloudsqlsuperuser`
  }
}

/** The owner role's rights to create in public and, for PostgresSaver.setup()'s create schema if not exists, in the database. */
export function ownerGrantSql(owner: string, database: string) {
  const role = escapeLiteral(owner)
  return [
    {
      grant: `grant usage, create on schema public to ${escapeIdentifier(
        owner
      )}`,
      held: `select has_schema_privilege(${role}, 'public', 'USAGE')
   and has_schema_privilege(${role}, 'public', 'CREATE') as held`,
      why: "granting rights on schema public"
    },
    {
      grant: `grant create on database ${escapeIdentifier(
        database
      )} to ${escapeIdentifier(owner)}`,
      held: `select has_database_privilege(${role}, ${escapeLiteral(
        database
      )}, 'CREATE') as held`,
      why: "granting create on the database"
    }
  ]
}

export function transferSql(objects: Owned[], owner: string): string[] {
  return objects.map(
    o =>
      `alter ${o.kind} public.${escapeIdentifier(
        o.name
      )} owner to ${escapeIdentifier(owner)}`
  )
}

/** Run as the owner role: the chat reads and writes rows in every table, now and later. */
export function chatGrantSql(chatUser: string): string[] {
  const chat = escapeIdentifier(chatUser)
  return [
    `grant usage on schema public to ${chat}`,
    `grant select, insert, update, delete on all tables in schema public to ${chat}`,
    `grant usage, select, update on all sequences in schema public to ${chat}`,
    `alter default privileges in schema public grant select, insert, update, delete on tables to ${chat}`,
    `alter default privileges in schema public grant usage, select, update on sequences to ${chat}`
  ]
}

const INSUFFICIENT_PRIVILEGE = "42501"

type Env = Record<string, string | undefined>

/**
 * The user, password and database in a postgres:// URL. With CLOUDSQL_INSTANCE, through the
 * connector, which supplies the socket, so the URL's host is ignored.
 */
export async function urlPoolConfig(
  env: Env,
  url: string,
  connect = cloudSqlConnection
): Promise<PoolConfig> {
  const common = { max: 1, statement_timeout: 10_000 }
  if (!env.CLOUDSQL_INSTANCE) return { connectionString: url, ...common }
  return {
    ...(await connect(env.CLOUDSQL_INSTANCE, AuthTypes.PASSWORD)),
    connectionString: url,
    ...common
  }
}

/**
 * The owner role, the extension, rights on public, and ownership of what is already there. What
 * this login may not do runs as the POSTGRES_URL user, connected only when first needed, so an
 * environment that never needs it never needs the secret.
 */
async function prepareRoles(self: Pool, env: Env, owner: string) {
  let admin: Pool | undefined
  const asAdmin = async (why: string) => {
    if (admin) return admin
    if (!env.POSTGRES_URL)
      throw new Error(
        `setup-db: ${why} needs more rights than ${
          env.DB_USER ?? "this login"
        } has, and POSTGRES_URL is not set. ` +
          "Set postgres_url_secret = true in infra/gcp/ask-maple/envs/<env>.tfvars (the secret ask-maple-database-url, " +
          "a postgres:// URL for the postgres user), apply, give the secret its value if it has none, run the " +
          "deploy again, then set it back to false and apply again."
      )
    return (admin = new Pool(await urlPoolConfig(env, env.POSTGRES_URL)))
  }
  const run = async (sql: string, why: string) => {
    try {
      await self.query(sql)
    } catch (err: any) {
      if (err?.code !== INSUFFICIENT_PRIVILEGE) throw err
      await (await asAdmin(why)).query(sql)
    }
  }

  try {
    const role = ownerRoleSql(owner)
    await run(role.create, `creating the role ${owner}`)
    // Granting needs admin rights on the role, which this login may lack; checking first keeps
    // every run after the first from needing POSTGRES_URL.
    const { rows } = await self.query(role.isGranted)
    if (!rows[0].granted)
      await run(role.grant, `granting ${owner} to cloudsqlsuperuser`)
    await run(
      "create extension if not exists vector",
      "creating the vector extension"
    )
    const { rows: db } = await self.query("select current_database() as name")
    for (const { grant, held, why } of ownerGrantSql(owner, db[0].name)) {
      // A grant this login has no grant option for only warns, so check what it was to give.
      const has = async () => (await self.query(held)).rows[0].held
      if (await has()) continue
      await run(grant, why)
      if (!(await has())) await (await asAdmin(why)).query(grant)
    }

    const { rows: notOwned } = await self.query(NOT_OWNED_SQL, [owner])
    if (notOwned.length === 0) return
    const list = notOwned.map(o => `${o.name} (${o.owner})`).join(", ")
    const pg = await asAdmin(`handing ${list} to ${owner}`)
    // Changing an owner takes membership in the new owner, with SET. Cloud SQL does not document
    // what postgres's membership in cloudsqlsuperuser carries, so grant it directly for the move.
    const { rows: who } = await pg.query("select current_user as name")
    const member = `${escapeIdentifier(owner)} to ${escapeIdentifier(
      who[0].name
    )}`
    await run(`grant ${member}`, `granting ${owner} to ${who[0].name}`)
    for (const sql of transferSql(notOwned as Owned[], owner))
      await pg.query(sql)
    await run(
      `revoke ${member.replace(" to ", " from ")}`,
      `revoking ${owner} from ${who[0].name}`
    )
    console.log(`handed to ${owner}: ${list}`)
  } finally {
    await admin?.end()
  }
}

async function createSchema(db: Pool) {
  await db.query(readFileSync(join(__dirname, "../sql/001_schema.sql"), "utf8"))
  // Records the embedding config memories are written with; the startup check compares against it.
  const { model, dims } = embeddingConfig()
  await db.query(
    `insert into embedding_meta values ('chat_memories', $1, $2) on conflict do nothing`,
    [model, dims]
  )
  await new PostgresSaver(db).setup()
}

async function main(env: Env) {
  const config = await poolConfig(env)
  const owner = env.DB_OWNER_ROLE
  if (owner) {
    const self = new Pool(config)
    try {
      await prepareRoles(self, env, owner)
    } finally {
      await self.end()
    }
  }

  // Everything below runs as the owner role, so what it creates belongs to that role.
  const db = new Pool(
    owner ? { ...config, options: `-c role=${owner}` } : config
  )
  try {
    await createSchema(db)
    if (owner && env.CHAT_DB_USER)
      for (const sql of chatGrantSql(env.CHAT_DB_USER)) await db.query(sql)
  } finally {
    await db.end()
    await closePool()
  }
  console.log("chat schema and checkpoint tables ready")
}

if (require.main === module)
  main(process.env).catch(err => {
    console.error(err)
    process.exit(1)
  })
