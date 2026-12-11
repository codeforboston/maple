import { SearchClient } from "typesense"
import {
  fetchHearingData,
  fetchTranscriptionData,
  Paragraph
} from "components/hearing/hearing"
import { maple } from "components/links"
import { getServerConfig } from "components/search/common"
import type { Issue } from "./issues"

/** A hearing as the tour shows it: a group of bills a committee heard
 * together. */
export type TourHearing = {
  /** The Legislature's number for the hearing, as in its page's address. */
  id: number
  court: number
  /** In milliseconds. */
  startsAt: number
  committee: string | null
  committeeCode: string | null
  /** The committee's own name for what the hearing covered, or "" where it
   * gave none. */
  label: string
  /** The bills on its agenda, by id ("H1234"). */
  billIds: string[]
  hasVideo: boolean
}

/** A bill as the search returns it: the fields a choice shows. */
export type BillRecord = {
  number: string
  title: string
  /** The plain-language description written by AI, where a bill has one. */
  summary?: string
  currentCommittee?: string
  /** In milliseconds. */
  nextHearingAt?: number
  testimonyCount: number
  /** How many pieces of its testimony take each position. */
  endorseCount?: number
  opposeCount?: number
  neutralCount?: number
  primarySponsor?: string
  /** How many have signed on, the lead sponsor included (the bill's list of
   * co-sponsors has the lead sponsor in it). */
  cosponsorCount?: number
}

/** A hearing as the hearings search stores it (functions/src/hearings). */
type HearingRecord = {
  id: string
  eventId: number
  startsAt: number
  committeeCode?: string
  committeeName?: string
  description?: string
  agendaTopics: string[]
  billNumbers: string[]
  court: number
  hasVideo: boolean
}

const HEARING_FIELDS =
  "id,eventId,startsAt,committeeCode,committeeName,description,agendaTopics,billNumbers,court,hasVideo"
export const BILL_FIELDS =
  "number,title,summary,currentCommittee,nextHearingAt,testimonyCount,endorseCount,opposeCount,neutralCount,primarySponsor,cosponsorCount"

/** As many results as the search gives at once. */
export const PAGE = 250

/** A description short enough to stand in for a hearing's missing title;
 * longer ones are notices, not names. */
const LABEL_LENGTH = 90

/** How many of MAPLE's topics describe a group of bills. */
const ABOUT = 3

/**
 * The committee's name for what a hearing covered, tidied: its agenda's
 * topics (one, for nearly every hearing), without a repeat, a "Topic:" in
 * front or a full stop behind, and starting with a capital. Where the agenda
 * names none, the hearing's description if it is short enough to be a name.
 */
export const hearingLabel = (topics: string[], description?: string) => {
  const tidy = (text: string) =>
    text
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^topic:\s*/i, "")
      .replace(/\.$/, "")
      .trim()
  const seen = new Set<string>()
  const named = topics.map(tidy).filter(topic => {
    const key = topic.toLowerCase()
    if (!topic || seen.has(key)) return false
    seen.add(key)
    return true
  })
  const described = tidy(description ?? "")
  const label =
    named.length > 0
      ? named.join(" / ")
      : described.length <= LABEL_LENGTH
      ? described
      : ""
  return label.charAt(0).toUpperCase() + label.slice(1)
}

const toHearing = (record: HearingRecord): TourHearing => ({
  id: record.eventId,
  court: record.court,
  startsAt: record.startsAt,
  committee: record.committeeName?.trim() || null,
  committeeCode: record.committeeCode ?? null,
  label: hearingLabel(record.agendaTopics ?? [], record.description),
  billIds: Array.from(new Set(record.billNumbers ?? [])),
  hasVideo: Boolean(record.hasVideo)
})

/** Every bill a list of hearings heard, once each. */
export const billIdsOf = (hearings: TourHearing[]) =>
  Array.from(new Set(hearings.flatMap(hearing => hearing.billIds)))

/** Hearings with the most bills first, and the earlier first among equals:
 * a committee's main hearings come ahead of its handfuls of late bills. */
