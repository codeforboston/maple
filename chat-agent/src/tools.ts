import { tool, type ToolRuntime } from "langchain"
import { z } from "zod"
import * as db from "./db"
import { mcpBill, mcpTestimony, type McpCall } from "./mcp"

// Queries ≤ 500 chars, limit ≤ 8, ISO dates. user_id never appears in a schema.
const query = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .describe("What to search for, in plain words")
const limit = z
  .number()
  .int()
  .min(1)
  .max(8)
  .default(5)
  .describe("Maximum results (1-8)")
// A plain string: Gemini rejects the $ref a reused or union schema would emit.
const isoDate = () =>
  z
    .string()
    .refine(
      v => /^\d{4}-\d{2}-\d{2}/.test(v) && !isNaN(Date.parse(v)),
      "ISO date, e.g. 2026-10-01"
    )
    .describe("ISO date, e.g. 2026-10-01")

/** Bill, testimony and sponsor search run MAPLE's MCP tool queries; memory search uses our own db. */
export type ToolDeps = { db: db.Queryable; embed: db.EmbedFn; mcp: McpCall }

/** A Firebase uid, verified by the site before it reaches this service. */
export const UserId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)

const json = (v: unknown) => JSON.stringify(v)

// A plain string, normalized in the tool: "H.4746", "h 4746" and "H4746" all work.
const billIdArg = z
  .string()
  .trim()
  .min(2)
  .max(12)
  .describe("Bill number, e.g. H4746 or S.2581")

/** "H.4746" → "H4746"; null when it isn't a bill number. */
export function billNumber(raw: string): string | null {
  const id = raw.toUpperCase().replace(/[^A-Z0-9]/g, "")
  return /^(H|S|HD|SD)\d{1,5}$/.test(id)
    ? id.replace(/^([A-Z]+)0+/, "$1")
    : null
}

const notABill = (raw: string) =>
  `"${raw}" isn't a bill number like H4746 or S2581.`

/**
 * Lobbying filings on a bill, one row per client: what positions it reported,
 * through which firms, and its latest disclosure period. No dollar amounts:
 * an activity's amount is not money spent on this bill alone.
 */
export function lobbyingSummary(
  billId: string,
  court: number,
  filings: {
    clientName: string
    entityName: string
    position: string
    positionGroup: "support" | "oppose" | "neutral" | "none"
    periodEnd: string | null
  }[]
) {
  const clients = new Map<
    string,
    { positions: Set<string>; firms: Set<string>; latestPeriodEnd: string }
  >()
  for (const f of filings) {
    const c = clients.get(f.clientName) ?? {
      positions: new Set<string>(),
      firms: new Set<string>(),
      latestPeriodEnd: ""
    }
    c.positions.add(f.positionGroup)
    if (f.entityName) c.firms.add(f.entityName)
    if ((f.periodEnd ?? "") > c.latestPeriodEnd)
      c.latestPeriodEnd = f.periodEnd ?? ""
    clients.set(f.clientName, c)
  }
  // Counted by client, not by filing: one client can appear in many filings, so
  // filing counts overstate how many groups took a side.
  const clientsByPosition = { support: 0, oppose: 0, neutral: 0, none: 0 }
  for (const c of clients.values())
    for (const p of c.positions)
      clientsByPosition[p as keyof typeof clientsByPosition]++
  return {
    billId,
    filingCount: filings.length,
    clientCount: clients.size,
    clientsByPosition,
    note: "clientsByPosition counts clients, not filings. A client that reported different positions in different periods is counted under each.",
    byClient: [...clients.entries()]
      .sort(([, a], [, b]) =>
        b.latestPeriodEnd.localeCompare(a.latestPeriodEnd)
      )
      .slice(0, 30)
      .map(([client, c]) => ({
        client,
        positions: [...c.positions],
        firms: [...c.firms].slice(0, 3),
        latestPeriodEnd: c.latestPeriodEnd || null
      })),
    explorerUrl: `/lobbying/bills/${court}/${billId}`
  }
}

