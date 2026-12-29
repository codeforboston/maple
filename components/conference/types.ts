import type { Branch } from "../../functions/src/common"
import { conferenceName, isSitting } from "../../functions/src/shared"
import type {
  ConferenceAddressedBy,
  ConferenceOutcome,
  ConferenceStatus
} from "../../functions/src/conferences/types"
import type { EventSummary } from "../db/events"
import { flags } from "../featureFlags"

/** The chambers in the order every view shows them: Senate first. */
export const CHAMBERS = ["Senate", "House"] as const

/** A conference as the page and the rail show it: the fields the detail
 * page reads, serialisable as props. */
export type ConferenceSummary = {
  id: string
  court: number
  name: string | null
  title: string
  senateBillId: string
  houseBillId: string
  /** The bill testimony on the conference is filed against. */
  canonicalBillId: string
  status: ConferenceStatus
  /** False where we haven't written the conference up yet. */
  covered: boolean
  /** The conference report's bill, once one is filed. */
  reportBillId: string | null
  /** How many conferees each chamber appointed, from the appointment rather
   * than the members we could resolve. */
  confereeCounts: { senate: number; house: number }
  /** When the analysis was last checked against the bill texts
   * ("2026-11-18"), or null where it doesn't say. */
  analysisUpdatedAt: string | null
  milestones: ConferenceMilestones
}

/** What the status line under the title says of a conference that no longer
 * sits, each null where it doesn't say: the day the Legislature finished
 * with the report and the day the governor signed it ("2026-12-10"), the act
 * it became ("Chapter 113 of the Acts of 2026"), and why one produced no
 * law. */
export type ConferenceMilestones = {
  passedOn: string | null
  signedOn: string | null
  chapter: string | null
  endedNote: string | null
}

/** A conferee with the member document resolved and their seat on the map
 * found, or null where the map has no cell for their district. */
export type ConfereeView = {
  memberCode: string
  branch: Branch
  chair: boolean
  name: string
  party: string
  district: string
  seat: string | null
}

/** The key a conferee answers to on the map, the lists and the table: their
 * seat, or their member code where the map has no cell for them. */
export const personKey = (c: ConfereeView) => c.seat ?? c.memberCode

/** A linked hearing, without its videos. */
export type HearingView = Pick<EventSummary, "id" | "eventId" | "startsAt">

/** One point the chambers disagree on; a chamber's text is null where its
 * bill has nothing on it. Once a report is filed, how the law resolved it. */
export type DifferenceView = {
  heading: string
  senate: string | null
  house: string | null
  notes: Record<string, string[]>
  outcome: ConferenceOutcome | null
  edited: string | null
  addressedBy: ConferenceAddressedBy | null
  resolution: string | null
  law: string | null
  why: string | null
}

/** One point where the two texts match. */
export type SimilarityView = {
  heading: string
  body: string
}

export type ConferencePageProps = {
  conference: ConferenceSummary
  conferences: ConferenceSummary[]
  conferees: ConfereeView[]
  hearings: HearingView[]
  /** What the bill is, in markdown; null where none is written. */
  gist: string | null
  differences: DifferenceView[]
  similarities: SimilarityView[]
  /** Published input on the conference, as the testimony triggers count it. */
  testimonyCount: number
}

/** The index: every conference, active first, with its conferees by
 * conference id. */
export type ConferenceIndexProps = {
  conferences: ConferenceSummary[]
  conferees: Record<string, ConfereeView[]>
}

/** The short name where there is one, else the act title. */
export { conferenceName }

type Named = { name?: string | null; title: string }

/** Whether the site shows a conference: one still sitting always, one no
 * longer taking input only behind the closedConferences flag. */
export const isShown = (c: Pick<ConferenceSummary, "status">) =>
  isSitting(c) || flags().closedConferences

/** Alphabetical by the name a conference goes by. */
export const byName = (a: Named, b: Named) =>
  conferenceName(a).localeCompare(conferenceName(b))

/** The ordering the rail uses: still sitting first, then finished. */
export const byActivity = (a: ConferenceSummary, b: ConferenceSummary) =>
  Number(isSitting(b)) - Number(isSitting(a)) || byName(a, b)

/** The conference the landing's button opens. */
export type ConferenceLanding = Pick<ConferenceSummary, "court" | "id">
