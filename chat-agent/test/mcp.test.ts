import { DIRECT_TOOLS, mcpBill, mcpTestimony, type McpCall } from "../src/mcp"
import { billNumber, buildTools, lobbyingSummary } from "../src/tools"
import { districtId } from "../../functions/src/districts/normalize"
import {
  HearingRefSchema,
  HearingSearchSchema,
  TranscriptRangeSchema,
  TranscriptSearchSchema,
  districtKey
} from "../../mcp-server/queries"

// Trimmed from real maple-dev results (2026-11-01); author names replaced.
const BILL = {
  relevanceScore: 0.75,
  id: "H1507",
  path: "generalCourts/194/bills/H1507",
  court: 194,
  title: "An Act limiting rent increases and creating a rental arbitrator",
  primarySponsor: "William C. Galvin",
  summary: " The bill proposes to limit how much landlords can increase rent.",
  currentCommittee: { id: "J24", name: "Joint Committee on Housing" },
  endorseCount: 3,
  opposeCount: 1,
  neutralCount: 0,
  testimonyCount: 4,
  nextHearingAt: null
}
const TESTIMONY = {
  relevanceScore: 0.822,
  id: "-emmD2hOXM0Hv8s4H4jSx",
  path: "users/someUid/publishedTestimony/-emmD2hOXM0Hv8s4H4jSx",
  authorDisplayName: "Test Author",
  billId: "H5008",
  court: 194,
  position: "endorse",
  // A Firestore Timestamp
  publishedAt: { toDate: () => new Date(1775839528197) },
  contentPreview: "go rent control!"
}

describe("mcp mapping", () => {
  test("bill: counts, committee name, trimmed summary", () => {
    expect(mcpBill(BILL)).toEqual({
      id: "H1507",
      court: 194,
      title: BILL.title,
      primarySponsor: "William C. Galvin",
      summary:
        "The bill proposes to limit how much landlords can increase rent.",
      committee: "Joint Committee on Housing",
      testimonyCounts: { support: 3, oppose: 1, neutral: 0 },
      latestAction: null
    })
    expect(mcpBill({ ...BILL, currentCommittee: null }).committee).toBeNull()
    expect(
      mcpBill({
        ...BILL,
        latestAction: {
          Date: "2025-07-01",
          Branch: "Senate",
          Action: "Accompanied a new draft, see S2549"
        }
      }).latestAction
    ).toEqual({
      date: "2025-07-01",
      action: "Accompanied a new draft, see S2549"
    })
  })

  test("testimony: endorse → support, timestamp → ISO, no uid path", () => {
    const t = mcpTestimony(TESTIMONY)
    expect(t.position).toBe("support")
    expect(t.publishedAt).toBe("2026-04-10T16:45:28.197Z")
    expect(JSON.stringify(t)).not.toContain("someUid")
  })
})

describe("tools on MCP", () => {
  const unused = {} as any
  const fake = (results: Record<string, unknown>) => {
    const mcp = jest.fn(async (name: string) => results[name]) as jest.Mock &
      McpCall
    const [searchBills, searchTestimony, listSponsors] = buildTools({
      db: unused,
      embed: unused,
      mcp
    })
    return { mcp, searchBills, searchTestimony, listSponsors }
  }

  test("search_bills returns the agent's bill shape", async () => {
    const { searchBills } = fake({ search_bills: [BILL] })
    const [hit] = JSON.parse(
      await searchBills.invoke({ query: "rent", limit: 3 })
    )
    expect(hit.testimonyCounts).toEqual({ support: 3, oppose: 1, neutral: 0 })
  })

  test("billId becomes policyId", async () => {
    const { mcp, searchTestimony } = fake({ search_testimony: [TESTIMONY] })
    await searchTestimony.invoke({ query: "rent", billId: "H5008", limit: 3 })
    expect(mcp).toHaveBeenCalledWith("search_testimony", {
      query: "rent",
      limit: 3,
      policyType: "bill",
      policyId: "H5008"
    })
    await searchTestimony.invoke({ query: "rent", limit: 3 })
    expect(mcp).toHaveBeenLastCalledWith("search_testimony", {
      query: "rent",
      limit: 3
    })
  })

  test("list_sponsors filters names locally", async () => {
    const { listSponsors } = fake({
      list_sponsors: ["Adam J. Scanlon", "William C. Galvin", "Carole A. Fiola"]
    })
    expect(JSON.parse(await listSponsors.invoke({ query: "galvin" }))).toEqual([
      "William C. Galvin"
    ])
    expect(JSON.parse(await listSponsors.invoke({}))).toHaveLength(3)
  })
})

