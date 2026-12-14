/**
 * One-time (idempotent) database setup, run at deploy time rather than at startup:
 * the chat schema, the brief cache and the PostgresSaver checkpoint tables.
 *   yarn --cwd chat-agent setup-db
 */
import { readFileSync } from "fs"
import { join } from "path"
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres"
import { BRIEF_TABLE_SQL } from "../src/briefStore"
import { closePool, embeddingConfig, getPool } from "../src/db"

async function main() {
  const db = await getPool()
  await db.query(readFileSync(join(__dirname, "../sql/001_schema.sql"), "utf8"))
  await db.query(BRIEF_TABLE_SQL)
  // Records the embedding config memories are written with; the startup check compares against it.
  const { model, dims } = embeddingConfig()
  await db.query(
    `insert into embedding_meta values ('chat_memories', $1, $2) on conflict do nothing`,
    [model, dims]
  )
  await new PostgresSaver(db).setup()
  console.log("chat schema and checkpoint tables ready")
  await closePool()
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
