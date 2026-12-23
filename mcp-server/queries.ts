// Firestore queries behind the MCP tools. registerTools (tools.ts) wraps them, and the Ask MAPLE
// agent (chat-agent/) calls them in-process.
import * as admin from "firebase-admin"
import { PredictionServiceClient, helpers } from "@google-cloud/aiplatform"
import { z } from "zod"

// Lazily initialize db so we don't call admin.firestore() before initializeApp() runs in index.ts
export const getDb = () => admin.firestore()

// The bill scraper updates each bill about once a day, and the current court
// changes every two years, so they're cached for 12 hours.
const CACHE_TTL_MS = 12 * 60 * 60 * 1000
const cache = new Map<string, { value: Promise<any>; at: number }>()

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value
  const value = load()
  cache.set(key, { value, at: Date.now() })
  // Don't keep a failure: the next call tries again.
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key)
  })
  return value
}

/**
 * The current General Court session: CURRENT_COURT if set, else the newest
 * court with bills in Firestore. MAPLE's bill scraper only fetches the current
 * court (currentGeneralCourt in functions/src/shared/constants.ts), so a new
 * session is picked up once its first bills are scraped, without a redeploy.
 */
export function currentCourt(): Promise<number> {
  if (process.env.CURRENT_COURT)
    return Promise.resolve(parseInt(process.env.CURRENT_COURT, 10))
  return cached("currentCourt", async () => {
    const courts = (await getDb().collection("generalCourts").listDocuments())
      .map(ref => Number(ref.id))
      .filter(Number.isInteger)
      .sort((a, b) => b - a)
    for (const court of courts) {
      const bills = await getDb()
        .collection(`generalCourts/${court}/bills`)
        .select()
        .limit(1)
        .get()
      if (!bills.empty) return court
    }
    throw new Error("No General Court with bills found")
  })
}

/**
 * The distinct values of one bill field in a session, sorted. Reads every bill
 * (a session has about 9,000), but only that field.
 */
export function distinctBillValues(
  court: number,
  field: string
): Promise<string[]> {
  return cached(`${field}:${court}`, async () => {
    const snapshot = await getDb()
      .collection(`generalCourts/${court}/bills`)
      .select(field)
      .get()
    const values = new Set<string>()
    snapshot.docs.forEach(doc => {
      const value = doc.get(field)
      if (value) values.add(value)
    })
    return [...values].sort()
  })
}

// Vertex AI Configuration
const project = process.env.FIREBASE_PROJECT_ID
const location = "us-central1"
const publisher = "google"
const model = "text-embedding-005"
const endpoint = `projects/${project}/locations/${location}/publishers/${publisher}/models/${model}`

let client: PredictionServiceClient | null = null

function getClient() {
  if (!client) {
    try {
      client = new PredictionServiceClient({
        apiEndpoint: `${location}-aiplatform.googleapis.com`
      })
    } catch (err) {
      console.error("Failed to initialize PredictionServiceClient:", err)
      throw err
    }
  }
  return client
}

export async function getEmbedding(
  text: string,
  isQuery: boolean,
  title?: string
): Promise<number[]> {
  const formattedText = isQuery
    ? `task: search result | query: ${text}`
    : `title: ${title || "none"} | text: ${text}`

  const instance = helpers.toValue({ content: formattedText })!
  const parameters = helpers.toValue({ outputDimensionality: 768 })!
  const responseArray = (await getClient().predict({
    endpoint,
    instances: [instance],
    parameters
  })) as any
  const response = responseArray[0]

  if (!response.predictions || response.predictions.length === 0) {
    throw new Error("No predictions returned from Vertex AI")
  }

  const prediction = helpers.fromValue(response.predictions[0] as any) as any
  const embedding =
    prediction.embeddings?.values || prediction.embedding?.values

  if (!embedding) {
    throw new Error(
      `Unexpected prediction format: ${JSON.stringify(prediction)}`
    )
  }

  return embedding
}

/**
 * Shape a raw Firestore bill document into a compact, model-friendly object.
 *
 * Strips: DocumentText, Cosponsors[], CommitteeRecommendations[], RollCalls[],
 *         Attachments[], BillHistory URL, full history[], vector_embedding.
 * Keeps:  id, court, billNumber, legislationType, title, primarySponsor,
 *         summary, pinslip, topics, currentCommittee, engagement counts,
 *         latestAction, similar[], relevanceScore.
 */
export function shapeBill(doc: any, includeFullText: boolean): object {
  const data = doc.data()
  const content = data.content ?? {}
  const history: any[] = data.history ?? []

  const shaped: Record<string, any> = {
    relevanceScore:
      typeof doc.get === "function" && doc.get("distance") != null
        ? Math.round((1 - doc.get("distance")) * 1000) / 1000
        : null,
    id: doc.id,
    path: doc.ref.path,
    court: data.court ?? null,
    billNumber: content.BillNumber ?? null,
    legislationType: content.LegislationTypeName ?? null,
    title: content.Title ?? null,
    primarySponsor: content.PrimarySponsor?.Name ?? null,
    summary: data.summary ?? null,
    pinslip: content.Pinslip ?? null,
    topics: data.topics ?? [],
    currentCommittee: data.currentCommittee
      ? { id: data.currentCommittee.id, name: data.currentCommittee.name }
      : null,
    cosponsorCount: data.cosponsorCount ?? 0,
    endorseCount: data.endorseCount ?? 0,
    opposeCount: data.opposeCount ?? 0,
    neutralCount: data.neutralCount ?? 0,
    testimonyCount: data.testimonyCount ?? 0,
    latestAction: history.length > 0 ? history[history.length - 1] : null,
    similar: data.similar ?? [],
    nextHearingAt: data.nextHearingAt ?? null
  }

  if (includeFullText) {
    shaped.documentText = content.DocumentText ?? null
  }

  return shaped
}

/**
 * Shape a raw Firestore publishedTestimony document into a compact object.
 *
 * Strips: vector_embedding, public flag (internal attribution marker).
 * Anonymizes: author fields are masked for users with private profiles
 *   (public === false) — the testimony content remains, matching the public
 *   legislative record, but the author's identity is hidden per their preference.
 * Keeps: id, path, relevanceScore, author info (if public), billId/billTitle,
 *        ballotQuestionId, court, position, publishedAt, content (or truncated).
 */
export function shapeTestimony(doc: any, includeFullText: boolean): object {
  const data = doc.data()
  const isPublicAuthor = data.public !== false

  const shaped: Record<string, any> = {
    relevanceScore:
      typeof doc.get === "function" && doc.get("distance") != null
        ? Math.round((1 - doc.get("distance")) * 1000) / 1000
        : null,
    id: doc.id,
    path: doc.ref.path,
    authorDisplayName: isPublicAuthor
      ? data.authorDisplayName ?? null
      : "Anonymous",
    authorRole: isPublicAuthor ? data.authorRole ?? null : null,
    billId: data.billId ?? null,
    billTitle: data.billTitle ?? null,
    ballotQuestionId: data.ballotQuestionId ?? null,
    court: data.court ?? null,
    position: data.position ?? null,
    publishedAt: data.publishedAt ?? null
  }

  if (includeFullText) {
    shaped.content = data.content ?? null
  } else {
    shaped.contentPreview = data.content
      ? data.content.slice(0, 300) + (data.content.length > 300 ? "…" : "")
      : null
  }

  return shaped
}

/**
 * Shape a raw Firestore ballot question document into a compact object.
 * Strips vector_embedding and any large nested arrays.
 */
export function shapeBallotQuestion(
  doc: any,
  includeFullText: boolean
): object {
  const data = doc.data()

  const shaped: Record<string, any> = {
    relevanceScore:
      typeof doc.get === "function" && doc.get("distance") != null
        ? Math.round((1 - doc.get("distance")) * 1000) / 1000
        : null,
    id: doc.id,
    path: doc.ref.path,
    type: "ballot_question",
    title: data.title ?? null,
    summary: data.summary ?? null,
    topics: data.topics ?? [],
    endorseCount: data.endorseCount ?? 0,
    opposeCount: data.opposeCount ?? 0,
    neutralCount: data.neutralCount ?? 0,
    testimonyCount: data.testimonyCount ?? 0
  }

  if (includeFullText) {
    shaped.fullText = data.fullText ?? data.text ?? null
  }

  return shaped
}

