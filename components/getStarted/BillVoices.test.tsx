import "@testing-library/jest-dom"
import { render, screen } from "@testing-library/react"
import { usePublishedTestimonyListing } from "components/db/testimony/usePublishedTestimonyListing"
import BillVoices, { excerptOf, pickVoices } from "./BillVoices"

jest.mock("components/db/testimony/usePublishedTestimonyListing", () => ({
  usePublishedTestimonyListing: jest.fn()
}))
jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}(${Object.values(opts).join(",")})` : key
  })
}))

const BILL = { id: "H100", court: 194 }

/** Published testimony on the bill, newest first, as its page lists it. */
const testimony = (
  authorUid: string,
  fullName: string,
  position: string,
  content: string
) => ({ authorUid, fullName, position, content })

const LISTING = [
  testimony("org1", "Example Civic League", "endorse", "We support this."),
  testimony("person1", "A. Resident", "endorse", "An earlier endorsement."),
  testimony("org2", "Sample Owners Group", "oppose", "We oppose this.")
]

const listing = (
  result: object[] | undefined,
  { loading = false, error = undefined as Error | undefined } = {}
) =>
  jest
    .mocked(usePublishedTestimonyListing)
    .mockReturnValue({ items: { result, loading, error } } as any)

describe("excerptOf", () => {
  it("makes one line of plain words, cut at a word", () => {
    expect(excerptOf("**Dear Chairs,**\n\n# Summary\n> We   agree.")).toBe(
      "Dear Chairs, Summary We agree."
    )
    const long = excerptOf("word ".repeat(100))
    expect(long.length).toBeLessThanOrEqual(221)
    expect(long).toMatch(/word…$/)
  })
})

describe("pickVoices", () => {
  it("keeps the newest testimony from each position, endorse first", () => {
    expect(pickVoices(LISTING as any, BILL)).toEqual([
      {
        authorUid: "org1",
        name: "Example Civic League",
        position: "endorse",
        excerpt: "We support this.",
        href: "/testimony/org1/194/H100"
      },
      {
        authorUid: "org2",
        name: "Sample Owners Group",
        position: "oppose",
        excerpt: "We oppose this.",
        href: "/testimony/org2/194/H100"
      }
    ])
  })
})

describe("BillVoices", () => {
  it("quotes one voice a side, with who said it and a link to the whole", () => {
    listing(LISTING)
    render(<BillVoices bill={BILL} />)
    expect(usePublishedTestimonyListing).toHaveBeenCalledWith({
      court: 194,
      billId: "H100"
    })
    expect(screen.getByText("bill.voice.newest")).toBeInTheDocument()
    const quotes = screen.getAllByRole("listitem")
    expect(quotes).toHaveLength(2)
    expect(quotes[0]).toHaveTextContent("We support this.")
    expect(quotes[0]).toHaveTextContent(
      "bill.voice.by(Example Civic League,practice.endorse)"
    )
    expect(quotes[1]).toHaveTextContent(
      "bill.voice.by(Sample Owners Group,practice.oppose)"
    )
    // In a new tab, so the draft on the tour's page is kept.
    const whole = screen.getAllByRole("link", { name: "bill.voice.read" })
    expect(whole[1]).toHaveAttribute("href", "/testimony/org2/194/H100")
    expect(whole[1]).toHaveAttribute("target", "_blank")
  })

  it("shows nothing when there is no testimony, or it does not load", () => {
    listing([])
    const { container, rerender } = render(<BillVoices bill={BILL} />)
    expect(container).toBeEmptyDOMElement()
    listing(undefined, { error: new Error("offline") })
    rerender(<BillVoices bill={BILL} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("says it is loading until the testimony arrives", () => {
    listing(undefined, { loading: true })
    render(<BillVoices bill={BILL} />)
    expect(screen.getByRole("status")).toHaveTextContent("bill.voice.loading")
  })
})
