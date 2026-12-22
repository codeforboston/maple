/**
 * Research brief on one bill, for legislative staff: MAPLE's records on the bill gathered in code,
 * two short sections written by the model (what the bill does; the arguments made in testimony),
 * and mechanical checks on what the model wrote. Generated once per set of sources and cached, so
 * every office sees the same brief and repeat views cost nothing.
 *
 * The model never chooses what to look up and never sees anything but the data below. It retrieves
 * nothing, recommends nothing and ranks nothing; a sentence that cites a bill, law, link or dollar
 * amount not in the data is removed and reported in `checks`.
 */
import type { BaseChatModel } from "@langchain/core/language_models/chat_models"
import { HumanMessage, SystemMessage } from "@langchain/core/messages"
import { ChatVertexAI } from "@langchain/google-vertexai"
import * as admin from "firebase-admin"
import { z } from "zod"
import {
  generalLawsCitations,
  generalLawsUrl,
  getBillHearings,
  getBillLobbying,
  getBillRecord,
  getGeneralLawsSection,
  getSimilarBills,
  listTestimonyForBill,
  type BillHearing,
  type BillLobbyingFiling,
  type BillRecord,
  type BillTestimony,
  type GeneralLawsSection
} from "../../mcp-server/queries"
import {
  chapterMentions,
  dollarValues,
  nearDuplicateGroups,
  sentenceProblems,
  sha256,
  splitSentences,
  stableStringify,
  textSimilarity,
  verbatimQuote,
  type Allowed
} from "./briefChecks"
import { cachedBrief, saveBrief } from "./briefStore"
import * as db from "./db"

/** Bump when the prompt or the brief's shape changes: cached briefs are then rebuilt. */
export const BRIEF_VERSION = 1
/** The usage table row briefs count against, instead of the requesting user's monthly cap. */
export const BRIEF_USAGE_ID = "ask-maple-briefs"

const BILL_TEXT_CHARS = 60_000
const LAW_TEXT_CHARS = 3_000
const TESTIMONY_CHARS = 1_500
const MAX_TESTIMONY_TO_MODEL = 60
const MAX_LAW_SECTIONS = 8

// --- Sources ---------------------------------------------------------------------

/** Where a brief's data comes from; tests pass fakes. */
export type BriefSources = {
  bill(billId: string, court?: number): Promise<BillRecord | null>
  testimony(billId: string, court: number): Promise<BillTestimony>
  hearings(billId: string, court: number): Promise<BillHearing[]>
  lobbying(billId: string, court: number): Promise<BillLobbyingFiling[]>
  similarBills(billId: string, court: number): Promise<BillRecord[]>
  generalLaws(
    chapter: string,
    section: string
  ): Promise<GeneralLawsSection | null>
}

/** MAPLE's Firestore through the shared queries, and malegislature.gov for the General Laws. */
export function directSources(): BriefSources {
  if (!admin.apps.length) admin.initializeApp()
  return {
    bill: (billId, court) => getBillRecord({ billId, court }),
    testimony: (billId, court) => listTestimonyForBill({ billId, court }),
    hearings: (billId, court) => getBillHearings({ billId, court }),
    lobbying: (billId, court) => getBillLobbying({ billId, court }),
    similarBills: (billId, court) => getSimilarBills({ billId, court }),
    generalLaws: (chapter, section) => getGeneralLawsSection(chapter, section)
  }
}

export type LawSection = {
  chapter: string
  section: string
  url: string
  /** not_found: the API has no such section; unavailable: malegislature.gov didn't answer. */
  status: "found" | "not_found" | "unavailable"
  name: string | null
  isRepealed: boolean
  text: string | null
}

export type BriefData = {
  bill: BillRecord
  testimony: BillTestimony
  hearings: BillHearing[]
  lobbying: BillLobbyingFiling[]
  similar: BillRecord[]
  laws: LawSection[]
}

