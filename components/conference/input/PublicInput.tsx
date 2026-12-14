import { useCallback, useEffect, useMemo, useState } from "react"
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
import { EntryModal } from "./EntryModal"
import { Kebab } from "./Kebab"
import { MoreFilters } from "./MoreFilters"
import { Pagination } from "./Pagination"
import { useOpenedEntry } from "./useOpenedEntry"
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

/** Builds the feed's cards from the flat input list: each input with its
 * cosigns, the card with the latest filing or cosign first. */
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
  const posted = ({ lead }: Unit) => millis(lead.publishedAt)
  // The tally's date, or the newest cosign here while the tally catches up.
  const active = ({ lead, cosigns }: Unit) =>
    Math.max(
      millis(lead.publishedAt),
      millis(lead.lastCosignedAt),
      millis(cosigns[0]?.publishedAt)
    )
  return units.sort((a, b) => active(b) - active(a) || posted(b) - posted(a))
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

/** What a jump scrolls to: the reader's own card (#your-input), or the card
 * a link is for. */
const Spot = styled.div`
  ${parked}
`

const Empty = styled.div`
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
  const {
    opened,
    openedView,
    pickedCosign,
    popupListOpen,
    setPopupListOpen,
    setOpened,
    setOpenedView,
    openFromPopup,
    backInPopup,
    closeOpened
  } = useOpenedEntry(items)
  // The reader's own post being edited in the popup (EntryEditor), by id.
  const [editing, setEditing] = useState<string>()
  // Edit, from the feed: the popup opened on the post, editing it.
  const editInPopup = (x: ConferenceTestimony) => {
    setOpened(x)
    setEditing(x.id)
  }
  // Closing the popup leaves the edit too.
  const closePopup = () => {
    setEditing(undefined)
    closeOpened()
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
  const ranked = useMemo(() => unitsOf(items), [items])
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
    // Under the card, the cosigns with input, each a row, and those without
    // in one row of their own, placed among the rows by its newest date
    // (CosignList).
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
    // On a card someone has cosigned (by its tally, or its cosigns here while
    // the tally catches up), shown to start, and hidden on mobile, where they
    // would make the cards long; flipped either way by the floor's toggle. A
    // card no one has cosigned opens nothing.
    const cosignedHere = banded || cosigns.length > 0
    const open = cosignedHere && !mobile !== flipped.has(x.id)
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
                    onDetails={() => setOpened(x)}
                  />
                )
              : undefined
          }
          actions={
            <Kebab
              testimony={x}
              onView={() => setOpened(x)}
              onEditHere={() => editInPopup(x)}
            />
          }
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
                  <Kebab
                    testimony={c}
                    onView={() => setOpened(c)}
                    onEditHere={() => editInPopup(c)}
                  />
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
  // its words whole, its cosigns hidden to start, its menus over the popup.
  // Its counts take the reader to the Who Cosigned tab.
  const popupCard = (
    x: ConferenceTestimony,
    cosigns: ConferenceTestimony[]
  ) => {
    const cosigned = !!x.cosignCount && !x.cosignOfId
    // As the feed hangs them (card): whatever the feed's filter, the cosigns
    // with input each a row, and those without in one row of their own,
    // placed among the rows by its newest date, which opens the Who Cosigned
    // tab.
    const listed = cosigns.filter(c => c.content)
    const wordless = cosigns.filter(c => !c.content)
    const also = (wide: boolean) =>
      wordless.length > 0 && (
        <WordlessCount
          cosigns={wordless}
          mine={mine}
          wide={wide}
          onOpen={() => setOpenedView("cosigns")}
        />
      )
    return (
      <Entry
        testimony={x}
        own={x === mine}
        fullBody
        bare
        lexend
        onOpen={openFromPopup}
        floor={
          cosigned
            ? wide => (
                <Floor
                  wide={wide}
                  open={popupListOpen}
                  onToggle={() => setPopupListOpen(was => !was)}
                  cosigners={items.filter(c => c.cosignOfId === x.id)}
                  tips={false}
                />
              )
            : undefined
        }
        actions={
          <Kebab
            testimony={x}
            raised
            post
            beforeEdit={closePopup}
            onEditHere={() => setEditing(x.id)}
          />
        }
      >
        {wide =>
          popupListOpen &&
          (cosigns.length > 0 ? (
            // Hung under the card's words as in the feed, without "cosigned
            // this position."
            <CosignList
              cosigns={listed}
              mine={mine}
              wide={wide}
              anchored={false}
              unnamed
              summary={also(wide)}
              summaryAt={wordless[0]?.publishedAt.toDate()}
              actions={c => (
                <Kebab
                  testimony={c}
                  raised
                  beforeEdit={closePopup}
                  onEditHere={() => {
                    openFromPopup(c)
                    setEditing(c.id)
                  }}
                />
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
          narrow it. */}
      <Controls>
        <AccountTypePicker value={type} onChange={narrowing(setType)} />
        <PositionPicker value={position} onChange={narrowing(setPosition)} />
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
            <Empty>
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
          onClose={closePopup}
          editing={editing}
          onEditing={setEditing}
          cosigns={ranked.find(u => u.lead === opened)?.cosigns}
          mine={mine}
          view={openedView}
          onView={setOpenedView}
          pickedCosign={pickedCosign}
          onOpen={openFromPopup}
          onBack={backInPopup}
          card={popupCard(
            opened,
            ranked.find(u => u.lead === opened)?.cosigns ?? []
          )}
        />
      )}
    </Section>
  )
}
