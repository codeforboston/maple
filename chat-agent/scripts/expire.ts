/**
 * Deletes chats past the retention period (RETENTION_DAYS, default 90): conversations with their
 * history and memories, older memories, and old monthly token counts. On Cloud Run it is the job
 * ask-maple-expire, which Cloud Scheduler runs daily (infra/gcp/ask-maple/expire.tf); locally:
 *   yarn --cwd chat-agent expire
 */
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres"
import { closePool, getPool } from "../src/db"
import { expire, retentionDays } from "../src/retention"

async function main() {
  const days = retentionDays(process.env)
  const pool = await getPool()
  try {
    const deleted = await expire(pool, new PostgresSaver(pool), days)
    console.log(
      `kept ${days} days; deleted ${deleted.threads} conversations, ` +
        `${deleted.memories} other memories, ${deleted.usage} monthly token counts`
    )
  } finally {
    await closePool()
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