// ---------------------------------------------------------------------------
// Schema definitions
// ---------------------------------------------------------------------------

export const SearchSchema = {
  query: z.string().describe("The search query"),
  limit: z
    .number()
    .optional()
    .default(5)
    .describe(
      "Maximum number of results to return. Note: Firestore vector search does not support cursors or offsets — for exhaustive topic enumeration, use list_topics and the topic filter instead of paging."
    ),
  legislationType: z
    .enum(["Bill", "Order", "Resolution"])
    .optional()
    .describe(
      "Filter by legislation type. Use 'Bill' to exclude committee study orders and procedural items."
    ),
  topic: z
    .string()
    .optional()
    .describe(
      "Filter by AI-assigned topic tag (e.g. 'Water quality', 'Mental health'). These are fine-grained subject labels assigned by an LLM to each bill. Use list_topics to see all valid values."
    ),
  committee: z
    .string()
    .optional()
    .describe(
      "Filter by current committee name (e.g. 'Joint Committee on Environment, Natural Resources and Agriculture'). Use list_committees to see all valid values."
    ),
  primarySponsor: z
    .string()
    .optional()
    .describe(
      "Filter by primary sponsor name (e.g. 'Cynthia Creem'). Use list_sponsors to see valid values."
    ),
  court: z
    .number()
    .optional()
    .describe(
      "Legislature session (General Court) number. Defaults to the current session. Pass an older number (e.g. 193) to search a prior session."
    ),
  includeFullText: z
    .boolean()
    .optional()
    .default(false)
    .describe(
      "Include full DocumentText in results. Omit unless you need the bill's complete statutory language — it greatly increases response size."
    )
}

export const TestimonySearchSchema = {
  query: z.string().describe("The search query"),
  policyType: z
    .enum(["bill", "ballot"])
    .optional()
    .describe("Filter by policy type"),
  policyId: z.string().optional().describe("Filter by specific policy ID"),
  authorDisplayName: z
    .string()
    .optional()
    .describe(
      "Filter by author display name. Only returns testimony from users with public profiles — private-profile users cannot be searched by name."
    ),
  limit: z
    .number()
    .optional()
    .default(5)
    .describe("Maximum number of results to return"),
  court: z
    .number()
    .optional()
    .describe(
      "Legislature session (General Court) number. Defaults to the current session. Pass an older number (e.g. 193) to search a prior session."
    ),
  includeFullText: z
    .boolean()
    .optional()
    .default(false)
    .describe(
      "Include full testimony text in results. Omit to receive a 300-character preview instead."
    )
}

export const ListSchema = {
  court: z
    .number()
    .optional()
    .describe(
      "Legislature session (General Court) number. Defaults to the current session."
    )
}

// ---------------------------------------------------------------------------
// Post-filter helper
// ---------------------------------------------------------------------------

/**
 * When metadata filters are active, fetch a larger candidate set from vector
 * search and apply the filters in-process before slicing to `limit`.
 */
export function applyBillPostFilters(
  docs: any[],
  {
    legislationType,
    topic,
    committee,
    primarySponsor
  }: {
    legislationType?: string
    topic?: string
    committee?: string
    primarySponsor?: string
  }
): any[] {
  return docs.filter(doc => {
    const data = doc.data()
    const content = data.content ?? {}
    if (
      legislationType &&
      (content.LegislationTypeName ?? "") !== legislationType
    )
      return false
    if (
      topic &&
      !((data.topics ?? []) as any[]).some((t: any) => t.topic === topic)
    )
      return false
    if (committee && (data.currentCommittee?.name ?? "") !== committee)
      return false
    if (
      primarySponsor &&
      (content.PrimarySponsor?.Name ?? "") !== primarySponsor
    )
      return false
    return true
  })
}
// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
// Each parses its arguments with the tool's schema, so callers outside the MCP
// SDK get the same defaults (limit, includeFullText); court defaults to currentCourt().

export async function searchBills(args: unknown) {
  let {
    query,
    limit,
    court,
    legislationType,
    topic,
    committee,
    primarySponsor,
    includeFullText
  } = z.object(SearchSchema).parse(args)
  court ??= await currentCourt()
  const embedding = await getEmbedding(query, true)
  const hasPostFilters = !!(
    legislationType ||
    topic ||
    committee ||
    primarySponsor
  )
  const fetchLimit = hasPostFilters ? Math.min(limit * 4, 100) : limit

  // Scope to a specific court by querying the collection path directly —
  // bills live at generalCourts/{court}/bills/{id}, so this is a true
  // pre-filter with no composite index required.
  const billsRef = getDb().collection(`generalCourts/${court}/bills`)

  const [named, results] = await Promise.all([
    Promise.all(
      billIdsIn(query)
        .slice(0, limit)
        .map(id => billsRef.doc(id).get())
    ),
    (billsRef as any)
      .findNearest({
        vectorField: "vector_embedding",
        queryVector: embedding,
        distanceMeasure: "COSINE",
        distanceResultField: "distance",
        limit: fetchLimit
      })
      .get()
  ])
  // Bills named by number come first, without a relevance score.
  const found = named.filter(doc => doc.exists)
  const ids = new Set(found.map(doc => doc.id))

  return applyBillPostFilters(
    [...found, ...results.docs.filter((doc: any) => !ids.has(doc.id))],
    { legislationType, topic, committee, primarySponsor }
  )
    .slice(0, limit)
    .map((doc: any) => shapeBill(doc, includeFullText))
}

/**
 * Bill numbers a search names ("H.4746", "S 2619", "House Bill 4746"). A search by meaning
 * alone can miss them: on maple-dev, "What does H.4746 do?" didn't find H.4746.
 */
export function billIdsIn(text: string): string[] {
  const ids = new Set<string>()
  const pattern =
    /\b(?:(house|senate)\s+bill\s+(?:no\.?\s*)?|(HD|SD|H|S)\.?\s?)(\d{1,5})\b/gi
  for (const [, chamber, prefix, number] of text.matchAll(pattern)) {
    const letter = chamber
      ? chamber[0].toUpperCase()
      : (prefix as string).toUpperCase()
    ids.add(`${letter}${Number(number)}`)
  }
  return [...ids]
}

export async function searchTestimony(args: unknown) {
  let {
    query,
    court,
    policyType,
    policyId,
    authorDisplayName,
    limit,
    includeFullText
  } = z.object(TestimonySearchSchema).parse(args)
  court ??= await currentCourt()
  const embedding = await getEmbedding(query, true)
  let testimonyRef: any = getDb().collectionGroup("publishedTestimony")
  let courtPostFilter = false

  if (policyType === "bill" && policyId) {
    // Uses existing billId + vector composite index; add court as post-filter
    testimonyRef = testimonyRef.where("billId", "==", policyId)
    courtPostFilter = true
  } else if (policyType === "ballot" && policyId) {
    // Uses existing ballotQuestionId + vector composite index; add court as post-filter
    testimonyRef = testimonyRef.where("ballotQuestionId", "==", policyId)
    courtPostFilter = true
  } else if (authorDisplayName) {
    // Author filter is gated on public === true to respect privacy preferences;
    // court added as post-filter to avoid a 3-field composite index
    testimonyRef = testimonyRef
      .where("authorDisplayName", "==", authorDisplayName)
      .where("public", "==", true)
    courtPostFilter = true
  } else {
    // General search: pre-filter by court using the court + vector composite index
    testimonyRef = testimonyRef.where("court", "==", court)
  }

  const fetchLimit = courtPostFilter ? Math.min(limit * 3, 100) : limit

  const results = await testimonyRef
    .findNearest({
      vectorField: "vector_embedding",
      queryVector: embedding,
      distanceMeasure: "COSINE",
      distanceResultField: "distance",
      limit: fetchLimit
    })
    .get()

  let docs: any[] = results.docs
  if (courtPostFilter) {
    docs = docs.filter((doc: any) => doc.data().court === court).slice(0, limit)
  }

  return docs.map((doc: any) => shapeTestimony(doc, includeFullText))
}

export async function listSponsors(args: unknown) {
  const { court } = z.object(ListSchema).parse(args)
  return distinctBillValues(
    court ?? (await currentCourt()),
    "content.PrimarySponsor.Name"
  )
}