/** The Next.js runtime route sets it, as LangGraph context; tests may pass it in configurable. */
export function userIdFrom(runtime: {
  context?: unknown
  configurable?: Record<string, unknown>
}): string {
  const id =
    (runtime.context as { user_id?: unknown } | undefined)?.user_id ??
    runtime.configurable?.user_id
  if (typeof id !== "string" || !UserId.safeParse(id).success)
    throw new Error("configurable.user_id is missing or not a user id")
  return id
}

// shortcut: only query/limit/billId of mcp-server's filters are exposed; add topic/committee/court when evals need them.
export function buildTools(deps: ToolDeps) {
  const searchBills = tool(
    async ({ query, limit }, runtime: ToolRuntime) => {
      runtime.writer?.(`Searching bills for "${query}"`)
      const hits = (await deps.mcp("search_bills", { query, limit })) as any[]
      return json(hits.map(mcpBill))
    },
    {
      name: "search_bills",
      description:
        "Search Massachusetts bills by meaning. Bills named by number in the query (H.4746, S 2619) come first. Returns id, court, title, primary sponsor, a short summary, committee and testimonyCounts {support, oppose, neutral}.",
      schema: z.object({ query, limit })
    }
  )

  const searchTestimony = tool(
    async ({ query, billId, limit }, runtime: ToolRuntime) => {
      runtime.writer?.(`Reading testimony${billId ? ` on ${billId}` : ""}`)
      const hits = (await deps.mcp("search_testimony", {
        query,
        limit,
        ...(billId && { policyType: "bill", policyId: billId })
      })) as any[]
      return json(hits.map(mcpTestimony))
    },
    {
      name: "search_testimony",
      description:
        "Search public testimony residents and organizations submitted on bills. Optionally restrict to one bill id (e.g. H1234). Returns position (support/oppose/neutral), author, date and a 300-character preview.",
      schema: z.object({
        query,
        billId: z
          .string()
          .trim()
          .max(20)
          .optional()
          .describe("Only testimony on this bill id"),
        limit
      })
    }
  )

  const listSponsors = tool(
    async ({ query }, runtime: ToolRuntime) => {
      runtime.writer?.("Looking up sponsors")
      // mcp-server returns every sponsor in the session (~260), names only, with no name filter.
      const names = (await deps.mcp("list_sponsors", {})) as string[]
      const q = query?.toLowerCase()
      return json(names.filter(n => !q || n.toLowerCase().includes(q)))
    },
    {
      name: "list_sponsors",
      description:
        "List primary sponsors of bills in the current session, names only. Optionally filter by part of a legislator's name. For the bills a legislator filed, use get_sponsored_bills.",
      schema: z.object({
        query: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("Part of a sponsor's name")
      })
    }
  )

  const getBill = tool(
    async ({ billId }, runtime: ToolRuntime) => {
      const id = billNumber(billId)
      if (!id) return notABill(billId)
      runtime.writer?.(`Looking up ${id}`)
      const status = (await deps.mcp("get_bill", { billId: id })) as any
      if (!status) return `MAPLE has no bill ${id} in the current session.`
      const bills = [status.bill, ...status.laterVersions]
      return json({
        bills: bills.map((b, i) => ({
          ...b,
          handedOnTo: bills[i + 1]?.id ?? null
        })),
        currentVersion: bills[bills.length - 1].id,
        conference: status.conference
      })
    },
    {
      name: "get_bill",
      description:
        "Where one bill stands: its latest action and recent history, next hearing, and testifyUrl, MAPLE's form for testifying on it. If the bill was folded into a new draft or reprinted, follows it to the version that carries on (bills in order; currentVersion is the last) and reports the conference committee negotiating it, with its conferees and MAPLE page. Call it before saying whether a bill passed or where it is.",
      schema: z.object({ billId: billIdArg })
    }
  )

  const getBillHearings = tool(
    async ({ billId }, runtime: ToolRuntime) => {
      const id = billNumber(billId)
      if (!id) return notABill(billId)
      runtime.writer?.(`Checking hearings on ${id}`)
      const hearings = (await deps.mcp("get_bill_hearings", {
        billId: id
      })) as any[]
      const now = new Date().toISOString()
      return json(
        hearings.map(h => ({
          startsAt: h.startsAt,
          upcoming: !!h.startsAt && h.startsAt > now,
          title: h.title,
          status: h.status,
          agendaTopic: h.agendaTopic,
          hasVideo: !!h.videoUrl,
          hasTranscript: h.hasTranscript,
          mapleUrl: h.mapleUrl,
          url: h.url
        }))
      )
    },
    {
      name: "get_bill_hearings",
      description:
        "A bill's committee hearings: date, whether it's upcoming, status, whether MAPLE has its video and transcript, and the hearing's MAPLE page.",
      schema: z.object({ billId: billIdArg })
    }
  )

  const getBillLobbying = tool(
    async ({ billId }, runtime: ToolRuntime) => {
      const id = billNumber(billId)
      if (!id) return notABill(billId)
      runtime.writer?.(`Checking lobbying on ${id}`)
      const [filings, court] = await Promise.all([
        deps.mcp("get_bill_lobbying", { billId: id }) as Promise<any[]>,
        deps.mcp("current_court", {}) as Promise<number>
      ])
      return json(lobbyingSummary(id, court, filings))
    },
    {
      name: "get_bill_lobbying",
      description:
        "Lobbying disclosures that name a bill, from the Secretary of State: how many filings and clients, how many clients reported each position (support, oppose, neutral), each client with its positions and lobbying firms, and the bill's page in MAPLE's Lobbying Explorer. Positions are as filers reported them.",
      schema: z.object({ billId: billIdArg })
    }
  )

  const getBillVotes = tool(
    async ({ billId, legislator }, runtime: ToolRuntime) => {
      const id = billNumber(billId)
      if (!id) return notABill(billId)
      runtime.writer?.(`Checking roll calls on ${id}`)
      return json(
        await deps.mcp("get_bill_votes", {
          billId: id,
          ...(legislator && { legislator })
        })
      )
    },
    {
      name: "get_bill_votes",
      description:
        "Recorded roll-call votes on a bill: how many there are and, for the 20 most recent, the chamber, motion, tally and how a named legislator voted. If total is more than shown, say the answer covers the most recent ones. Most bills pass on voice votes and have none; a bill folded into a new draft was voted on under the new number (get_bill gives it).",
      schema: z.object({
        billId: billIdArg,
        legislator: z
          .string()
          .trim()
          .min(2)
          .max(100)
          .optional()
          .describe("Part of a legislator's name, for how they voted")
      })
    }
  )

  const getSponsoredBills = tool(
    async ({ name }, runtime: ToolRuntime) => {
      runtime.writer?.(`Listing bills filed by ${name}`)
      const r = (await deps.mcp("get_sponsored_bills", { name })) as any
      if (!r.sponsor)
        return r.candidates.length
          ? `Several primary sponsors match "${name}": ${r.candidates.join(
              "; "
            )}. Ask which one.`
          : `No primary sponsor in the current session matches "${name}". list_sponsors lists them.`
      return json({
        sponsor: r.sponsor,
        total: r.total,
        shown: r.bills.length,
        bills: r.bills.map((b: any) => ({
          id: b.id,
          court: b.court,
          title: b.title,
          primarySponsor: b.primarySponsor,
          committee: b.committee,
          testimonyCounts: b.testimonyCounts,
          latestAction: b.latestAction
        }))
      })
    },
    {
      name: "get_sponsored_bills",
      description:
        "Every bill a legislator filed as primary sponsor this session, most recently acted on first, with each bill's latest action. Takes a full or partial name (Jehlen, Pat Jehlen).",
      schema: z.object({
        name: z
          .string()
          .trim()
          .min(2)
          .max(100)
          .describe("The legislator's name")
      })
    }
  )

  const findLegislators = tool(
    async ({ name, town }, runtime: ToolRuntime) => {
      if (!name && !town) return "Give a legislator's name or a town."
      runtime.writer?.(
        town ? `Looking up who represents ${town}` : `Looking up ${name}`
      )
      const found = (await deps.mcp("find_legislators", {
        ...(name && { name }),
        ...(town && { town })
      })) as any[]
      if (!found.length)
        return town
          ? `MAPLE has no district list matching "${town}". The legislature's lookup by address is https://malegislature.gov/Search/FindMyLegislator.`
          : `No legislator in the current session matches "${name}".`
      return json(found)
    },
    {
      name: "find_legislators",
      description:
        "Massachusetts legislators by name, or the state representatives and senators whose districts take in a city or town: district, party, email, and their MAPLE page. A town split between districts lists each district with the wards or precincts it covers.",
      schema: z.object({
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
          .describe("A Massachusetts city or town")
      })
    }
  )

  // --- Hearings and transcripts: the MCP server's tools, trimmed for the chat ---

  const hearingId = z
    .string()
    .trim()
    .regex(/^(?:\/?hearing[-/])?\d{1,7}$/i)
    .describe("A hearing's id from a hearing tool, e.g. hearing-5128")
  const day = (what: string) =>
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .describe(`${what}, as YYYY-MM-DD`)
  const committee = () =>
    z
      .string()
      .trim()
      .min(2)
      .max(100)
      .optional()
      .describe("Part of the committee's name, e.g. Housing")
  const billFilter = () =>
    billIdArg.optional().describe("Only hearings on this bill, e.g. H4746")

  const searchHearings = tool(
    async (
      { billId, committee, from, to, location, hasVideo, hasTranscript, limit },
      runtime: ToolRuntime
    ) => {
      const id = billId ? billNumber(billId) : undefined
      if (id === null) return notABill(billId!)
      runtime.writer?.(id ? `Finding hearings on ${id}` : "Finding hearings")
      const r = (await deps.mcp("search_hearings", {
        ...(id && { billId: id }),
        ...(committee && { committee }),
        ...(from && { from }),
        ...(to && { to }),
        ...(location && { location }),
        ...(hasVideo !== undefined && { hasVideo }),
        ...(hasTranscript !== undefined && { hasTranscript }),
        limit
      })) as any
      return json({
        total: r.total,
        shown: r.hearings.length,
        truncated: r.truncated,
        hearings: r.hearings.map((h: any) => ({
          id: h.id,
          startsAt: h.startsAt,
          upcoming: h.upcoming,
          title: h.title,
          status: h.status,
          location: h.location,
          billCount: h.billCount,
          billIds: h.billIds.slice(0, 5),
          hasVideo: h.hasVideo,
          hasTranscript: h.hasTranscript,
          mapleUrl: h.mapleUrl
        }))
      })
    },
    {
      name: "search_hearings",
      description:
        "Committee hearings, newest first, by bill, committee, dates, location, or whether MAPLE has video or a transcript. Without a bill or dates, covers the last 90 days and the next 60. Each lists the first bills on its agenda (billCount has them all) and its MAPLE page. For one bill's hearings with their agenda topic, get_bill_hearings is enough.",
      schema: z.object({
        billId: billFilter(),
        committee: committee(),
        from: day("Earliest date"),
        to: day("Latest date"),
        location: z
          .string()
          .trim()
          .min(2)
          .max(100)
          .optional()
          .describe("Part of the room's name or city, e.g. Gardner Auditorium"),
        hasVideo: z.boolean().optional().describe("Only hearings with video"),
        hasTranscript: z
          .boolean()
          .optional()
          .describe("Only hearings with a transcript"),
        limit
      })
    }
  )

  const getHearing = tool(
    async ({ hearingId }, runtime: ToolRuntime) => {
      runtime.writer?.("Reading the hearing")
      const h = (await deps.mcp("get_hearing", { hearingId })) as any
      if (!h) return `MAPLE has no hearing ${hearingId}.`
      return json({
        ...h,
        agenda: h.agenda.map((a: any) => ({
          ...a,
          bills: a.bills.slice(0, 15)
        }))
      })
    },
    {
      name: "get_hearing",
      description:
        "One hearing: date, status, location, its agenda topics and the bills on each (with their MAPLE pages), its videos and whether each transcript is finished.",
      schema: z.object({ hearingId })
    }
  )

  const searchHearingTranscripts = tool(
    async (
      { query, hearingId, billId, committee, from, to, limit },
      runtime: ToolRuntime
    ) => {
      const id = billId ? billNumber(billId) : undefined
      if (id === null) return notABill(billId!)
      runtime.writer?.(`Searching hearing transcripts for "${query}"`)
      return json(
        await deps.mcp("search_hearing_transcripts", {
          query,
          ...(hearingId && { hearingId }),
          ...(id && { billId: id }),
          ...(committee && { committee }),
          ...(from && { from }),
          ...(to && { to }),
          limit
        })
      )
    },
    {
      name: "search_hearing_transcripts",
      description:
        "Find what was said at hearings: transcript passages, each with its time in the video and mapleUrl, a link to that moment. Searches by meaning across this session's transcribed hearings, or within the hearings a hearing, bill, committee or dates filter names; a query naming a bill number matches words instead. Passages have no speaker: never say who said them. Quote briefly and link the moment.",
      schema: z.object({
        query,
        hearingId: hearingId.optional(),
        billId: billFilter(),
        committee: committee(),
        from: day("Earliest date"),
        to: day("Latest date"),
        limit
      })
    }
  )

  const getHearingTranscript = tool(
    async (
      { hearingId, video, fromSeconds, toSeconds },
      runtime: ToolRuntime
    ) => {
      runtime.writer?.("Reading the hearing transcript")
      const t = (await deps.mcp("get_hearing_transcript", {
        hearingId,
        ...(video && { video }),
        ...(fromSeconds !== undefined && { fromSeconds }),
        ...(toSeconds !== undefined && { toSeconds }),
        maxChars: 8000
      })) as any
      if (!t) return `MAPLE has no hearing ${hearingId}.`
      if (!t.transcriptAvailable)
        return `MAPLE has no finished transcript for video ${t.video} of this hearing.`
      return json(t)
    },
    {
      name: "get_hearing_transcript",
      description:
        "Read part of a hearing video's transcript, in order, with times and speaker labels (Speaker A, B…). A label only tells voices apart; never name who spoke. Start from a passage's startSeconds to read around it; when truncated, continue from nextFromSeconds.",
      schema: z.object({
        hearingId,
        video: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Which video, 1 for the first"),
        fromSeconds: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Seconds into the video to start"),
        toSeconds: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Seconds into the video to stop")
      })
    }
  )

  const searchMyPastChats = tool(
    async ({ query, since, until }, runtime: ToolRuntime) => {
      const userId = userIdFrom(runtime)
      runtime.writer?.("Checking your past chats")
      const vec = await deps.embed(query, "query")
      return json(
        await db.searchMemories(deps.db, userId, vec, {
          since,
          until,
          limit: 5
        })
      )
    },
    {
      name: "search_my_past_chats",
      description:
        "Search this user's own earlier conversations. Use when they refer to something they asked before. Dates are ISO (YYYY-MM-DD).",
      schema: z.object({
        query,
        since: isoDate().optional(),
        until: isoDate().optional()
      })
    }
  )

  // Tests read the first four by position.
  return [
    searchBills,
    searchTestimony,
    listSponsors,
    searchMyPastChats,
    getBill,
    getBillHearings,
    getBillLobbying,
    getBillVotes,
    getSponsoredBills,
    findLegislators,
    searchHearings,
    getHearing,
    searchHearingTranscripts,
    getHearingTranscript
  ] as const
}
