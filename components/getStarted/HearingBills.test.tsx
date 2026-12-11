import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import HearingBills from "./HearingBills"
import {
  BillRecord,
  getHearing,
  listBills,
  listIssueHearings,
  loadTranscripts,
  TourHearing
} from "./hearings"
import { issueOf } from "./issues"

// The hearings, bills and transcripts come from the search server and the
// database; counting and sorting are used as they are.
jest.mock("./hearings", () => ({
  ...jest.requireActual("./hearings"),
  getHearing: jest.fn(),
  listBills: jest.fn(),
  listIssueHearings: jest.fn(),
  loadTranscripts: jest.fn()
}))
jest.mock("components/hearing/hearing", () => ({}))
jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    // A key as itself; with values to fill in, "key(value,value)".
    t: (key: string, opts?: Record<string, unknown>) =>
      opts
        ? `${key}(${Object.values(opts)
            .map(value => (value instanceof Date ? "date" : value))
            .join(",")})`
        : key
  })
}))

const HEARING: TourHearing = {
  id: 5349,
  court: 194,
  startsAt: Date.UTC(2025, 8, 11, 17),
  committee: "Joint Committee on Tests",
  committeeCode: "J33",
  label: "Bills concerning tests",
  billIds: ["H1", "H2", "H3", "S4", "S5", "S6", "S7"],
  hasVideo: true
}

const bill = (
  number: string,
  cosponsorCount: number,
  testimonyCount = 0
): BillRecord => ({
  number,
  title: `Bill ${number}`,
  cosponsorCount,
  testimonyCount
})

const BILLS = [
  bill("H1", 3),
  bill("H2", 27),
  bill("H3", 0),
  bill("S4", 7),
  bill("S5", 1),
  bill("S6", 1),
  bill("S7", 0)
]

const paragraph = (start: number, text: string) => ({
  start,
  end: start + 1000,
  confidence: 1,
  text
})

/** The bills on the page, by number, in the order shown. */
const shown = () =>
  screen
    .getAllByRole("listitem")
    .map(item => item.querySelector(".name")?.textContent?.split(":")[0])

const group = (props: Partial<Parameters<typeof HearingBills>[0]> = {}) => {
  const on = { onChoose: jest.fn(), onBack: jest.fn() }
  render(<HearingBills issue="technology" hearing={5349} {...on} {...props} />)
  return on
}

beforeEach(() => {
  jest.mocked(getHearing).mockReset().mockResolvedValue(HEARING)
  jest
    .mocked(listBills)
    .mockReset()
    .mockResolvedValue({ bills: BILLS, about: ["Data privacy", "Robots"] })
  jest.mocked(listIssueHearings).mockReset()
  jest.mocked(loadTranscripts).mockReset().mockResolvedValue([])
})

