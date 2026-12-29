import { act, render } from "@testing-library/react"
import * as firebaseAnalytics from "firebase/analytics"
import * as nextRouter from "next/router"
import { Provider as FirebaseProvider } from "./firebase"
import {
  buildPageViewParams,
  extractPathname,
  usePageViewTracking
} from "./pageViewTracking"

jest.mock("next/router", () => ({
  useRouter: jest.fn()
}))

jest.mock("firebase/analytics", () => ({
  initializeAnalytics: jest.fn(),
  isSupported: jest.fn(),
  logEvent: jest.fn()
}))

type RouteChangeListener = (url: string) => void

function createMockRouter(initialAsPath: string) {
  const listeners = new Set<RouteChangeListener>()
  const router = {
    asPath: initialAsPath,
    events: {
      on: jest.fn((event: string, cb: RouteChangeListener) => {
        if (event === "routeChangeComplete") listeners.add(cb)
      }),
      off: jest.fn((event: string, cb: RouteChangeListener) => {
        if (event === "routeChangeComplete") listeners.delete(cb)
      })
    },
    emitRouteChangeComplete(url: string) {
      router.asPath = url
      listeners.forEach(cb => cb(url))
    },
    listenerCount() {
      return listeners.size
    }
  }
  return router
}

function TrackerHarness({
  onPageView
}: {
  onPageView: (pathname: string) => void
}) {
  usePageViewTracking(onPageView)
  return null
}

describe("extractPathname", () => {
  it("strips query parameters and hash fragments", () => {
    expect(extractPathname("/bills?bills[refinementList][court][0]=194")).toBe(
      "/bills"
    )
    expect(extractPathname("/testimony?position=endorse#results")).toBe(
      "/testimony"
    )
    expect(extractPathname("/hearings?hasVideo=true")).toBe("/hearings")
    expect(extractPathname("/bills/194/H2995?tab=testimony#top")).toBe(
      "/bills/194/H2995"
    )
  })

  it("extracts pathname from full URLs and normalizes trailing slashes", () => {
    expect(extractPathname("https://mapletestimony.org/bills/?q=housing")).toBe(
      "/bills"
    )
    expect(extractPathname("/")).toBe("/")
    expect(extractPathname("/about/mission-and-goals/")).toBe(
      "/about/mission-and-goals"
    )
  })
})

describe("buildPageViewParams", () => {
  it("uses current href when location pathname matches, and origin + pathname otherwise", () => {
    expect(
      buildPageViewParams(
        "/bills",
        {
          origin: "https://mapletestimony.org",
          href: "https://mapletestimony.org/bills?utm_source=newsletter"
        },
        "Browse Bills | MAPLE"
      )
    ).toEqual({
      page_path: "/bills",
      page_location: "https://mapletestimony.org/bills?utm_source=newsletter",
      page_title: "Browse Bills | MAPLE"
    })

    expect(
      buildPageViewParams(
        "/bills/194/H2995",
        {
          origin: "https://mapletestimony.org",
          href: "https://mapletestimony.org/bills"
        },
        "H2995 | MAPLE"
      )
    ).toEqual({
      page_path: "/bills/194/H2995",
      page_location: "https://mapletestimony.org/bills/194/H2995",
      page_title: "H2995 | MAPLE"
    })
  })
})

