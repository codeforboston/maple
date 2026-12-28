import { z } from "zod"
import { Script } from "./types"
import { parseArgs } from "./args"
import { getEmbeddingWithRetry } from "./backfill-embeddings-parallel"
import { writeTranscriptSegments } from "functions/src/hearings/transcriptSegments"

const Args = z.object({
  /** Transcripts to write in this run, so a run's Vertex AI calls stay bounded. */
  limit: z.coerce.number().int().positive().default(25),
  /** List what would be written, without writing or embedding. */
  dryRun: z.boolean().default(false),
  /** Rewrite transcripts that already have segments (unchanged ones are skipped). */
  refresh: z.boolean().default(false),
  /** Only this transcript. */
  transcriptionId: z.string().optional()
})

const PAGE_SIZE = 300

/**
 * Write the search segments of transcripts that have none yet, embedding each
 * one as it goes, so the vector-index trigger finds them current. New
 * transcripts get theirs from the transcription webhook.
 *
 * Usage:
 *   yarn firebase-admin run-script backfillTranscriptSegments --env dev --dryRun
 *   yarn firebase-admin run-script backfillTranscriptSegments --env dev --limit 25
 */
export const script: Script = async ({ db, args }) => {
  const { limit, dryRun, refresh, transcriptionId } = parseArgs(Args, args)
  const project = process.env.GCLOUD_PROJECT!

  const ids: string[] = []
  if (transcriptionId) ids.push(transcriptionId)
  else {
    let last: FirebaseFirestore.QueryDocumentSnapshot | undefined
    let scanned = 0
    while (ids.length < limit) {
      let query = db
        .collection("transcriptions")
        .select("segmentCount")
        .orderBy("__name__")
        .limit(PAGE_SIZE)
      if (last) query = query.startAfter(last)
      const page = await query.get()
      if (page.empty) break
      for (const doc of page.docs) {
        scanned++
        if ((refresh || doc.get("segmentCount") == null) && ids.length < limit)
          ids.push(doc.id)
      }
      last = page.docs[page.docs.length - 1]
    }
    console.log(`Scanned ${scanned} transcripts; ${ids.length} to write`)
  }

  let segments = 0,
    noHearing = 0,
    failed = 0
  for (const id of ids) {
    if (dryRun) {
      const paragraphs = await db
        .collection(`transcriptions/${id}/paragraphs`)
        .select()
        .get()
      console.log(`  ${id}: ${paragraphs.size} paragraphs`)
      continue
    }
    try {
      const count = await writeTranscriptSegments(db, id, {
        embed: (text, title) => getEmbeddingWithRetry(project, text, title)
      })
      if (count === null) {
        noHearing++
        console.log(`  ${id}: no hearing names this transcript`)
      } else {
        segments += count
        console.log(`  ${id}: ${count} segments`)
      }
    } catch (e: any) {
      failed++
      console.error(`  ${id} failed: ${e?.message ?? e}`)
    }
  }
  if (!dryRun)
    console.log(
      `Wrote ${segments} segments; ${noHearing} without a hearing, ${failed} failed`
    )
}
