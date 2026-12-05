import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import { useConfigure } from "react-instantsearch"
import { topicIndexValues } from "components/homepage/topicSubtopics"
import BillPicker, { BillChoice, cosponsoredIndex } from "./BillPicker"
import { countUpcomingHearings } from "./hearings"

// The search itself is the site's, through its libraries; what is tested
// here is what the tour asks of it. Its hooks are stood in for: no results,
// nothing typed, and the order and the filters recorded.
const mockSortBy = jest.fn()
jest.mock("react-instantsearch", () => ({
  InstantSearch: ({ children }: { children: unknown }) => children,
  useConfigure: jest.fn(),
  useHits: () => ({ hits: [] }),
  useInstantSearch: () => ({ status: "idle" }),
  useSearchBox: () => ({ query: "", refine: jest.fn() }),
  useSortBy: () => ({ refine: mockSortBy })
}))
jest.mock("typesense-instantsearch-adapter", () =>
  jest.fn().mockImplementation(() => ({ searchClient: {} }))
)
jest.mock("components/search/common", () => ({
  getServerConfig: () => ({ apiKey: "key", nodes: [] })
}))
jest.mock("./hearings", () => ({ countUpcomingHearings: jest.fn() }))

jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    // A key as itself; with values to fill in, "key(value,value)".
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}(${Object.values(opts).join(",")})` : key
  })
}))

const day = 24 * 60 * 60 * 1000

/** A bill as the search returns it. */
const bill = {
  number: "H100",
  title: "An Act relative to testing",
  summary: "It tests things.",
  currentCommittee: "Joint Committee on Tests",
  nextHearingAt: Date.now() + 7 * day,
  testimonyCount: 3
}

describe("BillChoice", () => {
  it("is one button that chooses the bill by its id", () => {
    const onChoose = jest.fn()
    render(<BillChoice bill={bill} onChoose={onChoose} />)
    const choice = screen.getByRole("button")
    expect(choice).toHaveTextContent("H.100: An Act relative to testing")
    expect(choice).toHaveTextContent("It tests things.")
    expect(choice).toHaveTextContent("bill.committee: Joint Committee on Tests")
    expect(choice).toHaveTextContent("bill.hearing_scheduled_for(")
    fireEvent.click(choice)
    expect(onChoose).toHaveBeenCalledWith("H100")
  })

  it("says who is weighing in and who filed it, where the search knows", () => {
    render(
      <BillChoice
        bill={{
          ...bill,
          endorseCount: 2,
          opposeCount: 1,
          neutralCount: 0,
          primarySponsor: "Pat Example",
          cosponsorCount: 4
        }}
        onChoose={jest.fn()}
      />
    )
    const choice = screen.getByRole("button")
    expect(choice).toHaveTextContent(
      "bill.voicesShort(3) bill.positions(2,1,0)"
    )
    // The count includes the lead sponsor.
    expect(choice).toHaveTextContent("sponsor: Pat Example bill.and_others(3)")
  })

  it("names the lead sponsor alone where no one else has signed on", () => {
    render(
      <BillChoice
        bill={{ ...bill, primarySponsor: "Pat Example", cosponsorCount: 1 }}
        onChoose={jest.fn()}
      />
    )
    const choice = screen.getByRole("button")
    expect(choice).toHaveTextContent("sponsor: Pat Example")
    expect(choice).not.toHaveTextContent("bill.and_others")
  })

  it("leaves out voices and sponsors where there are none", () => {
    render(
      <BillChoice bill={{ ...bill, testimonyCount: 0 }} onChoose={jest.fn()} />
    )
    const choice = screen.getByRole("button")
    expect(choice).not.toHaveTextContent("bill.voicesShort")
    expect(choice).not.toHaveTextContent("sponsor")
  })

  it("shortens a long summary and leaves out a hearing already held", () => {
    render(
      <BillChoice
        bill={{
          ...bill,
          summary: "word ".repeat(100),
          nextHearingAt: Date.now() - day
        }}
        onChoose={jest.fn()}
      />
    )
    const choice = screen.getByRole("button")
    expect(choice.querySelector(".summary")?.textContent).toMatch(/…$/)
    expect(choice.querySelector(".summary")?.textContent?.length).toBeLessThan(
      200
    )
    expect(choice).not.toHaveTextContent("bill.hearing_scheduled_for")
  })
})

describe("BillChoice at a hearing", () => {
  it("says how often the bill was named at its hearing, where it was", () => {
    const { rerender } = render(
      <BillChoice bill={bill} mentions={15} onChoose={jest.fn()} />
    )
    expect(screen.getByRole("button")).toHaveTextContent("bill.mentioned(15)")
    rerender(<BillChoice bill={bill} mentions={0} onChoose={jest.fn()} />)
    expect(screen.getByRole("button")).not.toHaveTextContent("bill.mentioned")
  })
})

describe("BillPicker", () => {
  /** The filters the search was last given. */
  const filters = () => jest.mocked(useConfigure).mock.calls.at(-1)![0] as any
  const order = (name: string) =>
    screen.queryByRole("radio", { name: `bill.search.${name}` })

  beforeEach(() => {
    mockSortBy.mockReset()
    jest.mocked(useConfigure).mockClear()
    jest.mocked(countUpcomingHearings).mockReset().mockResolvedValue(0)
  })

  it("puts the most co-sponsored first, which every bill has a count of", () => {
    // Browse Bills' relevance, with co-sponsors settling ties in place of
    // testimony.
    expect(cosponsoredIndex).toMatch(
      /^bills\/sort\/.*_text_match:desc,cosponsorCount:desc$/
    )
    expect(cosponsoredIndex).not.toContain("testimonyCount")
    render(<BillPicker topic={null} onChoose={jest.fn()} />)
    expect(order("cosponsored")).toBeChecked()
    expect(order("talked")).not.toBeChecked()
    expect(filters().numericFilters).toEqual([])
    expect(filters().facetFilters).toEqual(["court:194"])
  })

  it("does not offer hearings coming up while no bill has one", async () => {
    render(<BillPicker topic={null} onChoose={jest.fn()} />)
    await screen.findByRole("radio", { name: "bill.search.talked" })
    expect(countUpcomingHearings).toHaveBeenCalledWith(194, [])
    expect(order("hearings")).not.toBeInTheDocument()
  })

  it("offers hearings coming up while a bill has one, soonest first", async () => {
    jest.mocked(countUpcomingHearings).mockResolvedValue(11)
    render(<BillPicker topic={null} onChoose={jest.fn()} />)
    fireEvent.click(
      await screen.findByRole("radio", { name: "bill.search.hearings" })
    )
    expect(mockSortBy).toHaveBeenCalledWith("bills/sort/nextHearingAt:asc")
    expect(filters().numericFilters).toEqual([
      expect.stringMatching(/^nextHearingAt>=\d+$/)
    ])
  })

  it("asks about hearings on the topic's bills while the search is kept to them", async () => {
    // Hearings on the topic's bills, but none once every bill is searched
    // (which cannot happen, and shows the order follows what is asked).
    jest
      .mocked(countUpcomingHearings)
      .mockImplementation(async (_court, topics = []) =>
        topics.length > 0 ? 2 : 0
      )
    render(<BillPicker topic="housing" onChoose={jest.fn()} />)
    fireEvent.click(
      await screen.findByRole("radio", { name: "bill.search.hearings" })
    )
    expect(countUpcomingHearings).toHaveBeenCalledWith(
      194,
      topicIndexValues("housing")
    )
    expect(filters().facetFilters).toHaveLength(2)
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "bill.search.onTopic(topics.housing)"
      })
    )
    // Left on hearings with none in view, the search goes back to its first
    // order.
    await screen.findByRole("radio", {
      name: "bill.search.cosponsored",
      checked: true
    })
    expect(order("hearings")).not.toBeInTheDocument()
    expect(mockSortBy).toHaveBeenLastCalledWith(cosponsoredIndex)
    expect(filters().numericFilters).toEqual([])
    expect(filters().facetFilters).toEqual(["court:194"])
  })
})
