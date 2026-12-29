import "@testing-library/jest-dom"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { ConferenceDetails } from "./ConferenceDetails"
import type { ConferencePageProps } from "./types"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.returnObjects
        ? // The hero's five steps.
          Array.from({ length: 5 }, (_, i) => ({
            h: `${key}.${i}.h`,
            p: `${key}.${i}.p`
          }))
        : opts && Object.keys(opts).length
        ? `${key} ${Object.values(opts).join(" ")}`
        : key,
    i18n: { language: "en" }
  }),
  // The key, the values and the links it would wrap, so a test can find the
  // link targets without an i18n instance.
  Trans: ({
    i18nKey,
    values = {},
    components = {}
  }: {
    i18nKey: string
    values?: Record<string, unknown>
    components?: Record<string, JSX.Element>
  }) => (
    <span data-testid={i18nKey}>
      {Object.values(values).join(" ")}
      {Object.values(components)}
    </span>
  )
}))

let asPath = "/conferences/194/data-privacy"
let mockQuery: Record<string, string> = {}
const mockReplace = jest.fn(async () => true)
jest.mock("next/router", () => ({
  __esModule: true,
  useRouter: () => ({ asPath, query: mockQuery, replace: mockReplace })
}))

jest.mock("usehooks-ts", () => ({ useMediaQuery: () => false }))
// react-markdown ships ESM only. This reads one link, as the gist writes it.
jest.mock("react-markdown", () => ({
  __esModule: true,
  default: ({
    children,
    components
  }: {
    children: string
    components?: { a?: React.ComponentType<any> }
  }) => {
    const match = children.match(/\[([^\]]+)\]\(([^)]+)\)/)
    const Link = components?.a ?? "a"
    return match ? (
      <p>
        {children.slice(0, match.index)}
        <Link href={match[2]}>{match[1]}</Link>
        {children.slice((match.index ?? 0) + match[0].length)}
      </p>
    ) : (
      <p>{children}</p>
    )
  }
}))

let mockLegislators = false
jest.mock("../featureFlags", () => ({
  useFlags: () => ({
    legislators: mockLegislators,
    hearingsAndTranscriptions: true
  })
}))

