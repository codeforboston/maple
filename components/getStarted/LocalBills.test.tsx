import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import { LegislatorBills, TownBills } from "./LocalBills"
import { getMember } from "components/db/members"
import { listTownBills, rankSeatBills } from "./closeToHome"
import {
  BillRecord,
  listBills,
  listIssueHearings,
  TourHearing
} from "./hearings"

jest.mock("./closeToHome", () => ({
  ...jest.requireActual("./closeToHome"),
  listTownBills: jest.fn(),
  rankSeatBills: jest.fn()
}))
jest.mock("./hearings", () => ({
  ...jest.requireActual("./hearings"),
  listBills: jest.fn(),
  listIssueHearings: jest.fn()
}))
jest.mock("components/hearing/hearing", () => ({}))
jest.mock("components/db/members", () => ({ getMember: jest.fn() }))
jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    // A key as itself; with values to fill in, "key(value,value)".
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}(${Object.values(opts).join(",")})` : key
  })
}))

const bill = (number: string): BillRecord => ({
  number,
  title: `Bill ${number}`,
  testimonyCount: 0
})

const SEATS = {
  representative: { id: "REP1", district: "1st Test", name: "Rep Example" },
  senator: null
}

describe("TownBills", () => {
  it("shows a town's bills a few at a time", async () => {
    jest
      .mocked(listTownBills)
      .mockResolvedValue(["H1", "H2", "H3", "H4"].map(bill))
    render(<TownBills municipality="NEWTON" onChoose={jest.fn()} />)
    expect(
      await screen.findByRole("heading", { name: "close.town.heading(Newton)" })
    ).toBeInTheDocument()
    expect(
      screen.getByText(/close\.town\.lead\(4,Newton\)/)
    ).toBeInTheDocument()
    expect(screen.getByText(/close\.town\.homeRule/)).toBeInTheDocument()
    expect(screen.getAllByRole("listitem")).toHaveLength(3)
    fireEvent.click(screen.getByRole("button", { name: "group.more(1)" }))
    expect(screen.getAllByRole("listitem")).toHaveLength(4)
  })

  it("says when a town has none", async () => {
    jest.mocked(listTownBills).mockResolvedValue([])
    render(<TownBills municipality="NEWBURY" onChoose={jest.fn()} />)
    expect(
      await screen.findByText("close.town.none(Newbury)")
    ).toBeInTheDocument()
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument()
  })

  it("says when the bills could not be loaded", async () => {
    jest.mocked(listTownBills).mockRejectedValue(new Error("down"))
    render(<TownBills municipality="NEWTON" onChoose={jest.fn()} />)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "close.town.failed(Newton)"
    )
  })
})

describe("LegislatorBills", () => {
  beforeEach(() => {
    // The representative's record lists what they filed and signed on to.
    jest.mocked(getMember).mockResolvedValue({
      SponsoredBills: ["H2"],
      CoSponsoredBills: ["H1"]
    } as any)
    jest.mocked(listBills).mockImplementation(async (_court, ids) => ({
      // In another order than asked, as the search answers.
      bills: [...ids].reverse().map(bill),
      about: []
    }))
  })

  it("lists them in their rank, marked with the person's legislator, on the topic", async () => {
    jest.mocked(rankSeatBills).mockResolvedValue(["H2", "H1"])
    render(
      <LegislatorBills seats={SEATS} topic="housing" onChoose={jest.fn()} />
    )
    expect(
      await screen.findByText("close.yours.leadTopic(2,topics.housing)")
    ).toBeInTheDocument()
    const items = await screen.findAllByRole("listitem")
    expect(items.map(item => item.textContent)).toEqual([
      expect.stringMatching(
        /^H\.2.*bill\.yours\.sponsor\(Rep Example,legislators\.representative\)/
      ),
      expect.stringMatching(
        /^H\.1.*bill\.yours\.cosponsor\(Rep Example,legislators\.representative\)/
      )
    ])
    expect(jest.mocked(rankSeatBills).mock.calls[0][2]).not.toHaveLength(0)
  })

  it("lists those heard on the issue chosen, by the issue's hearings", async () => {
    const hearing = (id: number, billIds: string[]): TourHearing => ({
      id,
      court: 194,
      startsAt: 0,
      committee: "Joint Committee on Housing",
      committeeCode: "J28",
      label: "",
      billIds,
      hasVideo: false
    })
    jest.mocked(listIssueHearings).mockResolvedValue({
      own: [hearing(1, ["H1", "H5"])],
      also: [hearing(2, ["H6"])]
    })
    jest.mocked(rankSeatBills).mockResolvedValue(["H1"])
    render(
      <LegislatorBills
        seats={SEATS}
        issue="housing"
        topic="housing"
        onChoose={jest.fn()}
      />
    )
    expect(
      await screen.findByText("close.yours.leadIssue(1,issues.housing)")
    ).toBeInTheDocument()
    const [, , topics, within] = jest.mocked(rankSeatBills).mock.lastCall!
    expect(topics).toEqual([])
    expect(within).toEqual(new Set(["H1", "H5", "H6"]))
  })

  it("says when they have none on the topic", async () => {
    jest.mocked(rankSeatBills).mockResolvedValue([])
    render(
      <LegislatorBills seats={SEATS} topic="housing" onChoose={jest.fn()} />
    )
    expect(
      await screen.findByText("close.yours.noneTopic(topics.housing)")
    ).toBeInTheDocument()
  })

  it("says when their lists could not be read", async () => {
    jest.mocked(getMember).mockRejectedValue(new Error("down"))
    // Another legislator: each one's lists are read once and kept.
    const seats = {
      representative: { id: "REP2", district: "2nd Test", name: "Rep Other" },
      senator: null
    }
    render(<LegislatorBills seats={seats} topic={null} onChoose={jest.fn()} />)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "close.yours.failed"
    )
  })
})
