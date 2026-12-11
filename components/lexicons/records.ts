/**
 * Joins the ple sample records into what the explorer draws: a sitting
 * period's measures as threads through its procedure's places, and one
 * measure's anatomy. Records only point forward (a measure at its sitting
 * period, a meeting's agenda at a measure), so every backward join is built
 * here. Nothing here knows a jurisdiction by name.
 *
 * Every value drawn is read with `read`, which notes the record and path it
 * came from, so each mark can name the lexicon field that drew it.
 */

import { Lexicons, PLE, type Path } from "./fields"

/** A sample record and the at-uri other records use for it. */
export type Sample = { uri: string; record: any }

/** What a value draws in a mark. */
export type Channel =
  | "x"
  | "y"
  | "shape"
  | "color"
  | "label"
  | "detail"
  | "join"

/** Where a drawn value was read: a path into a record. `inferred` marks a
 * value the explorer borrowed from another record's field because the record
 * it draws has none. */
export type Wire = {
  channel: Channel
  uri: string
  path: Path
  inferred?: true
}

const valueAt = (record: any, path: Path) =>
  path.reduce((v: any, k) => v?.[k], record)

/** Reads the value at the path in a sample record, and notes where it was read
 * in `wires`. A value the record leaves out draws nothing and is not noted. */
export function read(
  wires: Wire[],
  channel: Channel,
  sample: Sample | undefined,
  ...path: Path
): any {
  if (!sample) return undefined
  const value = valueAt(sample.record, path)
  if (value !== undefined) wires.push({ channel, uri: sample.uri, path })
  return value
}

/** `read` from one place in a record: reader(w, m, "events", i)("x", "date"). */
const reader =
  (wires: Wire[], sample: Sample | undefined, ...prefix: Path) =>
  (channel: Channel, ...path: Path) =>
    read(wires, channel, sample, ...prefix, ...path)

/** A drawn string and the reads that drew it. */
export type Named = { uri: string; name: string; wires: Wire[] }

export type Source = { uri: string; title?: string; wires: Wire[] }

export type Lane = {
  id: string
  name: string
  kind: string
  explanation?: string
  heldBy?: string
  wires: Wire[]
  /** The reads of the place's kind, which also picks a thread's end marker. */
  kindWires: Wire[]
}

/** Where a measure was placed by one event. */
export type ThreadPoint = {
  date: string
  lane: string
  holder?: string
  reading?: string
  body?: string
  text?: string
  /** The event's position in date order. */
  order: number
  wires: Wire[]
}

export type Thread = {
  uri: string
  sample: Sample
  title: string
  label: string
  points: ThreadPoint[]
  wires: Wire[]
}

export type Deadline = { date: string; label: string; wires: Wire[] }

export type AnatomyItem = {
  kind: "decision" | "meeting" | "submission" | "text"
  date?: string
  /** The place the measure was in; none when the item has no date. */
  lane?: string
  label: string
  detail?: string
  outcome?: string
  sources: Source[]
  wires: Wire[]
}

export type Anatomy = {
  title: { text: string; wires: Wire[] }
  form?: { text: string; wires: Wire[] }
  sources: Source[]
  sponsors: { name: string; role?: string; roles: string[]; wires: Wire[] }[]
  relations: { type: string; label: string; wires: Wire[] }[]
  items: AnatomyItem[]
}

/** The samples as the explorer draws them: each listed value by its name
 * (floor, adopted) rather than its token. Paths into them are unchanged, so
 * every wire still points at the field as stored. */
export class SampleIndex {
  readonly samples: Sample[]
  private readonly byUri: Map<string, Sample>
  private readonly byType = new Map<string, Sample[]>()

