import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { CardTitle, MOBILE_LAYOUT } from "../styles"
import { ConferenceTestimony } from "components/db"
import { useInputContext } from "./context"
import { CosignButton } from "./CosignButton"
import { jumpTo, jumpToSection } from "../navbar"
import { Band, CosignList, Floor, parked } from "./Cosigns"
import { Entry } from "./Entry"
import { EntryModal } from "./EntryModal"
import { Kebab } from "./Kebab"
import { MoreFilters } from "./MoreFilters"
import { Pagination } from "./Pagination"
import {
  AccountTypeFilter,
  AccountTypePicker,
  PositionFilter,
  PositionPicker
} from "./Pickers"
import { accountTypeOf, nameOf } from "./accounts"
import { brand, ink, line } from "./tokens"

const PAGE_SIZE = 5

/** A card with the cosigns of it the feed holds, newest first. A cosign whose
 * card is not here stands as a unit of its own. */
type Unit = { lead: ConferenceTestimony; cosigns: ConferenceTestimony[] }

const millis = (t?: { toDate: () => Date }) => (t ? t.toDate().getTime() : 0)

/** Gathers each cosign under what it cosigns, newest first, where a card is as
 * new as its latest cosign: cosigning one brings it back up the feed. */
function unitsOf(items: ConferenceTestimony[]): Unit[] {
  const ids = new Set(items.map(x => x.id))
  const grouped = (x: ConferenceTestimony) =>
    !!x.cosignOfId && ids.has(x.cosignOfId)
  const under = new Map<string, ConferenceTestimony[]>()
  items.filter(grouped).forEach(x => {
    const group = under.get(x.cosignOfId!) ?? []
    group.push(x)
    under.set(x.cosignOfId!, group)
  })
  const byDate = (a: ConferenceTestimony, b: ConferenceTestimony) =>
    millis(b.publishedAt) - millis(a.publishedAt)
  const units = items
    .filter(x => !grouped(x))
    .map(x => ({ lead: x, cosigns: (under.get(x.id) ?? []).sort(byDate) }))
  // The tally's date, or the newest cosign here while the tally catches up.
  const rank = ({ lead, cosigns }: Unit) =>
    Math.max(
      millis(lead.publishedAt),
      millis(lead.lastCosignedAt),
      millis(cosigns[0]?.publishedAt)
    )
  return units.sort((a, b) => rank(b) - rank(a))
}

const Section = styled.section`
  ${parked}
`

const Controls = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 28px;
`

const End = styled.div`
  @media ${MOBILE_LAYOUT} {
    margin-left: auto;
  }
`

const Feed = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
`

/** What a jump scrolls to: the reader's own place at the top of the feed, or
 * the card a link is for. */
const Spot = styled.div`
  ${parked}
`

const Empty = styled.div<{ $after: boolean }>`
  margin-top: ${({ $after }) => ($after ? "20px" : "0")};
  /* Taller than its 22px all round. */
  padding: 44px 22px;
  text-align: center;
  background: var(--maple-surface-base);
  border: 1.5px dashed ${line.strong};
  border-radius: 12px;

  p {
    margin: 0;
  }
`

const EmptyTitle = styled.p`
  margin-bottom: 4px !important;
  font-size: 1rem;
  font-weight: 600;
  color: ${ink.strong};
`

const EmptyBody = styled.p`
  max-width: 560px;
  margin: 0 auto !important;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: ${ink.mid};
`

const ClearFilters = styled.button`
  margin-top: 14px;
  padding: 8px 18px;
  background: var(--maple-surface-base);
  border: 1px solid ${brand.fill};
  border-radius: 9999px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: ${brand.fill};
  &:hover {
    background: ${brand.soft};
  }
`

/**
 * Everything filed on a conference, with the controls that narrow it. The way
 * to file is the page's own button, not part of the feed.
 */
