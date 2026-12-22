import type { Queryable } from "./db"

/**
 * Research briefs, cached by the sources they were built from: a brief is generated once and served
 * to everyone until the bill, its testimony, hearings, lobbying or the General Laws it amends change.
 * The table, bill_briefs, is in sql/001_schema.sql.
 */

export async function cachedBrief(
  db: Queryable,
  court: number,
  billId: string,
  sourcesHash: string
): Promise<unknown | null> {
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
  await db.query(
    `insert into bill_briefs (court, bill_id, sources_hash, brief) values ($1, $2, $3, $4::jsonb)
     on conflict (court, bill_id, sources_hash) do nothing`,
    [court, billId, sourcesHash, JSON.stringify(brief)]
  )
}
