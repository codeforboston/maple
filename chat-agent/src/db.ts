import { PredictionServiceClient, helpers } from "@google-cloud/aiplatform"
import {
  AuthTypes,
  Connector,
  IpAddressTypes
} from "@google-cloud/cloud-sql-connector"
import { Pool, type PoolConfig } from "pg"

/** Anything with pg's `query(text, params) -> { rows }` shape: a pg Pool, or PGlite in tests. */
export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>
}

type Env = Record<string, string | undefined>
type GetOptions = Connector["getOptions"]

const connectorOptions: GetOptions = opts => {
  connector ??= new Connector()
  return connector.getOptions(opts)
}

/** The connector's socket for a Cloud SQL instance (its connection name), logged in by `authType`. */
export function cloudSqlConnection(
  instance: string,
  authType: AuthTypes,
  getOptions: GetOptions = connectorOptions
) {
  return getOptions({
    instanceConnectionName: instance,
    ipType: IpAddressTypes.PUBLIC,
    authType
  })
}

/**
 * How to reach the chat database. With CLOUDSQL_INSTANCE (the instance's connection name), through
 * Google's Cloud SQL connector, logged in with IAM as DB_USER: no password, and the instance takes
 * no other kind of connection. Otherwise DATABASE_URL, for a local Postgres.
 */
export async function poolConfig(
  env: Env,
  getOptions: GetOptions = connectorOptions
): Promise<PoolConfig> {
  // A hung query must not hold a run open.
  const common = { max: 5, statement_timeout: 10_000 }
  if (env.CLOUDSQL_INSTANCE) {
    if (!env.DB_USER || !env.DB_NAME)
      throw new Error("CLOUDSQL_INSTANCE needs DB_USER and DB_NAME")
    return {
      ...(await cloudSqlConnection(
        env.CLOUDSQL_INSTANCE,
        AuthTypes.IAM,
        getOptions
      )),
      user: env.DB_USER,
      database: env.DB_NAME,
      ...common
    }
  }
  if (env.DATABASE_URL) return { connectionString: env.DATABASE_URL, ...common }
  throw new Error("Set CLOUDSQL_INSTANCE, or DATABASE_URL for a local Postgres")
}

let connector: Connector | undefined
let pool: Promise<Pool> | undefined
export function getPool(): Promise<Pool> {
  pool ??= poolConfig(process.env).then(
    config => new Pool(config),
    err => {
      pool = undefined
      throw err
    }
  )
  return pool
}

/** For scripts: ends the pool and the connector's certificate refresh, so the process can exit. */
export async function closePool() {
  await (await pool)?.end()
  connector?.close()
  pool = connector = undefined
}

// --- Embeddings ---------------------------------------------------------

export type EmbedKind = "document" | "query"

export function embeddingConfig() {
  return {
    model: process.env.EMBEDDING_MODEL ?? "gemini-embedding-001",
    dims: Number(process.env.EMBEDDING_DIMS ?? 768)
  }
}

/** gemini-embedding-001 returns unnormalized vectors below 3072 dims; also rejects the [] that failed batches yield. */
export function normalize(v: number[], dims: number): number[] {
  if (v.length !== dims)
    throw new Error(`Embedding has ${v.length} dims, expected ${dims}`)
  const norm = Math.hypot(...v)
  if (norm === 0) throw new Error("Embedding is all zeros")
  return v.map(x => x / norm)
}

// Vertex AI, as the service account, like mcp-server/queries.ts: the same gemini-embedding-001
// model the Gemini API serves, so memories stored before the switch still match new queries.
const EMBEDDING_LOCATION = process.env.EMBEDDING_LOCATION ?? "us-central1"
let predictionClient: PredictionServiceClient | undefined

/** Vertex AI's embedding request for one text: task type and size as the memory tables expect. */
export function embeddingRequest(text: string, kind: EmbedKind) {
  const { model, dims } = embeddingConfig()
  const project =
    process.env.GOOGLE_CLOUD_PROJECT ?? process.env.FIREBASE_PROJECT_ID
  if (!project) throw new Error("GOOGLE_CLOUD_PROJECT is not set")
  return {
    endpoint: `projects/${project}/locations/${EMBEDDING_LOCATION}/publishers/google/models/${model}`,
    instance: {
      content: text,
      task_type: kind === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT"
    },
    parameters: { outputDimensionality: dims, autoTruncate: true }
  }
}

