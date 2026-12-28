import { Timestamp } from "../firebase"
import { embeddingInput } from "../search/createVectorIndexer"
import { transcriptSegmentVectorConfig } from "../search/vectorConfigs"
import {
  segmentParagraphs,
  writeTranscriptSegments
} from "./transcriptSegments"

const p = (start: number, end: number, text: string) => ({ start, end, text })

describe("segmentParagraphs", () => {
  it("joins paragraphs into stretches of up to a minute", () => {
    expect(
      segmentParagraphs([
        p(0, 20_000, "Good morning."),
        p(20_000, 55_000, "First panel."),
        p(55_000, 70_000, "Thank you."),
        p(70_000, 80_000, " "),
        p(80_000, 90_000, "Next.")
      ])
    ).toEqual([
      { index: 0, start: 0, end: 55_000, text: "Good morning. First panel." },
      { index: 1, start: 55_000, end: 90_000, text: "Thank you. Next." }
    ])
  })

  it("starts a new segment before maxChars, and keeps a long paragraph whole", () => {
    const long = "x".repeat(30)
    expect(
      segmentParagraphs([p(0, 1, "abc"), p(1, 2, "def"), p(2, 3, long)], {
        maxChars: 7
      }).map(s => s.text)
    ).toEqual(["abc def", long])
  })
})

// --- writeTranscriptSegments, against a small in-memory Firestore ------------

const field = (data: any, path: string) =>
  path.split(".").reduce((o, k) => o?.[k], data)

function fakeDb(docs: Record<string, any>) {
  const store = new Map(Object.entries(docs))
  const snap = (path: string) => ({
    id: path.split("/").pop()!,
    ref: { path },
    exists: store.has(path),
    data: () => store.get(path),
    get: (f: string) => field(store.get(path), f)
  })
  const children = (path: string) =>
    [...store.keys()].filter(
      k => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/")
    )
  const coll = (path: string): any => {
    const query = (filters: [string, string, any][], order?: string): any => ({
      where: (f: string, op: string, v: any) =>
        query([...filters, [f, op, v]], order),
      orderBy: (f: string) => query(filters, f),
      limit: () => query(filters, order),
      get: async () => ({
        docs: children(path)
          .map(snap)
          .filter(d =>
            filters.every(([f, op, v]) =>
              op === "array-contains"
                ? (d.get(f) ?? []).includes(v)
                : d.get(f) === v
            )
          )
          .sort((a, b) => (order ? a.get(order) - b.get(order) : 0))
      })
    })
    return {
      ...query([]),
      doc: (id: string) => doc(`${path}/${id}`)
    }
  }
  const doc = (path: string): any => ({
    path,
    collection: (c: string) => coll(`${path}/${c}`),
    set: async (data: any, opts?: { merge?: boolean }) =>
      store.set(path, opts?.merge ? { ...store.get(path), ...data } : data)
  })
  const writes: string[] = []
  const db: any = {
    collection: coll,
    bulkWriter: () => ({
      set: (ref: any, data: any) => {
        writes.push(`set ${ref.path}`)
        store.set(ref.path, data)
      },
      delete: (ref: any) => {
        writes.push(`delete ${ref.path}`)
        store.delete(ref.path)
      },
      close: async () => {}
    })
  }
  return { db, store, writes }
}

const startsAt = Timestamp.fromDate(new Date("2026-03-10T14:00:00Z"))
const hearing = {
  type: "hearing",
  startsAt,
  content: {
    EventId: 5001,
    Name: "Joint Committee on Housing",
    HearingHost: { CommitteeCode: "J24", GeneralCourtNumber: 401 },
    HearingAgendas: [
      { DocumentsInAgenda: [{ BillNumber: "H100" }, { BillNumber: "H200" }] }
    ]
  },
  videos: [
    { url: "https://video/1", transcriptionId: "tr0" },
    { url: "https://video/2", transcriptionId: "tr1" }
  ],
  transcriptionIds: ["tr0", "tr1"]
}
const paragraphs = {
  "transcriptions/tr1": { id: "tr1" },
  "transcriptions/tr1/paragraphs/a": p(0, 30_000, "Good morning."),
  "transcriptions/tr1/paragraphs/b": p(30_000, 50_000, "Rents keep rising."),
  "transcriptions/tr1/paragraphs/c": p(70_000, 90_000, "Thank you.")
}