// ---------------------------------------------------------------------------
// One bill's records: direct reads, no vector search. Used by the Ask MAPLE
// agent's research brief (chat-agent/src/brief.ts); they return everything
// MAPLE holds for the bill, so counts are exact rather than top-k.
// ---------------------------------------------------------------------------

export const BillRefSchema = {
  billId: z
    .string()
    .regex(/^[A-Z]{1,2}\d{1,5}$/)
    .describe("Bill id as MAPLE stores it, e.g. H1234 or S567"),
  court: z
    .number()
    .int()
    .optional()
    .describe(
      "Legislature session (General Court) number. Defaults to the current session."
    )
}

const iso = (t: any): string | null => t?.toDate?.().toISOString() ?? null

/** The bill's official page on malegislature.gov. */
export const legislatureBillUrl = (court: number, billId: string) =>
  `https://malegislature.gov/Bills/${court}/${billId}`

/**
 * One bill with what a brief needs: text, sponsors, history and the ids of its
 * hearings and similar bills. Null when MAPLE has no such bill.
 */
export async function getBillRecord(args: unknown) {
  let { billId, court } = z.object(BillRefSchema).parse(args)
  court ??= await currentCourt()
  const doc = await getDb().doc(`generalCourts/${court}/bills/${billId}`).get()
  if (!doc.exists) return null
  const data = doc.data() ?? {}
  const content = data.content ?? {}
  return {
    id: doc.id,
    court,
    // malegislature.gov ends some titles with "\r\n" (H.4746).
    title: content.Title?.trim() || null,
    legislationType: content.LegislationTypeName ?? null,
    primarySponsor: content.PrimarySponsor?.Name ?? null,
    cosponsors: ((content.Cosponsors ?? []) as any[])
      .map(c => c?.Name)
      .filter((n): n is string => typeof n === "string" && n.length > 0),
    pinslip: content.Pinslip ?? null,
    /** MAPLE's AI summary, if one was generated. */
    summary: data.summary ?? null,
    topics: ((data.topics ?? []) as any[]).map(t => t.topic).filter(Boolean),
    currentCommittee: data.currentCommittee
      ? { id: data.currentCommittee.id, name: data.currentCommittee.name }
      : null,
    history: ((data.history ?? []) as any[]).map(h => ({
      date: h.Date ?? null,
      branch: h.Branch ?? null,
      action: h.Action ?? ""
    })),
    documentText: (content.DocumentText as string | undefined) ?? null,
    city: data.city ?? null,
    similar: (data.similar ?? []) as string[],
    hearingIds: (data.hearingIds ?? []) as string[],
    /** When the scraper last read the bill from malegislature.gov. */
    fetchedAt: iso(data.fetchedAt),
    url: legislatureBillUrl(court, doc.id)
  }
}

export type BillRecord = NonNullable<Awaited<ReturnType<typeof getBillRecord>>>

const MAX_TESTIMONY = 500

/**
 * All published testimony on a bill, newest first, with full text. Private
 * authors are masked as in shapeTestimony. Conference inputs (testimony to a
 * conference committee) are counted but not listed: they answer a different
 * question than testimony to the committee hearing the bill.
 */
export async function listTestimonyForBill(args: unknown) {
  let { billId, court } = z.object(BillRefSchema).parse(args)
  court ??= await currentCourt()
  const snapshot = await getDb()
    .collectionGroup("publishedTestimony")
    .where("billId", "==", billId)
    .where("court", "==", court)
    .orderBy("publishedAt", "desc")
    .limit(MAX_TESTIMONY + 1)
    .get()
  const docs = snapshot.docs.slice(0, MAX_TESTIMONY)
  const conferenceInputs = docs.filter(d => d.get("conferenceId")).length
  const testimony = docs
    .filter(d => !d.get("conferenceId"))
    .map(d => {
      const t = shapeTestimony(d, true) as Record<string, any>
      return {
        id: t.id as string,
        position: (t.position === "endorse" ? "support" : t.position) as
          | "support"
          | "oppose"
          | "neutral",
        authorDisplayName: t.authorDisplayName as string | null,
        authorRole: t.authorRole as string | null,
        publishedAt: iso(t.publishedAt),
        content: (t.content as string | null) ?? ""
      }
    })
  return {
    testimony,
    conferenceInputs,
    /** More than MAX_TESTIMONY were published; only the newest are listed. */
    truncated: snapshot.docs.length > MAX_TESTIMONY
  }
}

export type BillTestimony = Awaited<ReturnType<typeof listTestimonyForBill>>

/** A bill's hearings, from the hearing ids the scraper stores on the bill. */
export async function getBillHearings(args: unknown) {
  const bill = await getBillRecord(args)
  if (!bill) return []
  const docs = await Promise.all(
    bill.hearingIds
      .slice(0, 10)
      .map(id => getDb().collection("events").doc(id).get())
  )
  return docs
    .filter(d => d.exists)
    .map(d => {
      const h = hearingSummary(d)
      const agenda = agendasOf(d.data()).find(a =>
        ((a.DocumentsInAgenda ?? []) as any[]).some(
          doc => doc.BillNumber === bill.id
        )
      )
      return {
        id: h.id,
        startsAt: h.startsAt,
        title: h.title,
        committeeCode: h.committeeCode,
        status: h.status,
        agendaTopic: agenda?.Topic ?? null,
        videoUrl: h.videos[0]?.url ?? null,
        hasTranscript: h.hasTranscript,
        mapleUrl: h.mapleUrl,
        url: h.url
      }
    })
    .sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? ""))
}

// --- Hearings and transcripts -------------------------------------------------
// Hearings are events/hearing-{EventId}, written by the hearing scraper. A
// transcript is transcriptions/{id}, with its paragraphs and its utterances
// (speaker-labelled turns) in subcollections, written once AssemblyAI finishes
// (functions/src/webhooks/transcription.ts).

const agendasOf = (data: any): any[] => data?.content?.HearingAgendas ?? []

/**
 * A hearing's videos, as the hearing page lists them: newer hearings keep a
 * list, older ones one video on videoURL. transcriptionId is set when the
 * transcript is requested, before AssemblyAI finishes it.
 */
function hearingVideos(
  data: any
): { title: string | null; url: string; transcriptionId: string | null }[] {
  if (data?.videos?.length)
    return (data.videos as any[]).map(v => ({
      title: v.title ?? null,
      url: v.url,
      transcriptionId: v.transcriptionId ?? null
    }))
  return data?.videoURL
    ? [
        {
          title: null,
          url: data.videoURL,
          transcriptionId: data.videoTranscriptionId ?? null
        }
      ]
    : []
}

/** The hearing page, optionally at a video (1-based, as the page counts) and a second in it. */
export const hearingPageUrl = (
  eventId: string | number,
  video?: number,
  seconds?: number
) =>
  `/hearing/${eventId}` +
  (video ? `?v=${video}` : "") +
  (video && seconds !== undefined ? `&t=${Math.floor(seconds)}` : "")

/** A hearing as the hearing tools list it. */
export function hearingSummary(doc: any) {
  const data = doc.data() ?? {}
  const content = data.content ?? {}
  const eventId = content.EventId ?? String(doc.id).replace(/^hearing-/, "")
  const startsAt = iso(data.startsAt)
  const videos = hearingVideos(data)
  const billIds = [
    ...new Set(
      agendasOf(data).flatMap(a =>
        ((a.DocumentsInAgenda ?? []) as any[])
          .map(d => d.BillNumber as string | undefined)
          .filter((id): id is string => !!id)
      )
    )
  ]
  return {
    id: doc.id as string,
    startsAt,
    upcoming: !!startsAt && startsAt > new Date().toISOString(),
    title: (content.Name ?? content.Description ?? null) as string | null,
    committeeCode: (content.HearingHost?.CommitteeCode ?? null) as
      | string
      | null,
    court: (content.HearingHost?.GeneralCourtNumber ?? null) as number | null,
    status: (content.Status ?? null) as string | null,
    location: {
      name: (content.Location?.LocationName ?? null) as string | null,
      city: (content.Location?.City ?? null) as string | null
    },
    billCount: billIds.length,
    billIds: billIds.slice(0, 20),
    videos,
    hasVideo: videos.length > 0,
    /** A transcript was requested; get_hearing says whether it is finished. */
    hasTranscript: !!(
      data.videoTranscriptionId ||
      data.transcriptionIds?.length ||
      videos.some(v => v.transcriptionId)
    ),
    mapleUrl: hearingPageUrl(eventId),
    url: `https://malegislature.gov/Events/Hearings/Detail/${eventId}`
  }
}

