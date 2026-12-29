import { useRouter } from "next/router"
import { useEffect, useRef } from "react"

export type PageViewParams = {
  page_path: string
  page_location?: string
  page_title?: string
}

/**
 * Extracts the normalized pathname from a relative Next.js route URL or full URL,
 * stripping query strings, hash fragments, and trailing slashes (except root "/").
 */
export function extractPathname(url: string): string {
  const withoutHash = url.split("#")[0]
  const withoutQuery = withoutHash.split("?")[0]

  let pathname = withoutQuery
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(withoutQuery)) {
    try {
      pathname = new URL(withoutQuery).pathname
    } catch {
      pathname = withoutQuery
    }
  }

  if (pathname.length > 1 && pathname.endsWith("/")) {
    pathname = pathname.replace(/\/+$/, "") || "/"
  }

  return pathname || "/"
}

export function buildPageViewParams(
  pathname: string,
  loc: Pick<Location, "origin" | "href"> | undefined = typeof window !==
  "undefined"
    ? window.location
    : undefined,
  title: string | undefined = typeof document !== "undefined"
    ? document.title
    : undefined
): PageViewParams {
  const params: PageViewParams = { page_path: pathname }

  if (loc) {
    params.page_location =
      extractPathname(loc.href) === pathname
        ? loc.href
        : `${loc.origin}${pathname}`
  }

  if (title) {
    params.page_title = title
  }

  return params
}

/**
 * Sends a page view on initial mount and on Next.js route changes only when the
 * pathname actually changes, so query-only URL updates (such as InstantSearch
 * filters on Bills, Testimony, and Hearings) are not counted as separate page views.
 */
export function usePageViewTracking(
  onPageView: (pathname: string) => void | Promise<void>
): void {
  const router = useRouter()
  const lastTrackedPathRef = useRef<string | null>(null)
  const initialAsPathRef = useRef<string | null>(null)
  const onPageViewRef = useRef(onPageView)
  onPageViewRef.current = onPageView

  if (initialAsPathRef.current === null && router?.asPath) {
    initialAsPathRef.current = router.asPath
  }

  const events = router?.events

  useEffect(() => {
    if (!events) return

    const trackIfPathChanged = (url: string) => {
      const nextPath = extractPathname(url)
      if (nextPath === lastTrackedPathRef.current) {
        return
      }
      lastTrackedPathRef.current = nextPath
      Promise.resolve(onPageViewRef.current(nextPath)).catch(e =>
        console.warn("Failed to log Firebase page_view event", e)
      )
    }

    if (initialAsPathRef.current !== null) {
      trackIfPathChanged(initialAsPathRef.current)
    }

    events.on("routeChangeComplete", trackIfPathChanged)
    return () => {
      events.off("routeChangeComplete", trackIfPathChanged)
    }
  }, [events])
}