describe("writeTranscriptSegments", () => {
  it("writes each segment with its hearing's details, and marks the transcript", async () => {
    const { db, store } = fakeDb({
      "events/hearing-5001": hearing,
      ...paragraphs
    })
    expect(await writeTranscriptSegments(db, "tr1")).toBe(2)
    expect(store.get("transcriptions/tr1/transcriptSegments/00000")).toEqual({
      transcriptionId: "tr1",
      hearingId: "hearing-5001",
      eventId: 5001,
      court: 401,
      committeeCode: "J24",
      hearingTitle: "Joint Committee on Housing",
      startsAt,
      billIds: ["H100", "H200"],
      video: 2,
      index: 0,
      start: 0,
      end: 50_000,
      text: "Good morning. Rents keep rising.",
      sourceHash: expect.any(String)
    })
    expect(store.get("transcriptions/tr1")).toMatchObject({
      segmentCount: 2,
      segmentsWrittenAt: expect.any(Timestamp)
    })
  })

  it("leaves unchanged segments alone, deletes stale ones, and keeps an embedding of the same text", async () => {
    const { db, store, writes } = fakeDb({
      "events/hearing-5001": hearing,
      ...paragraphs
    })
    await writeTranscriptSegments(db, "tr1")
    store.set("transcriptions/tr1/transcriptSegments/00009", { text: "old" })
    // As the vector-index trigger would.
    const first = store.get("transcriptions/tr1/transcriptSegments/00001")
    const input = embeddingInput(transcriptSegmentVectorConfig, first)!
    store.set("transcriptions/tr1/transcriptSegments/00001", {
      ...first,
      vector_embedding: [0.5],
      vector_embedding_hash: input.hash
    })
    // The hearing's bills change: segment details change, text doesn't.
    store.set("events/hearing-5001", {
      ...hearing,
      content: { ...hearing.content, HearingAgendas: [] }
    })
    writes.length = 0
    await writeTranscriptSegments(db, "tr1")
    expect(writes).toEqual([
      "set transcriptions/tr1/transcriptSegments/00000",
      "set transcriptions/tr1/transcriptSegments/00001",
      "delete transcriptions/tr1/transcriptSegments/00009"
    ])
    expect(
      store.get("transcriptions/tr1/transcriptSegments/00001")
    ).toMatchObject({ billIds: [], vector_embedding: [0.5] })

    writes.length = 0
    await writeTranscriptSegments(db, "tr1")
    expect(writes).toEqual([])
  })

  it("embeds as it writes when given an embed function, so the trigger skips the segment", async () => {
    const { db, store } = fakeDb({
      "events/hearing-5001": hearing,
      ...paragraphs
    })
    const embed = jest.fn(async () => [0.1, 0.2])
    await writeTranscriptSegments(db, "tr1", { embed })
    expect(embed).toHaveBeenCalledWith(
      "Good morning. Rents keep rising.",
      "Joint Committee on Housing"
    )
    const segment = store.get("transcriptions/tr1/transcriptSegments/00000")
    expect(segment.vector_embedding_hash).toBe(
      embeddingInput(transcriptSegmentVectorConfig, segment)!.hash
    )
    expect(segment.vector_embedding).toBeDefined()
  })

  it("finds an older hearing by its one transcript, and returns null with no hearing", async () => {
    const { db, store } = fakeDb({
      "events/hearing-4000": {
        type: "hearing",
        content: { EventId: 4000 },
        videoURL: "https://video/old",
        videoTranscriptionId: "tr1"
      },
      ...paragraphs
    })
    expect(await writeTranscriptSegments(db, "tr1")).toBe(2)
    expect(
      store.get("transcriptions/tr1/transcriptSegments/00000")
    ).toMatchObject({
      hearingId: "hearing-4000",
      eventId: 4000,
      video: 1,
      court: null
    })
    expect(await writeTranscriptSegments(db, "nobody")).toBeNull()
  })
})