export type HearingSummary = ReturnType<typeof hearingSummary>

export const HearingRefSchema = {
  hearingId: z
    .string()
    .trim()
    .regex(/^(?:\/?hearing[-/])?\d{1,7}$/i)
    .describe(
      "A hearing's id as the hearing tools return it (hearing-5128), or its number (5128)"
    )
}

const hearingDocId = (raw: string) => `hearing-${raw.match(/\d+$/)![0]}`

// A plain date, as the chat sends it.
const dayArg = (what: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(`${what}, as YYYY-MM-DD (Massachusetts time)`)

export const HearingSearchSchema = {
  billId: BillRefSchema.billId
    .optional()
    .describe("Only hearings with this bill on the agenda, e.g. H1234"),
  committee: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .optional()
    .describe(
      "Part of the hosting committee's name (Housing, Ways and Means) or its code (J24)"
    ),
  from: dayArg("Earliest hearing date"),
  to: dayArg("Latest hearing date"),
  location: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .optional()
    .describe("Part of the location's name or city, e.g. Gardner Auditorium"),
  hasVideo: z
    .boolean()
    .optional()
    .describe("Only hearings MAPLE has video for"),
  hasTranscript: z
    .boolean()
    .optional()
    .describe("Only hearings with a transcript"),
  court: BillRefSchema.court,
  limit: z
    .number()
    .int()
    .min(1)
    .max(25)
    .optional()
    .default(10)
    .describe("Maximum hearings to return (1-25)")
}

/** Hearings read per search without a bill, before the filters below. */
const MAX_HEARINGS_SCANNED = 1000
const DAY_MS = 24 * 60 * 60 * 1000

// Eastern Standard Time. Hearings sit in the daytime, so the hour summer time
// shifts this by never moves a hearing across a day.
const startOfDay = (day: string) => new Date(`${day}T00:00:00-05:00`)
const endOfDay = (day: string) => new Date(`${day}T23:59:59.999-05:00`)

/**
 * Committee hearings, newest first. With a bill, its hearings (the ids the
 * scraper stores on it), any date. Without one, the hearings between from and
 * to, by default the last 90 days and the next 60: `truncated` means more
 * than MAX_HEARINGS_SCANNED fell in the range, so narrow the dates.
 */
export async function searchHearings(args: unknown) {
  const {
    billId,
    committee,
    from,
    to,
    location,
    hasVideo,
    hasTranscript,
    court,
    limit
  } = z.object(HearingSearchSchema).parse(args)
  const after = from ? startOfDay(from) : undefined
  const before = to ? endOfDay(to) : undefined

  let docs: any[]
  let truncated = false
  if (billId) {
    const bill = await getBillRecord({ billId, court })
    if (!bill) return { total: 0, truncated, hearings: [] as HearingSummary[] }
    docs = (
      await Promise.all(
        bill.hearingIds
          .slice(0, 50)
          .map(id => getDb().collection("events").doc(id).get())
      )
    ).filter(d => d.exists)
  } else {
    const now = Date.now()
    const start = after ?? new Date(now - 90 * DAY_MS)
    const end = before ?? new Date(Math.max(now, start.getTime()) + 60 * DAY_MS)
    const snapshot = await getDb()
      .collection("events")
      .where("type", "==", "hearing")
      // The Admin SDK compares a Date with a stored Timestamp.
      .where("startsAt", ">=", start)
      .where("startsAt", "<=", end)
      .orderBy("startsAt")
      .limit(MAX_HEARINGS_SCANNED + 1)
      .get()
    docs = snapshot.docs.slice(0, MAX_HEARINGS_SCANNED)
    truncated = snapshot.docs.length > MAX_HEARINGS_SCANNED
  }

  const place = location?.toLowerCase()
  const hearings = docs
    .map(hearingSummary)
    .filter(h => {
      const at = h.startsAt ? new Date(h.startsAt) : null
      if (after && (!at || at < after)) return false
      if (before && (!at || at > before)) return false
      if (
        committee &&
        h.committeeCode?.toLowerCase() !== committee.toLowerCase() &&
        !nameMatches(committee, h.title ?? "")
      )
        return false
      if (
        place &&
        ![h.location.name, h.location.city].some(p =>
          p?.toLowerCase().includes(place)
        )
      )
        return false
      if (hasVideo !== undefined && h.hasVideo !== hasVideo) return false
      if (hasTranscript !== undefined && h.hasTranscript !== hasTranscript)
        return false
      return true
    })
    .sort((a, b) => (b.startsAt ?? "").localeCompare(a.startsAt ?? ""))
  return {
    total: hearings.length,
    truncated,
    hearings: hearings.slice(0, limit)
  }
}

/** Bills listed per hearing; a budget hearing can have hundreds. */
const MAX_AGENDA_BILLS = 60

/**
 * One hearing: where and when, its agenda and the bills on it, its videos, and
 * for each whether its transcript is finished. Null when MAPLE has no such
 * hearing.
 */
export async function getHearing(args: unknown) {
  const { hearingId } = z.object(HearingRefSchema).parse(args)
  const doc = await getDb()
    .collection("events")
    .doc(hearingDocId(hearingId))
    .get()
  if (!doc.exists) return null
  const data = doc.data() ?? {}
  const content = data.content ?? {}
  const { billIds, videos, ...summary } = hearingSummary(doc)
  const eventId = summary.mapleUrl.replace("/hearing/", "")
  const finished = await Promise.all(
    videos.map(v =>
      v.transcriptionId
        ? getDb()
            .collection("transcriptions")
            .doc(v.transcriptionId)
            .get()
            .then(t => t.exists)
        : false
    )
  )
  let listed = 0
  return {
    ...summary,
    description: (content.Description ?? null) as string | null,
    location: {
      ...summary.location,
      address:
        [content.Location?.AddressLine1, content.Location?.AddressLine2]
          .filter(Boolean)
          .join(", ") || null
    },
    rescheduledTo: content.RescheduledHearing?.StartTime ?? null,
    agenda: agendasOf(data).map(a => {
      const bills = ((a.DocumentsInAgenda ?? []) as any[]).filter(
        d => d.BillNumber
      )
      const shown = bills.slice(0, Math.max(0, MAX_AGENDA_BILLS - listed))
      listed += shown.length
      return {
        topic: (a.Topic ?? null) as string | null,
        startTime: (a.StartTime ?? null) as string | null,
        endTime: (a.EndTime ?? null) as string | null,
        billCount: bills.length,
        bills: shown.map(d => {
          const court = d.GeneralCourtNumber ?? summary.court
          return {
            billId: d.BillNumber as string,
            court,
            title: (d.Title as string | undefined)?.trim() || null,
            mapleUrl: court ? `/bills/${court}/${d.BillNumber}` : null
          }
        })
      }
    }),
    videos: videos.map((v, i) => ({
      video: i + 1,
      title: v.title,
      url: v.url,
      transcriptAvailable: finished[i],
      mapleUrl: hearingPageUrl(eventId, i + 1)
    })),
    hasTranscript: finished.some(Boolean)
  }
}

/** "01:02:03", or "02:03" under an hour, as the hearing page shows times. */
export function clockTime(ms: number): string {
  const s = Math.floor(ms / 1000)
  const pad = (n: number) => String(n).padStart(2, "0")
  const hms = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
  return (hms[0] ? hms : hms.slice(1)).map(pad).join(":")
}

const STOP_WORDS = new Set(
  "a an and are as at be but by for from has have in into is it its of on or that the their this to was were what when where which who will with about any did does do how".split(
    " "
  )
)

/**
 * The words a transcript search looks for: lower case, stop words dropped, a
 * plural's ending trimmed so "tenants" finds "tenant". Bill numbers keep only
 * their digits, since speakers say "House 4746" or "H four seven".
 */
export function searchTerms(query: string): string[] {
  const terms = new Set<string>()
  for (const id of billIdsIn(query)) terms.add(id.replace(/^\D+/, ""))
  for (const word of nameWords(
    query.replace(/\b(?:HD|SD|H|S)\.?\s?\d+\b/gi, " ")
  )) {
    if (word.length < 3 || STOP_WORDS.has(word)) continue
    terms.add(word.length > 4 ? word.replace(/(?:es|s)$/, "") : word)
  }
  return [...terms]
}

/**
 * How well a passage matches the terms: two for each term it contains, one more
 * for each repeat up to three, and three when it holds the whole query as
 * typed. Zero when it contains none.
 */
export function passageScore(
  text: string,
  terms: string[],
  phrase: string
): number {
  const words = nameWords(text)
  let score = 0
  for (const term of terms) {
    const hits = words.filter(w => w.startsWith(term)).length
    if (hits) score += 2 + Math.min(hits - 1, 3)
  }
  if (score && phrase.length > 3 && text.toLowerCase().includes(phrase))
    score += 3
  return score
}

/** Up to `size` characters around the first term the text contains. */
export function excerptAround(text: string, terms: string[], size = 400) {
  if (text.length <= size) return text
  const lower = text.toLowerCase()
  const at = Math.min(
    ...terms.map(t => lower.indexOf(t)).filter(i => i >= 0),
    text.length
  )
  const start = Math.max(
    0,
    Math.min(at === text.length ? 0 : at - size / 3, text.length - size)
  )
  const cut = text.slice(start, start + size).trim()
  return (start > 0 ? "…" : "") + cut + (start + size < text.length ? "…" : "")
}

export const TranscriptSearchSchema = {
  query: z
    .string()
    .trim()
    .min(2)
    .max(500)
    .describe("Words to find in what was said, e.g. rent stabilization"),
  hearingId: HearingRefSchema.hearingId
    .optional()
    .describe("Only this hearing's transcript"),
  billId: HearingSearchSchema.billId,
  committee: HearingSearchSchema.committee,
  from: HearingSearchSchema.from,
  to: HearingSearchSchema.to,
  limit: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .default(5)
    .describe("Maximum passages to return (1-10)")
}

/** Hearings whose transcripts one search reads in full. */
const MAX_TRANSCRIPTS_SEARCHED = 6

/**
 * The hearings a transcript search reads: the one named; else those matching
 * the bill, committee or dates; else the hearings of the bills a search by
 * meaning finds for the query. Only hearings with a transcript, newest first.
 */
async function transcriptCandidates(
  args: z.infer<z.ZodObject<typeof TranscriptSearchSchema>>,
  max = MAX_TRANSCRIPTS_SEARCHED
): Promise<HearingSummary[]> {
  const { query, hearingId, billId, committee, from, to } = args
  if (hearingId) {
    const doc = await getDb()
      .collection("events")
      .doc(hearingDocId(hearingId))
      .get()
    return doc.exists ? [hearingSummary(doc)] : []
  }
  if (billId || committee || from || to)
    return (
      await searchHearings({
        billId,
        committee,
        from,
        to,
        hasTranscript: true,
        limit: max
      })
    ).hearings
  const bills = (await searchBills({ query, limit: 8 })) as { id: string }[]
  const court = await currentCourt()
  const records = await Promise.all(
    bills.map(b => getBillRecord({ billId: b.id, court }))
  )
  const ids = [...new Set(records.flatMap(r => r?.hearingIds ?? []))]
  const docs = await Promise.all(
    ids.slice(0, 40).map(id => getDb().collection("events").doc(id).get())
  )
  return docs
    .filter(d => d.exists)
    .map(hearingSummary)
    .filter(h => h.hasTranscript)
    .sort((a, b) => (b.startsAt ?? "").localeCompare(a.startsAt ?? ""))
    .slice(0, max)
}

type TranscriptSearch = z.infer<z.ZodObject<typeof TranscriptSearchSchema>>

/**
 * Passages of hearing transcripts, best match first, each with where it falls
 * in the video and a link to that moment on the hearing page.
 *
 * By meaning, over the transcript segments the functions write and embed
 * (functions/src/hearings/transcriptSegments.ts): every transcribed hearing in
 * the current court, or the hearings a filter names. By words instead when the
 * query names a bill, which meaning can blur, and when no segment matches,
 * as for transcripts not yet segmented. `method` says which.
 */
export async function searchHearingTranscripts(args: unknown) {
  const parsed = z.object(TranscriptSearchSchema).parse(args)
  if (!billIdsIn(parsed.query).length) {
    const found = await searchTranscriptMeaning(parsed)
    if (found.passages.length) return found
  }
  return searchTranscriptWords(parsed)
}

/** Hearings a filtered search by meaning reads: one vector query each. */
const MAX_HEARINGS_BY_MEANING = 20

async function searchTranscriptMeaning(parsed: TranscriptSearch) {
  const { query, hearingId, billId, committee, from, to, limit } = parsed
  const embedding = await getEmbedding(query, true)
  const segments: any = getDb().collectionGroup("transcriptSegments")
  const nearest = async (q: any, n: number): Promise<any[]> =>
    (
      await q
        .findNearest({
          vectorField: "vector_embedding",
          queryVector: embedding,
          distanceMeasure: "COSINE",
          distanceResultField: "distance",
          limit: n
        })
        .get()
    ).docs

  const filtered = !!(hearingId || billId || committee || from || to)
  const court = filtered ? null : await currentCourt()
  const hearings = filtered
    ? await transcriptCandidates(parsed, MAX_HEARINGS_BY_MEANING)
    : null
  const docs = hearings
    ? (
        await Promise.all(
          hearings.map(h =>
            nearest(segments.where("hearingId", "==", h.id), limit)
          )
        )
      ).flat()
    : await nearest(segments.where("court", "==", court), limit)

  const terms = searchTerms(query)
  const passages = docs
    .map(d => {
      const s = d.data()
      const text: string = s.text ?? ""
      return {
        relevanceScore:
          d.get("distance") != null
            ? Math.round((1 - d.get("distance")) * 1000) / 1000
            : null,
        hearingId: s.hearingId as string,
        hearingTitle: (s.hearingTitle ?? null) as string | null,
        startsAt: iso(s.startsAt),
        video: (s.video ?? 1) as number,
        at: clockTime(s.start),
        startSeconds: Math.floor(s.start / 1000),
        endSeconds: Math.ceil(s.end / 1000),
        excerpt: excerptAround(text, terms, 600),
        mapleUrl: hearingPageUrl(s.eventId, s.video ?? 1, s.start / 1000)
      }
    })
    .sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0))
    .slice(0, limit)
  return {
    method: "meaning" as const,
    /** Null when every transcribed hearing in the court was searched. */
    searchedHearings:
      hearings?.map(h => ({
        id: h.id,
        title: h.title,
        startsAt: h.startsAt
      })) ?? null,
    court,
    total: passages.length,
    passages
  }
}