export async function gatherBriefData(
  sources: BriefSources,
  billId: string,
  court?: number
): Promise<BriefData | null> {
  const bill = await sources.bill(billId, court)
  if (!bill) return null
  const citations = generalLawsCitations(
    bill.documentText ?? "",
    MAX_LAW_SECTIONS
  )
  const [testimony, hearings, lobbying, similar, laws] = await Promise.all([
    sources.testimony(bill.id, bill.court),
    sources.hearings(bill.id, bill.court),
    sources.lobbying(bill.id, bill.court),
    sources.similarBills(bill.id, bill.court),
    Promise.all(
      citations.map(async ({ chapter, section }): Promise<LawSection> => {
        const base = { chapter, section, url: generalLawsUrl(chapter, section) }
        try {
          const s = await sources.generalLaws(chapter, section)
          return s
            ? {
                ...base,
                status: "found",
                name: s.name,
                isRepealed: s.isRepealed,
                text: s.text
              }
            : {
                ...base,
                status: "not_found",
                name: null,
                isRepealed: false,
                text: null
              }
        } catch (err) {
          console.error("General Laws lookup failed", chapter, section, err)
          return {
            ...base,
            status: "unavailable",
            name: null,
            isRepealed: false,
            text: null
          }
        }
      })
    )
  ])
  return { bill, testimony, hearings, lobbying, similar, laws }
}

/** The cache key: the data and how the brief is made, not when the scraper last looked. */
export function sourcesHash(data: BriefData, model: string): string {
  const unstamped = (b: BillRecord) => ({ ...b, fetchedAt: undefined })
  return sha256(
    stableStringify({
      version: BRIEF_VERSION,
      model,
      ...data,
      bill: unstamped(data.bill),
      similar: data.similar.map(unstamped),
      // A lookup that failed this time shouldn't pin a brief without that section.
      laws: data.laws
    })
  )
}

// --- The brief -------------------------------------------------------------------------

type Position = "support" | "oppose" | "neutral"
type Kind = "organization" | "legislator" | "individual" | "private"

const kindOf = (role: string | null): Kind =>
  role === "organization"
    ? "organization"
    : role === "legislator"
    ? "legislator"
    : role
    ? "individual"
    : "private"

/** Quoted by name: organizations and officials. Residents are paraphrased, never quoted. */
const quotable = (role: string | null) =>
  role === "organization" || role === "legislator"

export type Brief = {
  billId: string
  court: number
  title: string | null
  generatedAt: string
  model: string
  version: number
  sourcesHash: string
  cached: boolean
  /** False when the model sections failed; such briefs are not cached. */
  complete: boolean
  facts: {
    legislationType: string | null
    primarySponsor: string | null
    cosponsors: string[]
    committee: string | null
    pinslip: string | null
    /** MAPLE's existing AI summary, shown as such. */
    mapleSummary: string | null
    latestAction: BillRecord["history"][number] | null
    recentActions: BillRecord["history"]
    textAsOf: string | null
    url: string
    mapleUrl: string
  }
  /** AI-written from the bill text and the General Laws text; checked sentence by sentence. */
  whatItDoes: string[]
  laws: Omit<LawSection, "text">[]
  hearings: BillHearing[]
  testimony: {
    total: number
    counts: Record<Position, number>
    byKind: Record<Kind, number>
    conferenceInputs: number
    truncated: boolean
    formLetterGroups: { size: number; position: Position; preview: string }[]
    /** AI-written; positions and counts come from the testimony each theme cites. */
    themes: {
      theme: string
      position: Position | "mixed"
      submissions: number
      quote: { text: string; author: string | null } | null
    }[]
  }
  lobbying: {
    total: number
    clients: number
    byPosition: Record<"support" | "oppose" | "neutral" | "none", number>
    filings: BillLobbyingFiling[]
  }
  related: {
    id: string
    court: number
    title: string | null
    primarySponsor: string | null
    committee: string | null
    latestAction: string | null
    /** Share of 5-word phrases the two texts have in common, 0 to 1; null without text. */
    textSimilarity: number | null
    mapleUrl: string
  }[]
  notes: string[]
  checks: {
    removedSentences: { sentence: string; problems: string[] }[]
    droppedThemes: number
    droppedQuotes: number
  }
}

/**
 * History actions after which malegislature.gov may still serve older text. "New draft of
 * H78, H80…" doesn't count: it marks a bill that is itself the new draft (H.4746).
 */
const NEW_DRAFT =
  /new draft(?! of )|substituted|reported .*in the form of|ought to pass .*amendment/i

export function allowedFrom(data: BriefData): Allowed {
  const text = data.bill.documentText ?? ""
  const mentions = chapterMentions(text)
  for (const c of generalLawsCitations(text, 1000)) {
    mentions.chapters.add(c.chapter)
    mentions.sections.add(`${c.chapter}/${c.section}`)
  }
  return {
    billIds: new Set([
      data.bill.id,
      ...data.bill.similar,
      ...data.similar.map(b => b.id)
    ]),
    chapters: mentions.chapters,
    sections: mentions.sections,
    urls: new Set([
      data.bill.url,
      ...data.laws.map(l => l.url),
      ...data.hearings.flatMap(h => [h.url, h.videoUrl ?? ""]),
      ...data.lobbying.map(f => f.disclosureUrl ?? "")
    ]),
    dollars: dollarValues(text)
  }
}

