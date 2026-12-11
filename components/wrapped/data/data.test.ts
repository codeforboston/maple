import { LAW_TYPES } from "../types"
import { sessionLawData, wrappedCourts } from "."

describe.each(wrappedCourts)("session law data for court %i", court => {
  const data = sessionLawData(court)!

  it("has every chapter of each year once, in order, with no gaps", () => {
    const years = Array.from(new Set(data.laws.map(l => l.year)))
    for (const year of years) {
      const chapters = data.laws
        .filter(l => l.year === year)
        .map(l => l.chapter)
      expect(chapters).toEqual(chapters.map((_, i) => i + 1))
    }
  })

  it("gives each law a valid date, a known type and a description", () => {
    for (const law of data.laws) {
      expect(law.approved).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Number.isNaN(Date.parse(law.approved))).toBe(false)
      expect(LAW_TYPES).toContain(law.type)
      expect(law.summary.trim()).not.toBe("")
      if (law.type !== "local") expect(law.places).toEqual([])
    }
  })

  it("lists budgets whose sections run forward", () => {
    for (const b of data.budgets)
      expect(b.lastSection).toBeGreaterThan(b.firstSection)
  })
})