/**
 * Passages that use the query's words, over a few hearings' transcripts (see
 * transcriptCandidates): `searchedHearings` lists the ones read.
 */
async function searchTranscriptWords(parsed: TranscriptSearch) {
  const terms = searchTerms(parsed.query)
  const phrase = parsed.query.toLowerCase()
  if (!terms.length)
    return {
      method: "words" as const,
      terms,
      searchedHearings: [],
      total: 0,
      passages: []
    }
  const hearings = await transcriptCandidates(parsed)
  const passages = (
    await Promise.all(
      hearings.flatMap(h =>
        h.videos.map(async (v, i) => {
          if (!v.transcriptionId) return []
          const paragraphs = await getDb()
            .collection(`transcriptions/${v.transcriptionId}/paragraphs`)
            .orderBy("start")
            .get()
          const eventId = h.mapleUrl.replace("/hearing/", "")
          return paragraphs.docs.map(p => {
            const { start, end, text } = p.data() as {
              start: number
              end: number
              text: string
            }
            return {
              score: passageScore(text ?? "", terms, phrase),
              hearingId: h.id,
              hearingTitle: h.title,
              startsAt: h.startsAt,
              video: i + 1,
              at: clockTime(start),
              startSeconds: Math.floor(start / 1000),
              endSeconds: Math.ceil(end / 1000),
              excerpt: excerptAround(text ?? "", terms),
              mapleUrl: hearingPageUrl(eventId, i + 1, start / 1000)
            }
          })
        })
      )
    )
  )
    .flat()
    .filter(p => p.score > 0)
    .sort((a, b) => b.score - a.score || a.startSeconds - b.startSeconds)
  return {
    method: "words" as const,
    terms,
    searchedHearings: hearings.map(h => ({
      id: h.id,
      title: h.title,
      startsAt: h.startsAt
    })),
    total: passages.length,
    passages: passages.slice(0, parsed.limit).map(({ score, ...p }) => p)
  }
}

