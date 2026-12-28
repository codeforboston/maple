import hash from "object-hash"
import type { Firestore } from "firebase-admin/firestore"
import { Timestamp } from "../firebase"
import { embeddingFields, embeddingInput } from "../search/createVectorIndexer"
import { transcriptSegmentVectorConfig } from "../search/vectorConfigs"

// A hearing transcript, split into stretches of about a minute for search by
// meaning. AssemblyAI's paragraphs are often a sentence or two, too short to
// embed well, and a whole hearing is far too long. Each segment carries the
// hearing's details, so the MCP server's transcript search can narrow by
// hearing or court and link to the moment, without reading the hearing.
// The vector-index trigger (transcriptSegmentVectorConfig) embeds them.

export type Paragraph = { start: number; end: number; text: string }

export type Segment = {
  /** Order in the transcript, from 0. */
  index: number
  /** Milliseconds into the video, as AssemblyAI gives them. */
  start: number
  end: number
  text: string
}

/** About a minute of speech: long enough to carry a point, short enough to quote. */
const MAX_SEGMENT_MS = 60_000
/** Well under text-embedding-005's 2,048-token input. */
const MAX_SEGMENT_CHARS = 1500

/**
 * Consecutive paragraphs, joined until the next would take a segment past
 * maxMs or maxChars. A paragraph longer than maxChars is a segment of its own.
 */
export function segmentParagraphs(
  paragraphs: Paragraph[],
  { maxMs = MAX_SEGMENT_MS, maxChars = MAX_SEGMENT_CHARS } = {}
): Segment[] {
  const segments: Segment[] = []
  let current: Segment | null = null
  for (const p of paragraphs) {
    const text = (p.text ?? "").trim()
    if (!text) continue
    if (
      current &&
      p.end - current.start <= maxMs &&
      current.text.length + 1 + text.length <= maxChars
    ) {
      current.end = p.end
      current.text += ` ${text}`
      continue
    }
    current = { index: segments.length, start: p.start, end: p.end, text }
    segments.push(current)
  }
  return segments
}

/** The embedding for a segment's text and title, from Vertex AI or a stand-in. */
export type EmbedFn = (text: string, title: string) => Promise<number[]>

/** Bills kept on each segment; a budget hearing can list hundreds. */
const MAX_SEGMENT_BILLS = 50

/**
 * Write the segments of one transcript, from its paragraphs, with its
 * hearing's details. Segments whose text and details are unchanged are left
 * alone, so their embeddings stay; segments past the new end are deleted.
 * With `embed`, each written segment is embedded first, so the vector-index
 * trigger finds its hash current and skips it (the backfill does this, to pace
 * Vertex AI calls itself). Returns how many segments the transcript has, or
 * null when no hearing names the transcript.
 */
export async function writeTranscriptSegments(
  db: Firestore,
  transcriptionId: string,
  { embed }: { embed?: EmbedFn } = {}
): Promise<number | null> {
  const transcript = db.collection("transcriptions").doc(transcriptionId)
  const [hearings, paragraphs, existing] = await Promise.all([
    db
      .collection("events")
      .where("transcriptionIds", "array-contains", transcriptionId)
      .limit(1)
      .get(),
    transcript.collection("paragraphs").orderBy("start").get(),
    transcript.collection("transcriptSegments").get()
  ])
  // Hearings from before the list of videos keep their one transcript here.
  const hearing =
    hearings.docs[0] ??
    (
      await db
        .collection("events")
        .where("videoTranscriptionId", "==", transcriptionId)
        .limit(1)
        .get()
    ).docs[0]
  if (!hearing) return null

  const data = hearing.data()
  const content = data.content ?? {}
  const videos: { transcriptionId?: string | null }[] = data.videos ?? []
  const videoIndex = videos.findIndex(
    v => v.transcriptionId === transcriptionId
  )
  const details = {
    transcriptionId,
    hearingId: hearing.id,
    eventId: content.EventId ?? Number(hearing.id.replace(/^hearing-/, "")),
    court: content.HearingHost?.GeneralCourtNumber ?? null,
    committeeCode: content.HearingHost?.CommitteeCode ?? null,
    hearingTitle: content.Name ?? content.Description ?? null,
    startsAt: data.startsAt ?? null,
    billIds: [
      ...new Set(
        ((content.HearingAgendas ?? []) as any[]).flatMap(a =>
          ((a.DocumentsInAgenda ?? []) as any[])
            .map(d => d.BillNumber)
            .filter(Boolean)
        )
      )
    ].slice(0, MAX_SEGMENT_BILLS) as string[],
    /** Which of the hearing's videos, from 1, as the hearing page counts them. */
    video: videoIndex >= 0 ? videoIndex + 1 : 1
  }

  const segments = segmentParagraphs(
    paragraphs.docs.map(p => p.data() as Paragraph)
  )
  const current = new Map(existing.docs.map(d => [d.id, d]))
  const writer = db.bulkWriter()
  for (const segment of segments) {
    const doc = { ...details, ...segment }
    const sourceHash = hash({
      ...doc,
      startsAt: doc.startsAt?.toMillis?.() ?? null
    })
    const id = String(segment.index).padStart(5, "0")
    const before = current.get(id)
    current.delete(id)
    if (before?.get("sourceHash") === sourceHash) continue
    // Keep an embedding of the same text and title; else embed here, or leave
    // it to the trigger.
    const { vectorField } = transcriptSegmentVectorConfig
    const input = embeddingInput(transcriptSegmentVectorConfig, doc)!
    let vector = {}
    if (
      before?.get(`${vectorField}_hash`) === input.hash &&
      before.get(vectorField)
    )
      vector = {
        [vectorField]: before.get(vectorField),
        [`${vectorField}_hash`]: input.hash
      }
    else if (embed)
      vector = embeddingFields(
        transcriptSegmentVectorConfig,
        await embed(input.text, input.title),
        input.hash
      )
    writer.set(transcript.collection("transcriptSegments").doc(id), {
      ...doc,
      sourceHash,
      ...vector
    })
  }
  for (const stale of current.values()) writer.delete(stale.ref)
  await writer.close()
  await transcript.set(
    { segmentCount: segments.length, segmentsWrittenAt: Timestamp.now() },
    { merge: true }
  )
  return segments.length
}
