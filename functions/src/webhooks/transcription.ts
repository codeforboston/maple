import { logger } from "firebase-functions"
import { onRequest as onRequestV2 } from "firebase-functions/v2/https"
import { assemblyAI } from "../events/AssemblyAIHandler"
import { db, Timestamp } from "../firebase"
import { sha256 } from "js-sha256"
import { writeTranscriptSegments } from "../hearings/transcriptSegments"

export const transcriptionV2 = onRequestV2(
  { secrets: ["ASSEMBLY_API_KEY"] },
  async (req, res) => {
    if (req.headers["x-maple-webhook"]) {
      if (req.body.status === "completed") {
        // If we get a request with the right header and status, get the
        // transcription from the assembly API.

        const transcript = await assemblyAI().getTranscript(
          req.body.transcript_id
        )

        if (transcript && transcript.webhook_auth) {
          // If there is a transcript and the transcript has an auth property,
          // look for an event (aka Hearing) in the DB with a matching ID.
          const maybeEventsInDb = await db
            .collection("events")
            .where("transcriptionIds", "array-contains", transcript.id)
            .get()

          if (maybeEventsInDb.docs.length) {
            // If we have a match look for one that matches a hash of the token
            // we gave Assembly. There should only be one of these but firestore
            // gives us an array. If there is more than one member, something is
            // wrong
            const authenticatedEventIds = [] as string[]
            const hashedToken = sha256(String(req.headers["x-maple-webhook"]))

            for (const index in maybeEventsInDb.docs) {
              const doc = maybeEventsInDb.docs[index]

              const tokenDocInDb = await db
                .collection("events")
                .doc(doc.id)
                .collection("private")
                .doc(transcript.id)
                .get()

              const tokenDataInDb =
                tokenDocInDb.data()?.videoAssemblyWebhookToken

              if (hashedToken === tokenDataInDb) {
                authenticatedEventIds.push(doc.id)
              }
            }

            // Log edge cases
            if (maybeEventsInDb.docs.length === 0) {
              console.log("No matching event in db.")
            }
            if (authenticatedEventIds.length === 0) {
              console.log("No authenticated events in db.")
            }
            if (authenticatedEventIds.length > 1) {
              console.log("More than one matching event in db.")
            }

            if (authenticatedEventIds.length === 1) {
              // If there is one authenticated event, pull out the parts we want to
              // save and try to save them in the db.

              const paragraphs = await assemblyAI().fetchParagraphs(
                transcript.id
              )
              const { id, text, audio_url, utterances } = transcript
              try {
                const transcriptionInDb = db
                  .collection("transcriptions")
                  .doc(id)

                await transcriptionInDb.set({
                  id,
                  text,
                  createdAt: Timestamp.now(),
                  audio_url
                })

                // Put each `utterance` in a separate doc in an utterances
                // collection. Previously had done the same for `words` but
                // got worried about collection size and write times since
                // `words` can be tens of thousands of members.
                if (utterances) {
                  const writer = db.bulkWriter()
                  for (let utterance of utterances) {
                    const { speaker, confidence, start, end, text } = utterance

                    writer.set(
                      db
                        .collection("transcriptions")
                        .doc(transcript.id)
                        .collection("utterances")
                        .doc(),
                      { speaker, confidence, start, end, text }
                    )
                  }

                  await writer.close()
                }

                if (paragraphs) {
                  const writer = db.bulkWriter()
                  for (let paragraph of paragraphs) {
                    const { confidence, start, end, text } = paragraph

                    writer.set(
                      db
                        .collection("transcriptions")
                        .doc(transcript.id)
                        .collection("paragraphs")
                        .doc(),
                      { confidence, start, end, text }
                    )
                  }

                  await writer.close()

                  // For search by meaning; the vector-index trigger embeds
                  // them. A failure here must not skip the token cleanup
                  // below: the segment backfill can write them later.
                  await writeTranscriptSegments(db, transcript.id).catch(e =>
                    logger.error(
                      `Transcript segments for ${transcript.id} failed`,
                      e
                    )
                  )
                }

                // Delete the hashed webhook auth token from our db now that
                // we're done.
                for (const index in authenticatedEventIds) {
                  await db
                    .collection("events")
                    .doc(authenticatedEventIds[index])
                    .collection("private")
                    .doc(transcript.id)
                    .set({
                      videoAssemblyWebhookToken: null
                    })
                }
              } catch (error) {
                console.log(error)
              }
            }
          } else {
            res.status(404).send("Not Found")
          }
        }
      }
    }
    res.status(200).send()
  }
)
