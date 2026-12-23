import * as admin from "firebase-admin"
import {
  currentCourt,
  findLegislators,
  getBillHearings,
  getBillLobbying,
  getBillStatus,
  getBillVotes,
  getHearing,
  getHearingTranscript,
  getSponsoredBills,
  listSponsors,
  searchBills,
  searchHearingTranscripts,
  searchHearings,
  searchTestimony
} from "../../mcp-server/queries"

/** The bill shape the model and the chat's bill cards read. */
export type BillHit = {
  id: string
  court: number
  title: string | null
  primarySponsor: string | null
  summary: string | null
  committee: string | null
  testimonyCounts: { support: number; oppose: number; neutral: number }
  /** The last entry in the bill's history. A bill folded into a new draft says so here ("Accompanied a new draft, see S2549"); get_bill follows it. */
  latestAction: { date: string | null; action: string } | null
}

export type TestimonyHit = {
  id: string
  billId: string
  court: number
  position: string
  authorDisplayName: string | null
  publishedAt: string | null
  contentPreview: string
}

/** Runs one of MAPLE's MCP tool queries and returns its result. */
export type McpCall = (
  name: string,
  args: Record<string, unknown>
) => Promise<unknown>

const direct: Record<string, (args: unknown) => Promise<unknown>> = {
  search_bills: searchBills,
  search_testimony: searchTestimony,
  list_sponsors: listSponsors,
  current_court: () => currentCourt(),
  get_bill: getBillStatus,
  get_bill_hearings: getBillHearings,
  get_bill_lobbying: getBillLobbying,
  get_bill_votes: getBillVotes,
  get_sponsored_bills: getSponsoredBills,
  find_legislators: findLegislators,
  search_hearings: searchHearings,
  get_hearing: getHearing,
  search_hearing_transcripts: searchHearingTranscripts,
  get_hearing_transcript: getHearingTranscript
}

/** The MCP tools the chat can call in-process; the MCP server registers each under the same name. */
export const DIRECT_TOOLS = Object.keys(direct)

/** Runs the MCP server's queries in-process, against the Firestore of this service's project. */
export function directCaller(): McpCall {
  if (!admin.apps.length) admin.initializeApp()
  return async (name, args) => {
    const query = direct[name]
    if (!query) throw new Error(`Unknown MAPLE tool ${name}`)
    return query(args)
  }
}

/** A Firestore Timestamp, or null. */
const isoFrom = (t: any): string | null => t?.toDate?.().toISOString() ?? null

export function mcpBill(b: any): BillHit {
  return {
    id: b.id,
    court: b.court,
    title: b.title?.trim() ?? null,
    primarySponsor: b.primarySponsor ?? null,
    summary: b.summary ? b.summary.trim().slice(0, 300) : null,
    committee: b.currentCommittee?.name ?? null,
    testimonyCounts: {
      support: b.endorseCount ?? 0,
      oppose: b.opposeCount ?? 0,
      neutral: b.neutralCount ?? 0
    },
    latestAction: b.latestAction
      ? {
          date: b.latestAction.Date ?? null,
          action: b.latestAction.Action ?? ""
        }
      : null
  }
}

// Drops `path`: it carries the author's Firebase uid.
export function mcpTestimony(t: any): TestimonyHit {
  return {
    id: t.id,
    billId: t.billId,
    court: t.court,
    position: t.position === "endorse" ? "support" : t.position,
    authorDisplayName: t.authorDisplayName ?? null,
    publishedAt: isoFrom(t.publishedAt),
    contentPreview: t.contentPreview ?? ""
  }
}