describe("status, lobbying, sponsors and legislators", () => {
  const unused = {} as any
  const tools = (results: Record<string, unknown>) => {
    const mcp = jest.fn(async (name: string) => results[name]) as jest.Mock &
      McpCall
    // One call shape for every tool: the union of their schemas isn't callable.
    const byName = Object.fromEntries(
      buildTools({ db: unused, embed: unused, mcp }).map(t => [t.name, t])
    ) as unknown as Record<string, { invoke: (input: object) => Promise<any> }>
    return { mcp, byName }
  }
  const status = (id: string, action: string) => ({
    id,
    court: 194,
    title: `Bill ${id}`,
    latestAction: { date: "2025-07-01", branch: "Senate", action }
  })

  test("bill numbers however they're typed", () => {
    expect(billNumber("S.2581")).toBe("S2581")
    expect(billNumber("h 4746")).toBe("H4746")
    expect(billNumber("H.0078")).toBe("H78")
    expect(billNumber("HD1234")).toBe("HD1234")
    expect(billNumber("rent control")).toBeNull()
  })

  test("get_bill lists the versions in order, says which one carries on, and keeps the conference", async () => {
    const { mcp, byName } = tools({
      get_bill: {
        bill: status("S333", "Accompanied a new draft, see S2549"),
        laterVersions: [
          status("S2549", "New draft substituted, see S2581"),
          status("S2581", "Committee of conference appointed")
        ],
        conference: { name: "Phone-Free Schools", status: "appointed" }
      }
    })
    const r = JSON.parse(await byName.get_bill.invoke({ billId: "S.333" }))
    expect(mcp).toHaveBeenCalledWith("get_bill", { billId: "S333" })
    expect(r.bills.map((b: any) => [b.id, b.handedOnTo])).toEqual([
      ["S333", "S2549"],
      ["S2549", "S2581"],
      ["S2581", null]
    ])
    expect(r.currentVersion).toBe("S2581")
    expect(r.conference.name).toBe("Phone-Free Schools")
  })

  test("get_bill: plain answers for a non-number and a bill MAPLE doesn't have", async () => {
    const { mcp, byName } = tools({ get_bill: null })
    expect(await byName.get_bill.invoke({ billId: "rent" })).toContain(
      "isn't a bill number"
    )
    expect(mcp).not.toHaveBeenCalled()
    expect(await byName.get_bill.invoke({ billId: "H9999" })).toContain(
      "MAPLE has no bill H9999"
    )
  })

  test("lobbying: one row per client, positions as filed, no dollar amounts", () => {
    const f = (clientName: string, positionGroup: any, periodEnd: string) => ({
      clientName,
      entityName: "Firm",
      position: positionGroup,
      positionGroup,
      periodEnd
    })
    const s = lobbyingSummary("H4746", 194, [
      f("Acme", "oppose", "2025-12-31"),
      f("Acme", "oppose", "2026-06-30"),
      f("Civic Group", "support", "2026-06-30"),
      f("Bank", "neutral", "2025-06-30")
    ])
    expect(s.filingCount).toBe(4)
    expect(s.clientCount).toBe(3)
    // Acme filed twice but is one client.
    expect(s.clientsByPosition).toEqual({
      support: 1,
      oppose: 1,
      neutral: 1,
      none: 0
    })
    expect(s.byClient.map(c => [c.client, c.positions])).toEqual([
      ["Acme", ["oppose"]],
      ["Civic Group", ["support"]],
      ["Bank", ["neutral"]]
    ])
    expect(s.explorerUrl).toBe("/lobbying/bills/194/H4746")
    expect(JSON.stringify(s)).not.toMatch(/amount|\$/i)
  })

  test("get_sponsored_bills: several matching names ask which; one lists the bills", async () => {
    const several = tools({
      get_sponsored_bills: {
        sponsor: null,
        candidates: ["Patricia D. Jehlen", "Paul Jehlen"],
        total: 0,
        bills: []
      }
    })
    expect(
      await several.byName.get_sponsored_bills.invoke({ name: "Jehlen" })
    ).toContain("Patricia D. Jehlen; Paul Jehlen")
    const one = tools({
      get_sponsored_bills: {
        sponsor: "Patricia D. Jehlen",
        candidates: [],
        total: 2,
        bills: [
          {
            ...status("S1447", "Referred to Ways and Means"),
            primarySponsor: "Patricia D. Jehlen",
            summary: "long",
            recentHistory: []
          }
        ]
      }
    })
    const r = JSON.parse(
      await one.byName.get_sponsored_bills.invoke({ name: "Pat Jehlen" })
    )
    expect(r).toMatchObject({
      sponsor: "Patricia D. Jehlen",
      total: 2,
      shown: 1
    })
    expect(Object.keys(r.bills[0])).not.toContain("recentHistory")
  })

  test("find_legislators: nothing matched points to the legislature's address lookup", async () => {
    const { byName } = tools({ find_legislators: [] })
    expect(await byName.find_legislators.invoke({})).toContain("name or a town")
    expect(await byName.find_legislators.invoke({ town: "Nowhere" })).toContain(
      "https://malegislature.gov/Search/FindMyLegislator"
    )
  })

  test("the shared district key agrees with the site's", () => {
    for (const [branch, d] of [
      ["House", "27th Middlesex"],
      ["House", "Twenty-Seventh Middlesex"],
      ["House", "1st Barnstable, Dukes and Nantucket"],
      ["Senate", "Second Middlesex"],
      ["Senate", "Suffolk & Middlesex"],
      ["Senate", "Norfolk, Worcester and Middlesex"],
      ["House", "Thirty-First Middlesex"]
    ] as const)
      expect(districtKey(branch, d)).toBe(districtId(branch, d))
  })
})

