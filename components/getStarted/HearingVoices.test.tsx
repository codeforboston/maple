import "@testing-library/jest-dom"
import { render, screen } from "@testing-library/react"
import { getHearing, loadTranscripts, TourHearing } from "./hearings"
import HearingVoices from "./HearingVoices"

// The hearing and its transcript come from the search server and the
// database; finding the bill in the transcript is used as it is.
jest.mock("./hearings", () => ({
  ...jest.requireActual("./hearings"),
  getHearing: jest.fn(),
  loadTranscripts: jest.fn()
}))
jest.mock("components/hearing/hearing", () => ({}))
// What people said on MAPLE is another file's, read from Firebase; only its
// list's styling is shared.
jest.mock("./BillVoices", () => ({ Quotes: "ul" }))
jest.mock("next-i18next", () => ({
  useTranslation: () => ({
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
  billIds: ["H94", "H97", "S35"],
  hasVideo: true
}

const paragraph = (start: number, text: string) => ({
  start,
  end: start + 1000,
  confidence: 1,
  text
})

const TRANSCRIPT = [
  {
    video: 0,
    paragraphs: [
      paragraph(5_000, "Welcome, everyone."),
      paragraph(1_125_000, "Next, on House Bill 94?"),
      paragraph(1_131_000, "I am here to testify in favor of House Bill 94."),
      paragraph(1_140_000, "House Bill 94 is overdue."),
      paragraph(6_873_000, "On H94 and H97, we have concerns."),
      paragraph(7_500_000, "Again, H.94 is too broad."),
      paragraph(8_000_000, "One last word on H 94.")
    ]
  }
]

const voices = (billId = "H94") =>
  render(<HearingVoices billId={billId} hearingId={5349} />)

beforeEach(() => {
  jest.mocked(getHearing).mockReset().mockResolvedValue(HEARING)
  jest.mocked(loadTranscripts).mockReset().mockResolvedValue(TRANSCRIPT)
})

describe("HearingVoices", () => {
  it("says when the bill was heard, by whom and with how many others", async () => {
    voices()
    expect(
      await screen.findByText(
        "hearing.heard(date(date),Joint Committee on Tests,2)"
      )
    ).toBeInTheDocument()
    expect(getHearing).toHaveBeenCalledWith(5349)
    expect(loadTranscripts).toHaveBeenCalledWith(5349)
  })

  it("quotes a few moments the bill was named, each linked to its place in the video", async () => {
    voices()
    expect(await screen.findByText("hearing.named(H.94,6)")).toBeInTheDocument()
    const quotes = screen.getAllByRole("listitem")
    // One from each stretch of the hearing, the fullest: the witness, not the
    // chair calling them, nor their own next sentence.
    expect(quotes.map(q => q.querySelector("blockquote")?.textContent)).toEqual(
      [
        "I am here to testify in favor of House Bill 94.",
        "On H94 and H97, we have concerns.",
        "Again, H.94 is too broad."
      ]
    )
    const links = screen.getAllByRole("link", { name: /^hearing\.watchFrom/ })
    expect(links.map(link => link.textContent)).toEqual([
      "hearing.watchFrom(18:51)",
      "hearing.watchFrom(1:54:33)",
      "hearing.watchFrom(2:05:00)"
    ])
    expect(links[0]).toHaveAttribute("href", "/hearing/5349?t=1131")
    expect(links[0]).toHaveAttribute("target", "_blank")
    // The transcript is software's, and the tour says so beside the quotes.
    expect(screen.getByText("hearing.automatic")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "group.watch" })).toHaveAttribute(
      "href",
      "/hearing/5349"
    )
  })

  it("says so when no one named the bill by its number", async () => {
    voices("S35")
    expect(
      await screen.findByText("hearing.notNamed(S.35)")
    ).toBeInTheDocument()
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument()
    expect(screen.queryByText("hearing.automatic")).not.toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "group.watch" })
    ).toBeInTheDocument()
  })

  it("says so when the video has no transcript, or the hearing no video", async () => {
    jest
      .mocked(loadTranscripts)
      .mockResolvedValue([{ video: 0, paragraphs: [] }])
    const { unmount } = voices()
    expect(await screen.findByText("hearing.noTranscript")).toBeInTheDocument()
    unmount()
    jest.mocked(getHearing).mockResolvedValue({ ...HEARING, hasVideo: false })
    jest.mocked(loadTranscripts).mockResolvedValue([])
    voices()
    expect(await screen.findByText("hearing.noVideo")).toBeInTheDocument()
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })

  it("keeps the hearing's facts and its link when the transcript does not load", async () => {
    jest.mocked(loadTranscripts).mockRejectedValue(new Error("offline"))
    voices()
    expect(await screen.findByText(/^hearing\.heard/)).toBeInTheDocument()
    expect(screen.queryByText("hearing.noTranscript")).not.toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "group.watch" })
    ).toBeInTheDocument()
  })

  it("says a hearing still to come is to come, and quotes nothing", async () => {
    jest.mocked(getHearing).mockResolvedValue({
      ...HEARING,
      startsAt: Date.now() + 24 * 60 * 60 * 1000
    })
    voices()
    expect(
      await screen.findByText(
        /^hearing\.upcoming\(date\(date\),Joint Committee/
      )
    ).toBeInTheDocument()
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument()
  })

  it("says a bill heard alone was heard alone", async () => {
    jest.mocked(getHearing).mockResolvedValue({ ...HEARING, billIds: ["H94"] })
    voices()
    expect(
      await screen.findByText(/^hearing\.heardAlone\(/)
    ).toBeInTheDocument()
  })

  it("shows nothing for a hearing MAPLE does not have", async () => {
    jest.mocked(getHearing).mockResolvedValue(null)
    const { container } = voices()
    await screen.findByRole("status").catch(() => null)
    await Promise.resolve()
    expect(await screen.findByText(/./).catch(() => null)).toBeNull()
    expect(container).toBeEmptyDOMElement()
  })
})