// jsdom has none; the page watches its title's height, and the tabs the
// column their sections sit in. Kept, so a test can say something resized.
const resized: (() => void)[] = []
class Observer {
  constructor(callback: () => void) {
    resized.push(callback)
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.assign(global, { ResizeObserver: Observer })

const profile = { representative: { id: "AHP1" } }
let mockItems: object[] = []
// A draft left on the reader's slot from before.
let mockDraft: object | undefined
jest.mock("../db", () => ({
  useProfile: () => ({ profile }),
  useConferenceTestimony: () => ({ items: mockItems, loading: false }),
  hasDraftChanged: () => false,
  usePublicProfile: () => ({ result: undefined }),
  useEditConferenceTestimony: () => {
    const noop = { execute: async () => {}, error: undefined, loading: false }
    return {
      loading: false,
      draftLoading: false,
      draft: mockDraft,
      saveDraft: noop,
      publishTestimony: noop,
      discardDraft: noop
    }
  }
}))

// Signed out unless a test says otherwise, so the panel is not mounted and
// the page needs no store.
let mockUser: { uid: string; emailVerified: boolean } | undefined
jest.mock("../auth", () => ({
  useAuth: () => ({ user: mockUser, authenticated: Boolean(mockUser) })
}))
jest.mock("components/api/report", () => ({
  useReportTestimony: () => ({ isError: false, isSuccess: false })
}))
jest.mock("components/TestimonyCard/ReportModal", () => ({}))
jest.mock("components/TestimonyCard/ReportToast", () => () => null)
// The panel stands for itself by its title, open or not, with its close.
jest.mock("./input/Panel", () => ({
  Panel: ({
    open,
    title,
    onClose
  }: {
    open: boolean
    title: string
    onClose: () => void
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        <button type="button" onClick={onClose}>
          close
        </button>
      </div>
    ) : null
}))
const mockDispatch = jest.fn()
jest.mock("../hooks", () => ({ useAppDispatch: () => mockDispatch }))
// A card's actions reach for the report API; the page's own tests do not.
jest.mock("./input/Kebab", () => ({ Kebab: () => null }))
jest.mock("./input/EntryModal", () => ({ EntryModal: () => null }))
// Following has its own tests; here it is a switch.
let mockFollowVisible = false
jest.mock("./FollowConference", () => ({
  ...jest.requireActual("./FollowConference"),
  useConferenceFollow: () => ({
    visible: mockFollowVisible,
    following: false,
    toggle: jest.fn()
  })
}))
jest.mock("./input/useFollowedAuthors", () => ({
  useFollowedAuthors: () => new Set()
}))

const mockBill = jest.fn()
jest.mock("../db/bills", () => ({
  useBill: (court: number, id: string) => mockBill(court, id)
}))

const loaded = (id: string, Title: string, DocumentText?: string) => ({
  loading: false,
  result: { id, content: { Title, DocumentText } }
})

const texts: Record<string, ReturnType<typeof loaded>> = {
  S2581: loaded(
    "S2581",
    "An Act to promote student learning",
    "\tSECTION 1. Phones.\r\n\r\n\tSECTION 2. Pouches."
  ),
  H5366: loaded(
    "H5366",
    "An Act relative to student mental health",
    "SECTION 1. Social media."
  )
}

const conference: ConferencePageProps["conference"] = {
  id: "student-learning-and-mental-health",
  name: "Phone-Free Schools",
  court: 194,
  title: "An Act to promote student learning and mental health",
  senateBillId: "S2581",
  houseBillId: "H5366",
  canonicalBillId: "S2581",
  status: "appointed",
  covered: true,
  reportBillId: null,
  confereeCounts: { senate: 3, house: 3 },
  analysisUpdatedAt: "2026-11-18",
  milestones: { passedOn: null, signedOn: null, chapter: null, endedNote: null }
}

/** A question before any report: nothing on how it was resolved. */
const unresolved = {
  outcome: null,
  edited: null,
  addressedBy: null,
  resolution: null,
  law: null,
  why: null
}

const props: ConferencePageProps = {
  conference,
  conferences: [
    conference,
    {
      id: "data-privacy",
      court: 194,
      name: "Data Privacy",
      title: "An Act establishing the Massachusetts data privacy act",
      senateBillId: "S2619",
      houseBillId: "H5479",
      canonicalBillId: "S2619",
      status: "appointed",
      covered: true,
      reportBillId: null,
      confereeCounts: { senate: 3, house: 3 },
      analysisUpdatedAt: "2026-11-18",
      milestones: {
        passedOn: null,
        signedOn: null,
        chapter: null,
        endedNote: null
      }
    }
  ],
  conferees: [
    {
      memberCode: "BPC0",
      branch: "Senate",
      chair: true,
      name: "Brendan P. Crighton",
      party: "Democrat",
      district: "Third Essex",
      seat: "senate-3-essex"
    },
    {
      memberCode: "MJR0",
      branch: "Senate",
      chair: false,
      name: "Michael J. Rodrigues",
      party: "Democrat",
      district: "First Bristol and Plymouth",
      seat: "senate-1-bristol-plymouth"
    },
    {
      memberCode: "PJD0",
      branch: "Senate",
      chair: false,
      name: "Peter J. Durant",
      party: "Republican",
      district: "Worcester and Hampshire",
      seat: "senate-worcester-hampshire"
    },
    {
      memberCode: "AHP1",
      branch: "House",
      chair: true,
      name: "Alice Hanlon Peisch",
      party: "Democrat",
      district: "14th Norfolk",
      seat: "house-14-norfolk"
    },
    {
      memberCode: "FAM1",
      branch: "House",
      chair: false,
      name: "Frank A. Moran",
      party: "Democrat",
      district: "17th Essex",
      seat: "house-17-essex"
    },
    {
      memberCode: "DTV1",
      branch: "House",
      chair: false,
      name: "David T. Vieira",
      party: "Republican",
      district: "3rd Barnstable",
      seat: "house-3-barnstable"
    }
  ],
  hearings: [
    {
      id: "hearing-5710",
      eventId: 5710,
      startsAt: Date.UTC(2026, 5, 4, 17)
    }
  ],
  gist: "This bill regulates how students use technology in schools.",
  differences: [
    {
      heading: "Social media ban",
      senate: null,
      house: "Regulates social media companies under Chapter 93M.",
      notes: { "Chapter 93M": ["Platforms must bar users under 14."] },
      ...unresolved
    },
    {
      heading: "Use or possession",
      senate: "Bans use and possession.",
      house: "Bans use.",
      notes: {},
      ...unresolved
    }
  ],
  similarities: [
    {
      heading: "Phones barred during the school day",
      body: "Every district must have a policy."
    }
  ],
  testimonyCount: 0
}

/** Neither the Public Input section nor its tab. */
const expectNoPublicInput = () => {
  expect(screen.queryByText("input.empty_title")).not.toBeInTheDocument()
  expect(screen.queryByRole("link", { name: "tab_input" })).toBeNull()
}

/** What useWide reads: jsdom lays nothing out, so every element is 0 wide. */
const widen = (px: number) =>
  jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(px)

beforeEach(() => {
  mockBill.mockImplementation((_court: number, id: string) => texts[id])
})

describe("ConferenceDetails", () => {
  const { scrollTo } = window

  beforeEach(() => {
    asPath = "/conferences/194/data-privacy"
    window.scrollTo = jest.fn()
  })

  afterEach(() => {
    mockUser = undefined
    mockItems = []
    mockQuery = {}
    mockReplace.mockClear()
    mockDispatch.mockClear()
    window.scrollTo = scrollTo
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true })
  })

  it("has one h1, the conference's", () => {
    render(<ConferenceDetails {...props} />)
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
  })

  // The hero is a page of its own, the Conference Committees page
  // (ConferenceHero.test.tsx).
  it("opens a conference's address with no hero above it", () => {
    render(<ConferenceDetails {...props} />)
    expect(
      screen.queryByRole("heading", { name: "hero.steps.0.h" })
    ).not.toBeInTheDocument()
  })

  it("names the six, the chairs, the bills and the hearing", () => {
    const { container } = render(<ConferenceDetails {...props} />)

    for (const name of [
      "B. Crighton",
      "M. Rodrigues",
      "P. Durant",
      "A. Peisch",
      "F. Moran",
      "D. Vieira"
    ]) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
    expect(screen.getAllByText("chair")).toHaveLength(2)

    const byline = screen.getByTestId("byline")
    // Each chamber's count, from the appointment.
    expect(byline).toHaveTextContent(/^Byline_senators 3 number\.3 3 /)
    expect(byline).toHaveTextContent("byline_representatives 3 number.3 3")
    expect(byline).toHaveTextContent("S.2581")
    expect(byline).toHaveTextContent("H.5366")
    expect(container.querySelector('a[href="/bills/194/S2581"]')).toBeTruthy()
    expect(container.querySelector('a[href="/bills/194/H5366"]')).toBeTruthy()

    // expect(screen.getByText(/hearing_held June 4, 2026/)).toHaveAttribute(
    //   "href",
    //   "/hearing/5710"
    // )
    expect(screen.getByText("seats_lit senate 3 40")).toBeInTheDocument()
    expect(screen.getByText("seats_lit house 3 160")).toBeInTheDocument()
  })

  it("says only that they were appointed once the committee no longer sits", () => {
    render(
      <ConferenceDetails
        {...props}
        conference={{ ...conference, status: "dissolved" }}
      />
    )
    expect(screen.getByTestId("byline_closed")).toBeInTheDocument()
    expect(screen.queryByTestId("byline")).not.toBeInTheDocument()
  })

  it("marks the viewer's own legislator", () => {
    render(<ConferenceDetails {...props} />)
    // Under the name in place of the district, and as the star on the portrait.
    expect(screen.getByText("your_representative")).toBeInTheDocument()
    expect(screen.getByLabelText("your_representative")).toBeInTheDocument()
    expect(screen.queryByText("14th Norfolk")).not.toBeInTheDocument()
    expect(screen.getByText("Third Essex")).toBeInTheDocument()
  })

  describe("conferee names", () => {
    afterEach(() => {
      mockLegislators = false
    })

    it("never nests a link in a button", () => {
      const { container } = render(<ConferenceDetails {...props} />)
      expect(container.querySelector("button a, a button")).toBeNull()
    })

    it("sends the name to malegislature.gov as an external link", () => {
      render(<ConferenceDetails {...props} />)
      const name = screen.getByText("A. Peisch").closest("a")!
      expect(name).toHaveAttribute(
        "href",
        expect.stringMatching(
          /^https:\/\/malegislature\.gov\/Legislators\/Profile\//
        )
      )
      expect(name).toHaveAttribute("target", "_blank")
    })

    it("sends the name to malegislature.gov even when legislator pages are on", () => {
      mockLegislators = true
      render(<ConferenceDetails {...props} />)
      const name = screen.getByText("A. Peisch").closest("a")!
      expect(name).toHaveAttribute(
        "href",
        expect.stringMatching(
          /^https:\/\/malegislature\.gov\/Legislators\/Profile\//
        )
      )
    })
  })

  it("lists every conference in the rail with the current one marked", () => {
    const { container } = render(<ConferenceDetails {...props} />)
    const other = 'a[href="/conferences/194/data-privacy"]'
    expect(container.querySelectorAll(other)).toHaveLength(1)
    expect(container.querySelector('a[aria-current="page"]')).toHaveTextContent(
      "Phone-Free Schools"
    )
    // On mobile, the floating button slides the same list in from the left,
    // hung off the body rather than the page. The drawer asks the window's
    // width of matchMedia, which jsdom leaves out.
    window.matchMedia = jest.fn(() => ({
      matches: false,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {}
    })) as never
    fireEvent.click(screen.getByLabelText("pick_conference"))
    expect(document.querySelectorAll(other)).toHaveLength(2)
  })

  it("lights a district when a conferee is pointed at", () => {
    const { container } = render(<ConferenceDetails {...props} />)
    const peisch = screen.getByText("A. Peisch").closest("a")!
    fireEvent.pointerEnter(peisch)
    const cell = container.querySelector('polygon[aria-label="A. Peisch"]')
    // Painted by party, and painted inline so the shared polygon rule in the
    // stylesheet cannot cover it; the other lit seats sit back.
    expect(cell).toHaveStyle({ fill: "#4682d5", fillOpacity: 1 })
    expect(
      container.querySelector('polygon[aria-label="D. Vieira"]')
    ).toHaveStyle({ fill: "#b53333", fillOpacity: 0.45 })
    // Nothing here is picked: the map's seats answer the pointer alone.
    expect(cell).not.toHaveAttribute("role")
  })

  it("takes input only while the conference is appointed", () => {
    const { unmount } = render(<ConferenceDetails {...props} />)
    // The title's (from md), the floating one (on mobile), and the one
    // beside the reader's own legislator.
    expect(screen.getAllByRole("button", { name: "input.share" })).toHaveLength(
      3
    )
    unmount()
    const reported = { ...conference, status: "reportFiled" as const }
    render(
      <ConferenceDetails {...props} conference={reported} testimonyCount={3} />
    )
    expect(
      screen.queryByRole("button", { name: "input.share" })
    ).not.toBeInTheDocument()
    // Public Input stays for the input it was given, and says it is closed.
    expect(screen.getByText("input.empty_title")).toBeInTheDocument()
    expect(screen.getByText("input.closed_note")).toBeInTheDocument()
  })

  describe("the Follow control", () => {
    afterEach(() => {
      mockFollowVisible = false
    })

    it("sits beside the title's button while the conference takes input", () => {
      mockFollowVisible = true
      render(<ConferenceDetails {...props} />)
      // The shared Follow button (components/shared/FollowButton.tsx), in its
      // own wrapper, beside the title's button.
      const follow = screen.getByRole("button", { name: "button.follow" })
      const [share] = screen.getAllByRole("button", { name: "input.share" })
      expect(share.parentElement).toContainElement(follow)
    })

    it("stands alone on a closed conference, where it is shown", () => {
      mockFollowVisible = true
      const enacted = { ...conference, status: "enacted" as const }
      render(<ConferenceDetails {...props} conference={enacted} />)
      expect(
        screen.getByRole("button", { name: "button.follow" })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "input.share" })
      ).not.toBeInTheDocument()
    })

    it("is absent where the hook hides it", () => {
      render(<ConferenceDetails {...props} />)
      expect(
        screen.queryByRole("button", { name: "button.follow" })
      ).not.toBeInTheDocument()
    })
  })

