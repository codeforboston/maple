/**
 * Joins the ple sample records into what the explorer draws: a sitting
 * period's measures as threads through its procedure's places, and one
 * measure's anatomy. Records only point forward (a measure at its sitting
 * period, a meeting's agenda at a measure), so every backward join is built
 * here. Nothing here knows a jurisdiction by name.
 */

const PLE = "org.mapletestimony.ple"

/** A sample record and the at-uri other records use for it. */
export type Sample = { uri: string; record: any }

export type Source = { uri: string; title?: string }

export type Lane = {
  id: string
  name: string
  kind: string
  explanation?: string
  heldBy?: string
}

/** Where a measure was placed by one event. */
export type ThreadPoint = {
  date: string
  lane: string
  holder?: string
  reading?: string
  /** The event's index in the record. */
  event: number
  /** The event's position in date order. */
  order: number
}

export type Thread = {
  uri: string
  measure: any
  label: string
  points: ThreadPoint[]
}

export type Deadline = { date: string; label: string }

export type Period = { uri: string; name: string }

export type AnatomyItem = {
  kind: "decision" | "meeting" | "submission" | "text"
  date?: string
  /** The place the measure was in; none when the item has no date. */
  lane?: string
  label: string
  detail?: string
  outcome?: string
  sources: Source[]
}

export type Anatomy = {
  sponsors: { name: string; role?: string; roles: string[] }[]
  relations: { type: string; label: string }[]
  items: AnatomyItem[]
}

export class SampleIndex {
  private readonly byUri: Map<string, any>
  private readonly byType = new Map<string, Sample[]>()

  constructor(readonly samples: Sample[]) {
    this.byUri = new Map(samples.map(s => [s.uri, s.record]))
    for (const s of samples)
      this.byType.set(s.record.$type, [
        ...(this.byType.get(s.record.$type) ?? []),
        s
      ])
  }

  get(uri: string | undefined) {
    return uri ? this.byUri.get(uri) : undefined
  }

  ofType(type: string): Sample[] {
    return this.byType.get(`${PLE}.${type}`) ?? []
  }

  name(uri: string | undefined): string | undefined {
    return this.get(uri)?.name
  }

  jurisdictions(): Sample[] {
    return [...this.ofType("jurisdiction")].sort((a, b) =>
      a.record.name.localeCompare(b.record.name)
    )
  }

  /** Sitting periods whose procedure belongs to the jurisdiction. */
  periods(jurisdiction: string): Period[] {
    return this.ofType("sittingPeriod")
      .filter(s => this.get(s.record.procedure)?.jurisdiction === jurisdiction)
      .map(s => ({ uri: s.uri, name: s.record.name, first: this.firstDate(s) }))
      .sort((a, b) => (a.first < b.first ? -1 : 1))
      .map(({ uri, name }) => ({ uri, name }))
  }

  procedureOf(period: string) {
    return this.get(this.get(period)?.procedure)
  }

  measures(period: string): Sample[] {
    return this.ofType("measure").filter(s => s.record.sittingPeriod === period)
  }

  private firstDate({ uri, record }: Sample) {
    const dates = this.measures(uri).flatMap(m =>
      m.record.events.map((e: any) => e.date)
    )
    return dates.sort()[0] ?? record.start ?? ""
  }
}

/** One lane per place, in the order of the lexicon's place kinds, then in the
 * procedure's own order. */
export const lanes = (procedure: any, kindOrder: string[]): Lane[] =>
  procedure.places
    .map((place: any, i: number) => ({ place, i }))
    .sort(
      (a: any, b: any) =>
        kindOrder.indexOf(a.place.kind) - kindOrder.indexOf(b.place.kind) ||
        a.i - b.i
    )
    .map(({ place }: any) => ({
      id: place.id,
      name: place.name,
      kind: place.kind,
      explanation: place.explanation,
      heldBy: place.heldBy
    }))

/** Events in date order, keeping the record's order within a day. */
export const eventsInOrder = (measure: any): { event: any; i: number }[] =>
  measure.events
    .map((event: any, i: number) => ({ event, i }))
    .sort(
      (a: any, b: any) =>
        (a.event.date < b.event.date ? -1 : a.event.date > b.event.date) ||
        a.i - b.i
    )

export const measureLabel = (measure: any): string =>
  measure.identifiers.map((i: any) => i.value).join(", ")

/** Every placement of the measure, in order. An event without places leaves
 * the measure where it was. */
export const thread = (uri: string, measure: any): Thread => ({
  uri,
  measure,
  label: measureLabel(measure),
  points: eventsInOrder(measure).flatMap(({ event, i }, order) =>
    (event.places ?? []).map((p: any) => ({
      date: event.date,
      lane: p.place,
      holder: p.holder,
      reading: p.reading,
      event: i,
      order
    }))
  )
})

