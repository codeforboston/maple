import { readFileSync } from "fs"
import type { AddressInfo } from "net"
import { join } from "path"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { AIMessage } from "@langchain/core/messages"
import { fakeModel } from "@langchain/core/testing"
import {
  generalLawsCitations,
  getGeneralLawsSection,
  lobbyingPositionGroup,
  type BillRecord,
  type BillTestimony
} from "../../mcp-server/queries"
import {
  BRIEF_USAGE_ID,
  BriefBudgetError,
  getBrief,
  type BriefSources
} from "../src/brief"
import {
  dollarValues,
  nearDuplicateGroups,
  sentenceProblems,
  verbatimQuote
} from "../src/briefChecks"
import { monthTokens } from "../src/db"
import { createApp } from "../src/server"

// Invented bill, people and organizations.
const BILL_TEXT = `SECTION 1. Section 5 of chapter 111 of the General Laws, as appearing in the 2022 Official Edition, is hereby amended by adding the following paragraph:- The department shall test private well water each year.
SECTION 2. Chapter 21A of the General Laws is hereby amended by inserting after section 8 the following section:- The secretary shall award grants of up to $250,000 to towns for well testing.
SECTION 3. Section 4 of chapter 242 of the acts of 2022 is hereby repealed.
SECTION 4. Section 12 of said chapter 111 is hereby amended by striking out the word "may".`

const bill = (over: Partial<BillRecord> = {}): BillRecord => ({
  id: "H9001",
  court: 194,
  title: "An Act relative to private well testing",
  legislationType: "Bill",
  primarySponsor: "Rep. Ada Example",
  cosponsors: ["Rep. Ada Example", "Sen. Bo Sample"],
  pinslip: null,
  summary: "Requires yearly testing of private wells.",
  topics: ["Water quality"],
  currentCommittee: { id: "J21", name: "Joint Committee on Public Health" },
  history: [
    { date: "2025-02-27", branch: "House", action: "Referred to Public Health" }
  ],
  documentText: BILL_TEXT,
  city: null,
  similar: ["S8001"],
  hearingIds: [],
  fetchedAt: "2026-12-01T00:00:00.000Z",
  url: "https://malegislature.gov/Bills/194/H9001",
  ...over
})

const FORM =
  "I oppose this bill because the cost of mandatory well testing falls on homeowners who already struggle with expenses and fees every single year in our town"
const testimony = (): BillTestimony => ({
  conferenceInputs: 0,
  truncated: false,
  testimony: [
    {
      id: "t1",
      position: "support",
      authorDisplayName: "Clean Wells Alliance",
      authorRole: "organization",
      publishedAt: "2026-03-01T00:00:00.000Z",
      content:
        "We support this bill because private wells go untested. Testing protects families from contaminants."
    },
    ...["t2", "t3", "t4"].map(id => ({
      id,
      position: "oppose" as const,
      authorDisplayName: `Resident ${id}`,
      authorRole: "user",
      publishedAt: "2026-03-02T00:00:00.000Z",
      content: id === "t4" ? `${FORM}. My own well was tested last year.` : FORM
    })),
    {
      id: "t5",
      position: "neutral",
      authorDisplayName: "Anonymous",
      authorRole: null,
      publishedAt: "2026-03-03T00:00:00.000Z",
      content: "Please make sure renters are informed of results."
    }
  ]
})

function sources(over: Partial<BriefSources> = {}): BriefSources {
  return {
    bill: async id => (id === "H9001" ? bill() : null),
    testimony: async () => testimony(),
    hearings: async () => [],
    lobbying: async () => [
      {
        clientName: "Well Drillers Guild",
        entityName: "Example Advocacy LLC",
        position: "Oppose",
        positionGroup: "oppose",
        year: 2026,
        periodStart: "2026-01-01",
        periodEnd: "2026-06-30",
        disclosureUrl: null
      }
    ],
    similarBills: async () => [
      bill({ id: "S8001", title: "An Act relative to well testing" })
    ],
    generalLaws: async (chapter, section) => ({
      chapter,
      section,
      name: `Section ${section}`,
      isRepealed: false,
      text: `Current text of chapter ${chapter}, section ${section}.`,
      url: `https://malegislature.gov/Laws/GeneralLaws/Chapter${chapter}/Section${section}`
    }),
    ...over
  }
}

const MODEL_JSON = JSON.stringify({
  whatItDoes: [
    "The bill requires yearly testing of private well water under chapter 111, section 5.",
    "It lets the secretary award grants of up to $250,000 to towns.",
    "It also amends chapter 999, section 1.",
    "It matches H.4321 from the last session.",
    "It would cost $9 million."
  ],
  themes: [
    {
      theme: "Testing protects families from contaminants in untested wells.",
      testimonyIds: ["t1"],
      quote: {
        testimonyId: "t1",
        text: "Testing protects families from contaminants."
      }
    },
    {
      theme: "Homeowners would bear the cost of testing.",
      testimonyIds: ["t2"],
      quote: { testimonyId: "t2", text: "the cost of mandatory well testing" }
    },
    { theme: "Something nobody said.", testimonyIds: ["t99"], quote: null }
  ]
})

