import { PGlite } from "@electric-sql/pglite"
import {
  chatGrantSql,
  ownerGrantSql,
  ownerRoleSql,
  transferSql,
  urlPoolConfig
} from "../scripts/setup-db"

// IAM logins are emails, so every role name has to survive quoting.
const CHAT = "ask-maple-agent@p.iam"

test("ownership moves table by table, names quoted", () => {
  expect(
    transferSql(
      [
        { name: "usage", kind: "table", owner: "postgres" },
        { name: 'odd"name', kind: "sequence", owner: "postgres" }
      ],
      "ask_maple_owner"
    )
  ).toEqual([
    'alter table public."usage" owner to "ask_maple_owner"',
    'alter sequence public."odd""name" owner to "ask_maple_owner"'
  ])
})

test("the chat gets rows, never schema", () => {
  const sql = chatGrantSql(CHAT).join("\n")
  expect(sql).toContain(`to "${CHAT}"`)
  expect(sql).toMatch(
    /alter default privileges in schema public grant select, insert, update, delete on tables/
  )
  expect(sql).not.toMatch(/\b(create|truncate|references|all privileges)\b/i)
})

test("the owner role cannot log in, and is created only once", () => {
  const { create, grant } = ownerRoleSql("ask_maple_owner")
  expect(create).toContain(
    "if not exists (select from pg_roles where rolname = 'ask_maple_owner')"
  )
  expect(create).toContain('create role "ask_maple_owner" nologin')
  expect(grant).toBe('grant "ask_maple_owner" to cloudsqlsuperuser')
})

test("a grant without the grant option is caught by its check, not by an error", async () => {
  const pg = new PGlite()
  await pg.exec(
    "create role ask_maple_owner nologin; create role migrate nologin"
  )
  const held = async (sql: string) => (await pg.query<any>(sql)).rows[0].held
  for (const { grant, held: check } of ownerGrantSql(
    "ask_maple_owner",
    "postgres"
  )) {
    await pg.exec(`set role migrate; ${grant}; reset role`)
    expect(await held(check)).toBe(false)
    await pg.exec(grant)
    expect(await held(check)).toBe(true)
  }
  await pg.close()
})

test("the URL's user goes through the connector with its password", async () => {
  const url = "postgres://postgres:pw@/ask_maple?host=/cloudsql/p:us-central1:i"
  const connect = jest.fn().mockResolvedValue({ stream: "socket" })
  const config = await urlPoolConfig(
    { CLOUDSQL_INSTANCE: "p:us-central1:i" },
    url,
    connect
  )
  expect(connect).toHaveBeenCalledWith("p:us-central1:i", "PASSWORD")
  expect(config).toMatchObject({
    stream: "socket",
    connectionString: url,
    max: 1
  })
})