/** The place the measure was in on a date: its last placement on or before
 * it, or its first placement when the date comes earlier. */
export const placeAt = (t: Thread, date: string): string | undefined => {
  let lane = t.points[0]?.lane
  for (const p of t.points) if (p.date <= date) lane = p.lane
  return lane
}

export const deadlines = (period: any, procedure: any): Deadline[] =>
  (period.deadlines ?? [])
    .map((d: any) => ({
      date: d.date,
      label:
        d.label ??
        procedure.clocks?.find((c: any) => c.id === d.clock)?.name ??
        d.clock
    }))
    .sort((a: Deadline, b: Deadline) => (a.date < b.date ? -1 : 1))

/** The place a decision was taken in: where the measure was just before its
 * event, or where the event put it when it had no place yet. */
const decisionLane = (t: Thread, order: number) =>
  t.points.filter(p => p.order < order).pop()?.lane ??
  t.points.find(p => p.order >= order)?.lane

export function anatomy(index: SampleIndex, t: Thread): Anatomy {
  const { measure, uri } = t

  const sponsors = (measure.sponsors ?? []).map((s: any) => {
    const person = index.get(s.person)
    return {
      name: person?.name ?? s.name,
      role: s.role,
      roles: (person?.roles ?? []).map((r: any) =>
        [r.title, index.name(r.body)].filter(Boolean).join(", ")
      )
    }
  })

  const relations = (measure.relations ?? []).map((r: any) => {
    const other = index.get(r.measure)
    return {
      type: r.type,
      label: other ? measureLabel(other) : r.identifier ?? ""
    }
  })

  const decisions: AnatomyItem[] = eventsInOrder(measure)
    .map((e, order) => ({ ...e, order }))
    .filter(({ event }) => event.decisions?.length)
    .flatMap(({ event, order }) =>
      event.decisions.map((d: any) => ({
        kind: "decision" as const,
        date: event.date,
        lane: decisionLane(t, order),
        label: d.question ?? event.text,
        detail: [
          index.name(event.body),
          d.yeas !== undefined || d.nays !== undefined
            ? `${d.yeas ?? "?"}–${d.nays ?? "?"}`
            : undefined,
          d.method,
          d.threshold
        ]
          .filter(Boolean)
          .join(" · "),
        outcome: d.outcome,
        sources: []
      }))
    )

  const meetings: AnatomyItem[] = index
    .ofType("meeting")
    .filter(({ record }) =>
      (record.agenda ?? []).some((item: any) => item.measure === uri)
    )
    .map(({ record }) => ({
      kind: "meeting" as const,
      date: record.dates[0],
      lane: placeAt(t, record.dates[0]),
      label: record.name ?? index.name(record.body) ?? "",
      detail: [record.kind, record.status, record.location]
        .filter(Boolean)
        .join(" · "),
      sources: record.sources ?? []
    }))

  const submissions: AnatomyItem[] = index
    .ofType("submission")
    .filter(({ record }) => record.measure === uri)
    .map(({ record }) => ({
      kind: "submission" as const,
      date: record.date,
      lane: record.place ?? placeAt(t, record.date),
      label:
        (record.submitters ?? []).map((s: any) => s.name).join(", ") ||
        record.form,
      detail: [record.form, record.position, index.name(record.receivedBy)]
        .filter(Boolean)
        .join(" · "),
      sources: record.sources ?? []
    }))

  const texts: AnatomyItem[] = index
    .ofType("text")
    .filter(({ record }) => record.measure === uri)
    .map(({ record }) => ({
      kind: "text" as const,
      date: record.date,
      lane: record.date ? placeAt(t, record.date) : undefined,
      label: [record.identifier, record.title].filter(Boolean).join(" "),
      detail: [record.kind, index.name(record.issuer)]
        .filter(Boolean)
        .join(" · "),
      sources: [
        ...(record.uri ? [{ uri: record.uri }] : []),
        ...(record.sources ?? [])
      ]
    }))

  const items = [...decisions, ...meetings, ...submissions, ...texts].sort(
    (a, b) => ((a.date ?? "9999") < (b.date ?? "9999") ? -1 : 1)
  )
  return { sponsors, relations, items }
}

export const DAY = 86_400_000

export const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`)

/** A date domain covering the given dates, padded and at least `minDays`
 * wide. */
export function domain(dates: string[], minDays = 14): [number, number] {
  const times = dates.filter(Boolean).map(toTime)
  let lo = Math.min(...times)
  let hi = Math.max(...times)
  if (!isFinite(lo)) lo = hi = Date.now()
  const pad = Math.max((hi - lo) * 0.02, DAY * 3)
  lo -= pad
  hi += pad
  if (hi - lo < minDays * DAY) {
    const mid = (lo + hi) / 2
    lo = mid - (minDays * DAY) / 2
    hi = mid + (minDays * DAY) / 2
  }
  return [lo, hi]
}
