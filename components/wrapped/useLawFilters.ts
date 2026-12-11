import { useRouter } from "next/router"
import { useCallback, useState } from "react"
import { LAW_TYPES, LawFilters, LawSort, LawType } from "./types"

type State = { filters: LawFilters; sort: LawSort }

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined

/** The filters and order a link carries (?type=local&month=2026-08), with
 * anything the page doesn't know dropped. */
export function parseQuery(
  query: Record<string, string | string[] | undefined>,
  places: string[]
): State {
  const type = one(query.type)
  const month = one(query.month)
  const place = one(query.place)
  const q = one(query.q)?.slice(0, 100)
  return {
    filters: {
      type: LAW_TYPES.includes(type as LawType) ? (type as LawType) : undefined,
      month: month && /^\d{4}-\d{2}$/.test(month) ? month : undefined,
      place: place && places.includes(place) ? place : undefined,
      q: q?.trim() ? q : undefined
    },
    sort: one(query.sort) === "oldest" ? "oldest" : "newest"
  }
}

/** The explorer's filters and order, kept in the page's address so a
 * filtered view can be shared. */
export function useLawFilters(places: string[]) {
  const router = useRouter()
  const [state, setState] = useState<State>(() =>
    parseQuery(router.query, places)
  )

  const update = useCallback(
    (next: State) => {
      setState(next)
      const query: Record<string, string> = {}
      for (const [k, v] of Object.entries(router.query))
        if (
          typeof v === "string" &&
          !["type", "month", "place", "q", "sort"].includes(k)
        )
          query[k] = v
      for (const [k, v] of Object.entries(next.filters)) if (v) query[k] = v
      if (next.sort !== "newest") query.sort = next.sort
      router.replace({ pathname: router.pathname, query }, undefined, {
        shallow: true,
        scroll: false
      })
    },
    [router]
  )

  return {
    filters: state.filters,
    sort: state.sort,
    setFilters: (filters: LawFilters) => update({ ...state, filters }),
    setFilter: <K extends keyof LawFilters>(key: K, value: LawFilters[K]) =>
      update({ ...state, filters: { ...state.filters, [key]: value } }),
    setSort: (sort: LawSort) => update({ ...state, sort })
  }
}