describe("HearingBills", () => {
  it("says who heard the bills together and when, and what they are about", async () => {
    group()
    expect(
      await screen.findByRole("heading", {
        level: 3,
        name: "Bills concerning tests"
      })
    ).toBeInTheDocument()
    expect(listBills).toHaveBeenCalledWith(194, HEARING.billIds)
    expect(
      screen.getByText(
        "group.lead(7,date(date),Joint Committee on Tests) group.about(Data privacy and Robots)"
      )
    ).toBeInTheDocument()
    const watch = screen.getByRole("link", { name: "group.watch" })
    expect(watch).toHaveAttribute("href", "/hearing/5349")
    expect(watch).toHaveAttribute("target", "_blank")
  })

  it("lists the most co-sponsored first, a few at a time", async () => {
    const { onChoose } = group()
    await screen.findByText("H.2: Bill H2")
    expect(shown()).toEqual(["H.2", "S.4", "H.1", "S.5", "S.6"])
    fireEvent.click(screen.getByRole("button", { name: "group.more(2)" }))
    // Equal counts fall in the bills' own order.
    expect(shown()).toEqual(["H.2", "S.4", "H.1", "S.5", "S.6", "H.3", "S.7"])
    expect(screen.queryByText(/^group\.more/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /^H\.2: Bill H2/ }))
    expect(onChoose).toHaveBeenCalledWith("H2")
  })

  it("offers no other order where none would tell the bills apart", async () => {
    group()
    await screen.findByText("H.2: Bill H2")
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()
    expect(loadTranscripts).toHaveBeenCalledWith(5349)
  })

  it("counts how often each bill was named at the hearing, and can put those first", async () => {
    jest.mocked(loadTranscripts).mockResolvedValue([
      {
        video: 0,
        paragraphs: [
          paragraph(1000, "I support Senate Bill 7."),
          paragraph(200000, "S7 would help. So would H.3."),
          paragraph(400000, "We oppose S.7.")
        ]
      }
    ])
    group()
    expect(
      await screen.findByRole("radio", { name: "bill.search.named" })
    ).not.toBeChecked()
    expect(
      screen.getByRole("radio", { name: "bill.search.cosponsored" })
    ).toBeChecked()
    // No one has testified on MAPLE, so that order is not offered.
    expect(
      screen.queryByRole("radio", { name: "bill.search.talked" })
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("radio", { name: "bill.search.named" }))
    expect(shown()).toEqual(["S.7", "H.3", "H.2", "S.4", "H.1"])
    const first = screen.getAllByRole("listitem")[0]
    expect(first).toHaveTextContent("bill.mentioned(3)")
    expect(screen.getAllByRole("listitem")[2]).not.toHaveTextContent(
      "bill.mentioned"
    )
  })

  it("can put the bills with testimony on MAPLE first, where any has some", async () => {
    jest.mocked(listBills).mockResolvedValue({
      bills: [...BILLS.slice(0, 6), bill("S7", 0, 4)],
      about: []
    })
    group()
    fireEvent.click(
      await screen.findByRole("radio", { name: "bill.search.talked" })
    )
    expect(shown()[0]).toBe("S.7")
    // With nothing to say they are about, the lead says nothing of it.
    expect(screen.queryByText(/group\.about/)).not.toBeInTheDocument()
  })

  it("lists the bills without counts when the transcript does not load", async () => {
    jest.mocked(loadTranscripts).mockRejectedValue(new Error("offline"))
    group()
    await screen.findByText("H.2: Bill H2")
    expect(shown()).toHaveLength(5)
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()
  })

  it("reads no transcript for a hearing without a video, and links to none", async () => {
    jest.mocked(getHearing).mockResolvedValue({ ...HEARING, hasVideo: false })
    group()
    await screen.findByText("H.2: Bill H2")
    expect(loadTranscripts).not.toHaveBeenCalled()
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })

  it("says a hearing still to come is to come", async () => {
    jest.mocked(getHearing).mockResolvedValue({
      ...HEARING,
      startsAt: Date.now() + 24 * 60 * 60 * 1000,
      committee: null
    })
    group()
    expect(
      await screen.findByText(
        /^group\.leadUpcoming\(7,date\(date\),group\.committee\)/
      )
    ).toBeInTheDocument()
  })

  it("lists every bill an issue's committees heard, without a transcript", async () => {
    jest.mocked(listIssueHearings).mockResolvedValue({
      own: [
        { ...HEARING, id: 1, billIds: ["H1", "H2"] },
        { ...HEARING, id: 2, billIds: ["H2", "S4"] }
      ],
      also: [{ ...HEARING, id: 3, billIds: ["S9"] }]
    })
    group({ hearing: "all" })
    expect(
      await screen.findByText(/^group\.leadAll\(7,2,issues\.technology\)/)
    ).toBeInTheDocument()
    expect(listIssueHearings).toHaveBeenCalledWith(issueOf("technology"), 194)
    // Each bill once, and only the issue's own committees' bills.
    expect(listBills).toHaveBeenCalledWith(194, ["H1", "H2", "S4"])
    expect(getHearing).not.toHaveBeenCalled()
    expect(loadTranscripts).not.toHaveBeenCalled()
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })

  it("says so for a hearing it cannot find, or one from another session", async () => {
    jest.mocked(getHearing).mockResolvedValue(null)
    const { onBack } = group()
    expect(await screen.findByRole("alert")).toHaveTextContent("group.missing")
    fireEvent.click(screen.getByRole("button", { name: "group.change" }))
    expect(onBack).toHaveBeenCalled()
  })

  it("does not show another session's hearing as this one's", async () => {
    jest.mocked(getHearing).mockResolvedValue({ ...HEARING, court: 193 })
    group()
    expect(await screen.findByRole("alert")).toHaveTextContent("group.missing")
    expect(listBills).toHaveBeenCalledWith(194, [])
  })

  it("says so when the bills do not load", async () => {
    jest.mocked(listBills).mockRejectedValue(new Error("offline"))
    group()
    expect(await screen.findByRole("alert")).toHaveTextContent("group.failed")
  })
})