describe("usePageViewTracking", () => {
  const mockedUseRouter = nextRouter.useRouter as jest.Mock

  beforeEach(() => {
    mockedUseRouter.mockReset()
  })

  it.each([
    [
      "Bills",
      "/bills",
      [
        "/bills?bills[refinementList][court][0]=194",
        "/bills?bills[query]=housing&bills[refinementList][court][0]=194",
        "/bills?bills[query]=housing&bills[refinementList][court][0]=194&bills[page]=2"
      ]
    ],
    [
      "Testimony",
      "/testimony",
      [
        "/testimony?publishedTestimony[refinementList][court][0]=194",
        "/testimony?publishedTestimony[refinementList][position][0]=endorse"
      ]
    ],
    [
      "Hearings",
      "/hearings",
      [
        "/hearings?hearings[refinementList][hasVideo][0]=true",
        "/hearings?hearings[refinementList][committeeName][0]=Judiciary"
      ]
    ]
  ])(
    "for %s search, sends one page view on load and ignores filter/query URL changes",
    (_label, basePath, filterUrls) => {
      const router = createMockRouter(basePath)
      mockedUseRouter.mockReturnValue(router)
      const onPageView = jest.fn()

      render(<TrackerHarness onPageView={onPageView} />)

      expect(onPageView).toHaveBeenCalledTimes(1)
      expect(onPageView).toHaveBeenCalledWith(basePath)

      for (const url of filterUrls) {
        act(() => {
          router.emitRouteChangeComplete(url)
        })
      }

      expect(onPageView).toHaveBeenCalledTimes(1)
    }
  )

  it("reports page views for other page loads and cross-page navigations", () => {
    const router = createMockRouter("/")
    mockedUseRouter.mockReturnValue(router)
    const onPageView = jest.fn()

    render(<TrackerHarness onPageView={onPageView} />)

    act(() => {
      router.emitRouteChangeComplete("/bills")
      router.emitRouteChangeComplete("/bills?bills[query]=climate")
      router.emitRouteChangeComplete("/bills/194/H2995")
      router.emitRouteChangeComplete("/bills/194/H2995#testimony")
      router.emitRouteChangeComplete("/bills/194/S100")
      router.emitRouteChangeComplete("/about/mission-and-goals")
      router.emitRouteChangeComplete("/bills")
    })

    expect(onPageView.mock.calls).toEqual([
      ["/"],
      ["/bills"],
      ["/bills/194/H2995"],
      ["/bills/194/S100"],
      ["/about/mission-and-goals"],
      ["/bills"]
    ])
  })

  it("cleans up the routeChangeComplete listener on unmount", () => {
    const router = createMockRouter("/bills")
    mockedUseRouter.mockReturnValue(router)
    const onPageView = jest.fn()

    const { unmount } = render(<TrackerHarness onPageView={onPageView} />)
    expect(router.listenerCount()).toBe(1)

    unmount()
    expect(router.listenerCount()).toBe(0)
  })

  it("is a safe no-op when rendered outside a Next.js router context", () => {
    mockedUseRouter.mockReturnValue(null)
    const onPageView = jest.fn()

    expect(() =>
      render(<TrackerHarness onPageView={onPageView} />)
    ).not.toThrow()
    expect(onPageView).not.toHaveBeenCalled()
  })
})

describe("Firebase Provider analytics page view integration", () => {
  const mockedUseRouter = nextRouter.useRouter as jest.Mock
  const mockedInitializeAnalytics =
    firebaseAnalytics.initializeAnalytics as jest.Mock
  const mockedIsSupported = firebaseAnalytics.isSupported as jest.Mock
  const mockedLogEvent = firebaseAnalytics.logEvent as jest.Mock
  const originalNodeEnv = process.env.NODE_ENV

  afterEach(() => {
    Object.defineProperty(process.env, "NODE_ENV", {
      value: originalNodeEnv,
      configurable: true
    })
    jest.clearAllMocks()
  })

  it("initializes Firebase Analytics with send_page_view: false and logs page_view only on path changes", async () => {
    Object.defineProperty(process.env, "NODE_ENV", {
      value: "production",
      configurable: true
    })

    const mockAnalyticsInstance = { app: {} }
    mockedInitializeAnalytics.mockReturnValue(mockAnalyticsInstance)
    mockedIsSupported.mockResolvedValue(true)

    const router = createMockRouter("/bills")
    mockedUseRouter.mockReturnValue(router)

    render(<FirebaseProvider />)

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(mockedInitializeAnalytics).toHaveBeenCalledTimes(1)
    expect(mockedInitializeAnalytics).toHaveBeenCalledWith(expect.anything(), {
      config: { send_page_view: false }
    })
    expect(mockedLogEvent).toHaveBeenCalledTimes(1)
    expect(mockedLogEvent).toHaveBeenCalledWith(
      mockAnalyticsInstance,
      "page_view",
      expect.objectContaining({ page_path: "/bills" })
    )

    // Filter changes on /bills must not trigger additional page_view events
    await act(async () => {
      router.emitRouteChangeComplete(
        "/bills?bills[refinementList][court][0]=194"
      )
      router.emitRouteChangeComplete(
        "/bills?bills[query]=housing&bills[refinementList][court][0]=194"
      )
      await Promise.resolve()
    })
    expect(mockedLogEvent).toHaveBeenCalledTimes(1)

    // Navigating to a Bill Details page must send a new page_view event
    await act(async () => {
      router.emitRouteChangeComplete("/bills/194/H2995")
      await Promise.resolve()
    })
    expect(mockedLogEvent).toHaveBeenCalledTimes(2)
    expect(mockedLogEvent).toHaveBeenLastCalledWith(
      mockAnalyticsInstance,
      "page_view",
      expect.objectContaining({ page_path: "/bills/194/H2995" })
    )
  })
})
