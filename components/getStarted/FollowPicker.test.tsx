import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import { getProfile } from "components/db/profile"
import { usePublishedTestimonyListing } from "components/db/testimony/usePublishedTestimonyListing"
import { followBill } from "components/shared/FollowingQueries"
import FollowPicker from "./FollowPicker"

jest.mock("components/auth", () => ({
  useAuth: () => ({ user: { uid: "reader1" } })
}))
jest.mock("components/db/profile", () => ({ getProfile: jest.fn() }))
jest.mock("components/db/testimony/usePublishedTestimonyListing", () => ({
  usePublishedTestimonyListing: jest.fn()
}))
jest.mock("components/shared/FollowingQueries", () => ({
  billTopicName: (court: number, id: string) => `bill-${court}-${id}`,
  followBill: jest.fn(),
  unfollowBill: jest.fn()
}))
// The site's own follow buttons, as plain buttons named for what they follow.
jest.mock("components/shared/FollowButton", () => ({
  FollowUserButton: ({ userName }: { userName: string }) => {
    const { createElement } = jest.requireActual("react")
    return createElement("button", null, `follow ${userName}`)
  },
  BaseFollowButton: ({
    displayName,
    followAction
  }: {
    displayName: string
    followAction: () => void
  }) => {
    const { createElement } = jest.requireActual("react")
    return createElement(
      "button",
      { onClick: followAction },
      `follow ${displayName}`
    )
  }
}))
jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}(${Object.values(opts).join(",")})` : key
  })
}))

const BILL = { id: "H100", court: 194 }

/** Published testimony on the bill, as the bill page's listing returns it. */
const testimony = (
  authorUid: string,
  fullName: string,
  authorRole: string,
  position: string
) => ({
  authorUid,
  fullName,
  authorDisplayName: fullName,
  authorRole,
  position
})

const listing = (
  result: object[] | undefined,
  { loading = false, error = undefined as Error | undefined } = {}
) => {
  const setFilter = jest.fn()
  jest.mocked(usePublishedTestimonyListing).mockReturnValue({
    items: { result, loading, error },
    setFilter
  } as any)
  return setFilter
}

beforeEach(() => {
  jest.mocked(getProfile).mockReset().mockResolvedValue(undefined)
  jest.mocked(followBill).mockReset()
  jest.mocked(usePublishedTestimonyListing).mockReset()
  listing([])
})

describe("FollowPicker", () => {
  it("offers the bill, and follows it for the signed-in reader", () => {
    render(<FollowPicker bill={BILL} suggested={[]} />)
    expect(
      screen.getByRole("heading", { name: "follow.billHeading" })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "follow H.100" }))
    expect(followBill).toHaveBeenCalledWith("reader1", BILL)
  })

  it("lists the profiles the link suggests, leaving out one MAPLE does not have", async () => {
    jest
      .mocked(getProfile)
      .mockImplementation(async id =>
        id === "orgAAA111"
          ? ({ fullName: "Example Civic League" } as any)
          : undefined
      )
    render(<FollowPicker bill={null} suggested={["orgAAA111", "orgZZZ999"]} />)
    expect(
      await screen.findByRole("link", { name: "Example Civic League" })
    ).toHaveAttribute("href", "/profile?id=orgAAA111")
    expect(
      screen.getByRole("button", { name: "follow Example Civic League" })
    ).toBeInTheDocument()
    expect(screen.getAllByRole("listitem")).toHaveLength(1)
  })

  it("says so when none of the suggested profiles can be loaded", async () => {
    jest.mocked(getProfile).mockRejectedValue(new Error("private"))
    render(<FollowPicker bill={null} suggested={["orgAAA111"]} />)
    expect(
      await screen.findByText("follow.suggestedMissing")
    ).toBeInTheDocument()
  })

  it("lists each organization that testified on the bill once, with its position", async () => {
    const setFilter = listing([
      testimony("orgAAA111", "Example Civic League", "organization", "endorse"),
      testimony("orgBBB222", "Sample Tenants Union", "organization", "oppose"),
      testimony("person1", "A. Resident", "user", "endorse"),
      testimony("orgCCC333", "Placeholder Builders", "organization", "neutral")
    ])
    render(<FollowPicker bill={BILL} suggested={["orgAAA111"]} />)
    // Narrowed to organizations, as the bill page's Organizations tab is.
    expect(setFilter).toHaveBeenCalledWith({ authorRole: "organization" })
    expect(usePublishedTestimonyListing).toHaveBeenCalledWith({
      court: 194,
      billId: "H100"
    })
    expect(
      screen.getByRole("heading", { name: "follow.organizations(H.100)" })
    ).toBeInTheDocument()
    // The suggested one is not listed again; the individual is not listed.
    expect(
      screen.getByRole("link", { name: "Sample Tenants Union" })
    ).toBeInTheDocument()
    expect(
      screen.getByText("follow.position(practice.oppose)")
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Placeholder Builders" })
    ).toBeInTheDocument()
    expect(screen.queryByText("A. Resident")).not.toBeInTheDocument()
    expect(screen.getByText("follow.organizationsNote")).toBeInTheDocument()
    // The suggested profile settles too (it is not in MAPLE here).
    expect(
      await screen.findByText("follow.suggestedMissing")
    ).toBeInTheDocument()
  })

  it("says so when no organization has testified, or the listing fails", () => {
    const { unmount } = render(<FollowPicker bill={BILL} suggested={[]} />)
    expect(
      screen.getByText("follow.noOrganizations(H.100)")
    ).toBeInTheDocument()
    unmount()
    listing(undefined, { error: new Error("offline") })
    render(<FollowPicker bill={BILL} suggested={[]} />)
    expect(screen.getByText("follow.failed")).toBeInTheDocument()
  })

  it("offers nothing of its own with no bill and no suggestions", () => {
    const { container } = render(<FollowPicker bill={null} suggested={[]} />)
    expect(container).toBeEmptyDOMElement()
    expect(usePublishedTestimonyListing).not.toHaveBeenCalled()
    expect(getProfile).not.toHaveBeenCalled()
  })
})
