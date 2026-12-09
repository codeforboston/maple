import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/router"
import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { CardTitle, MOBILE_LAYOUT } from "../styles"
import { useMatches } from "../hooks"
import { ConferenceTestimony } from "components/db"
import { useInputContext } from "./context"
import { CosignButton } from "./CosignButton"
import { jumpTo } from "../navbar"
import {
  Band,
  CosignList,
  Floor,
  NoInput,
  parked,
  WordlessCount
} from "./Cosigns"
import { Entry } from "./Entry"
import { CosignerGroup, EntryModal, EntryView } from "./EntryModal"
import { Kebab } from "./Kebab"
import { MoreFilters } from "./MoreFilters"
import { Pagination } from "./Pagination"
import {
  AccountTypeFilter,
  AccountTypePicker,
  FeedSort,
  PositionFilter,
  PositionPicker,
  SortPicker
} from "./Pickers"
import { accountTypeOf, nameOf } from "./accounts"
import { brand, ink, line } from "./tokens"

const PAGE_SIZE = 5

/** A card with the cosigns of it the feed holds, newest first. A cosign whose
 * card is not here stands as a unit of its own. */
type Unit = { lead: ConferenceTestimony; cosigns: ConferenceTestimony[] }

const millis = (t?: { toDate: () => Date }) => (t ? t.toDate().getTime() : 0)

/** Builds the feed's cards from the flat input list: each input with its
 * cosigns, in the chosen sort order. */