export const bySize = (hearings: TourHearing[]) =>
  [...hearings].sort(
    (a, b) => b.billIds.length - a.billIds.length || a.startsAt - b.startsAt
  )

// The site's own search server, asked directly: the tour needs a hearing's
// bills and a committee's hearings whole, not a page of results at a time.
let client: SearchClient | undefined
const searchClient = () =>
  (client ??= new SearchClient({
    ...getServerConfig(),
    connectionTimeoutSeconds: 10
  }))

export type Found<T> = {
  found: number
  hits?: { document: T }[]
  facet_counts?: {
    field_name: string
    counts: { value: string; count: number }[]
  }[]
  error?: string
}

/** One or more searches in one request. A search the server refuses fails
 * them all, so a list is never quietly short. */
export async function query<T>(searches: object[]): Promise<Found<T>[]> {
  // The client's own type for the answer depends on the shape of each
  // search; the tour reads the few parts above.
  const { results } = (await searchClient().multiSearch.perform({
    searches
  } as any)) as unknown as { results: Found<T>[] }
  for (const result of results) {
    if (result.error) throw new Error(result.error)
  }
  return results
}

/**
 * The hearings on an issue in a session that had bills on their agendas:
 * those of the issue's own committees, and those other committees held that
 * the issue lists (./issues.ts).
 */
export async function listIssueHearings(issue: Issue, court: number) {
  const committees = `committeeCode:=[${issue.committees.join(",")}]`
  const also = issue.also?.length
    ? ` || id:=[${issue.also.map(id => `hearing-${id}`).join(",")}]`
    : ""
  const [result] = await query<HearingRecord>([
    {
      collection: "hearings",
      q: "*",
      filter_by: `court:=${court} && (${committees}${also})`,
      sort_by: "startsAt:asc",
      per_page: PAGE,
      include_fields: HEARING_FIELDS
    }
  ])
  const hearings = (result.hits ?? [])
    .map(hit => toHearing(hit.document))
    .filter(hearing => hearing.billIds.length > 0)
  const isOwn = (hearing: TourHearing) =>
    hearing.committeeCode !== null &&
    issue.committees.includes(hearing.committeeCode)
  return {
    own: hearings.filter(isOwn),
    also: hearings.filter(hearing => !isOwn(hearing))
  }
}

/** One hearing, by the Legislature's number for it. */
export async function getHearing(id: number): Promise<TourHearing | null> {
  const [result] = await query<HearingRecord>([
    {
      collection: "hearings",
      q: "*",
      filter_by: `id:=hearing-${id}`,
      per_page: 1,
      include_fields: HEARING_FIELDS
    }
  ])
  const record = result.hits?.[0]?.document
  return record ? toHearing(record) : null
}

/**
 * Bills by their ids, as the bill search has them, and the topics MAPLE files
 * most of them under (the names alone, without their categories).
 */
export async function listBills(
  court: number,
  ids: string[]
): Promise<{ bills: BillRecord[]; about: string[] }> {
  if (ids.length === 0) return { bills: [], about: [] }
  const pages = Math.ceil(ids.length / PAGE)
  const results = await query<BillRecord>(
    Array.from({ length: pages }, (_, page) => ({
      collection: "bills",
      q: "*",
      filter_by: `court:=${court} && number:=[${ids.join(",")}]`,
      per_page: PAGE,
      page: page + 1,
      include_fields: BILL_FIELDS,
      ...(page === 0 && { facet_by: "topics.lvl1", max_facet_values: ABOUT })
    }))
  )
  const topics = results[0].facet_counts?.find(
    facet => facet.field_name === "topics.lvl1"
  )
  return {
    bills: results.flatMap(result =>
      (result.hits ?? []).map(hit => hit.document)
    ),
    // The index spells a topic "Category > Topic".
    about: (topics?.counts ?? []).map(({ value }) =>
      value.slice(value.indexOf(" > ") + 3)
    )
  }
}

/** How many of a session's bills have a hearing still to come, among those
 * filed under the given topics (as the index spells them) if any are given. */