  it("greys the title's button once the reader has filed", () => {
    mockUser = { uid: "reader", emailVerified: true }
    mockItems = [
      {
        id: "t1",
        authorUid: "reader",
        authorDisplayName: "Reader",
        fullName: "Reader",
        authorRole: "user",
        position: "passSomething",
        content: "Words",
        publishedAt: { toDate: () => new Date(2026, 9, 1) }
      }
    ]
    render(<ConferenceDetails {...props} />)
    const [title] = screen.getAllByRole("button", { name: "input.share" })
    expect(title).toBeDisabled()
    expect(title).toHaveAttribute("title", "input.shared")
  })

  it("drops Public Input and its tab from a closed conference nobody gave input on", () => {
    const enacted = { ...conference, status: "enacted" as const }
    render(<ConferenceDetails {...props} conference={enacted} />)
    expectNoPublicInput()
  })

  it("takes no input on a conference we don't cover, and says why", () => {
    const uncovered = { ...conference, covered: false }
    render(<ConferenceDetails {...props} conference={uncovered} />)
    expect(screen.getByText("notice.not_covered")).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "input.share" })
    ).not.toBeInTheDocument()
    expectNoPublicInput()
  })

  describe("where a conference that no longer sits stands", () => {
    const none = conference.milestones
    const on = (
      status: "reportFiled" | "enacted" | "dissolved",
      milestones: Partial<typeof none> = {},
      reportBillId: string | null = "H5350"
    ) => ({
      ...conference,
      status,
      reportBillId,
      milestones: { ...none, ...milestones }
    })
    const show = (c: ReturnType<typeof on>) =>
      render(<ConferenceDetails {...props} conference={c} />)

    it("says nothing while the committee sits", () => {
      render(<ConferenceDetails {...props} />)
      expect(screen.queryByText(/^notice\./)).not.toBeInTheDocument()
      expect(screen.queryByTestId(/^notice\./)).toBeNull()
      expect(screen.getByText("who")).toBeInTheDocument()
    })

    it("leads with the agreement once the report is filed, and names the report", () => {
      show(on("reportFiled"))
      const headline = screen.getByText("notice.filed.title")
      expect(screen.getByTestId("notice.filed.body")).toHaveTextContent(
        "H.5350"
      )
      // Before the sentence on who negotiated it, so it is read first.
      expect(
        headline.compareDocumentPosition(screen.getByTestId("byline_agreed")) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      expect(screen.getByText("status.reportFiled")).toBeInTheDocument()
    })

    it("says the committee no longer meets, and that the page takes no input where it did", () => {
      const { unmount } = show(on("enacted"))
      expect(screen.getByText(/notice\.over_input/)).toBeInTheDocument()
      expect(screen.getByText("who_closed")).toBeInTheDocument()
      unmount()
      show({ ...on("enacted"), covered: false })
      expect(screen.getByText(/notice\.over$/)).toBeInTheDocument()
    })

    it("dates the Legislature's vote once the report has passed", () => {
      show(on("reportFiled", { passedOn: "2026-12-10" }))
      expect(
        screen.getByText("notice.passed.title December 10, 2026")
      ).toBeInTheDocument()
      expect(screen.getByTestId("notice.passed.body")).toHaveTextContent(
        "H.5350"
      )
    })

    it("dates the signing and names the act where the conference has them", () => {
      const { unmount } = show(on("enacted"))
      expect(screen.getByText("notice.law.title")).toBeInTheDocument()
      expect(screen.getByTestId("notice.law.body")).toHaveTextContent("H.5350")
      expect(screen.queryByText(/notice\.chapter/)).not.toBeInTheDocument()
      unmount()
      show(
        on("enacted", {
          signedOn: "2026-04-19",
          chapter: "Chapter 65 of the Acts of 2026"
        })
      )
      expect(
        screen.getByText("notice.signed.title April 19, 2026")
      ).toBeInTheDocument()
      expect(screen.getByTestId("notice.signed.body")).toHaveTextContent(
        "H.5350"
      )
      expect(
        screen.getByText(/notice\.chapter Chapter 65 of the Acts of 2026/)
      ).toBeInTheDocument()
    })

    it("says a dissolved conference produced no law, and why where it says", () => {
      const { unmount } = show(on("dissolved", {}, null))
      expect(screen.getByText("notice.ended.title")).toBeInTheDocument()
      expect(screen.getByText(/notice\.ended\.body/)).toBeInTheDocument()
      unmount()
      show(on("dissolved", { endedNote: "The governor vetoed it." }))
      expect(screen.getByText("notice.ended_report.title")).toBeInTheDocument()
      expect(screen.getByTestId("notice.ended_report.body")).toHaveTextContent(
        "H.5350"
      )
      expect(screen.getByText(/The governor vetoed it\./)).toBeInTheDocument()
    })

    it("still leads with the status where a report status names no report", () => {
      show(on("enacted", { signedOn: "2026-04-19" }, null))
      expect(screen.getByText("notice.law.title")).toBeInTheDocument()
      expect(screen.queryByTestId(/^notice\./)).toBeNull()
    })
  })

  it("sends a signed-out reader who cosigns to sign in, and offers it only while appointed", () => {
    mockItems = [
      {
        id: "t1",
        authorUid: "org",
        authorDisplayName: "Example Coalition",
        fullName: "Example Coalition",
        authorRole: "organization",
        position: "passSomething",
        content: "The letter.",
        publishedAt: { toDate: () => new Date(2026, 9, 1) }
      }
    ]
    try {
      const { unmount } = render(<ConferenceDetails {...props} />)
      fireEvent.click(screen.getByRole("button", { name: "input.cosign" }))
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ payload: "start" })
      )
      unmount()
      const reported = { ...conference, status: "reportFiled" as const }
      render(<ConferenceDetails {...props} conference={reported} />)
      expect(
        screen.queryByRole("button", { name: "input.cosign" })
      ).not.toBeInTheDocument()
    } finally {
      mockItems = []
    }
  })

  it("opens the cosign panel again after it is closed", () => {
    mockUser = { uid: "reader", emailVerified: true }
    mockItems = [
      {
        id: "t1",
        authorUid: "org",
        authorDisplayName: "Example Coalition",
        fullName: "Example Coalition",
        authorRole: "organization",
        position: "passSomething",
        content: "The letter.",
        publishedAt: { toDate: () => new Date(2026, 9, 1) }
      }
    ]
    try {
      render(<ConferenceDetails {...props} />)
      const cosign = () =>
        fireEvent.click(screen.getByRole("button", { name: "input.cosign" }))
      cosign()
      expect(screen.getByRole("dialog")).toBeInTheDocument()
      fireEvent.click(screen.getByRole("button", { name: "close" }))
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      cosign()
      expect(screen.getByRole("dialog")).toBeInTheDocument()
    } finally {
      mockItems = []
    }
  })

  describe("a link to cosign an input", () => {
    const letter = {
      id: "t1",
      authorUid: "org",
      authorDisplayName: "Example Coalition",
      fullName: "Example Coalition",
      authorRole: "organization",
      position: "passSomething",
      content: "The letter.",
      publishedAt: { toDate: () => new Date(2026, 9, 1) }
    }
    const address = "/conferences/194/student-learning-and-mental-health"
    // The page drops ?cosign from its address without moving the reader.
    const letGo = () =>
      expect(mockReplace).toHaveBeenCalledWith(address, undefined, {
        shallow: true,
        scroll: false
      })
    beforeEach(() => {
      mockItems = [letter]
      mockQuery = { cosign: "t1" }
      mockDraft = undefined
      // Landing on Your Input asks whether to move smoothly.
      window.matchMedia = jest.fn(() => ({ matches: true })) as never
    })

    it("opens the cosign panel for a signed-in reader, and lets go of the link", () => {
      mockUser = { uid: "reader", emailVerified: true }
      render(<ConferenceDetails {...props} />)
      expect(
        screen.getByRole("dialog", { name: "input.cosign_title" })
      ).toBeInTheDocument()
      letGo()
    })

    it("opens it over words of the reader's own left in a draft", () => {
      // Nothing is kept before Post, so a draft from before holds no input.
      mockDraft = { cosignOfId: null, content: "Old words." }
      mockUser = { uid: "reader", emailVerified: true }
      render(<ConferenceDetails {...props} />)
      expect(
        screen.getByRole("dialog", { name: "input.cosign_title" })
      ).toBeInTheDocument()
      letGo()
    })

    it("sends a signed-out reader to sign in once, keeping the link, and picks up after", () => {
      const { rerender } = render(<ConferenceDetails {...props} />)
      expect(mockDispatch).toHaveBeenCalledTimes(1)
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ payload: "start" })
      )
      expect(mockReplace).not.toHaveBeenCalled()

      mockUser = { uid: "reader", emailVerified: true }
      rerender(<ConferenceDetails {...props} />)
      expect(
        screen.getByRole("dialog", { name: "input.cosign_title" })
      ).toBeInTheDocument()
      expect(mockDispatch).toHaveBeenCalledTimes(1)
    })

    it("waits for a new account's email to be verified", () => {
      mockUser = { uid: "reader", emailVerified: false }
      render(<ConferenceDetails {...props} />)
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ payload: "verifyEmail" })
      )
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      expect(mockReplace).not.toHaveBeenCalled()
    })

    it("asks a reader who signs in to an unverified account to verify", () => {
      const { rerender } = render(<ConferenceDetails {...props} />)
      mockUser = { uid: "reader", emailVerified: false }
      rerender(<ConferenceDetails {...props} />)
      expect(mockDispatch).toHaveBeenCalledTimes(2)
      expect(mockDispatch).toHaveBeenLastCalledWith(
        expect.objectContaining({ payload: "verifyEmail" })
      )
    })

    const says = (why: string) => {
      expect(screen.getByRole("status")).toHaveTextContent(
        `input.cosign_link_${why}`
      )
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      letGo()
    }

    it("says the input has been removed", () => {
      mockQuery = { cosign: "gone" }
      render(<ConferenceDetails {...props} />)
      says("removed")
    })

    it("says the conference has closed, without asking a reader to sign in", () => {
      const reported = { ...conference, status: "reportFiled" as const }
      render(<ConferenceDetails {...props} conference={reported} />)
      says("closed")
      expect(mockDispatch).not.toHaveBeenCalled()
    })

    it("says a legislator's input or a cosign can't be cosigned", () => {
      mockItems = [{ ...letter, authorRole: "legislator" }]
      render(<ConferenceDetails {...props} />)
      says("not_cosignable")
    })

    it("says a reader who has filed here can't cosign, the author included", () => {
      mockUser = { uid: "org", emailVerified: true }
      render(<ConferenceDetails {...props} />)
      says("filed")
    })

    it("can be dismissed", () => {
      mockQuery = { cosign: "gone" }
      render(<ConferenceDetails {...props} />)
      fireEvent.click(screen.getByRole("button", { name: "input.close" }))
      expect(screen.queryByRole("status")).not.toBeInTheDocument()
    })
  })

  it("leads from its tabs to its sections", () => {
    const { container } = render(<ConferenceDetails {...props} />)
    const tabs = within(screen.getByRole("navigation", { name: "tabs_label" }))
      .getAllByRole("link")
      .map(a => [a.textContent, a.getAttribute("href")])
    expect(tabs).toEqual([
      ["tab_committee", "#committee"],
      ["tab_decided", "#decided"],
      ["tab_input", "#input"],
      ["tab_text", "#text"]
    ])
    for (const [, href] of tabs)
      expect(container.querySelector(href!)).toBeTruthy()
  })

  it("lights the tab of the section that has come up under the tabs", () => {
    // jsdom lays nothing out, so each section says where it is, 850px tall.
    const tops: Record<string, number> = {
      committee: 0,
      decided: 900,
      input: 1800,
      text: 2700
    }
    const rect = jest
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const top = tops[this.id] ?? 0
        return { top, bottom: top + 850 } as DOMRect
      })
    render(<ConferenceDetails {...props} />)
    const lit = () =>
      screen
        .getAllByRole("link")
        .filter(a => a.getAttribute("aria-current") === "true")
        .map(a => a.textContent)
    expect(lit()).toEqual(["tab_committee"])
    // The last section lights too, once a jump has parked it.
    tops.decided = -1800
    tops.input = -900
    tops.text = 0
    fireEvent.scroll(document)
    expect(lit()).toEqual(["tab_text"])
    // A section can move with no scroll, when one above it grows.
    tops.decided = 900
    tops.input = 1800
    tops.text = 2700
    act(() => resized.forEach(heard => heard()))
    expect(lit()).toEqual(["tab_committee"])
    rect.mockRestore()
  })

  describe("what needs to be resolved", () => {
    afterEach(() => jest.restoreAllMocks())

    it("opens the first difference, each chamber's text in its own card", () => {
      render(<ConferenceDetails {...props} />)
      const [first, second] = screen
        .getAllByRole("button", { expanded: true })
        .concat(screen.getAllByRole("button", { expanded: false }))
        .filter(b => /Social media ban|Use or possession/.test(b.textContent!))
      expect(first).toHaveTextContent("Social media ban")
      expect(first).toHaveAttribute("aria-expanded", "true")
      expect(second).toHaveAttribute("aria-expanded", "false")
      // The Senate bill has nothing on it, so its card says so.
      expect(screen.getByText("decided.not_in_bill")).toBeInTheDocument()
      expect(screen.getByText(/Regulates social media/)).toBeInTheDocument()
      expect(screen.queryByText("Bans use.")).not.toBeInTheDocument()
      fireEvent.click(second)
      expect(screen.getByText("Bans use.")).toBeInTheDocument()
    })

    it("links a markdown link in the gist, out to a new tab", () => {
      render(
        <ConferenceDetails
          {...props}
          gist="Voters passed [Question 1](https://example.org/q1) in November."
        />
      )
      const link = screen.getByRole("link", { name: "Question 1" })
      expect(link).toHaveAttribute("href", "https://example.org/q1")
      expect(link).toHaveAttribute("target", "_blank")
      expect(link).toHaveAttribute("rel", "noopener noreferrer")
    })

    it("opens a term's note on hover", () => {
      render(<ConferenceDetails {...props} />)
      fireEvent.pointerEnter(screen.getByText("Chapter 93M"))
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "Platforms must bar users under 14."
      )
    })

    it("lists the matches beside the differences only when there is room", () => {
      const { unmount } = render(<ConferenceDetails {...props} />)
      expect(screen.queryByText("decided.match")).not.toBeInTheDocument()
      unmount()
      widen(800)
      render(<ConferenceDetails {...props} />)
      const row = screen.getByRole("button", {
        name: /Phones barred during the school day/
      })
      expect(
        screen.queryByText("Every district must have a policy.")
      ).toBeNull()
      fireEvent.click(row)
      expect(
        screen.getByText("Every district must have a policy.")
      ).toBeInTheDocument()
    })

    it("lists no sources and marks no point with a citation", () => {
      widen(800)
      const { container } = render(<ConferenceDetails {...props} />)
      expect(screen.queryByText("decided.sources")).not.toBeInTheDocument()
      expect(container.querySelector("sup")).toBeNull()
      expect(
        screen.getByRole("button", { name: /Phones barred/ })
      ).toHaveTextContent(/^Phones barred during the school day$/)
    })

    it("says the reader's own legislator is deciding", () => {
      render(<ConferenceDetails {...props} />)
      expect(screen.getByTestId("decided.yours_one")).toHaveTextContent(
        "your_representative A. Peisch"
      )
    })

    it("says nothing of how it was resolved before a report", () => {
      render(<ConferenceDetails {...props} />)
      expect(screen.queryByText("resolved.title")).not.toBeInTheDocument()
      expect(screen.getByText("decided.title")).toBeInTheDocument()
      expect(
        screen.getByRole("link", { name: "tab_decided" })
      ).toBeInTheDocument()
    })

    it("keeps the questions as they were on a report nobody has written up", () => {
      widen(800)
      const reported = {
        ...conference,
        status: "reportFiled" as const,
        reportBillId: "H5350"
      }
      render(<ConferenceDetails {...props} conference={reported} />)
      expect(screen.queryByText("resolved.title")).not.toBeInTheDocument()
      expect(screen.getByText("decided.title_closed")).toBeInTheDocument()
      expect(screen.getByText("decided.closed_note")).toBeInTheDocument()
      expect(screen.getByText(/decided\.open_closed/)).toBeInTheDocument()
      expect(screen.getByText(/decided\.match_closed/)).toBeInTheDocument()
      // Still MAPLE's own analysis, and it still says so.
      expect(screen.getByTestId("analysis.line")).toBeInTheDocument()
      expect(
        screen.getByRole("link", { name: "tab_decided" })
      ).toBeInTheDocument()
    })

    it("heads the questions with their count, as the matches are headed", () => {
      widen(800)
      render(<ConferenceDetails {...props} />)
      expect(screen.getByText("decided.open")).toHaveTextContent(
        `decided.open${props.differences.length}`
      )
      expect(
        screen.getByRole("list", {
          name: `decided.open ${props.differences.length}`
        })
      ).toBeInTheDocument()
    })

    it("discloses where the whole section comes from, above all of it", () => {
      const { container } = render(<ConferenceDetails {...props} />)
      const line = screen.getByTestId("analysis.line")
      expect(line).toHaveTextContent("S.2581 H.5366")
      // Not the date: that closes the panel.
      expect(line).not.toHaveTextContent("November 18, 2026")
      // Before the overview's label, not inside the overview.
      const overview = screen.getByText("decided.overview")
      expect(
        line.compareDocumentPosition(overview) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      expect(overview.parentElement).not.toContainElement(line)

      const about = container.querySelector<HTMLButtonElement>(
        "button[aria-controls]"
      )!
      const panel = document.getElementById(
        about.getAttribute("aria-controls")!
      )!
      expect(about).toHaveAttribute("aria-expanded", "false")
      expect(panel).not.toBeVisible()
      fireEvent.click(about)
      expect(about).toHaveAttribute("aria-expanded", "true")
      expect(panel).toBeVisible()
      // The beta note first, the date last.
      expect(panel.firstElementChild).toHaveTextContent(
        "analysis.about.beta.title"
      )
      expect(panel.lastElementChild).toHaveTextContent(
        "analysis.updated November 18, 2026"
      )
      expect(
        within(panel).getByTestId("analysis.about.corrections.body")
      ).toContainHTML('href="mailto:info@mapletestimony.org"')
      fireEvent.click(about)
      expect(about).toHaveAttribute("aria-expanded", "false")
    })

    it("leaves the date out of the panel where the data has none", () => {
      const { container } = render(
        <ConferenceDetails
          {...props}
          conference={{ ...conference, analysisUpdatedAt: null }}
        />
      )
      const about = container.querySelector<HTMLButtonElement>(
        "button[aria-controls]"
      )!
      const panel = document.getElementById(
        about.getAttribute("aria-controls")!
      )!
      expect(screen.getByTestId("analysis.line")).toBeInTheDocument()
      expect(panel).not.toHaveTextContent("analysis.updated")
    })

    it("leaves the section and its tab out where nothing is written", () => {
      render(
        <ConferenceDetails {...props} differences={[]} similarities={[]} />
      )
      expect(screen.queryByText("decided.title")).not.toBeInTheDocument()
      expect(screen.queryByText("tab_decided")).not.toBeInTheDocument()
    })
  })

  describe("how the conference resolved it", () => {
    afterEach(() => {
      delete (window as Partial<Window>).matchMedia
    })
    const question = {
      senate: "The Senate's text.",
      house: "The House's text.",
      notes: {},
      ...unresolved
    }
    const resolved: ConferencePageProps = {
      ...props,
      conference: { ...conference, status: "enacted", reportBillId: "H5350" },
      differences: [
        {
          ...question,
          heading: "Who appoints the commissioners?",
          outcome: "combined",
          addressedBy: "both",
          resolution: "The governor appoints all three.",
          law: "The House structure, with a new proviso.",
          why: "One official chooses every commissioner."
        },
        {
          ...question,
          heading: "Are commissioners full time?",
          outcome: "senate",
          addressedBy: "both",
          edited: "One word cut",
          resolution: "All three, as the Senate wrote.",
          law: "The Senate's rule."
        },
        {
          ...question,
          heading: "How are hemp drinks regulated?",
          senate: "No study.",
          outcome: "dropped",
          addressedBy: "house",
          resolution: "Left out.",
          law: "Not in the law."
        },
        {
          ...question,
          heading: "When does it take effect?",
          senate: null,
          house: null,
          outcome: "new",
          addressedBy: "neither",
          resolution: "On signing.",
          law: "An emergency preamble."
        }
      ]
    }
    const shownQuestions = () =>
      screen
        .getAllByRole("button", { expanded: false })
        .map(b => b.textContent!)
        .filter(text => text.includes("?"))

    it("carries no disclosure, which speaks of open questions", () => {
      render(<ConferenceDetails {...resolved} />)
      expect(screen.queryByTestId("analysis.line")).not.toBeInTheDocument()
    })

    it("counts the outcomes over a bar, and keys the labels", () => {
      render(<ConferenceDetails {...resolved} />)
      const card = screen.getByRole("region", { name: "resolved.title" })
      // Senate 1, House 0, dropped 1, and 2 in words neither passed.
      expect(card).toHaveTextContent(
        "resolved.summary 4 1 0 1 2resolved.settled_count 1"
      )
      const bar = screen.getByRole("group", { name: "resolved.bar" })
      expect(
        Array.from(bar.querySelectorAll("button")).map(b =>
          b.getAttribute("aria-label")
        )
      ).toEqual([
        "resolved.segment resolved.outcome.senate 1 4",
        "resolved.segment resolved.outcome.combined 1 4",
        "resolved.segment resolved.outcome.new 1 4",
        "resolved.segment resolved.outcome.dropped 1 4"
      ])
      expect(card).toHaveTextContent("resolved.meaning.modified")
    })

    it("groups the questions by which bills took them up", () => {
      render(<ConferenceDetails {...resolved} />)
      expect(screen.getByText("resolved.list_title")).toBeInTheDocument()
      expect(
        screen.getByRole("link", { name: "tab_resolved" })
      ).toBeInTheDocument()
      expect(
        screen
          .getAllByRole("heading", { level: 3 })
          .map(h => h.textContent)
          .filter(h => h?.startsWith("resolved."))
      ).toEqual([
        "resolved.group.both.title (2)",
        "resolved.group.house.title (1)",
        "resolved.group.neither.title (1)",
        "resolved.settled"
      ])
      expect(screen.getByText("resolved.kept")).toBeInTheDocument()
    })

    it("filters from the bar or the row, and the bar's segment again clears it", () => {
      // The bar's segment jumps to the questions, which asks after motion.
      window.matchMedia = jest.fn(() => ({ matches: true })) as any
      render(<ConferenceDetails {...resolved} />)
      const segment = screen.getByRole("button", {
        name: "resolved.segment resolved.outcome.dropped 1 4"
      })
      fireEvent.click(segment)
      expect(window.scrollTo).toHaveBeenCalled()
      expect(shownQuestions()).toEqual([
        expect.stringContaining("How are hemp drinks regulated?")
      ])
      expect(segment).toHaveAttribute("aria-pressed", "true")
      const row = screen.getByRole("group", { name: "resolved.filters" })
      expect(
        within(row).getByRole("button", { pressed: true })
      ).toHaveTextContent("resolved.outcome.dropped 1")
      fireEvent.click(segment)
      expect(shownQuestions()).toHaveLength(4)
      fireEvent.click(
        within(row).getByRole("button", { name: "resolved.outcome.new 1" })
      )
      expect(shownQuestions()).toEqual([
        expect.stringContaining("When does it take effect?")
      ])
    })

    it("marks the outcome and any edit, and opens to the bills and the law", () => {
      render(<ConferenceDetails {...resolved} />)
      const fullTime = screen.getByRole("button", {
        name: /Are commissioners full time\?/
      })
      expect(fullTime).toHaveTextContent("All three, as the Senate wrote.")
      expect(fullTime).toHaveTextContent("resolved.outcome.senate")
      expect(fullTime).toHaveTextContent("resolved.edited_note One word cut")
      fireEvent.click(
        screen.getByRole("button", { name: /Who appoints the commissioners/ })
      )
      expect(
        screen.getByText("The House structure, with a new proviso.")
      ).toBeInTheDocument()
      expect(
        screen.getByText("One official chooses every commissioner.")
      ).toBeInTheDocument()
      // A silent chamber's card still says what its bill lacked.
      fireEvent.click(
        screen.getByRole("button", { name: /How are hemp drinks regulated/ })
      )
      expect(screen.getByText("No study.")).toBeInTheDocument()
    })
  })

  describe("bill text", () => {
    it("shows both texts side by side, Senate first, a paragraph per line", () => {
      render(<ConferenceDetails {...props} />)
      const sheets = screen.getAllByRole("article")
      expect(sheets.map(s => s.getAttribute("aria-label"))).toEqual([
        "senate S2581",
        "house H5366"
      ])
      expect(sheets[0]).toHaveTextContent("An Act to promote student learning")
      // Each line on its own: the blank line between them is dropped.
      expect(screen.getByText("SECTION 1. Phones.")).toBeInTheDocument()
      expect(screen.getByText("SECTION 2. Pouches.")).toBeInTheDocument()
      expect(sheets[1]).toHaveTextContent("SECTION 1. Social media.")
      expect(mockBill).toHaveBeenCalledWith(194, "S2581")
      expect(mockBill).toHaveBeenCalledWith(194, "H5366")
    })

    it("shows one chamber's text when one is picked, without fetching again", () => {
      render(<ConferenceDetails {...props} />)
      mockBill.mockClear()
      fireEvent.change(screen.getByLabelText("version"), {
        target: { value: "house" }
      })
      const sheets = screen.getAllByRole("article")
      expect(sheets).toHaveLength(1)
      expect(sheets[0]).toHaveAttribute("aria-label", "house H5366")
      // The hidden Senate text stays fetched, ready for switching back.
      expect(mockBill).toHaveBeenCalledWith(194, "S2581")
    })

    it("spins while a bill loads", () => {
      mockBill.mockImplementation((_court: number, id: string) =>
        id === "H5366" ? { loading: true } : texts[id]
      )
      render(<ConferenceDetails {...props} />)
      expect(screen.getByRole("status")).toHaveTextContent("text_loading")
      expect(screen.getAllByRole("article")).toHaveLength(1)
    })

    it("links to the PDF where MAPLE has no text", () => {
      mockBill.mockImplementation((_court: number, id: string) =>
        id === "H5366" ? loaded("H5366", "An Act", undefined) : texts[id]
      )
      render(<ConferenceDetails {...props} />)
      expect(screen.getByText("text_missing H5366")).toBeInTheDocument()
      expect(screen.getByText("text_pdf").closest("a")).toHaveAttribute(
        "href",
        "https://malegislature.gov/Bills/194/H5366.pdf"
      )
    })
  })
})