  constructor(stored: Sample[], lexicons: Lexicons) {
    const named = (v: any): any =>
      typeof v === "string"
        ? lexicons.valueName(v)
        : Array.isArray(v)
        ? v.map(named)
        : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, named(x)]))
        : v
    const samples = stored.map(s => ({ ...s, record: named(s.record) }))
    this.samples = samples
    this.byUri = new Map(samples.map(s => [s.uri, s]))
    for (const s of samples) {
      const list = this.byType.get(s.record.$type)
      if (list) list.push(s)
      else this.byType.set(s.record.$type, [s])
    }
  }

  sample(uri: string | undefined) {
    return uri ? this.byUri.get(uri) : undefined
  }

  get(uri: string | undefined) {
    return this.sample(uri)?.record
  }

  ofType(type: string): Sample[] {
    return this.byType.get(`${PLE}.${type}`) ?? []
  }

  /** The name of the record a field in `sample` points at, both read into
   * `wires`. */
  nameAt(
    wires: Wire[],
    channel: Channel,
    sample: Sample | undefined,
    ...path: Path
  ): string | undefined {
    const uri = read(wires, channel, sample, ...path)
    return read(wires, channel, this.sample(uri), "name")
  }

  jurisdictions(): Named[] {
    return this.ofType("jurisdiction")
      .map(s => {
        const wires: Wire[] = []
        return { uri: s.uri, name: read(wires, "label", s, "name"), wires }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Sitting periods whose procedure belongs to the jurisdiction. */
  periods(jurisdiction: string): Named[] {
    return this.ofType("sittingPeriod")
      .filter(s => this.get(s.record.procedure)?.jurisdiction === jurisdiction)
      .map(s => {
        const wires: Wire[] = []
        const procedure = this.sample(read(wires, "join", s, "procedure"))
        read(wires, "join", procedure, "jurisdiction")
        const name = read(wires, "label", s, "name")
        return { uri: s.uri, name, wires, first: this.firstDate(s) }
      })
      .sort((a, b) => (a.first < b.first ? -1 : 1))
      .map(({ uri, name, wires }) => ({ uri, name, wires }))
  }

  /** The period's procedure, with the join read into `wires`. */
  procedureOf(period: string, wires: Wire[] = []) {
    return this.sample(read(wires, "join", this.sample(period), "procedure"))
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
 * procedure's own order. `via` are the reads that found the procedure. */
export const lanes = (
  procedure: Sample,
  kindOrder: string[],
  via: Wire[] = []
): Lane[] =>
  procedure.record.places
    .map((place: any, i: number) => ({ place, i }))
    .sort(
      (a: any, b: any) =>
        kindOrder.indexOf(a.place.kind) - kindOrder.indexOf(b.place.kind) ||
        a.i - b.i
    )
    .map(({ i }: { i: number }) => {
      const wires: Wire[] = [...via]
      const kindWires: Wire[] = []
      const place = reader(wires, procedure, "places", i)
      const lane = {
        id: place("join", "id"),
        name: place("label", "name"),
        kind: read(kindWires, "shape", procedure, "places", i, "kind"),
        explanation: place("detail", "explanation"),
        heldBy: place("detail", "heldBy"),
        wires,
        kindWires
      }
      wires.push(...kindWires)
      return lane
    })

/** Events in date order, keeping the record's order within a day. */
export const eventsInOrder = (measure: any): { event: any; i: number }[] =>
  measure.events
    .map((event: any, i: number) => ({ event, i }))
    .sort(
      (a: any, b: any) =>
        (a.event.date < b.event.date ? -1 : a.event.date > b.event.date) ||
        a.i - b.i
    )

/** A measure's identifiers as one label, read into `wires`. */
const measureLabel = (
  wires: Wire[],
  channel: Channel,
  measure: Sample
): string =>
  measure.record.identifiers
    .map((_: any, k: number) =>
      read(wires, channel, measure, "identifiers", k, "value")
    )
    .join(", ")

/** Every placement of the measure, in order. An event without places leaves
 * the measure where it was. */
export const thread = (index: SampleIndex, measure: Sample): Thread => {
  const wires: Wire[] = []
  read(wires, "join", measure, "sittingPeriod")
  return {
    uri: measure.uri,
    sample: measure,
    title: read(wires, "detail", measure, "title"),
    label: measureLabel(wires, "label", measure),
    wires,
    points: eventsInOrder(measure.record).flatMap(({ event, i }, order) =>
      (event.places ?? []).map((_: any, j: number) => {
        const w: Wire[] = []
        const ev = reader(w, measure, "events", i)
        return {
          date: ev("x", "date"),
          lane: ev("y", "places", j, "place"),
          holder: index.nameAt(
            w,
            "detail",
            measure,
            "events",
            i,
            "places",
            j,
            "holder"
          ),
          reading: ev("detail", "places", j, "reading"),
          body: index.nameAt(w, "detail", measure, "events", i, "body"),
          text: ev("detail", "text"),
          order,
          wires: w
        }
      })
    )
  }
}

/** The placement that put the measure where it was on a date: its last on or
 * before it, or its first when the date comes earlier. */
const pointAt = (t: Thread, date: string): ThreadPoint | undefined => {
  let at = t.points[0]
  for (const p of t.points) if (p.date <= date) at = p
  return at
}

/** A placement's place, as an inferred read for a mark that has no place of
 * its own. */
const borrowed = (wires: Wire[], p: ThreadPoint | undefined) => {
  for (const w of p?.wires ?? [])
    if (w.channel === "y") wires.push({ ...w, inferred: true })
  return p?.lane
}

export const deadlines = (period: Sample, procedure: Sample): Deadline[] =>
  (period.record.deadlines ?? [])
    .map((_: any, n: number) => {
      const wires: Wire[] = []
      const deadline = reader(wires, period, "deadlines", n)
      const date = deadline("x", "date")
      const own = deadline("label", "label")
      if (own !== undefined) return { date, label: own, wires }
      const clock = deadline("label", "clock")
      const k = (procedure.record.clocks ?? []).findIndex(
        (c: any) => c.id === clock
      )
      if (k < 0) return { date, label: clock, wires }
      read(wires, "join", procedure, "clocks", k, "id")
      const name = read(wires, "label", procedure, "clocks", k, "name")
      return { date, label: name ?? clock, wires }
    })
    .sort((a: Deadline, b: Deadline) => (a.date < b.date ? -1 : 1))

/** The sources listed at the path, each read into its own wires and into
 * `wires`. */
const sources = (wires: Wire[], sample: Sample, ...path: Path): Source[] =>
  (valueAt(sample.record, path) ?? []).map((_: any, s: number) => {
    const w: Wire[] = []
    const source = reader(w, sample, ...path, s)
    const uri = source("detail", "uri")
    const title = source("detail", "title")
    wires.push(...w)
    return { uri, title, wires: w }
  })

const joined = (detail: (string | undefined)[]) =>
  detail.filter(Boolean).join(" · ")

export function anatomy(index: SampleIndex, t: Thread): Anatomy {
  const { sample: m, uri } = t
  const measure = m.record

  const titleWires: Wire[] = []
  const formWires: Wire[] = []
  const form = read(formWires, "label", m, "form")

  const sponsors = (measure.sponsors ?? []).map((_: any, k: number) => {
    const wires: Wire[] = []
    const sponsor = reader(wires, m, "sponsors", k)
    const person = index.sample(sponsor("join", "person"))
    return {
      name: read(wires, "label", person, "name") ?? sponsor("label", "name"),
      role: sponsor("detail", "role"),
      roles: (person?.record.roles ?? []).map((_: any, r: number) =>
        [
          read(wires, "detail", person, "roles", r, "title"),
          index.nameAt(wires, "detail", person, "roles", r, "body")
        ]
          .filter(Boolean)
          .join(", ")
      ),
      wires
    }
  })

  const relations = (measure.relations ?? []).map((_: any, k: number) => {
    const wires: Wire[] = []
    const relation = reader(wires, m, "relations", k)
    const type = relation("label", "type")
    const other = index.sample(relation("join", "measure"))
    return {
      type,
      label: other
        ? measureLabel(wires, "label", other)
        : relation("label", "identifier") ?? "",
      wires
    }
  })

  const decisions: AnatomyItem[] = eventsInOrder(measure)
    .map((e, order) => ({ ...e, order }))
    .filter(({ event }) => event.decisions?.length)
    .flatMap(({ event, i, order }) =>
      event.decisions.map((_: any, k: number) => {
        const wires: Wire[] = []
        const ev = reader(wires, m, "events", i)
        const decision = reader(wires, m, "events", i, "decisions", k)
        // Where the measure was just before the event, or where the event put
        // it when it had no place yet: a decision names no place of its own.
        const lane = borrowed(
          wires,
          t.points.filter(p => p.order < order).pop() ??
            t.points.find(p => p.order >= order)
        )
        const yeas = decision("detail", "yeas")
        const nays = decision("detail", "nays")
        return {
          kind: "decision" as const,
          date: ev("x", "date"),
          lane,
          label: decision("label", "question") ?? ev("label", "text"),
          detail: joined([
            index.nameAt(wires, "detail", m, "events", i, "body"),
            yeas !== undefined || nays !== undefined
              ? `${yeas ?? "?"}–${nays ?? "?"}`
              : undefined,
            decision("detail", "method"),
            decision("detail", "threshold")
          ]),
          outcome: decision("color", "outcome"),
          sources: [],
          wires
        }
      })
    )

  const meetings: AnatomyItem[] = index.ofType("meeting").flatMap(meeting => {
    const n = (meeting.record.agenda ?? []).findIndex(
      (item: any) => item.measure === uri
    )
    if (n < 0) return []
    const wires: Wire[] = []
    const at = reader(wires, meeting)
    at("join", "agenda", n, "measure")
    const date = at("x", "dates", 0)
    return [
      {
        kind: "meeting" as const,
        date,
        lane: borrowed(wires, pointAt(t, date)),
        label:
          at("label", "name") ??
          index.nameAt(wires, "label", meeting, "body") ??
          "",
        detail: joined(
          ["kind", "status", "location"].map(key => at("detail", key))
        ),
        sources: sources(wires, meeting, "sources"),
        wires
      }
    ]
  })

  const submissions: AnatomyItem[] = index
    .ofType("submission")
    .filter(({ record }) => record.measure === uri)
    .map(submission => {
      const wires: Wire[] = []
      const at = reader(wires, submission)
      at("join", "measure")
      const date = at("x", "date")
      const form = at("detail", "form")
      return {
        kind: "submission" as const,
        date,
        lane: at("y", "place") ?? borrowed(wires, pointAt(t, date)),
        label:
          (submission.record.submitters ?? [])
            .map((_: any, s: number) => at("label", "submitters", s, "name"))
            .join(", ") || form,
        detail: joined([
          form,
          at("detail", "position"),
          index.nameAt(wires, "detail", submission, "receivedBy")
        ]),
        sources: sources(wires, submission, "sources"),
        wires
      }
    })

  const texts: AnatomyItem[] = index
    .ofType("text")
    .filter(({ record }) => record.measure === uri)
    .map(text => {
      const wires: Wire[] = []
      const at = reader(wires, text)
      at("join", "measure")
      const date = at("x", "date")
      const linkWires: Wire[] = []
      const link = read(linkWires, "detail", text, "uri")
      wires.push(...linkWires)
      return {
        kind: "text" as const,
        date,
        lane: date ? borrowed(wires, pointAt(t, date)) : undefined,
        label: [at("label", "identifier"), at("label", "title")]
          .filter(Boolean)
          .join(" "),
        detail: joined([
          at("detail", "kind"),
          index.nameAt(wires, "detail", text, "issuer")
        ]),
        sources: [
          ...(link ? [{ uri: link, wires: linkWires }] : []),
          ...sources(wires, text, "sources")
        ],
        wires
      }
    })

  const items = [...decisions, ...meetings, ...submissions, ...texts].sort(
    (a, b) => ((a.date ?? "9999") < (b.date ?? "9999") ? -1 : 1)
  )
  return {
    title: { text: read(titleWires, "label", m, "title"), wires: titleWires },
    form: form === undefined ? undefined : { text: form, wires: formWires },
    sources: sources([], m, "sources"),
    sponsors,
    relations,
    items
  }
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