describe("hearings and transcripts", () => {
  const unused = {} as any
  const tools = (results: Record<string, unknown>) => {
    const mcp = jest.fn(async (name: string) => results[name]) as jest.Mock &
      McpCall
    const byName = Object.fromEntries(
      buildTools({ db: unused, embed: unused, mcp }).map(t => [t.name, t])
    ) as unknown as Record<string, { invoke: (input: object) => Promise<any> }>
    return { mcp, byName }
  }
  const HEARING = {
    id: "hearing-5001",
    startsAt: "2026-03-10T14:00:00.000Z",
    upcoming: false,
    title: "Joint Committee on Housing",
    committeeCode: "J24",
    court: 194,
    status: "Completed",
    location: { name: "Gardner Auditorium", city: "Boston" },
    billCount: 7,
    billIds: ["H1", "H2", "H3", "H4", "H5", "H6", "H7"],
    videos: [{ title: null, url: "https://video/1", transcriptionId: "tr1" }],
    hasVideo: true,
    hasTranscript: true,
    mapleUrl: "/hearing/5001",
    url: "https://malegislature.gov/Events/Hearings/Detail/5001"
  }

  test("search_hearings: bill numbers however they're typed, five bills a hearing", async () => {
    const { mcp, byName } = tools({
      search_hearings: { total: 12, truncated: false, hearings: [HEARING] }
    })
    const r = JSON.parse(
      await byName.search_hearings.invoke({ billId: "h.4746", limit: 3 })
    )
    expect(mcp).toHaveBeenCalledWith("search_hearings", {
      billId: "H4746",
      limit: 3
    })
    expect(r).toMatchObject({ total: 12, shown: 1, truncated: false })
    expect(r.hearings[0].billIds).toEqual(["H1", "H2", "H3", "H4", "H5"])
    expect(r.hearings[0]).not.toHaveProperty("videos")
    expect(await byName.search_hearings.invoke({ billId: "rent" })).toContain(
      "isn't a bill number"
    )
  })

  test("get_hearing and get_hearing_transcript: plain answers when MAPLE has nothing", async () => {
    const { mcp, byName } = tools({
      get_hearing: null,
      get_hearing_transcript: { video: 1, transcriptAvailable: false }
    })
    expect(
      await byName.get_hearing.invoke({ hearingId: "hearing-9" })
    ).toContain("MAPLE has no hearing hearing-9")
    expect(
      await byName.get_hearing_transcript.invoke({
        hearingId: "5001",
        fromSeconds: 60
      })
    ).toContain("no finished transcript for video 1")
    expect(mcp).toHaveBeenLastCalledWith("get_hearing_transcript", {
      hearingId: "5001",
      fromSeconds: 60,
      maxChars: 8000
    })
    await expect(
      byName.get_hearing.invoke({ hearingId: "a hearing" })
    ).rejects.toThrow()
  })

  test("search_hearing_transcripts passes the filters through", async () => {
    const result = {
      terms: ["rent"],
      searchedHearings: [],
      total: 0,
      passages: []
    }
    const { mcp, byName } = tools({ search_hearing_transcripts: result })
    expect(
      JSON.parse(
        await byName.search_hearing_transcripts.invoke({
          query: "rent",
          billId: "S.2581",
          committee: "Housing",
          limit: 2
        })
      )
    ).toEqual(result)
    expect(mcp).toHaveBeenCalledWith("search_hearing_transcripts", {
      query: "rent",
      billId: "S2581",
      committee: "Housing",
      limit: 2
    })
  })

  test("each chat tool runs an MCP tool's query, and the hearing tools take its arguments", () => {
    const chat = buildTools({ db: unused, embed: unused, mcp: jest.fn() })
    for (const t of chat)
      if (t.name !== "search_my_past_chats")
        expect(DIRECT_TOOLS).toContain(t.name)
    // The schemas the MCP server registers these tools with.
    const mcpArgs: Record<string, object> = {
      search_hearings: HearingSearchSchema,
      get_hearing: HearingRefSchema,
      search_hearing_transcripts: TranscriptSearchSchema,
      get_hearing_transcript: TranscriptRangeSchema
    }
    for (const t of chat.filter(t => t.name in mcpArgs))
      for (const arg of Object.keys((t.schema as any).shape))
        expect(Object.keys(mcpArgs[t.name])).toContain(arg)
  })
})