export const TranscriptRangeSchema = {
  ...HearingRefSchema,
  video: z
    .number()
    .int()
    .min(1)
    .max(20)
    .optional()
    .describe(
      "Which of the hearing's videos (1 is the first). Defaults to the first with a transcript."
    ),
  fromSeconds: z
    .number()
    .int()
    .min(0)
    .optional()
    .default(0)
    .describe("Start this many seconds into the video"),
  toSeconds: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Stop this many seconds into the video. Defaults to the end."),
  maxChars: z
    .number()
    .int()
    .min(500)
    .max(30000)
    .optional()
    .default(12000)
    .describe("Most characters of transcript text to return")
}

/** Segments read per call; a three-hour hearing has a few thousand. */
const MAX_SEGMENTS = 500

/**
 * A stretch of one video's transcript, in order, with each segment's time and
 * its automatic speaker label. Labels say which voice spoke within this
 * transcript, never who: MAPLE has no link from a label to a person. When the
 * text runs past maxChars, `nextFromSeconds` continues it. Null when MAPLE has
 * no such hearing.
 */
export async function getHearingTranscript(args: unknown) {
  const { hearingId, video, fromSeconds, toSeconds, maxChars } = z
    .object(TranscriptRangeSchema)
    .parse(args)
  const doc = await getDb()
    .collection("events")
    .doc(hearingDocId(hearingId))
    .get()
  if (!doc.exists) return null
  const hearing = hearingSummary(doc)
  const eventId = hearing.mapleUrl.replace("/hearing/", "")
  const index = video
    ? video - 1
    : Math.max(
        0,
        hearing.videos.findIndex(v => v.transcriptionId)
      )
  const transcriptionId = hearing.videos[index]?.transcriptionId
  const base = {
    hearingId: hearing.id,
    hearingTitle: hearing.title,
    startsAt: hearing.startsAt,
    video: index + 1,
    videoCount: hearing.videos.length
  }
  const transcript = transcriptionId
    ? await getDb().collection("transcriptions").doc(transcriptionId).get()
    : null
  if (!transcript?.exists)
    return {
      ...base,
      transcriptAvailable: false,
      segments: [],
      truncated: false,
      nextFromSeconds: null
    }

  const read = (sub: "utterances" | "paragraphs") => {
    let q = transcript.ref
      .collection(sub)
      .where("start", ">=", fromSeconds * 1000)
    if (toSeconds !== undefined) q = q.where("start", "<", toSeconds * 1000)
    return q.orderBy("start").limit(MAX_SEGMENTS).get()
  }
  // Utterances carry speaker labels; paragraphs, the fallback, don't.
  let snapshot = await read("utterances")
  const labelled = !snapshot.empty
  if (!labelled) snapshot = await read("paragraphs")

  const segments = []
  let chars = 0
  let nextFromSeconds: number | null = null
  for (const s of snapshot.docs) {
    const { start, end, text, speaker } = s.data() as {
      start: number
      end: number
      text: string
      speaker?: string
    }
    if (segments.length && chars + (text ?? "").length > maxChars) {
      nextFromSeconds = Math.floor(start / 1000)
      break
    }
    chars += (text ?? "").length
    segments.push({
      at: clockTime(start),
      startSeconds: Math.floor(start / 1000),
      endSeconds: Math.ceil(end / 1000),
      speaker: labelled && speaker ? `Speaker ${speaker}` : null,
      text: text ?? ""
    })
  }
  if (nextFromSeconds === null && snapshot.size === MAX_SEGMENTS) {
    const last = snapshot.docs[snapshot.size - 1].get("start") as number
    nextFromSeconds = Math.floor(last / 1000) + 1
  }
  return {
    ...base,
    transcriptAvailable: true,
    speakerNote: labelled
      ? "Speaker letters come from automatic speaker separation: one letter is one voice in this transcript, not an identified person."
      : null,
    segments,
    truncated: nextFromSeconds !== null,
    nextFromSeconds,
    mapleUrl: hearingPageUrl(eventId, index + 1, fromSeconds)
  }
}

export type BillHearing = Awaited<ReturnType<typeof getBillHearings>>[number]

/** As the lobbying pipeline groups filer-reported positions (lobbying-scraper/writer.py). */
export function lobbyingPositionGroup(
  raw: string | null | undefined
): "support" | "oppose" | "neutral" | "none" {
  const s = (raw ?? "").toLowerCase().trim()
  if (s.startsWith("support")) return "support"
  if (s.startsWith("oppose") || s.startsWith("against")) return "oppose"
  if (s.startsWith("neutral") || s.startsWith("monitor")) return "neutral"
  return "none"
}

/**
 * Lobbying disclosures that name the bill in its session. Leaves out dollar
 * amounts: an activity's amount is not money spent on this bill alone.
 */
export async function getBillLobbying(args: unknown) {
  let { billId, court } = z.object(BillRefSchema).parse(args)
  court ??= await currentCourt()
  const snapshot = await getDb()
    .collection("lobbyingFilings")
    .where("generalCourt", "==", court)
    .where("billId", "==", billId)
    .limit(500)
    .get()
  return snapshot.docs.map(d => {
    const f = d.data()
    return {
      clientName: (f.clientName as string) ?? "",
      entityName: (f.entityName as string) ?? "",
      position: (f.position as string) ?? "",
      positionGroup: lobbyingPositionGroup(f.position),
      year: (f.year as number) ?? null,
      periodStart: (f.periodStart as string | null) ?? null,
      periodEnd: (f.periodEnd as string | null) ?? null,
      disclosureUrl: (f.disclosureUrl as string | undefined) ?? null
    }
  })
}

export type BillLobbyingFiling = Awaited<
  ReturnType<typeof getBillLobbying>
>[number]

/**
 * The bills malegislature.gov lists as similar to this one (stored on the bill
 * by the scraper), with their text for comparison. Same session only.
 */
export async function getSimilarBills(args: unknown) {
  const bill = await getBillRecord(args)
  if (!bill) return []
  const others = await Promise.all(
    bill.similar
      .filter(id => id !== bill.id)
      .slice(0, 10)
      .map(id => getBillRecord({ billId: id, court: bill.court }))
  )
  return others.filter((b): b is BillRecord => b !== null)
}

// --- Massachusetts General Laws ----------------------------------------------

/**
 * General Laws sections a bill's text names, as { chapter, section }. Only
 * chapters the text calls "of the General Laws", so a session law ("chapter
 * 242 of the acts of 2022") is never mistaken for General Laws chapter 242.
 * Upper-case "SECTION 3." headings number the bill's own sections and are
 * skipped. A heuristic: it can miss sections, but should not invent them.
 */
export function generalLawsCitations(
  text: string,
  max = 12
): { chapter: string; section: string }[] {
  const ID = String.raw`(\d+[A-Z]{0,3}(?:½)?)`
  const glChapters = new Set<string>()
  for (const m of text.matchAll(
    new RegExp(String.raw`chapter\s+${ID}\s+of\s+the\s+General\s+Laws`, "gi")
  ))
    glChapters.add(m[1].toUpperCase())

  const found: { chapter: string; section: string }[] = []
  const add = (chapter: string, section: string) => {
    chapter = chapter.toUpperCase()
    section = section.toUpperCase()
    if (!glChapters.has(chapter)) return
    if (found.some(f => f.chapter === chapter && f.section === section)) return
    found.push({ chapter, section })
  }
  // "section 5 of chapter 111 of the General Laws", "section 12 of said chapter 111"
  for (const m of text.matchAll(
    new RegExp(
      String.raw`\b(section)\s+${ID}\s+of\s+(?:said\s+)?chapter\s+${ID}(?!\s+of\s+the\s+acts)`,
      "gi"
    )
  )) {
    if (m[1] === "SECTION") continue
    add(m[3], m[2])
  }
  // "Chapter 151B of the General Laws is hereby amended by striking out section 4 ..."
  for (const m of text.matchAll(
    new RegExp(
      String.raw`chapter\s+${ID}\s+of\s+the\s+General\s+Laws[^.;]{0,160}?\b(section)\s+${ID}`,
      "gi"
    )
  )) {
    if (m[2] === "SECTION") continue
    add(m[1], m[3])
  }
  return found.slice(0, max)
}

