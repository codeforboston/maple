import type { ConferenceStatus } from "functions/src/conferences/types"

/** The kinds of law the page sorts a session's acts into. */
export const LAW_TYPES = [
  "local",
  "employee",
  "statewide",
  "budget",
  "commemorative",
  "borrowing",
  "ballot"
] as const

export type LawType = (typeof LAW_TYPES)[number]

/** One act in the session laws: chapter `chapter` of the Acts of `year`. */
export type SessionLaw = {
  year: number
  chapter: number
  /** The approval date the Legislature lists for the act ("2025-11-26"). */
  approved: string
  type: LawType
  /** For a local law, the cities, towns or districts it names. */
  places: string[]
  /** A short description written for MAPLE, not the act's official title. */
  summary: string
}

/** An annual budget, with the range of its outside sections. */
export type SessionBudget = {
  fiscalYear: string
  year: number
  chapter: number
  approved: string
  firstSection: number
  lastSection: number
  /** The state budget site's list of the budget's outside sections. */
  sectionsUrl: string
}

/** A session's laws, as stored in components/wrapped/data. */
export type SessionLawData = {
  court: number
  /** When the Legislature's lists were read ("2026-12-11"). */
  readOn: string
  /** The Legislature's session law list for each year. */
  sources: Record<string, string>
  laws: SessionLaw[]
  budgets: SessionBudget[]
}

/** A conference committee, as the page lists it. */
export type WrappedConference = {
  id: string
  court: number
  name: string
  status: ConferenceStatus
}

export type WrappedPageProps = {
  data: SessionLawData
  /** Null where the conferences could not be loaded. */
  conferences: WrappedConference[] | null
}

/** What the explorer narrows the laws to. */
export type LawFilters = {
  type?: LawType
  place?: string
  /** A month, "2026-08". */
  month?: string
  /** Words to find in a law's description, place or chapter. */
  q?: string
}

export type LawSort = "newest" | "oldest"
