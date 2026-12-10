import { loadPlaceKinds, loadSamples } from "./load"
import { anatomy, lanes, SampleIndex, thread } from "./records"

const index = new SampleIndex(loadSamples())
const kinds = loadPlaceKinds()
const sample = (name: string) =>
  index.samples.find(s => s.uri.endsWith(`/${name}`))!

const threadOf = (name: string) => {
  const { uri, record } = sample(name)
  return thread(uri, record)
}

describe("lexicon river", () => {
  it("finds a sitting period with measures in every jurisdiction", () => {
    const jurisdictions = index.jurisdictions()
    expect(jurisdictions.length).toBe(4)
    for (const j of jurisdictions) {
      const periods = index.periods(j.uri)
      expect(periods.length).toBeGreaterThan(0)
      expect(periods.some(p => index.measures(p.uri).length > 0)).toBeTruthy()
    }
  })

  it("orders lanes by the lexicon's place kinds", () => {
    for (const { record } of index.ofType("procedure")) {
      const order = lanes(record, kinds).map(l => kinds.indexOf(l.kind))
      expect(order).toEqual([...order].sort((a, b) => a - b))
      expect(order).not.toContain(-1)
    }
  })

  it("puts every point of every thread on a lane of its procedure", () => {
    for (const { uri, record } of index.ofType("measure")) {
      const procedure = index.procedureOf(record.sittingPeriod)
      const ids = lanes(procedure, kinds).map(l => l.id)
      const t = thread(uri, record)
      expect(t.points.length).toBeGreaterThan(0)
      for (const p of t.points) expect(ids).toContain(p.lane)
    }
  })

  it("ends threads where the measure ended", () => {
    expect(threadOf("ma-193-h4885").points.pop()!.lane).toBe("law")
    expect(threadOf("ma-193-hd4607").points.pop()!.lane).toBe(
      "dead-at-dissolution"
    )
  })

  it("joins public input, meetings and texts back to their measure", () => {
    const fr = anatomy(index, threadOf("fr-loi-2023-270"))
    expect(fr.items.filter(i => i.kind === "submission").length).toBe(6)
    const nh = anatomy(index, threadOf("nh-2024-hb318"))
    expect(nh.items.filter(i => i.kind === "meeting").length).toBe(6)
    expect(nh.items.filter(i => i.kind === "text").length).toBeGreaterThan(0)
  })

  it("resolves sponsors to their person records", () => {
    const { sponsors } = anatomy(index, threadOf("ma-193-s1000"))
    expect(sponsors[0].name).toBe("Adam Gomez")
  })
})