const reply = (text: string, tokens = 100) =>
  new AIMessage({
    content: text,
    usage_metadata: {
      input_tokens: tokens - 10,
      output_tokens: 10,
      total_tokens: tokens
    }
  })

let pg: PGlite
beforeEach(async () => {
  pg = new PGlite({ extensions: { vector } })
  await pg.exec(readFileSync(join(__dirname, "../sql/001_schema.sql"), "utf8"))
}, 60_000)
afterEach(() => pg.close())

const deps = (
  model: ReturnType<typeof fakeModel>,
  over: Partial<Parameters<typeof getBrief>[0]> = {}
) => ({
  db: pg,
  model,
  modelName: "test-model",
  sources: sources(),
  monthlyBudget: 1e9,
  globalMonthlyBudget: 1e12,
  ...over
})

// --- Shared queries ----------------------------------------------------------------

test("General Laws citations: GL sections only, never session laws or the bill's own SECTIONs", () => {
  expect(generalLawsCitations(BILL_TEXT)).toEqual([
    { chapter: "111", section: "5" },
    { chapter: "111", section: "12" },
    { chapter: "21A", section: "8" }
  ])
  expect(
    generalLawsCitations("Section 2 of chapter 242 of the acts of 2022")
  ).toEqual([])
})

test("General Laws section: shaped from the API, null when missing", async () => {
  const ok = (async () =>
    new Response(
      JSON.stringify({ Name: "Powers", IsRepealed: false, Text: "Section 5." })
    )) as typeof fetch
  expect(await getGeneralLawsSection("111", "5", ok)).toEqual({
    chapter: "111",
    section: "5",
    name: "Powers",
    isRepealed: false,
    text: "Section 5.",
    url: "https://malegislature.gov/Laws/GeneralLaws/Chapter111/Section5"
  })
  const missing = (async () =>
    new Response("", { status: 404 })) as typeof fetch
  expect(await getGeneralLawsSection("111", "999", missing)).toBeNull()
})

test("lobbying positions group as the lobbying pipeline does", () => {
  expect(
    ["Support", "Oppose", "Monitoring", "Neutral", "", "Amend"].map(
      lobbyingPositionGroup
    )
  ).toEqual(["support", "oppose", "neutral", "neutral", "none", "none"])
})

// --- Deterministic checks -----------------------------------------------------------

test("near-duplicate testimony: a form letter with a paragraph added still groups", () => {
  expect(
    nearDuplicateGroups(
      testimony().testimony.map(t => ({ id: t.id, content: t.content }))
    )
  ).toEqual([["t2", "t3", "t4"]])
})

test("sentence checks: bills, chapters, sections, links and amounts must be in the data", () => {
  const allowed = {
    billIds: new Set(["H9001"]),
    chapters: new Set(["111"]),
    sections: new Set(["111/5"]),
    urls: new Set(["https://malegislature.gov/Bills/194/H9001"]),
    dollars: dollarValues("grants of up to $250,000")
  }
  expect(
    sentenceProblems(
      "H.9001 changes chapter 111, section 5 and funds $250,000 (https://malegislature.gov/Bills/194/H9001).",
      allowed
    )
  ).toEqual([])
  expect(
    sentenceProblems(
      "Like S.12, it amends section 7 of chapter 30A for $1.5 million; see https://example.com.",
      allowed
    )
  ).toEqual([
    "bill S12",
    "chapter 30A",
    "section 30A/7",
    "link https://example.com",
    "amount $1500000"
  ])
})

test("quotes must appear word for word", () => {
  expect(
    verbatimQuote(
      "“Testing  protects families”",
      "Testing protects families from harm."
    )
  ).toBe("Testing protects families")
  expect(
    verbatimQuote("Testing protects children", "Testing protects families")
  ).toBeNull()
})

// --- getBrief -----------------------------------------------------------------------