export async function countUpcomingHearings(
  court: number,
  topics: string[] = []
) {
  const onTopics = topics.length
    ? ` && topics.lvl1:=[${topics.map(topic => `\`${topic}\``).join(",")}]`
    : ""
  const [result] = await query<BillRecord>([
    {
      collection: "bills",
      q: "*",
      filter_by: `court:=${court} && nextHearingAt:>=${Date.now()}${onTopics}`,
      per_page: 0
    }
  ])
  return result.found
}

/** The transcript of one of a hearing's videos, as paragraphs in order. */
export type HearingTranscript = {
  /** Which of the hearing's videos it is of, counting from zero. */
  video: number
  paragraphs: Paragraph[]
}

/** The transcripts of a hearing's videos, through the loaders the hearing's
 * own page uses. A video without a transcript has no paragraphs. */
export async function loadTranscripts(
  hearingId: number
): Promise<HearingTranscript[]> {
  const hearing = await fetchHearingData(String(hearingId))
  return Promise.all(
    (hearing?.videos ?? []).map(async ({ transcriptionId }, video) => ({
      video,
      paragraphs: transcriptionId
        ? await fetchTranscriptionData(transcriptionId)
        : []
    }))
  )
}

/** A moment in a hearing when a bill was named. */
export type Mention = {
  video: number
  /** Where the paragraph starts in the video, in milliseconds. */
  start: number
  /** The words around the bill's name. */
  excerpt: string
}

/**
 * How a bill's number is said and transcribed: "H.94", "H 94", "HB 94",
 * "House 94", "House Bill 94", "House Bill No. 94", and the same for the
 * Senate. The letters alone count only as capitals, so that "it's 35" is not
 * S.35. The first group is whatever comes before the name, which must not be
 * a letter, a digit or an apostrophe, and nothing of the kind may follow
 * ("H1B" is not H.1, nor "S 350" S.35). A count of votes is not a bill
 * either ("passed the Senate 37 to 2"). Only bills numbered "H" or "S" have
 * a pattern; dockets and the rest are not named this way.
 */
export const mentionPattern = (billId: string) => {
  const parts = /^([HS])(\d+)$/.exec(billId)
  if (!parts) return null
  const chamber = parts[1] === "H" ? "H|HB|[Hh]ouse" : "S|SB|[Ss]enate"
  // A long number is sometimes written with its comma, "1,234".
  const number =
    parts[2].length > 3
      ? `${parts[2].slice(0, -3)},?${parts[2].slice(-3)}`
      : parts[2]
  return new RegExp(
    `(^|[^A-Za-z0-9'’])(?:${chamber})\\.?(?:\\s+[Bb]ill)?\\s*(?:(?:[Nn]o\\.?|[Nn]umber)\\s*)?${number}(?![A-Za-z0-9])(?!\\s*(?:to|-|–)\\s*\\d)`
  )
}

/** As much of a paragraph as an excerpt quotes. */
const EXCERPT_LENGTH = 300

/** How far apart two quoted moments are at least, in milliseconds, so that
 * they are more likely two speakers than one. */
const APART = 90 * 1000

/**
 * The words around a place in a paragraph: from the start of its sentence,
 * as far as an excerpt goes, cut at a word. Starting at the sentence that
 * names the bill, rather than the paragraph, keeps out what a speaker said
 * about themselves first, such as where they live.
 */
export const excerptAt = (text: string, index: number) => {
  const words = text.replace(/\s+/g, " ").trim()
  // The place, counted in the text as its spaces were just tidied.
  const at = text.slice(0, index).replace(/\s+/g, " ").replace(/^ /, "").length
  // The sentence the place is in starts after the last full stop before it.
  const sentence = Math.max(
    words.lastIndexOf(". ", at),
    words.lastIndexOf("? ", at),
    words.lastIndexOf("! ", at)
  )
  const from = sentence < 0 ? 0 : sentence + 2
  const lead = from > 0 ? "… " : ""
  const rest = words.slice(from)
  if (rest.length <= EXCERPT_LENGTH) return `${lead}${rest}`
  const cut = rest.slice(0, EXCERPT_LENGTH)
  const end = cut.lastIndexOf(" ")
  return `${lead}${cut.slice(0, end > 0 ? end : EXCERPT_LENGTH).trimEnd()}…`
}