/** The parts of a brief that come straight from the data. */
export function deterministicParts(data: BriefData) {
  const { bill, testimony: t } = data
  const items = t.testimony
  const counts: Record<Position, number> = { support: 0, oppose: 0, neutral: 0 }
  const byKind: Record<Kind, number> = {
    organization: 0,
    legislator: 0,
    individual: 0,
    private: 0
  }
  for (const x of items) {
    if (x.position in counts) counts[x.position]++
    byKind[kindOf(x.authorRole)]++
  }
  const groups = nearDuplicateGroups(items)
  const byId = new Map(items.map(x => [x.id, x]))
  const formLetterGroups = groups
    .filter(g => g.length >= 3)
    .map(g => {
      const first = byId.get(g[0])!
      return {
        size: g.length,
        position: first.position,
        preview: first.content.slice(0, 200)
      }
    })

  const byPosition = { support: 0, oppose: 0, neutral: 0, none: 0 }
  for (const f of data.lobbying) byPosition[f.positionGroup]++

  const history = bill.history
  const notes = [
    "Testimony counts are submissions made through MAPLE, not public opinion. Committees receive testimony MAPLE never sees.",
    `Bill text as malegislature.gov served it${
      bill.fetchedAt ? ` on ${bill.fetchedAt.slice(0, 10)}` : ""
    }.`
  ]
  if (history.some(h => NEW_DRAFT.test(h.action)))
    notes.push(
      "The history shows a new draft or substitution. malegislature.gov can still serve the text from before the change, so check the current text there before relying on the summary."
    )
  if (t.truncated)
    notes.push("Only the newest 500 testimony submissions were read.")
  if (data.laws.some(l => l.status === "unavailable"))
    notes.push(
      "malegislature.gov didn't answer for some General Laws sections; they're linked without their current text."
    )
  if (data.lobbying.length > 0)
    notes.push(
      "Lobbying positions are as filers reported them. Disclosures are filed twice a year, so recent activity may be missing."
    )
  notes.push(
    "Not in this version: searching hearing transcripts, other states' bills, news coverage and cost estimates."
  )

  const billWords = bill.documentText ?? ""
  return {
    facts: {
      legislationType: bill.legislationType,
      primarySponsor: bill.primarySponsor,
      cosponsors: bill.cosponsors,
      committee: bill.currentCommittee?.name ?? null,
      pinslip: bill.pinslip,
      mapleSummary: bill.summary,
      latestAction: history.at(-1) ?? null,
      recentActions: history.slice(-6).reverse(),
      textAsOf: bill.fetchedAt,
      url: bill.url,
      mapleUrl: `/bills/${bill.court}/${bill.id}`
    },
    laws: data.laws.map(({ text: _text, ...rest }) => rest),
    hearings: data.hearings,
    testimony: {
      total: items.length,
      counts,
      byKind,
      conferenceInputs: t.conferenceInputs,
      truncated: t.truncated,
      formLetterGroups
    },
    lobbying: {
      total: data.lobbying.length,
      clients: new Set(data.lobbying.map(f => f.clientName)).size,
      byPosition,
      filings: [...data.lobbying]
        .sort((a, b) => (b.periodEnd ?? "").localeCompare(a.periodEnd ?? ""))
        .slice(0, 25)
    },
    related: data.similar.map(b => ({
      id: b.id,
      court: b.court,
      title: b.title,
      primarySponsor: b.primarySponsor,
      committee: b.currentCommittee?.name ?? null,
      latestAction: b.history.at(-1)?.action ?? null,
      textSimilarity:
        billWords && b.documentText
          ? Math.round(textSimilarity(billWords, b.documentText) * 100) / 100
          : null,
      mapleUrl: `/bills/${b.court}/${b.id}`
    })),
    notes,
    groups
  }
}

// --- Model sections ----------------------------------------------------------------

