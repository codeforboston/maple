import {
  LAW_TYPES,
  LawFilters,
  LawSort,
  LawType,
  SessionBudget,
  SessionLaw
} from "./types"

/** A law's key, "2026-65", unique within a session. */
export const lawKey = (law: SessionLaw) => `${law.year}-${law.chapter}`

/** The law's text on the Legislature's site. */
export const lawUrl = (law: SessionLaw) =>
  `https://malegislature.gov/Laws/SessionLaws/Acts/${law.year}/Chapter${law.chapter}`

/** The month a law was approved in, "2026-08". */
export const monthOf = (law: SessionLaw) => law.approved.slice(0, 7)

/** Every month from January of the session's first year to December of its
 * last, so a month without a law still has its place on a chart. */
export function sessionMonths(laws: SessionLaw[]): string[] {
  if (laws.length === 0) return []
  const years = laws.map(l => Number(l.approved.slice(0, 4)))
  const months: string[] = []
  for (let y = Math.min(...years); y <= Math.max(...years); y++)
    for (let m = 1; m <= 12; m++)
      months.push(`${y}-${String(m).padStart(2, "0")}`)
  return months
}

export type Count<K extends string = string> = { key: K; count: number }

/** How many laws of each type, in the order of LAW_TYPES, leaving out types
 * with none. */
export function countByType(laws: SessionLaw[]): Count<LawType>[] {
  const counts = new Map<LawType, number>()
  for (const law of laws) counts.set(law.type, (counts.get(law.type) ?? 0) + 1)
  return LAW_TYPES.filter(t => counts.has(t)).map(key => ({
    key,
    count: counts.get(key)!
  }))
}

/** How many laws were approved in each month of the session. */
export function countByMonth(laws: SessionLaw[], months: string[]): Count[] {
  const counts = new Map<string, number>()
  for (const law of laws)
    counts.set(monthOf(law), (counts.get(monthOf(law)) ?? 0) + 1)
  return months.map(key => ({ key, count: counts.get(key) ?? 0 }))
}

/** The places named in the most laws, most first, ties by name. */
export function countByPlace(laws: SessionLaw[], limit?: number): Count[] {
  const counts = new Map<string, number>()
  for (const law of laws)
    for (const place of law.places)
      counts.set(place, (counts.get(place) ?? 0) + 1)
  const sorted = Array.from(counts, ([key, count]) => ({ key, count })).sort(
    (a, b) => b.count - a.count || a.key.localeCompare(b.key)
  )
  return limit === undefined ? sorted : sorted.slice(0, limit)
}

/** Every place named in a law, by name. */
export const allPlaces = (laws: SessionLaw[]) =>
  Array.from(new Set(laws.flatMap(l => l.places))).sort((a, b) =>
    a.localeCompare(b)
  )

function busiest(counts: Map<string, number>): Count | null {
  let best: Count | null = null
  for (const [key, count] of counts)
    if (!best || count > best.count || (count === best.count && key < best.key))
      best = { key, count }
  return best
}

export type SessionSummary = {
  total: number
  byType: Record<LawType, number>
  /** The share of laws that are local, in whole percent. */
  localPercent: number
  /** How many places have at least one law of their own. */
  places: number
  /** The place named in the most laws. */
  topPlace: Count | null
  busiestMonth: Count | null
  busiestDay: Count | null
  /** The earliest and latest approval dates. */
  first: string | null
  last: string | null
}

export function summarize(laws: SessionLaw[]): SessionSummary {
  const byType = Object.fromEntries(LAW_TYPES.map(t => [t, 0])) as Record<
    LawType,
    number
  >
  const months = new Map<string, number>()
  const days = new Map<string, number>()
  for (const law of laws) {
    byType[law.type]++
    months.set(monthOf(law), (months.get(monthOf(law)) ?? 0) + 1)
    days.set(law.approved, (days.get(law.approved) ?? 0) + 1)
  }
  const dates = laws.map(l => l.approved).sort()
  const places = countByPlace(laws)
  return {
    total: laws.length,
    byType,
    localPercent: laws.length
      ? Math.round((100 * byType.local) / laws.length)
      : 0,
    places: places.length,
    topPlace: places[0] ?? null,
    busiestMonth: busiest(months),
    busiestDay: busiest(days),
    first: dates[0] ?? null,
    last: dates[dates.length - 1] ?? null
  }
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()

/** Whether a law has every word of `q` in its description, places or
 * chapter ("2026 c. 65", "chapter 65"). */
export function matchesQuery(law: SessionLaw, q: string): boolean {
  const words = normalize(q).split(" ").filter(Boolean)
  if (words.length === 0) return true
  const text = normalize(
    [
      law.summary,
      ...law.places,
      `${law.year} c. ${law.chapter}`,
      `chapter ${law.chapter}`
    ].join(" ")
  )
  return words.every(w => text.includes(w))
}

/** The laws that pass every filter set, except any named in `except` (so a
 * chart can show what its own choice would pick from). */
export function filterLaws(
  laws: SessionLaw[],
  filters: LawFilters,
  except?: keyof LawFilters
): SessionLaw[] {
  const on = (k: keyof LawFilters) => k !== except && Boolean(filters[k])
  return laws.filter(
    law =>
      (!on("type") || law.type === filters.type) &&
      (!on("place") || law.places.includes(filters.place!)) &&
      (!on("month") || monthOf(law) === filters.month) &&
      (!on("q") || matchesQuery(law, filters.q!))
  )
}

/** Laws by approval date, then chapter. */
export function sortLaws(laws: SessionLaw[], sort: LawSort): SessionLaw[] {
  const sign = sort === "newest" ? -1 : 1
  return [...laws].sort(
    (a, b) =>
      sign * a.approved.localeCompare(b.approved) ||
      sign * (a.year - b.year) ||
      sign * (a.chapter - b.chapter)
  )
}

/** How many outside sections a budget has: they run from its first to its
 * last number. */
export const outsideSections = (budget: SessionBudget) =>
  budget.lastSection - budget.firstSection + 1

export const hasFilters = (filters: LawFilters) =>
  Boolean(filters.type || filters.place || filters.month || filters.q)