function unitsOf(items: ConferenceTestimony[], sort: FeedSort): Unit[] {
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
  const posted = ({ lead }: Unit) => millis(lead.publishedAt)
  // The tally's date, or the newest cosign here while the tally catches up.
  const active = ({ lead, cosigns }: Unit) =>
    Math.max(
      millis(lead.publishedAt),
      millis(lead.lastCosignedAt),
      millis(cosigns[0]?.publishedAt)
    )
  const rank =
    sort === "active"
      ? active
      : sort === "cosigned"
      ? (u: Unit) => u.cosigns.length
      : posted
  return units.sort((a, b) => rank(b) - rank(a) || posted(b) - posted(a))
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

/** Puts the sort at the far right on desktop and just left of the filter on
 * phones. */
const Far = styled.div`
  order: 1;
  margin-left: auto;

  @media ${MOBILE_LAYOUT} {
    order: 0;
    & + ${End} {
      margin-left: 0;
    }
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
  const [sort, setSort] = useState<FeedSort>("active")
  const [page, setPage] = useState(0)
  const [pickedAuthors, setPickedAuthors] = useState<string[]>([])
  // The opened entry is in the address (`?input=<id>`), and the popup's
  // Who Cosigned tab with it (`&view=cosigns`), so it can be linked to and
  // Back closes it.
  const router = useRouter()
  const openedId =
    typeof router.query.input === "string" ? router.query.input : undefined
  const opened = useMemo(
    () => items.find(x => x.id === openedId),
    [items, openedId]
  )
  const openedView: EntryView =
    router.query.view === "cosigns" ? "cosigns" : "input"
  // True when opening added the address here, so closing steps back over it
  // rather than leaving the page twice in the history. A pasted link has no
  // entry to step back to.
  const pushed = useRef(false)
  // Keeps the section's #hash and any other parameters.
  const addressWith = (id?: string, view: EntryView = "input") => {
    const url = new URL(window.location.href)
    if (id) url.searchParams.set("input", id)
    else url.searchParams.delete("input")
    if (id && view !== "input") url.searchParams.set("view", view)
    else url.searchParams.delete("view")
    return url.pathname + url.search + url.hash
  }
  // Whether the opened entry's cosigns with input show under its card in
  // the popup (popupCard): hidden to start, each time one opens.
  const [popupListOpen, setPopupListOpen] = useState(false)
  // The kind whose count on a card opened the Who Cosigned tab, for the
  // popup to bring into view; not kept in the address. Any other way there
  // clears it.
  const [openedGroup, setOpenedGroup] = useState<CosignerGroup>()
  // The entries the popup came through to the one it shows, each with the
  // tab it was on, as a cosign's link opens what it cosigns, for its back
  // chevron; newest last. Not kept in the history, so Back and the X still
  // close the popup whole.
  const [trail, setTrail] = useState<
    { entry: ConferenceTestimony; view: EntryView }[]
  >([])
  const setOpened = (
    x: ConferenceTestimony,
    view: EntryView = "input",
    group?: CosignerGroup
  ) => {
    pushed.current = true
    setPopupListOpen(false)
    setOpenedGroup(group)
    setTrail([])
    // The page's own place in the history marked first as shallow and not to
    // be scrolled: closing steps back to it (closeOpened), and the router
    // otherwise takes that step as a fresh visit, sending the page to its
    // top or to the #section in its address.
    router
      .replace(addressWith(), undefined, { shallow: true, scroll: false })
      .then(() =>
        router.push(addressWith(x.id, view), undefined, {
          shallow: true,
          scroll: false
        })
      )
  }
  // A new tab takes the address's place rather than adding to it, so Back
  // still closes the popup.
  const setOpenedView = (view: EntryView, group?: CosignerGroup) => {
    if (!opened) return
    setOpenedGroup(group)
    router.replace(addressWith(opened.id, view), undefined, {
      shallow: true,
      scroll: false
    })
  }
  // Inside the popup, another entry in its place, taking the address's
  // place too, so Back still closes the popup.
  const showInPopup = (x: ConferenceTestimony, view: EntryView = "input") => {
    setPopupListOpen(false)
    setOpenedGroup(undefined)
    router.replace(addressWith(x.id, view), undefined, {
      shallow: true,
      scroll: false
    })
  }
  const openFromPopup = (x: ConferenceTestimony, view?: EntryView) => {
    if (opened) setTrail(was => [...was, { entry: opened, view: openedView }])
    showInPopup(x, view)
  }
  const backInPopup = () => {
    const last = trail[trail.length - 1]
    if (!last) return
    setTrail(was => was.slice(0, -1))
    showInPopup(last.entry, last.view)
  }
  const closeOpened = () => {
    setTrail([])
    if (pushed.current) {
      pushed.current = false
      router.back()
    } else
      router.replace(addressWith(), undefined, { shallow: true, scroll: false })
  }
  // Cards whose cosign list the reader opened or closed, against how it
  // starts (card's open).
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set())
  // On mobile every list starts closed, the cards kept short.
  const mobile = useMatches(MOBILE_LAYOUT)
  const { uid, followed } = useInputContext()

  const mine = useMemo(
    () => (uid ? items.find(x => x.authorUid === uid) : undefined),
    [items, uid]
  )

  // Ranked with every cosign, so one without words still brings its card up.
  const ranked = useMemo(() => unitsOf(items, sort), [items, sort])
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
  const shown = useMemo(() => ranked.filter(matches), [ranked, matches])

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
    const i = ranked.findIndex(u => u.lead.id === focus)
    setPage(i < 0 ? 0 : Math.floor(i / PAGE_SIZE))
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

  // The reader's own, when the page asks to show it: opened on its own in the
  // popup, as their strip's View opens it.
  useEffect(() => {
    if (seek && mine) setOpened(mine)
    // Once per ask.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek])

  // Who cosigned an entry, as its strip words it (Band's kind): all one kind,
  // both kinds, or, with a legislator among them, neither.
  const bandKind = (x: ConferenceTestimony) => {
    const kinds = items
      .filter(c => c.cosignOfId === x.id)
      .map(c => accountTypeOf(c.authorRole))
    const only =
      kinds.length > 0 && kinds.every(k => k === kinds[0]) ? kinds[0] : null
    return only === "individual" || only === "organization"
      ? only
      : kinds.length > 0 &&
        kinds.every(k => k === "individual" || k === "organization")
      ? "mixed"
      : undefined
  }

  const card = ({ lead: x, cosigns }: Unit, id?: string) => {
    const banded = !!x.cosignCount && !x.cosignOfId
    const kind = bandKind(x)
    const cosigners = items.filter(c => c.cosignOfId === x.id)
    // Under the card, the cosigns with input, each a row; then how many
    // cosigned without, in one line at the list's end.
    const listed = cosigns.filter(c => c.content)
    const wordless = cosigns.filter(c => !c.content)
    const also = (wide: boolean) =>
      wordless.length > 0 && (
        <WordlessCount
          cosigns={wordless}
          mine={mine}
          wide={wide}
          onOpen={() => setOpened(x, "cosigns")}
        />
      )
    // Shown to start where there is input to show, hidden where there is
    // none and on mobile; flipped either way by the floor's toggle.
    const open = (!mobile && cosigns.some(c => c.content)) !== flipped.has(x.id)
    const flip = () =>
      setFlipped(was => {
        const next = new Set(was)
        if (next.has(x.id)) next.delete(x.id)
        else next.add(x.id)
        return next
      })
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
                // The reader's own cosign, opened on its own in the popup.
                onView={() => mine && setOpened(mine)}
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
                    wide={wide}
                    open={open}
                    onToggle={flip}
                    cosigners={cosigners}
                    mine={mine}
                    onPeople={() => setOpened(x, "cosigns")}
                  />
                )
              : undefined
          }
          actions={<Kebab testimony={x} onView={() => setOpened(x)} />}
          onOpen={setOpened}
        >
          {wide =>
            open &&
            (cosigns.length > 0 ? (
              <CosignList
                cosigns={listed}
                mine={mine}
                wide={wide}
                summary={also(wide)}
                summaryAt={wordless[0]?.publishedAt.toDate()}
                actions={c => (
                  <Kebab testimony={c} onView={() => setOpened(c)} />
                )}
              />
            ) : (
              <NoInput wide={wide} />
            ))
          }
        </Entry>
      </Spot>
    )
  }

  // The opened entry's card in the popup: the feed's card without its strip,
  // its words whole, its cosigns with input hidden to start, its menus over
  // the popup. Its counts take the reader to the Who Cosigned tab.
  const popupCard = (
    x: ConferenceTestimony,
    cosigns: ConferenceTestimony[]
  ) => {
    const cosigned = !!x.cosignCount && !x.cosignOfId
    // Only the cosigns with input, whatever the feed's filter: the Who
    // Cosigned tab lists everyone.
    const listed = cosigns.filter(c => c.content)
    return (
      <Entry
        testimony={x}
        own={x === mine}
        fullBody
        bare
        onOpen={openFromPopup}
        floor={
          cosigned
            ? wide => (
                <Floor
                  wide={wide}
                  open={popupListOpen}
                  onToggle={() => setPopupListOpen(was => !was)}
                  cosigners={items.filter(c => c.cosignOfId === x.id)}
                  onPeople={() => setOpenedView("cosigns")}
                  tips={false}
                />
              )
            : undefined
        }
        actions={<Kebab testimony={x} raised beforeEdit={closeOpened} />}
      >
        {wide =>
          popupListOpen &&
          (listed.length > 0 ? (
            // Hung under the card's words as in the feed, without "cosigned
            // this position."
            <CosignList
              cosigns={listed}
              mine={mine}
              wide={wide}
              anchored={false}
              unnamed
              actions={c => (
                <Kebab testimony={c} raised beforeEdit={closeOpened} />
              )}
            />
          ) : (
            <NoInput wide={wide} />
          ))
        }
      </Entry>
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
        {/* The sort, out for now:
        <Far>
          <SortPicker value={sort} onChange={narrowing(setSort)} />
        </Far> */}
        {followable.length > 0 && (
          <End>
            <MoreFilters
              followable={followable}
              picked={pickedAuthors}
              onPick={narrowing(setPickedAuthors)}
            />
          </End>
        )}
      </Controls>
      {loading ? null : (
        <>
          {paged.length > 0 && (
            <Feed>
              {paged.map(u =>
                card(u, u.lead === mine ? "your-input" : undefined)
              )}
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
          ) : (
            <Empty $after={false}>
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
          )}
        </>
      )}
      {opened && (
        <EntryModal
          testimony={opened}
          onClose={closeOpened}
          cosigns={ranked.find(u => u.lead === opened)?.cosigns}
          mine={mine}
          view={openedView}
          onView={view => setOpenedView(view)}
          group={openedGroup}
          onOpen={openFromPopup}
          onBack={trail.length > 0 ? backInPopup : undefined}
          card={popupCard(
            opened,
            ranked.find(u => u.lead === opened)?.cosigns ?? []
          )}
        />
      )}
    </Section>
  )
}