export const generalLawsUrl = (chapter: string, section: string) =>
  `https://malegislature.gov/Laws/GeneralLaws/Chapter${chapter}/Section${section}`

/**
 * The current text of one General Laws section, from malegislature.gov's API.
 * Null when the API has no such section.
 */
export async function getGeneralLawsSection(
  chapter: string,
  section: string,
  fetchFn: typeof fetch = fetch
) {
  const res = await fetchFn(
    `https://malegislature.gov/api/Chapters/${encodeURIComponent(
      chapter
    )}/Sections/${encodeURIComponent(section)}`,
    { signal: AbortSignal.timeout(10_000) }
  )
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`malegislature.gov ${res.status}`)
  const body = (await res.json()) as {
    Name?: string
    IsRepealed?: boolean
    Text?: string | null
  }
  return {
    chapter,
    section,
    name: body.Name ?? null,
    isRepealed: !!body.IsRepealed,
    text: body.Text ?? null,
    url: generalLawsUrl(chapter, section)
  }
}

export type GeneralLawsSection = NonNullable<
  Awaited<ReturnType<typeof getGeneralLawsSection>>
>

// --- Status, sponsors, legislators and votes ----------------------------------
// Direct reads behind Ask MAPLE's get_bill, get_sponsored_bills, find_legislators
// and get_bill_votes tools: search by meaning lists bills as filed, and can't
// answer where a bill stands, what a legislator filed or who represents a town.

/**
 * The bill an action hands a bill on to: "Accompanied a new draft, see S2549",
 * "New draft substituted, see S2561", "Reprinted, as amended, see S2581",
 * "Accompanied S2619". Null when the action names none.
 */
export function replacementIn(action: string): string | null {
  const m = action.match(/\b(?:see|accompanied)\s+([HS]\d{1,5})\b/i)
  return m ? m[1].toUpperCase() : null
}

type HistoryEntry = {
  date: string | null
  branch: string | null
  action: string
}

const historyOf = (data: any): HistoryEntry[] =>
  ((data?.history ?? []) as any[]).map(h => ({
    date: h.Date ?? null,
    branch: h.Branch ?? null,
    action: h.Action ?? ""
  }))

const lastOf = <T>(xs: T[]): T | null => (xs.length ? xs[xs.length - 1] : null)

/** A bill as the chat reports it: the card fields, where it stands, and its pages. */
export function billStatus(doc: any, court: number) {
  const data = doc.data() ?? {}
  const content = data.content ?? {}
  const history = historyOf(data)
  return {
    id: doc.id as string,
    court,
    title: (content.Title as string | undefined)?.trim() || null,
    primarySponsor:
      (content.PrimarySponsor?.Name as string | undefined) ?? null,
    summary: data.summary ? String(data.summary).trim().slice(0, 300) : null,
    committee: (data.currentCommittee?.name as string | undefined) ?? null,
    testimonyCounts: {
      support: (data.endorseCount as number) ?? 0,
      oppose: (data.opposeCount as number) ?? 0,
      neutral: (data.neutralCount as number) ?? 0
    },
    latestAction: lastOf(history),
    recentHistory: history.slice(-6),
    nextHearingAt: iso(data.nextHearingAt),
    url: legislatureBillUrl(court, doc.id),
    mapleUrl: `/bills/${court}/${doc.id}`,
    testifyUrl: `/submit-testimony?billId=${doc.id}&court=${court}&step=position`
  }
}

export type BillStatus = ReturnType<typeof billStatus>

/** The conference committee, if any, on one of these bills, with its conferees by name. */
async function conferenceFor(court: number, billIds: string[]) {
  const col = getDb().collection(`generalCourts/${court}/conferences`)
  const ids = (chamber: string) =>
    billIds.filter(id => id.startsWith(chamber)).slice(0, 10)
  const [senate, house] = await Promise.all(
    (
      [
        ["senateBillId", ids("S")],
        ["houseBillId", ids("H")]
      ] as const
    ).map(([field, values]) =>
      values.length
        ? col.where(field, "in", values).limit(1).get()
        : Promise.resolve(null)
    )
  )
  const doc = senate?.docs[0] ?? house?.docs[0]
  if (!doc) return null
  const c = doc.data()
  const conferees = (c.conferees ?? []) as {
    memberCode: string
    branch: string
    chair?: boolean
  }[]
  const members = await Promise.all(
    conferees.map(m =>
      getDb().doc(`generalCourts/${court}/members/${m.memberCode}`).get()
    )
  )
  return {
    name: (c.name as string | undefined)?.trim() || c.title?.trim() || null,
    /** appointed (still negotiating), reportFiled, enacted or dissolved. */
    status: (c.status as string) ?? null,
    senateBillId: (c.senateBillId as string) ?? null,
    houseBillId: (c.houseBillId as string) ?? null,
    reportBillId: (c.reportBillId as string | undefined) ?? null,
    conferees: conferees.map((m, i) => ({
      name:
        (members[i].get("content.Name") as string | undefined) ?? m.memberCode,
      branch: m.branch,
      chair: !!m.chair
    })),
    mapleUrl: `/conferences/${court}/${(c.id as string) ?? doc.id}`
  }
}

/**
 * Where a bill stands. When its latest action hands it on to another bill (a
 * new draft, a reprint), follows the chain to the bill that carries on, up to
 * six steps, and finds the conference committee on any of them. Null when
 * MAPLE has no such bill.
 */
export async function getBillStatus(args: unknown) {
  const ref = z.object(BillRefSchema).parse(args)
  const court = ref.court ?? (await currentCourt())
  const billId = ref.billId
  const bills = getDb().collection(`generalCourts/${court}/bills`)
  const first = await bills.doc(billId).get()
  if (!first.exists) return null
  const versions = [first]
  for (let step = 0; step < 6; step++) {
    const latest = lastOf(historyOf(versions[versions.length - 1].data()))
    const next = replacementIn(latest?.action ?? "")
    if (!next || versions.some(v => v.id === next)) break
    const doc = await bills.doc(next).get()
    if (!doc.exists) break
    versions.push(doc)
  }
  return {
    bill: billStatus(first, court),
    /** The bills it was handed on to, in order; the last one carries on. */
    laterVersions: versions.slice(1).map(d => billStatus(d, court)),
    conference: await conferenceFor(
      court,
      versions.map(v => v.id)
    )
  }
}

/** Lower case, accents and punctuation dropped, split into words. */
const nameWords = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)

/**
 * True when every word the person typed starts a word of the name, so "Pat
 * Jehlen" matches "Patricia D. Jehlen" and "jehlen" matches too.
 */
export function nameMatches(typed: string, name: string): boolean {
  const words = nameWords(name)
  const asked = nameWords(typed)
  return asked.length > 0 && asked.every(a => words.some(w => w.startsWith(a)))
}

export const SponsorSchema = {
  name: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .describe("The legislator's name, e.g. Patricia D. Jehlen or Jehlen"),
  court: BillRefSchema.court
}

const MAX_SPONSORED = 60

/**
 * The bills a legislator filed as primary sponsor in a session, most recently
 * acted on first. A name that matches several sponsors returns them to choose
 * from, and no bills.
 */
export async function getSponsoredBills(args: unknown) {
  const { name, ...ref } = z.object(SponsorSchema).parse(args)
  const court = ref.court ?? (await currentCourt())
  const sponsors = await distinctBillValues(
    court,
    "content.PrimarySponsor.Name"
  )
  const exact = sponsors.find(s => s.toLowerCase() === name.toLowerCase())
  const matches = exact ? [exact] : sponsors.filter(s => nameMatches(name, s))
  if (matches.length !== 1)
    return {
      sponsor: null,
      candidates: matches.slice(0, 10),
      total: 0,
      bills: []
    }
  const snapshot = await getDb()
    .collection(`generalCourts/${court}/bills`)
    .where("content.PrimarySponsor.Name", "==", matches[0])
    .get()
  const bills = snapshot.docs
    .map(d => billStatus(d, court))
    .sort((a, b) =>
      (b.latestAction?.date ?? "").localeCompare(a.latestAction?.date ?? "")
    )
  return {
    sponsor: matches[0],
    candidates: [],
    total: bills.length,
    bills: bills.slice(0, MAX_SPONSORED)
  }
}