export const BRIEF_SYSTEM = `You write two sections of a research brief on a Massachusetts bill for legislative staff. Use only the material in the user message: the bill's text, the current text of General Laws sections it names, and testimony submitted through MAPLE.

Return only JSON: {"whatItDoes": [string, ...], "themes": [{"theme": string, "testimonyIds": [string, ...], "quote": {"testimonyId": string, "text": string} | null}, ...]}

whatItDoes: 3 to 6 plain-language sentences on what the bill would change, compared with the current law where it is given. Describe; never evaluate, praise or criticize. Name a General Laws section only as "chapter N, section M", and only if it appears in the material. Give a dollar amount only as it appears in the bill text. No links, no other bills.

themes: up to 5 distinct arguments made in the testimony, one short sentence each, with the ids of every testimony item that makes it. Quote only items marked "quotable": copy at most 40 consecutive words exactly as written, or use null. Paraphrase everyone else. If there is no testimony, return [].

Never call testimony "public opinion" or say what most people think. Do not recommend a position or a vote.`

const ModelOutput = z.object({
  whatItDoes: z.array(z.string()).catch([]),
  themes: z
    .array(
      z.object({
        theme: z.string(),
        testimonyIds: z.array(z.string()).catch([]),
        quote: z
          .object({ testimonyId: z.string(), text: z.string() })
          .nullable()
          .optional()
          .catch(null)
      })
    )
    .catch([])
})
type ModelOutput = z.infer<typeof ModelOutput>

/** The model's JSON, from a reply that may wrap it in a code fence. */
export function parseModelJson(text: string): ModelOutput {
  const start = text.indexOf("{")
  const end = text.lastIndexOf("}")
  if (start < 0 || end < start) throw new Error("No JSON in the model reply")
  return ModelOutput.parse(JSON.parse(text.slice(start, end + 1)))
}

export function modelInput(data: BriefData, groups: string[][]): string {
  const sameText = new Map<string, number>()
  const hidden = new Set<string>()
  for (const g of groups) {
    sameText.set(g[0], g.length)
    g.slice(1).forEach(id => hidden.add(id))
  }
  const text = data.bill.documentText ?? ""
  return JSON.stringify({
    bill: {
      id: data.bill.id,
      title: data.bill.title,
      text: text.slice(0, BILL_TEXT_CHARS) || "(no text available)",
      textCutOff: text.length > BILL_TEXT_CHARS
    },
    generalLaws: data.laws
      .filter(l => l.status === "found" && l.text)
      .map(l => ({
        citation: `chapter ${l.chapter}, section ${l.section}`,
        name: l.name,
        repealed: l.isRepealed,
        currentText: l.text!.slice(0, LAW_TEXT_CHARS)
      })),
    testimony: data.testimony.testimony
      .filter(x => !hidden.has(x.id))
      .slice(0, MAX_TESTIMONY_TO_MODEL)
      .map(x => ({
        id: x.id,
        position: x.position,
        from: quotable(x.authorRole)
          ? x.authorDisplayName ?? kindOf(x.authorRole)
          : "a resident",
        quotable: quotable(x.authorRole),
        ...(sameText.has(x.id) && {
          submittedWithNearlyTheSameTextBy: sameText.get(x.id)
        }),
        text: x.content.slice(0, TESTIMONY_CHARS)
      }))
  })
}

/** Keeps what passes the checks; reports what didn't. */
export function checkModelOutput(
  out: ModelOutput,
  data: BriefData,
  groups: string[][]
) {
  const allowed = allowedFrom(data)
  const removedSentences: Brief["checks"]["removedSentences"] = []
  const keep = (sentence: string) => {
    const problems = sentenceProblems(sentence, allowed)
    if (problems.length) removedSentences.push({ sentence, problems })
    return problems.length === 0
  }

  const whatItDoes = out.whatItDoes
    .flatMap(splitSentences)
    .filter(keep)
    .slice(0, 8)

  const byId = new Map(data.testimony.testimony.map(x => [x.id, x]))
  const groupSize = new Map<string, number>()
  for (const g of groups) groupSize.set(g[0], g.length)
  let droppedThemes = 0
  let droppedQuotes = 0
  const themes: Brief["testimony"]["themes"] = []
  for (const th of out.themes.slice(0, 5)) {
    const cited = [...new Set(th.testimonyIds)].filter(id => byId.has(id))
    if (!cited.length || !th.theme.trim() || !keep(th.theme.trim())) {
      droppedThemes++
      continue
    }
    const positions = new Set(cited.map(id => byId.get(id)!.position))
    let quote: Brief["testimony"]["themes"][number]["quote"] = null
    if (th.quote) {
      const source = byId.get(th.quote.testimonyId)
      const text =
        source && quotable(source.authorRole)
          ? verbatimQuote(th.quote.text, source.content)
          : null
      if (text && keep(text))
        quote = { text, author: source!.authorDisplayName }
      else droppedQuotes++
    }
    themes.push({
      theme: th.theme.trim(),
      position: positions.size === 1 ? [...positions][0] : "mixed",
      submissions: cited.reduce((n, id) => n + (groupSize.get(id) ?? 1), 0),
      quote
    })
  }
  return {
    whatItDoes,
    themes,
    checks: { removedSentences, droppedThemes, droppedQuotes }
  }
}

