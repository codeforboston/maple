import { randomUUID } from "crypto"
import type { Queryable } from "./db"
import { deleteThread, UNCLAIMED, type Checkpoints } from "./threads"

/** How long chats are kept: a conversation from its last message, a memory and a month's token count from when they were written. */
export function retentionDays(env: Record<string, string | undefined>) {
  const days = Number(env.RETENTION_DAYS ?? 90)
  if (!Number.isInteger(days) || days < 1)
    throw new Error(
      `RETENTION_DAYS must be a whole number of days, got ${env.RETENTION_DAYS}`
    )
  return days
}

/** Deletes every conversation, memory and usage row past the retention period. */
export async function expire(
  db: Queryable,
  checkpoints: Checkpoints,
  days: number,
  now = new Date()
) {
  const cutoff = new Date(now.getTime() - days * 86_400_000)
  // One claim on every expired thread no run holds, as a run's claim would, leaving updated_at
  // alone: a sweep that dies part way leaves them as old as they were, for the next run.
  const { rows } = await db.query(
    `update chat_threads set running_run_id = $1, run_started_at = now()
      where updated_at < $2 and ${UNCLAIMED}
      returning id`,
    [`expire:${randomUUID()}`, cutoff]
  )
  for (const { id } of rows) await deleteThread(db, checkpoints, id)
  // Memories from older turns of conversations still in use.
  const memories = await db.query(
    `delete from chat_memories where created_at < $1 returning id`,
    [cutoff]
  )
  const usage = await db.query(
    `delete from usage where month < date_trunc('month', $1::timestamptz)::date returning user_id`,
    [cutoff]
  )
  return {
    threads: rows.length,
    memories: memories.rows.length,
    usage: usage.rows.length
  }
}
