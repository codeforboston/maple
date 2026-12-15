import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import type { ConferenceTestimony } from "components/db"
import {
  ConferenceInputList,
  ProfileConferenceInput
} from "./ProfileConferenceInput"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && Object.keys(opts).length
        ? `${key} ${Object.values(opts).join(" ")}`
        : key,
    i18n: { language: "en" }
  })
}))

const mockPush = jest.fn()
jest.mock("next/router", () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock("components/auth", () => ({ useAuth: () => ({ user: undefined }) }))

// What the profile's author has filed, as the hook reads it.
let mockState: {
  items: ConferenceTestimony[]
  parents: Map<string, ConferenceTestimony>
  loading: boolean
}
jest.mock("components/db", () => ({
  useAuthorConferenceInput: () => mockState,
  usePublicProfile: () => ({ result: undefined })
}))

// The conferences that could be read, by id.
const mockConferences = new Map<string, { title: string; name?: string }>()
jest.mock("components/db/conferences", () => ({
  getConference: async (_court: number, id: string) => mockConferences.get(id)
}))

// jsdom has none of these, and the card and the clamp watch their width.
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.assign(global, { ResizeObserver: Observer })

const entry = (
  n: number,
  overrides: Partial<ConferenceTestimony> = {}
): ConferenceTestimony =>
  ({
    id: `t${n}`,
    authorUid: `u${n}`,
    authorDisplayName: `Author ${n}`,
    fullName: `Author ${n}`,
    authorRole: "user",
    position: "passSomething",
    content: `Words ${n}`,
    court: 194,
    conferenceId: `conf${n}`,
    billTitle: `Bill ${n}`,
    publishedAt: { toDate: () => new Date(2026, 9, n) },
    ...overrides
  } as unknown as ConferenceTestimony)

const mount = (state: Partial<typeof mockState>) => {
  mockState = {
    items: [],
    parents: new Map(),
    loading: false,
    ...state
  }
  return render(<ProfileConferenceInput uid="u1" />)
}

describe("ProfileConferenceInput", () => {
  beforeEach(() => {
    mockPush.mockReset()
    mockConferences.clear()
  })

  it("says so when the author has filed nothing", () => {
    mount({})
    expect(screen.getByText("conferenceInput.empty")).toBeInTheDocument()
  })

  it("shows nothing while loading", () => {
    mount({ loading: true })
    expect(screen.queryByText("conferenceInput.empty")).not.toBeInTheDocument()
  })

  it("puts each input under its conference, linked to the conference's input", async () => {
    mockConferences.set("conf1", {
      title: "An Act relative to phones",
      name: "Phone-Free Schools"
    })
    mount({ items: [entry(1)] })
    expect(
      await screen.findByRole("link", { name: "Phone-Free Schools" })
    ).toHaveAttribute("href", "/conferences/194/conf1#input")
    expect(screen.getAllByText("Words 1").length).toBeGreaterThan(0)
    expect(screen.getByText("conferenceInput.summary 1")).toBeInTheDocument()
  })

  it("uses the conference's title where it has no name", async () => {
    mockConferences.set("conf1", { title: "An Act relative to phones" })
    mount({ items: [entry(1)] })
    expect(
      await screen.findByRole("link", { name: "An Act relative to phones" })
    ).toBeInTheDocument()
  })

  it("falls back to the bill's title for a conference it could not read", () => {
    mount({ items: [entry(1)] })
    expect(screen.getByRole("link", { name: "Bill 1" })).toBeInTheDocument()
  })

  it("names the input a cosign cosigns, which opens its conference", () => {
    const parent = entry(2, { authorUid: "u2", fullName: "Sam Okafor" })
    mount({
      items: [
        entry(1, {
          conferenceId: "conf2",
          cosignOfId: "t2",
          cosignOfAuthorUid: "u2"
        })
      ],
      parents: new Map([["t2", parent]])
    })
    fireEvent.click(screen.getByRole("button", { name: /Sam Okafor/ }))
    expect(mockPush).toHaveBeenCalledWith("/conferences/194/conf2#input")
  })
})

describe("ConferenceInputList", () => {
  it("lists the input without the profile card's header", () => {
    mockState = { items: [entry(1)], parents: new Map(), loading: false }
    render(<ConferenceInputList uid="u1" />)
    expect(screen.getByText("conferenceInput.summary 1")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Bill 1" })).toBeInTheDocument()
    expect(screen.queryByText("conferenceInput.header")).not.toBeInTheDocument()
  })
})
