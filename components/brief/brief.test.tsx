import { render, screen } from "@testing-library/react"
import { BillBriefView } from "./BillBrief"
import type { BillBrief } from "./types"

// Real brief.json strings, with {{var}} interpolation and _one/_other plurals.
jest.mock("next-i18next", () => {
  const msgs = jest.requireActual("../../public/locales/en/brief.json")
  const lookup = (key: string) =>
    key.split(".").reduce((o: any, k) => o?.[k], msgs)
  return {
    useTranslation: () => ({
      t: (key: string, vars: Record<string, unknown> = {}) => {
        const s =
          typeof vars.count === "number"
            ? lookup(`${key}_${vars.count === 1 ? "one" : "other"}`)
            : lookup(key)
        return typeof s === "string"
          ? s.replace(/{{(\w+)}}/g, (_, v) => String(vars[v]))
          : key
      }
    })
  }
})
jest.mock("components/chat/chatFetch", () => ({ chatFetch: jest.fn() }))

// Invented bill and organizations.
const brief: BillBrief = {
  billId: "H9001",
  court: 194,
  title: "An Act relative to private well testing",
  generatedAt: "2026-12-10T15:00:00.000Z",
  model: "test-model",
  cached: false,
  complete: true,
  facts: {
    legislationType: "Bill",
    primarySponsor: "Rep. Ada Example",
    cosponsors: ["Rep. Ada Example"],
    committee: "Joint Committee on Public Health",
    pinslip: null,
    mapleSummary: null,
    latestAction: {
      date: "2025-02-27",
      branch: "House",
      action: "Referred to Public Health"
    },
    recentActions: [],
    textAsOf: "2026-12-01T00:00:00.000Z",
    url: "https://malegislature.gov/Bills/194/H9001",
    mapleUrl: "/bills/194/H9001"
  },
  whatItDoes: ["The bill requires yearly testing of private wells."],
  laws: [
    {
      chapter: "111",
      section: "5",
      url: "https://malegislature.gov/Laws/GeneralLaws/Chapter111/Section5",
      status: "found",
      name: "Powers and duties",
      isRepealed: false
    }
  ],
  hearings: [],
  testimony: {
    total: 4,
    counts: { support: 1, oppose: 3, neutral: 0 },
    byKind: { organization: 1, legislator: 0, individual: 3, private: 0 },
    conferenceInputs: 0,
    truncated: false,
    formLetterGroups: [{ size: 3, position: "oppose", preview: "I oppose" }],
    themes: [
      {
        theme: "Testing protects families.",
        position: "support",
        submissions: 1,
        quote: {
          text: "Testing protects families",
          author: "Clean Wells Alliance"
        }
      }
    ]
  },
  lobbying: {
    total: 0,
    clients: 0,
    byPosition: { support: 0, oppose: 0, neutral: 0, none: 0 },
    filings: []
  },
  related: [],
  notes: ["Testimony counts are submissions made through MAPLE."],
  checks: {
    removedSentences: [
      { sentence: "It matches H.4321.", problems: ["bill H4321"] }
    ],
    droppedThemes: 0,
    droppedQuotes: 0
  }
}

test("brief: records and AI-written sections, marked, with the checks' removals", () => {
  render(<BillBriefView brief={brief} />)
  expect(screen.getAllByText("AI-written")).toHaveLength(2)
  expect(
    screen.getByText("The bill requires yearly testing of private wells.")
  ).toBeTruthy()
  expect(
    screen.getByText("4 submissions: 1 support, 3 oppose, 0 neutral.")
  ).toBeTruthy()
  expect(
    screen.getByText("3 submissions (Oppose) with nearly the same text:")
  ).toBeTruthy()
  expect(
    screen.getByRole("link", { name: "Chapter 111, section 5" })
  ).toHaveProperty(
    "href",
    "https://malegislature.gov/Laws/GeneralLaws/Chapter111/Section5"
  )
  expect(screen.getByText(/Clean Wells Alliance/)).toBeTruthy()
  expect(
    screen.getByText("No lobbying disclosures name this bill.")
  ).toBeTruthy()
  expect(screen.getByText(/Checks removed 1 sentences/)).toBeTruthy()
})
