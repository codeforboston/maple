import {
  collectionOf,
  Lexicons,
  objectOf,
  pointsAt,
  rkey,
  shortField,
  valuesOf
} from "./fields"
import { loadLexicons, loadSamples } from "./load"
import { anatomy, deadlines, lanes, SampleIndex, thread, Wire } from "./records"

const docs = loadLexicons()
const lexicons = new Lexicons(docs)
const index = new SampleIndex(loadSamples(), lexicons)
const kinds = lexicons.placeKinds()
const sample = (name: string) =>
  index.samples.find(s => s.uri.endsWith(`/${name}`))!

const threadOf = (name: string) => thread(index, sample(name))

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
    for (const procedure of index.ofType("procedure")) {
      const order = lanes(procedure, kinds).map(l => kinds.indexOf(l.kind))
      expect(order).toEqual([...order].sort((a, b) => a - b))
      expect(order).not.toContain(-1)
    }
  })

  it("puts every point of every thread on a lane of its procedure", () => {
    for (const m of index.ofType("measure")) {
      const procedure = index.procedureOf(m.record.sittingPeriod)!
      const ids = lanes(procedure, kinds).map(l => l.id)
      const t = thread(index, m)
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

describe("lexicon wiring", () => {
  const field = (w: Wire) =>
    shortField(lexicons.chain(collectionOf(w.uri), w.path).at(-1)!)
  const ids = new Set(lexicons.fields().map(f => shortField(f.id)))

  /** Every datum drawn for every sitting period and measure, by name. */
  const drawn = () => [
    ...index
      .jurisdictions()
      .flatMap(j => [
        { what: j.name, wires: j.wires },
        ...index.periods(j.uri).map(p => ({ what: p.name, wires: p.wires }))
      ]),
    ...index.ofType("sittingPeriod").flatMap(period => {
      const via: Wire[] = []
      const procedure = index.procedureOf(period.uri, via)!
      const threads = index.measures(period.uri).map(m => thread(index, m))
      return [
        ...lanes(procedure, kinds, via).map(l => ({ what: l.id, ...l })),
        ...deadlines(period, procedure).map(d => ({ what: d.label, ...d })),
        ...threads.flatMap(t => {
          const a = anatomy(index, t)
          return [
            { what: t.label, wires: t.wires },
            { what: `${t.label} title`, wires: a.title.wires },
            ...(a.form ? [{ what: `${t.label} form`, ...a.form }] : []),
            ...a.sources.map(s => ({ what: s.uri, ...s })),
            ...t.points.map(p => ({ what: `${t.label} ${p.date}`, ...p })),
            ...a.items.map(i => ({ what: `${t.label} ${i.label}`, ...i })),
            ...a.sponsors.map(s => ({ what: s.name, ...s })),
            ...a.relations.map(r => ({ what: r.label, ...r }))
          ]
        })
      ]
    })
  ]

  it("names a lexicon field for every value drawn", () => {
    const marks = drawn()
    expect(marks.length).toBeGreaterThan(100)
    for (const { what, wires } of marks) {
      expect([what, wires.length > 0]).toEqual([what, true])
      for (const w of wires) expect(ids).toContain(field(w))
    }
  })

  it("places every dated mark by a field", () => {
    for (const { what, wires, ...mark } of drawn()) {
      const channels = new Set(wires.map(w => w.channel))
      if ("date" in mark && mark.date)
        expect([what, channels.has("x")]).toEqual([what, true])
      if ("lane" in mark && mark.lane)
        expect([what, channels.has("y")]).toEqual([what, true])
    }
  })

  it("resolves paths through refs to the field they read", () => {
    const measure = "org.mapletestimony.ple.measure"
    expect(
      lexicons.chain(measure, ["events", 3, "date"]).map(shortField)
    ).toEqual(["measure#main.events", "measure#event.date"])
    expect(
      lexicons.chain(measure, ["sources", 0, "uri"]).map(shortField)
    ).toEqual(["measure#main.sources", "defs#source.uri"])
    expect(() => lexicons.chain(measure, ["nope"])).toThrow()
  })

  it("marks the place of a decision as inferred", () => {
    const { items } = anatomy(index, threadOf("ma-193-h4885"))
    const decision = items.find(i => i.kind === "decision")!
    const y = decision.wires.filter(w => w.channel === "y")
    expect(y.length).toBeGreaterThan(0)
    expect(y.every(w => w.inferred)).toBeTruthy()
    expect(y.map(field)).toContain("measure#placement.place")
  })
})

describe("lexicon values", () => {
  /** Every listed value in a stored record, with the list it must come
   * from. atproto checks an enum, but not knownValues. */
  const listed = (nsid: string, schema: any, value: any, at: string) => {
    const { nsid: from, node } = lexicons.follow(nsid, schema)
    const list = valuesOf(node)
    const record = pointsAt(node)
    const out: { at: string; value: any; list: string[] }[] = []
    if (list) out.push({ at, value, list })
    else if (record)
      out.push({ at, value: collectionOf(value), list: [record] })
    else if (node.type === "array")
      value.forEach((v: any, i: number) =>
        out.push(...listed(from, node.items, v, `${at}[${i}]`))
      )
    else if (node.type === "object")
      for (const [k, v] of Object.entries(value))
        if (node.properties?.[k])
          out.push(...listed(from, node.properties[k], v, `${at}.${k}`))
    return out
  }

  it("stores every listed value as one of its list's tokens, and every at-uri as the record it points at", () => {
    const values = loadSamples().flatMap(s =>
      listed(
        s.record.$type,
        { type: "ref", ref: `${s.record.$type}#main` },
        s.record,
        rkey(s.uri)
      )
    )
    expect(values.length).toBeGreaterThan(600)
    expect(values.filter(v => !v.list.includes(v.value))).toEqual([])
  })

  it("has every at-uri name the record lexicon it points at", () => {
    const records = new Set(lexicons.records().map(doc => doc.id))
    const unnamed = lexicons
      .fields()
      .filter(f => f.type.includes("(at-uri)"))
      .filter(f => !records.has(f.pointsAt ?? ""))
      .map(f => f.id)
    expect(unnamed).toEqual([])
  })

  it("names the values the drawing keys its marks and colours on", () => {
    expect(lexicons.placeKinds()).toEqual(
      expect.arrayContaining(["floor", "dead", "enacted"])
    )
    const outcome = objectOf(
      lexicons.def("org.mapletestimony.ple.measure#decision").node
    ).properties.outcome
    expect(valuesOf(outcome)!.map(t => lexicons.valueName(t))).toEqual([
      "adopted",
      "rejected",
      "partial"
    ])
  })
})