test("brief: records in code, model sections checked, cached for everyone", async () => {
  const model = fakeModel().respond(reply(MODEL_JSON))
  const brief = (await getBrief(deps(model), "H9001"))!

  expect(brief.complete).toBe(true)
  expect(brief.cached).toBe(false)
  expect(brief.facts.cosponsors).toHaveLength(2)
  expect(brief.laws.map(l => `${l.chapter}/${l.section}:${l.status}`)).toEqual([
    "111/5:found",
    "111/12:found",
    "21A/8:found"
  ])
  expect(brief.whatItDoes).toEqual([
    "The bill requires yearly testing of private well water under chapter 111, section 5.",
    "It lets the secretary award grants of up to $250,000 to towns."
  ])
  expect(brief.checks.removedSentences.map(r => r.problems)).toEqual([
    ["chapter 999", "section 999/1"],
    ["bill H4321"],
    ["amount $9000000"]
  ])

  expect(brief.testimony.counts).toEqual({ support: 1, oppose: 3, neutral: 1 })
  expect(brief.testimony.byKind).toEqual({
    organization: 1,
    legislator: 0,
    individual: 3,
    private: 1
  })
  expect(brief.testimony.formLetterGroups).toEqual([
    expect.objectContaining({ size: 3, position: "oppose" })
  ])
  // Positions and counts come from the cited testimony; residents are never quoted.
  expect(brief.testimony.themes).toEqual([
    {
      theme: "Testing protects families from contaminants in untested wells.",
      position: "support",
      submissions: 1,
      quote: {
        text: "Testing protects families from contaminants",
        author: "Clean Wells Alliance"
      }
    },
    {
      theme: "Homeowners would bear the cost of testing.",
      position: "oppose",
      submissions: 3,
      quote: null
    }
  ])
  expect(brief.checks).toMatchObject({ droppedThemes: 1, droppedQuotes: 1 })
  expect(brief.lobbying).toMatchObject({
    total: 1,
    clients: 1,
    byPosition: { oppose: 1 }
  })
  expect(brief.related).toEqual([
    expect.objectContaining({ id: "S8001", textSimilarity: 1 })
  ])
  // The model saw residents as "a resident", and one copy of the form letter.
  const sent = JSON.parse(String(model.calls[0].messages[1].content))
  expect(sent.testimony.map((t: { id: string }) => t.id)).toEqual([
    "t1",
    "t2",
    "t5"
  ])
  expect(sent.testimony[1]).toMatchObject({
    from: "a resident",
    quotable: false,
    submittedWithNearlyTheSameTextBy: 3
  })

  expect(await monthTokens(pg, BRIEF_USAGE_ID)).toBe(100)
  const again = (await getBrief(deps(model), "H9001"))!
  expect(again.cached).toBe(true)
  expect(again.whatItDoes).toEqual(brief.whatItDoes)
  expect(model.callCount).toBe(1)
})

test("brief: new testimony makes a new brief; the budget stops generation, not cached reads", async () => {
  const model = fakeModel().respond(reply(MODEL_JSON, 500))
  await getBrief(deps(model), "H9001")
  const tight = { monthlyBudget: 500 }
  expect((await getBrief(deps(model, tight), "H9001"))!.cached).toBe(true)

  const more = testimony()
  more.testimony.push({ ...more.testimony[0], id: "t6" })
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
  await expect(
    getBrief(
      deps(model, {
        ...tight,
        sources: sources({ testimony: async () => more })
      }),
      "H9001"
    )
  ).rejects.toBeInstanceOf(BriefBudgetError)
  expect(warn).toHaveBeenCalledWith("token budget reached: briefs")
  warn.mockRestore()
})

test("brief: a failed model call still returns the records, uncached", async () => {
  const model = fakeModel()
    .respond(reply("not json"))
    .respond(reply(MODEL_JSON))
  const first = (await getBrief(deps(model), "H9001"))!
  expect(first.complete).toBe(false)
  expect(first.whatItDoes).toEqual([])
  expect(first.testimony.counts.oppose).toBe(3)
  expect(first.notes[0]).toMatch(/couldn't be generated/)
  const second = (await getBrief(deps(model), "H9001"))!
  expect(second).toMatchObject({ complete: true, cached: false })
})

test("brief: the stale-text note is for replaced bills, not the new draft itself", async () => {
  const noteFor = async (action: string) => {
    const withHistory = bill({
      history: [{ date: "2025-11-17", branch: "House", action }]
    })
    const brief = await getBrief(
      deps(fakeModel().respond(reply(MODEL_JSON)), {
        sources: sources({ bill: async () => withHistory })
      }),
      "H9001"
    )
    return brief!.notes.some(n => n.includes("new draft or substitution"))
  }
  expect(await noteFor("New draft of H9002, H9003 and H9004")).toBe(false)
  expect(await noteFor("Accompanied a new draft, see H9005")).toBe(true)
  expect(await noteFor("New draft substituted, see S8002")).toBe(true)
})

test("brief: unknown bill is null", async () => {
  expect(await getBrief(deps(fakeModel()), "H1")).toBeNull()
})

// --- Route ------------------------------------------------------------------------------

test("POST /briefs: validates, 404s, 429s on budget", async () => {
  const TOKEN = "t".repeat(40)
  const server = createApp({
    db: pg,
    graph: {} as never,
    token: TOKEN,
    briefs: async billId => {
      if (billId === "H1") return null
      if (billId === "H2") throw new BriefBudgetError()
      return { billId } as never
    }
  }).listen(0, "127.0.0.1")
  await new Promise(r => server.once("listening", r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const post = (body: unknown) =>
    fetch(`${base}/briefs`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TOKEN}`,
        "x-ask-maple-user": "uidA5555555555555555555551",
        "content-type": "application/json"
      },
      body: JSON.stringify(body)
    })
  expect((await post({ billId: "h.9001" })).status).toBe(400)
  expect((await post({ billId: "H1" })).status).toBe(404)
  expect((await post({ billId: "H2" })).status).toBe(429)
  const ok = await post({ billId: "H9001", court: 194 })
  expect(ok.status).toBe(200)
  expect(((await ok.json()) as { billId: string }).billId).toBe("H9001")
  server.close()
})