// Mirrors normalizeDistrictName and districtId in functions/src/districts/normalize.ts
// (the agent's image copies only this file); a test in chat-agent holds them equal.
const ORDINALS: Record<string, number> = Object.fromEntries(
  [
    "first",
    "second",
    "third",
    "fourth",
    "fifth",
    "sixth",
    "seventh",
    "eighth",
    "ninth",
    "tenth",
    "eleventh",
    "twelfth",
    "thirteenth",
    "fourteenth",
    "fifteenth",
    "sixteenth",
    "seventeenth",
    "eighteenth",
    "nineteenth"
  ].map((w, i) => [w, i + 1])
)
const TENS_ORDINALS: Record<string, number> = { twentieth: 20, thirtieth: 30 }
const TENS: Record<string, number> = { twenty: 20, thirty: 30 }

function ordinalOf(word: string): number | undefined {
  const numeric = word.match(/^(\d+)(st|nd|rd|th)?$/i)
  if (numeric) return Number(numeric[1])
  return ORDINALS[word] ?? TENS_ORDINALS[word]
}

export function districtKey(branch: "House" | "Senate", district: string) {
  const words = district
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[-–—]/g, " ")
    .replace(/[^\w\s]/g, " ")
    .replace(/\band\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
  const [first, second] = words
  let normalized = words
  const ordinal = first ? ordinalOf(first) : undefined
  if (ordinal) normalized = [String(ordinal), ...words.slice(1)]
  else if (first && TENS[first] && second && ORDINALS[second])
    normalized = [String(TENS[first] + ORDINALS[second]), ...words.slice(2)]
  return `${branch.toLowerCase()}-${normalized.join("-")}`
}

type IndexedMember = {
  Name: string
  MemberCode: string
  District: string
  Party: string
  EmailAddress: string
  Branch: "House" | "Senate"
}

const membersOf = (court: number) =>
  cached(`members:${court}`, async () => {
    const index = (
      await getDb().doc(`generalCourts/${court}/indexes/memberSearch`).get()
    ).data()
    return [
      ...((index?.representatives ?? []) as any[]).map(m => ({
        ...m,
        Branch: "House"
      })),
      ...((index?.senators ?? []) as any[]).map(m => ({
        ...m,
        Branch: "Senate"
      }))
    ] as IndexedMember[]
  })

const districtsOf = (court: number) =>
  cached(`districts:${court}`, async () =>
    (
      await getDb().collection(`generalCourts/${court}/districts`).get()
    ).docs.map(d => ({
      id: d.id,
      municipalities: ((d.get("municipalities") ?? []) as any[]).map(m => ({
        name: String(m.name ?? ""),
        subdivisions: ((m.subdivisions ?? []) as string[]).map(String)
      }))
    }))
  )

export const LegislatorSchema = {
  name: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .optional()
    .describe("Part of a legislator's name"),
  town: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .optional()
    .describe("A city or town, for who represents it"),
  court: BillRefSchema.court
}

const legislatorView = (m: IndexedMember, court: number) => ({
  name: m.Name,
  branch: m.Branch,
  district: m.District,
  party: m.Party,
  email: m.EmailAddress,
  memberCode: m.MemberCode,
  mapleUrl: `/legislators/${court}/${m.MemberCode}`,
  url: `https://malegislature.gov/Legislators/Profile/${m.MemberCode}`
})

/**
 * Legislators by name, or the representatives and senators whose districts
 * take in a town. A town split between districts lists each, with the wards
 * or precincts that district covers.
 */
export async function findLegislators(args: unknown) {
  const { name, town, ...ref } = z.object(LegislatorSchema).parse(args)
  const court = ref.court ?? (await currentCourt())
  const members = await membersOf(court)
  if (name && !town)
    return members
      .filter(m => nameMatches(name, m.Name ?? ""))
      .slice(0, 10)
      .map(m => ({ ...legislatorView(m, court), wards: [] as string[] }))
  if (!town) return []
  const wanted = nameWords(town).join(" ")
  const byKey = new Map(
    members.map(m => [districtKey(m.Branch, m.District ?? ""), m])
  )
  const results = []
  for (const d of await districtsOf(court)) {
    const place = d.municipalities.find(
      p => nameWords(p.name).join(" ") === wanted
    )
    const member = place && byKey.get(d.id)
    if (!member || (name && !nameMatches(name, member.Name))) continue
    results.push({
      ...legislatorView(member, court),
      wards: place.subdivisions
    })
  }
  return results.sort(
    (a, b) => a.branch.localeCompare(b.branch) || a.name.localeCompare(b.name)
  )
}

export const VotesSchema = {
  ...BillRefSchema,
  legislator: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .optional()
    .describe("Part of a legislator's name, for how they voted")
}

/** Roll calls read in full per answer; a budget bill can have dozens. */
const MAX_ROLL_CALLS = 20

/**
 * Up to `max` roll calls, newest first, taking from each chamber in turn so one
 * chamber's long run of amendment votes doesn't crowd out the other's.
 */
export function latestRollCalls<
  T extends { branch: string | null; rollCallNumber: number | null }
>(all: T[], max: number): T[] {
  const byBranch = new Map<string, T[]>()
  for (const r of all) {
    const list = byBranch.get(r.branch ?? "") ?? []
    list.push(r)
    byBranch.set(r.branch ?? "", list)
  }
  const queues = [...byBranch.values()].map(list =>
    list.sort((a, b) => (b.rollCallNumber ?? 0) - (a.rollCallNumber ?? 0))
  )
  const picked: T[] = []
  while (picked.length < max && queues.some(q => q.length))
    for (const q of queues)
      if (q.length && picked.length < max) picked.push(q.shift()!)
  return picked
}

/**
 * The recorded roll calls on a bill, from MAPLE's votes collection: how many
 * there are, and for the most recent ones the motion, the tally and how the
 * named legislator voted. Voice votes and committee votes aren't roll calls,
 * so most bills have none.
 */
export async function getBillVotes(args: unknown) {
  const { billId, legislator, ...ref } = z.object(VotesSchema).parse(args)
  const court = ref.court ?? (await currentCourt())
  const snapshot = await getDb()
    .collection("votes")
    .where("generalCourtNumber", "==", court)
    .where("bill", "==", billId)
    .limit(500)
    .get()
  const chosen = latestRollCalls(
    snapshot.docs.map(d => ({
      doc: d,
      branch: (d.get("branch") as string | undefined) ?? null,
      rollCallNumber: (d.get("rollCallNumber") as number | undefined) ?? null
    })),
    MAX_ROLL_CALLS
  )
  const named = legislator
    ? (await membersOf(court)).filter(m =>
        nameMatches(legislator!, m.Name ?? "")
      )
    : []
  const rollCalls = await Promise.all(
    chosen.map(async ({ doc: d }) => {
      const r = d.data()
      const votes = (await d.ref.collection("vote").get()).docs.map(v => ({
        memberCode: v.id,
        response: v.get("response") as string
      }))
      const tally: Record<string, number> = {}
      for (const v of votes) tally[v.response] = (tally[v.response] ?? 0) + 1
      return {
        branch: (r.branch as string) ?? null,
        rollCallNumber: (r.rollCallNumber as number) ?? null,
        motion: (r.questionMotion as string | null) ?? null,
        /** House roll calls carry a time; Senate ones don't. */
        time: iso(r.time),
        tally,
        votesOf: named
          .filter(m => m.Branch === r.branch)
          .map(m => ({
            name: m.Name,
            response:
              votes.find(v => v.memberCode === m.MemberCode)?.response ?? null
          })),
        url: (r.downloadUrl as string | undefined) ?? null
      }
    })
  )
  return {
    billId,
    court,
    total: snapshot.size,
    shown: rollCalls.length,
    rollCalls: rollCalls.sort(
      (a, b) =>
        (a.branch ?? "").localeCompare(b.branch ?? "") ||
        (a.rollCallNumber ?? 0) - (b.rollCallNumber ?? 0)
    )
  }
}