export function PublicInput({
  items,
  loading,
  focus,
  seek = 0
}: {
  items: ConferenceTestimony[]
  loading: boolean
  /** A card to bring into view, as a link to it asks. */
  focus?: string
  /** Counts up each time the page asks to show the reader their own. */
  seek?: number
}) {
  const { t } = useTranslation("conferences")
  const [type, setType] = useState<AccountTypeFilter>("all")
  const [position, setPosition] = useState<PositionFilter>("all")
  const [page, setPage] = useState(0)
  const [pickedAuthors, setPickedAuthors] = useState<string[]>([])
  const [opened, setOpened] = useState<ConferenceTestimony>()
  const [wordless, setWordless] = useState(false)
  const [hushed, setHushed] = useState<Set<string>>(() => new Set())
  // The cards whose cosigns the reader has shown or hidden (Floor), by card
  // id. Cosigns start hidden.
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set())
  const [narrowed, setNarrowed] = useState<
    Partial<Record<string, "individual" | "organization">>
  >({})
  const { uid, followed } = useInputContext()

  // The reader's own filing, whose card stands first.
  const mine = useMemo(
    () => (uid ? items.find(x => x.authorUid === uid) : undefined),
    [items, uid]
  )

  // Ranked with every cosign, so one without words still brings its card up.
  const ranked = useMemo(() => unitsOf(items), [items])
  // The reader's own card stands first with the cosigns under it, if it has
  // any. If theirs is a cosign, the card it cosigns stands first; a cosign
  // whose card is not here stands alone.
  const { ownUnit, others } = useMemo(() => {
    if (!mine) return { ownUnit: undefined, others: ranked }
    const ownUnit = ranked.find(
      u => u.lead === mine || u.cosigns.includes(mine)
    ) ?? { lead: mine, cosigns: [] }
    return { ownUnit, others: ranked.filter(u => u.lead !== ownUnit.lead) }
  }, [ranked, mine])
  // A card and its cosigns are narrowed as one: either matching keeps both.
  const matches = useCallback(
    (u: Unit) => {
      const one = (x: ConferenceTestimony) =>
        (position === "all" || x.position === position) &&
        (type === "all" || accountTypeOf(x.authorRole) === type) &&
        (pickedAuthors.length === 0 || pickedAuthors.includes(x.authorUid))
      return one(u.lead) || u.cosigns.some(one)
    },
    [position, type, pickedAuthors]
  )
  const shown = useMemo(() => others.filter(matches), [others, matches])
  const ownShown = ownUnit && matches(ownUnit) ? ownUnit : undefined
  const cosigned = useMemo(() => items.some(x => x.cosignOfId), [items])

  // The accounts being followed that have filed here, which is what the
  // filter mark offers.
  const followable = useMemo(() => {
    const seen = new Map<string, string>()
    items.forEach(x => {
      if (followed.has(x.authorUid) && !seen.has(x.authorUid))
        seen.set(x.authorUid, nameOf(x))
    })
    return [...seen].map(([id, name]) => ({ id, name }))
  }, [items, followed])

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const current = Math.min(page, pageCount - 1)
  const paged = shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)

  const clearFilters = () => {
    setType("all")
    setPosition("all")
    setPickedAuthors([])
    setPage(0)
  }

  // Narrowing the feed starts it from its first page.
  const narrowing =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value)
      setPage(0)
    }

  // Landing on a card: the filters let go of it, the feed turns to its page,
  // and once that page is drawn the window scrolls to it.
  const [sought, setSought] = useState<string>()
  useEffect(() => {
    if (!focus || loading) return
    clearFilters()
    const i = others.findIndex(u => u.lead.id === focus)
    setPage(ownUnit?.lead.id === focus || i < 0 ? 0 : Math.floor(i / PAGE_SIZE))
    setSought(focus)
    // Once per link; the feed changing under it is no reason to land again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, loading])
  useEffect(() => {
    if (!sought) return
    const el = document.querySelector<HTMLElement>(`[data-input="${sought}"]`)
    if (el) jumpTo(el)
    setSought(undefined)
  }, [sought])

  // Taking the reader to their own: whatever hides it lets go, the list it is
  // in opens, and once that is drawn the list and the window scroll to it.
  const [landing, setLanding] = useState(0)
  const viewMine = () => {
    if (!mine) return
    if (position !== "all" && mine.position !== position) setPosition("all")
    if (type !== "all" && accountTypeOf(mine.authorRole) !== type)
      setType("all")
    if (pickedAuthors.length > 0 && !pickedAuthors.includes(mine.authorUid))
      setPickedAuthors([])
    const id = ownUnit && ownUnit.lead !== mine ? ownUnit.lead.id : undefined
    if (id) {
      setFlipped(was => new Set(was).add(id))
      const k = narrowed[id]
      if (k && accountTypeOf(mine.authorRole) !== k)
        setNarrowed(was => ({ ...was, [id]: undefined }))
      if (!mine.content && wordless) {
        setWordless(false)
        setHushed(new Set())
      } else if (!mine.content && hushed.has(id)) {
        setHushed(was => {
          const next = new Set(was)
          next.delete(id)
          return next
        })
      }
    }
    setLanding(n => n + 1)
  }
  useEffect(() => {
    if (seek) viewMine()
    // Once per ask.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek])
  useEffect(() => {
    if (!landing) return
    const row = document.getElementById("your-input")
    const rows = row?.closest<HTMLElement>("[data-rows]")
    if (row && rows)
      rows.scrollTop +=
        row.getBoundingClientRect().top - rows.getBoundingClientRect().top - 8
    jumpToSection("your-input")
  }, [landing])

  const card = ({ lead: x, cosigns }: Unit, id?: string) => {
    const banded = !!x.cosignCount && !x.cosignOfId
    const kinds = items
      .filter(c => c.cosignOfId === x.id)
      .map(c => accountTypeOf(c.authorRole))
    const only =
      kinds.length > 0 && kinds.every(k => k === kinds[0]) ? kinds[0] : null
    const kind =
      only === "individual" || only === "organization"
        ? only
        : kinds.length > 0 &&
          kinds.every(k => k === "individual" || k === "organization")
        ? "mixed"
        : undefined
    const open = flipped.has(x.id)
    const sel = narrowed[x.id]
    const hush = wordless || hushed.has(x.id)
    const typed = cosigns.filter(
      c => !sel || accountTypeOf(c.authorRole) === sel
    )
    const hushable = typed.some(c => c.content) && typed.some(c => !c.content)
    const wordsOn = hush && hushable
    const listed = typed.filter(c => !wordsOn || !!c.content)
    const unhush = () =>
      setHushed(was => {
        const next = new Set(was)
        next.delete(x.id)
        return next
      })
    const toggleHush = () => {
      if (wordless) {
        setWordless(false)
        setHushed(new Set())
        return
      }
      setHushed(was => {
        const next = new Set(was)
        if (next.has(x.id)) next.delete(x.id)
        else next.add(x.id)
        return next
      })
    }
    const narrow = (k?: "individual" | "organization") =>
      setNarrowed(was => ({ ...was, [x.id]: k }))
    const flip = () =>
      setFlipped(was => {
        const next = new Set(was)
        if (next.has(x.id)) next.delete(x.id)
        else next.add(x.id)
        return next
      })
    const toggle = () => {
      flip()
      narrow()
      unhush()
    }
    const filter = (k: "individual" | "organization") => {
      if (sel === k) {
        if (open) flip()
        unhush()
        narrow()
        return
      }
      if (!open) flip()
      narrow(k)
    }
    return (
      <Spot key={`${x.authorUid}-${x.id}`} id={id} data-input={x.id}>
        <Entry
          testimony={x}
          own={x === mine}
          lead={!banded && <CosignButton testimony={x} />}
          band={
            banded && (
              <Band
                testimony={x}
                yours={mine?.cosignOfId === x.id}
                onView={viewMine}
                org={
                  !!mine && accountTypeOf(mine.authorRole) === "organization"
                }
                kind={kind}
              />
            )
          }
          floor={
            banded
              ? wide => (
                  <Floor
                    testimony={x}
                    wide={wide}
                    open={open}
                    onToggle={cosigns.length > 0 ? toggle : undefined}
                    individuals={
                      only ? 0 : kinds.filter(k => k === "individual").length
                    }
                    organizations={
                      only ? 0 : kinds.filter(k => k === "organization").length
                    }
                    filter={sel}
                    onFilter={cosigns.length > 0 ? filter : undefined}
                  />
                )
              : undefined
          }
          actions={<Kebab testimony={x} onView={() => setOpened(x)} />}
          onOpen={setOpened}
        >
          {wide =>
            open && (
              <CosignList
                cosigns={listed}
                heading={sel && t(`input.cosigns_showing_${sel}`)}
                written={typed.filter(c => c.content).length}
                hushed={wordsOn}
                onHush={sel && hushable ? toggleHush : undefined}
                mine={mine}
                wide={wide}
                actions={c => (
                  <Kebab testimony={c} onView={() => setOpened(c)} />
                )}
              />
            )
          }
        </Entry>
      </Spot>
    )
  }

  return (
    <Section id="input">
      <CardTitle>{t("input.title")}</CardTitle>
      {/* Always, however few have filed: an empty feed shows what could
          narrow it, and a short one keeps the way to cosigns without words
          (MoreFilters). */}
      <Controls>
        <AccountTypePicker value={type} onChange={narrowing(setType)} />
        <PositionPicker value={position} onChange={narrowing(setPosition)} />
        {(followable.length > 0 || cosigned) && (
          <End>
            <MoreFilters
              followable={followable}
              picked={pickedAuthors}
              onPick={narrowing(setPickedAuthors)}
              cosigns={cosigned}
              wordless={wordless}
              onWordless={narrowing((on: boolean) => {
                setWordless(on)
                setHushed(new Set())
              })}
            />
          </End>
        )}
      </Controls>
      {loading ? null : (
        <>
          {(ownShown || paged.length > 0) && (
            <Feed>
              {/* The jump lands on the reader's own: their card, or their
                  cosign in the group under the card it cosigns. */}
              {ownShown &&
                card(
                  ownShown,
                  ownShown.lead === mine ? "your-input" : undefined
                )}
              {paged.map(u => card(u))}
            </Feed>
          )}
          {paged.length > 0 ? (
            pageCount > 1 && (
              <Pagination
                page={current}
                pageCount={pageCount}
                onPage={setPage}
              />
            )
          ) : others.length > 0 || !ownShown ? (
            <Empty $after={Boolean(ownShown)}>
              <EmptyTitle>
                {t(
                  items.length === 0
                    ? "input.empty_title"
                    : "input.no_match_title"
                )}
              </EmptyTitle>
              <EmptyBody>
                {t(
                  items.length === 0
                    ? "input.empty_body"
                    : "input.no_match_body"
                )}
              </EmptyBody>
              {items.length > 0 && (
                <ClearFilters type="button" onClick={clearFilters}>
                  {t("input.clear_filters")}
                </ClearFilters>
              )}
            </Empty>
          ) : null}
        </>
      )}
      {opened && (
        <EntryModal testimony={opened} onClose={() => setOpened(undefined)} />
      )}
    </Section>
  )
}
