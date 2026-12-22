import { readFileSync } from "fs"
import { join } from "path"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { MemorySaver, emptyCheckpoint } from "@langchain/langgraph"
import { toVector } from "../src/db"
import { expire, retentionDays } from "../src/retention"
import { createThread, getThread } from "../src/threads"

const A = "uidA6666666666666666666661"
const DAY = 86_400_000
const embedding = toVector(Array.from({ length: 768 }, (_, i) => (i ? 0 : 1)))

let pg: PGlite
beforeAll(async () => {
  pg = new PGlite({ extensions: { vector } })
  await pg.exec(readFileSync(join(__dirname, "../sql/001_schema.sql"), "utf8"))
}, 60_000)
afterAll(() => pg.close())

async function thread(saver: MemorySaver, title: string, ageDays: number) {
  const id = await createThread(pg, A, title)
  await pg.query(
    `update chat_threads set updated_at = now() - make_interval(days => $2) where id = $1`,
    [id, ageDays]
  )
  await memory(id, `${title}-run`, ageDays)
  await saver.put(
    { configurable: { thread_id: id, checkpoint_ns: "" } },
    emptyCheckpoint(),
    { source: "input", step: -1, parents: {} }
  )
  return id
}

async function memory(threadId: string, runId: string, ageDays: number) {
  await pg.query(
    `insert into chat_memories (user_id, thread_id, run_id, content, embedding, created_at)
     values ($1, $2, $3, 'q and a', $4::vector, now() - make_interval(days => $5))`,
    [A, threadId, runId, embedding, ageDays]
  )
}

const memories = async (threadId: string) =>
  (
    await pg.query<{ run_id: string }>(
      `select run_id from chat_memories where thread_id = $1 order by run_id`,
      [threadId]
    )
  ).rows.map(r => r.run_id)

const history = (saver: MemorySaver, id: string) =>
  saver.getTuple({ configurable: { thread_id: id } })

test("retentionDays: 90 by default, and refuses nonsense", () => {
  expect(retentionDays({})).toBe(90)
  expect(retentionDays({ RETENTION_DAYS: "30" })).toBe(30)
  expect(() => retentionDays({ RETENTION_DAYS: "0" })).toThrow()
  expect(() => retentionDays({ RETENTION_DAYS: "ninety" })).toThrow()
})

test("expire: deletes old conversations with their history and memories; keeps recent and running ones", async () => {
  const saver = new MemorySaver()
  const old = await thread(saver, "old", 91)
  const recent = await thread(saver, "recent", 89)
  const running = await thread(saver, "running", 91)
  await pg.query(
    `update chat_threads set running_run_id = 'live-run', run_started_at = now() where id = $1`,
    [running]
  )
  // A conversation still in use keeps its history, but not its memories past the period.
  await memory(recent, "recent-older-turn", 120)
  await pg.query(
    `insert into usage (user_id, month, tokens) values
       ($1, date_trunc('month', now() - interval '6 months')::date, 10),
       ($1, date_trunc('month', now())::date, 20)`,
    [A]
  )

  // Memories past the period: the recent thread's older turn, and the running thread's.
  expect(await expire(pg, saver, 90)).toEqual({
    threads: 1,
    memories: 2,
    usage: 1
  })

  expect(await getThread(pg, old)).toBeNull()
  expect(await history(saver, old)).toBeUndefined()
  expect(await memories(old)).toEqual([])

  expect(await getThread(pg, recent)).not.toBeNull()
  expect(await history(saver, recent)).toBeDefined()
  expect(await memories(recent)).toEqual(["recent-run"])

  expect(await getThread(pg, running)).not.toBeNull()
  expect(await history(saver, running)).toBeDefined()

  const { rows } = await pg.query(
    `select tokens from usage where user_id = $1`,
    [A]
  )
  expect(rows).toEqual([{ tokens: 20 }])
})