/** The one embedding function for memory writes and searches. */
export async function embed(text: string, kind: EmbedKind): Promise<number[]> {
  const { endpoint, instance, parameters } = embeddingRequest(text, kind)
  predictionClient ??= new PredictionServiceClient({
    apiEndpoint: `${EMBEDDING_LOCATION}-aiplatform.googleapis.com`
  })
  const [response] = (await predictionClient.predict({
    endpoint,
    instances: [helpers.toValue(instance)!],
    parameters: helpers.toValue(parameters)
  })) as any
  const prediction = helpers.fromValue(response?.predictions?.[0]) as any
  return normalize(prediction?.embeddings?.values ?? [], embeddingConfig().dims)
}

export type EmbedFn = (text: string, kind: EmbedKind) => Promise<number[]>

/** pgvector literal for a `$n::vector` parameter. */
export const toVector = (v: number[]) => `[${v.join(",")}]`

/** Startup check: every filled table must match the current embedding config. */
export function assertEmbeddingMeta(
  rows: { table_name: string; model: string; dims: number }[],
  config = embeddingConfig()
) {
  for (const r of rows) {
    if (r.model !== config.model || r.dims !== config.dims)
      throw new Error(
        `${r.table_name} was embedded with ${r.model}/${r.dims}, but config is ${config.model}/${config.dims}. Fix EMBEDDING_MODEL/EMBEDDING_DIMS, or clear the table and re-run setup-db.`
      )
  }
}

export async function checkEmbeddingMeta(db: Queryable) {
  const { rows } = await db.query(
    "select table_name, model, dims from embedding_meta"
  )
  assertEmbeddingMeta(rows)
}

// --- Memory -----------------------------------------------------------------

export type MemoryHit = { threadId: string; content: string; createdAt: string }

export async function searchMemories(
  db: Queryable,
  userId: string,
  vec: number[],
  opts: { since?: string; until?: string; limit: number }
): Promise<MemoryHit[]> {
  const { rows } = await db.query(
    `select thread_id, content, created_at from chat_memories
      where user_id = $1
        and ($3::timestamptz is null or created_at >= $3)
        and ($4::timestamptz is null or created_at < $4)
      order by embedding <=> $2::vector limit $5`,
    [userId, toVector(vec), opts.since ?? null, opts.until ?? null, opts.limit]
  )
  return rows.map(r => ({
    threadId: r.thread_id,
    content: r.content,
    createdAt: new Date(r.created_at).toISOString()
  }))
}

export async function upsertMemory(
  db: Queryable,
  m: {
    userId: string
    threadId: string
    runId: string
    content: string
    embedding: number[]
  }
) {
  await db.query(
    `insert into chat_memories (user_id, thread_id, run_id, content, embedding)
     values ($1, $2, $3, $4, $5::vector)
     on conflict (thread_id, run_id) do update set content = excluded.content, embedding = excluded.embedding`,
    [m.userId, m.threadId, m.runId, m.content, toVector(m.embedding)]
  )
}

// --- Usage --------------------------------------------------------

/** This month's tokens for one user, or for every user when userId is null (the global cap). */
export async function monthTokens(
  db: Queryable,
  userId: string | null
): Promise<number> {
  const { rows } = await db.query(
    `select coalesce(sum(tokens), 0)::bigint as tokens from usage
      where ($1::text is null or user_id = $1) and month = date_trunc('month', now())::date`,
    [userId]
  )
  return Number(rows[0]?.tokens ?? 0)
}

/** A cap that refuses everyone until the 1st. infra/gcp/ask-maple/monitoring.tf alerts on this line. */
export function logCapReached(cap: "global" | "briefs") {
  console.warn(`token budget reached: ${cap}`)
}

export async function addUsage(db: Queryable, userId: string, tokens: number) {
  await db.query(
    `insert into usage (user_id, month, tokens) values ($1, date_trunc('month', now())::date, $2)
     on conflict (user_id, month) do update set tokens = usage.tokens + excluded.tokens`,
    [userId, tokens]
  )
}