// --- Service ---------------------------------------------------------------------------

export class BriefBudgetError extends Error {
  constructor() {
    super("The monthly budget for research briefs has been reached")
  }
}

export type BriefDeps = {
  db: db.Queryable
  model: BaseChatModel
  modelName: string
  sources: BriefSources
  /** Tokens per month for all briefs together. */
  monthlyBudget: number
  /** The chat's overall cap, which briefs also count toward. */
  globalMonthlyBudget: number
}

/** The brief for a bill: from the cache when its sources haven't changed, else generated. Null if no such bill. */
export async function getBrief(
  deps: BriefDeps,
  billId: string,
  court?: number
): Promise<Brief | null> {
  const data = await gatherBriefData(deps.sources, billId, court)
  if (!data) return null
  const hash = sourcesHash(data, deps.modelName)
  const hit = (await cachedBrief(
    deps.db,
    data.bill.court,
    data.bill.id,
    hash
  ).catch(err => {
    console.error("brief cache read failed", err)
    return null
  })) as Brief | null
  if (hit) return { ...hit, cached: true }

  const cap =
    (await db.monthTokens(deps.db, BRIEF_USAGE_ID)) >= deps.monthlyBudget
      ? "briefs"
      : (await db.monthTokens(deps.db, null)) >= deps.globalMonthlyBudget
      ? "global"
      : null
  if (cap) {
    db.logCapReached(cap)
    throw new BriefBudgetError()
  }

  const brief = await buildBrief(deps, data, hash)
  if (brief.complete)
    await saveBrief(deps.db, data.bill.court, data.bill.id, hash, brief).catch(
      err => console.error("brief cache write failed", err)
    )
  return brief
}

export async function buildBrief(
  deps: BriefDeps,
  data: BriefData,
  hash: string
): Promise<Brief> {
  const { groups, ...parts } = deterministicParts(data)
  let written: ReturnType<typeof checkModelOutput> | null = null
  try {
    const reply = await deps.model.invoke([
      new SystemMessage(BRIEF_SYSTEM),
      new HumanMessage(modelInput(data, groups))
    ])
    const tokens = reply.usage_metadata?.total_tokens ?? 0
    if (tokens > 0)
      await db
        .addUsage(deps.db, BRIEF_USAGE_ID, tokens)
        .catch(err => console.error("usage write failed", err))
    written = checkModelOutput(parseModelJson(reply.text), data, groups)
  } catch (err) {
    console.error("brief model sections failed", err)
  }
  return {
    billId: data.bill.id,
    court: data.bill.court,
    title: data.bill.title,
    generatedAt: new Date().toISOString(),
    model: deps.modelName,
    version: BRIEF_VERSION,
    sourcesHash: hash,
    cached: false,
    complete: written !== null,
    ...parts,
    whatItDoes: written?.whatItDoes ?? [],
    testimony: { ...parts.testimony, themes: written?.themes ?? [] },
    notes: written
      ? parts.notes
      : [
          "The AI-written sections couldn't be generated this time. Everything else comes straight from the records.",
          ...parts.notes
        ],
    checks: written?.checks ?? {
      removedSentences: [],
      droppedThemes: 0,
      droppedQuotes: 0
    }
  }
}

/** Gemini on Vertex AI for briefs, asked for JSON. Same model as the chat. */
export function briefModelFromEnv(): BaseChatModel {
  if (!process.env.CHAT_MODEL) throw new Error("CHAT_MODEL is not set")
  return new ChatVertexAI({
    model: process.env.CHAT_MODEL,
    location: process.env.VERTEX_LOCATION ?? "global",
    platformType: "gcp",
    responseMimeType: "application/json"
  })
}

export function briefServiceFromEnv(pool: db.Queryable) {
  const deps: BriefDeps = {
    db: pool,
    model: briefModelFromEnv(),
    modelName: process.env.CHAT_MODEL!,
    sources: directSources(),
    monthlyBudget: Number(process.env.BRIEF_MONTHLY_TOKEN_BUDGET ?? 1_000_000),
    globalMonthlyBudget: Number(
      process.env.GLOBAL_MONTHLY_TOKEN_BUDGET ?? 2_000_000
    )
  }
  return (billId: string, court?: number) => getBrief(deps, billId, court)
}