/** Every paragraph of a hearing's transcripts that names a bill, in order. */
export const findMentions = (
  transcripts: HearingTranscript[],
  billId: string
): Mention[] => {
  const pattern = mentionPattern(billId)
  if (!pattern) return []
  return transcripts.flatMap(({ video, paragraphs }) =>
    paragraphs.flatMap(paragraph => {
      const found = pattern.exec(paragraph.text)
      return found
        ? [
            {
              video,
              start: paragraph.start,
              // Past whatever came before the name.
              excerpt: excerptAt(paragraph.text, found.index + found[1].length)
            }
          ]
        : []
    })
  )
}

/**
 * Words that mark a speaker taking a side on a bill, rather than naming it in
 * passing (as a chair reading the agenda does).
 */
const STANCE =
  /\b(support|supports|supporting|oppose|opposes|opposed|opposition|testify|testifying|urge|urging|in favor|favorabl[ey]|concerns?|against|ask you|asking you|pass this|report)\b/i

/**
 * A few of a bill's mentions to quote, from different stretches of the
 * hearing, in the order they were said. Mentions close together (within a
 * minute and a half of the first, in the same video) are one stretch,
 * usually one speaker, and one of them stands for it: one where the speaker
 * takes a side, and the fullest, since the first is often the chair calling
 * a witness ("Is Deb here?"). Stretches where someone takes a side come
 * before those where the bill is only named, such as the agenda read aloud.
 */
export const spreadOut = (mentions: Mention[], count: number) => {
  const stretches: Mention[][] = []
  for (const mention of mentions) {
    const stretch = stretches[stretches.length - 1]
    if (
      stretch &&
      mention.video === stretch[0].video &&
      mention.start - stretch[0].start < APART
    )
      stretch.push(mention)
    else stretches.push([mention])
  }
  // In each stretch, the paragraph that takes a side, and the fullest.
  const weight = (mention: Mention) =>
    (STANCE.test(mention.excerpt) ? 1e6 : 0) + mention.excerpt.length
  const fullest = stretches.map(stretch =>
    stretch.reduce((best, mention) =>
      weight(mention) > weight(best) ? mention : best
    )
  )
  const sided = fullest.filter(mention => STANCE.test(mention.excerpt))
  const named = fullest.filter(mention => !STANCE.test(mention.excerpt))
  return [...sided, ...named]
    .slice(0, count)
    .sort((a, b) => a.video - b.video || a.start - b.start)
}

/** How many times each of some bills was named at a hearing. */
export const countMentions = (
  transcripts: HearingTranscript[],
  billIds: string[]
): Record<string, number> =>
  Object.fromEntries(
    billIds.map(id => [id, findMentions(transcripts, id).length])
  )

/** Whether any of a hearing's videos has a transcript. */
export const hasTranscript = (transcripts: HearingTranscript[]) =>
  transcripts.some(({ paragraphs }) => paragraphs.length > 0)

/**
 * A hearing's page, at a moment in its video if one is given. The page plays
 * its first video from the second in its address (?t=); a moment in a later
 * video has no address of its own, so it gets the page alone.
 */
export const hearingHref = (id: number, moment?: Mention) =>
  moment && moment.video === 0
    ? `${maple.hearing({ eventId: id })}?t=${Math.floor(moment.start / 1000)}`
    : maple.hearing({ eventId: id })

/** A moment as a clock reads it, "18:51" or "1:54:33". */
export const clockTime = (milliseconds: number) => {
  const seconds = Math.floor(milliseconds / 1000)
  const two = (n: number) => String(n).padStart(2, "0")
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds % 60)}`
    : `${minutes}:${two(seconds % 60)}`
}
