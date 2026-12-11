import type { Queryable } from "./db"

/**
 * Research briefs, cached by the sources they were built from: a brief is generated once and served
 * to everyone until the bill, its testimony, hearings, lobbying or the General Laws it amends change.
 * setup-db creates the table; the service also creates it on first use, so a deploy that skipped
 * setup-db still caches.
 */
export const BRIEF_TABLE_SQL = `create table if not exists bill_briefs (
  court int not null,
  bill_id text not null,
  sources_hash text not null,
  brief jsonb not null,
  created_at timestamptz not null default now(),
  primary key (court, bill_id, sources_hash)
)`

const ready = new WeakMap<Queryable, Promise<boolean>>()

/** Creates the table once per pool. False (and briefs go uncached) if the database user can't. */
export function ensureBriefTable(db: Queryable): Promise<boolean> {
  let p = ready.get(db)
  if (!p) {
    p = db
      .query(BRIEF_TABLE_SQL)
      .then(() => true)
      .catch(err => {
        console.error("brief cache unavailable", err)
        ready.delete(db)
        return false
      })
    ready.set(db, p)
  }
  return p
}

export async function cachedBrief(
  db: Queryable,
  court: number,
  billId: string,
  sourcesHash: string
): Promise<unknown | null> {
  if (!(await ensureBriefTable(db))) return null
  const { rows } = await db.query(
    "select brief from bill_briefs where court = $1 and bill_id = $2 and sources_hash = $3",
    [court, billId, sourcesHash]
  )
  const brief = rows[0]?.brief
  return typeof brief === "string" ? JSON.parse(brief) : brief ?? null
}

export async function saveBrief(
  db: Queryable,
  court: number,
  billId: string,
  sourcesHash: string,
  brief: unknown
) {
  if (!(await ensureBriefTable(db))) return
  await db.query(
    `insert into bill_briefs (court, bill_id, sources_hash, brief) values ($1, $2, $3, $4::jsonb)
     on conflict (court, bill_id, sources_hash) do nothing`,
    [court, billId, sourcesHash, JSON.stringify(brief)]
  )
}
