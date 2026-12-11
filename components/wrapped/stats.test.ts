import {
  countByMonth,
  countByPlace,
  countByType,
  filterLaws,
  lawUrl,
  matchesQuery,
  outsideSections,
  sessionMonths,
  sortLaws,
  summarize
} from "./stats"
import type { SessionLaw } from "./types"
import { parseQuery } from "./useLawFilters"

const law = (over: Partial<SessionLaw>): SessionLaw => ({
  year: 2025,
  chapter: 1,
  approved: "2025-03-01",
  type: "local",
  places: [],
  summary: "",
  ...over
})

// Invented places and subjects.
const laws: SessionLaw[] = [
  law({
    chapter: 1,
    approved: "2025-03-01",
    places: ["Testville"],
    summary: "Amends town charter"
  }),
  law({
    chapter: 2,
    approved: "2025-03-01",
    places: ["Testville"],
    summary: "Adds a liquor license"
  }),
  law({
    chapter: 3,
    approved: "2025-04-10",
    places: ["Exampleton", "Testville"],
    summary: "Conveys land"
  }),
  law({
    chapter: 4,
    approved: "2025-04-11",
    type: "statewide",
    summary: "Rules for widget safety"
  }),
  law({
    year: 2026,
    chapter: 1,
    approved: "2026-01-05",
    type: "budget",
    summary: "Supplemental spending"
  })
]

describe("summarize", () => {
  it("counts laws by type, places and the busiest month and day", () => {
    const s = summarize(laws)
    expect(s.total).toBe(5)
    expect(s.byType.local).toBe(3)
    expect(s.byType.statewide).toBe(1)
    expect(s.byType.ballot).toBe(0)
    expect(s.localPercent).toBe(60)
    expect(s.places).toBe(2)
    expect(s.topPlace).toEqual({ key: "Testville", count: 3 })
    expect(s.busiestDay).toEqual({ key: "2025-03-01", count: 2 })
    // Two months tie at 2: the earlier one wins.
    expect(s.busiestMonth).toEqual({ key: "2025-03", count: 2 })
    expect(s.first).toBe("2025-03-01")
    expect(s.last).toBe("2026-01-05")
  })

  it("handles no laws", () => {
    const s = summarize([])
    expect(s.total).toBe(0)
    expect(s.localPercent).toBe(0)
    expect(s.busiestMonth).toBeNull()
  })
})

describe("counts", () => {
  it("lists every month of the session's years", () => {
    const months = sessionMonths(laws)
    expect(months).toHaveLength(24)
    expect(months[0]).toBe("2025-01")
    expect(months[23]).toBe("2026-12")
    const byMonth = countByMonth(laws, months)
    expect(byMonth.find(m => m.key === "2025-04")?.count).toBe(2)
    expect(byMonth.find(m => m.key === "2025-05")?.count).toBe(0)
  })

  it("counts types in their fixed order, leaving out empty ones", () => {
    expect(countByType(laws).map(c => c.key)).toEqual([
      "local",
      "statewide",
      "budget"
    ])
  })

  it("counts a law under each place it names, most first", () => {
    expect(countByPlace(laws)).toEqual([
      { key: "Testville", count: 3 },
      { key: "Exampleton", count: 1 }
    ])
    expect(countByPlace(laws, 1)).toHaveLength(1)
  })
})

describe("filterLaws", () => {
  it("applies every filter", () => {
    expect(filterLaws(laws, { type: "local" })).toHaveLength(3)
    expect(filterLaws(laws, { place: "Exampleton" })).toHaveLength(1)
    expect(filterLaws(laws, { month: "2025-04" })).toHaveLength(2)
    expect(filterLaws(laws, { type: "local", month: "2025-04" })).toHaveLength(
      1
    )
  })

  it("leaves out the filter a chart picks from", () => {
    const filters = { type: "statewide" as const, month: "2025-04" }
    expect(filterLaws(laws, filters, "type")).toHaveLength(2)
    expect(filterLaws(laws, filters, "month")).toHaveLength(1)
  })

  it("finds every word, in any case, in the description, place or chapter", () => {
    expect(matchesQuery(laws[1], "LIQUOR license")).toBe(true)
    expect(matchesQuery(laws[1], "liquor charter")).toBe(false)
    expect(matchesQuery(laws[2], "exampleton")).toBe(true)
    expect(matchesQuery(laws[4], "2026 c. 1")).toBe(true)
    expect(matchesQuery(laws[4], "chapter 1")).toBe(true)
    expect(filterLaws(laws, { q: "widget" })).toHaveLength(1)
  })
})

describe("sortLaws", () => {
  it("orders by approval date, then chapter", () => {
    const newest = sortLaws(laws, "newest").map(l => `${l.year}-${l.chapter}`)
    expect(newest).toEqual(["2026-1", "2025-4", "2025-3", "2025-2", "2025-1"])
    expect(sortLaws(laws, "oldest")[0].chapter).toBe(1)
  })
})

describe("links and budgets", () => {
  it("links a law to its session law page", () => {
    expect(lawUrl(law({ year: 2025, chapter: 78 }))).toBe(
      "https://malegislature.gov/Laws/SessionLaws/Acts/2025/Chapter78"
    )
  })

  it("counts outside sections from the first to the last", () => {
    expect(
      outsideSections({
        fiscalYear: "FY00",
        year: 2000,
        chapter: 1,
        approved: "2000-07-01",
        firstSection: 4,
        lastSection: 138,
        sectionsUrl: "https://example.com"
      })
    ).toBe(135)
  })
})

describe("parseQuery", () => {
  it("keeps the filters a link carries and drops what it doesn't know", () => {
    expect(
      parseQuery(
        {
          type: "local",
          month: "2025-04",
          place: "Testville",
          q: "land",
          sort: "oldest"
        },
        ["Testville"]
      )
    ).toEqual({
      filters: {
        type: "local",
        month: "2025-04",
        place: "Testville",
        q: "land"
      },
      sort: "oldest"
    })
    expect(
      parseQuery(
        { type: "nonsense", month: "April", place: "Nowhere", q: "  " },
        ["Testville"]
      )
    ).toEqual({
      filters: {
        type: undefined,
        month: undefined,
        place: undefined,
        q: undefined
      },
      sort: "newest"
    })
  })
})
