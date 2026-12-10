import { ReactNode, useEffect, useRef, useState } from "react"
import { useTranslation } from "next-i18next"
import styled, { css } from "styled-components"
import { TABS_H } from "../ConferenceTabs"
import { ConferenceTestimony } from "components/db"
import { jumpToSection } from "../navbar"
import { MOBILE_LAYOUT } from "../styles"
import { Pill, useCosign } from "./CosignButton"
import {
  AccountMark,
  Card,
  Disc,
  Entry,
  FiledOn,
  NoWords,
  When,
  YouBand
} from "./Entry"
import { TypeIcon } from "./Pickers"
import { accountTypeOf, initialsOf, nameOf } from "./accounts"
import { ChevronDown, UsersRound } from "./icons"
import { brand, ink, line, wash } from "./tokens"

/** Where a jump to a block of Public Input parks it: under the bars. */
export const parked = css`
  scroll-margin-top: calc(
    var(--maple-navbar-height) + var(--title-h, 5rem) + ${TABS_H} + 1.5rem
  );
`

const Strip = styled.p`
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 50px;
  margin: -20px -20px 16px;
  padding: 10px 20px;
  border-radius: 7px 7px 0 0;
  background: ${wash.default};
  font-size: 0.8125rem;
  line-height: 1.4;
  color: ${ink.midheavy};

  svg {
    flex-shrink: 0;
  }

  @media (max-width: 450px) {
    margin: -14px -14px 16px;
    padding: 10px 14px;
  }
`

const Link = styled.button`
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: ${brand.ink};
  text-decoration: underline dotted;
  text-underline-offset: 3px;
  &:hover {
    color: ${brand.fill};
  }
`

/** The strip's View, a little further from the "!" before it than a space
 * alone sets it. */
const ViewLink = styled(Link)`
  margin-left: 4px;
`

const WideOnly = styled.span`
  @media ${MOBILE_LAYOUT} {
    display: none;
  }
`

const NarrowOnly = styled.span`
  display: none;
  @media ${MOBILE_LAYOUT} {
    display: inline;
  }
`

/** The card's Cosign, moved from its corner to the band's end. The band is
 * already grey, so it keeps its white on hover. */
const BandPill = styled(Pill)`
  margin: 0 0 0 auto;
  &:hover {
    background: var(--maple-surface-base);
  }
`

/**
 * The strip across the top of a cosigned card: how many stand behind it,
 * whether the reader is one of them, and the way to join them. It takes the
 * place of the card's corner Cosign.
 */
export function Band({
  testimony,
  yours,
  org = false,
  kind,
  onView
}: {
  testimony: ConferenceTestimony
  /** The reader has cosigned it. */
  yours: boolean
  org?: boolean
  kind?: "individual" | "organization" | "mixed"
  onView?: () => void
}) {
  const { t } = useTranslation("conferences")
  const cosign = useCosign(testimony)
  const count = testimony.cosignCount ?? 0
  return (
    <Strip>
      <UsersRound size={16} />
      <span>
        <b>{count}</b>{" "}
        {/* Shortens cosign language on phones to accommodate available
            space. */}
        {kind && (kind === "mixed" || yours) ? (
          <>
            <WideOnly>{t(`input.cosign_count_${kind}`, { count })}</WideOnly>
            <NarrowOnly>{t("input.cosign_count", { count })}</NarrowOnly>
          </>
        ) : kind ? (
          t(`input.cosign_count_${kind}`, { count })
        ) : (
          t("input.cosign_count", { count })
        )}
        {yours && (
          <>
            {t(
              org
                ? "input.cosign_including_you_organization"
                : "input.cosign_including_you"
            )}
            <ViewLink
              type="button"
              onClick={onView ?? (() => jumpToSection("your-input"))}
            >
              {t("input.cosign_view_yours")}
            </ViewLink>
          </>
        )}
      </span>
      {cosign && (
        <BandPill type="button" onClick={cosign}>
          {t("input.cosign")}
        </BandPill>
      )}
    </Strip>
  )
}

const Base = styled.div`
  display: flex;
  align-items: center;
  margin-top: 20px;
  font-size: 0.8125rem;
  color: ${ink.mid};

  @media (max-width: 450px) {
    &[data-spread] {
      display: contents;
    }
  }
`

const Count = styled.span`
  display: flex;
  align-items: center;
  gap: 4px;

  @media (max-width: 450px) {
    [data-spread] & {
      display: contents;
    }
  }
`

/** The way to show or hide the cosigns under the card, its chevron pointing
 * up while they are shown: at the floor's far right, the chevron after its
 * words, centred under the card's menu (Entry's Corner: its 30px box
 * reaching 6px out, its middle 9px in from the edge); on mobile first, at
 * the left, the chevron before them, out over the empty side of its box
 * (3.5px at 14px), so it starts where the words above do. */
const Collapse = styled(Link)`
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  white-space: nowrap;
  color: ${ink.mid};
  text-decoration: none;

  &:hover {
    color: ${ink.strong};
  }

  svg {
    order: 1;
    margin-right: 2px;
    transition: transform 120ms;
  }
  &[aria-expanded="true"] svg {
    transform: rotate(180deg);
  }

  /* On mobile, a taller target than its line. */
  @media ${MOBILE_LAYOUT} {
    position: relative;
    order: -1;
    margin-left: 0;
    &::after {
      content: "";
      position: absolute;
      inset: -12px -8px;
    }
    svg {
      order: 0;
      margin: 0 2px 0 -3.5px;
    }
  }
`

/** Holds both labels in the same spot, hiding the one not in use, so the
 * button keeps the wider one's width and what is beside it doesn't jump:
 * at the right, the words against the chevron after them; on mobile, at
 * the left, against the chevron before them. */
const Swap = styled.span`
  display: inline-grid;
  justify-items: end;

  > * {
    grid-area: 1 / 1;
  }
  > [data-off] {
    visibility: hidden;
  }

  @media ${MOBILE_LAYOUT} {
    justify-items: start;
  }
`

const Kinds = styled.span`
  display: flex;
  /* Evens out the gaps around the pills, allowing for padding and the
     icons' empty edges. */
  gap: 13px;
  /* First on the floor, the first icon lines up with the words above; the
     pill's padding reaches left past them. */
  margin-left: -7px;

  /* On mobile, set off the way to show the cosigns before them
     (Collapse); on a phone, the row's 12px gap plus 12px, the rest of the
     row after them. */
  @media ${MOBILE_LAYOUT} {
    margin-left: 24px;
  }
  @media (max-width: 450px) {
    [data-spread] & {
      margin-left: 12px;
      margin-right: auto;
    }
  }
`

const Kind = styled.button`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 3.3em;
  margin-block: -4px;
  padding: 3px 6px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: none;
  font: inherit;
  color: inherit;
  /* Not a way anywhere: the names show over it (PeopleTip), on hover or, on
     a touch screen, a tap. */
  cursor: default;

  @media ${MOBILE_LAYOUT} {
    &::after {
      content: "";
      position: absolute;
      inset: -9px 0;
    }
  }
`

/** A count's kind in words. On mobile, for screen readers alone, as the
 * icon says it. */
const Word = styled.span`
  @media ${MOBILE_LAYOUT} {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
`

/** One cosigner in a list of them (EntryModal's Who Cosigned tab):
 * initials, name and their menu on one line. */
export const PersonRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  font-size: 0.875rem;
  color: ${ink.strong};

  /* The name takes the room between initials and menu. */
  > span {
    flex: auto;
    min-width: 0;
    margin-right: 14px;
  }
  && button {
    margin-right: 0;
  }
`

export const SmallDisc = styled(Disc)`
  && {
    --disc: 24px;
  }
`

/** YOU after the reader's own name, since the avatar is too small to carry
 * it. */
export const YouTag = styled.span`
  /* Matches the card's YOU pill at its 40px avatar size. */
  display: inline-flex;
  align-items: center;
  height: 12px;
  margin-left: 8px;
  padding: 0 6px;
  border-radius: 9999px;
  background: var(--maple-brand-primary);
  color: #fff;
  font-size: 7px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  vertical-align: middle;
`

/** A count of one kind of cosigner, and the names behind it in a note over
 * it (PeopleTip). */
const PeopleSpot = styled.span`
  position: relative;
  display: flex;
`

/** Over a count, while the pointer is on it or on the note, or it has
 * keyboard focus, or on a touch screen once the count is tapped (data-open, People):
 * who it counts, the reader's own first, by name, so they needn't open the
 * popup to see. Above the count, or under it where the bars pinned at the
 * top would cover it (data-down, People). A white card on a faint edge, as
 * the site's other notes, under those bars (z 12), as the menus are. Laid
 * out while hidden, so its height can be read. */
const PeopleTip = styled.span`
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 12;
  display: block;
  visibility: hidden;
  width: max-content;
  min-width: 200px;
  padding: 8px 16px;
  background: var(--maple-surface-base);
  border: 1px solid ${line.strong};
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  font-size: 0.8125rem;
  line-height: 1.5;
  color: ${ink.strong};
  white-space: normal;

  /* Spans the 8px between note and count, so the pointer can cross from
     one to the other without the note closing. */
  &::after {
    content: "";
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    height: 10px;
  }
  &[data-down] {
    top: calc(100% + 8px);
    bottom: auto;
  }
  &[data-down]::after {
    top: auto;
    bottom: 100%;
  }
  /* Focus from the keyboard only, so a click doesn't leave it open once the
     pointer has gone. */
  @media (hover: hover) {
    ${PeopleSpot}:hover &,
    ${PeopleSpot}:has(:focus-visible) & {
      visibility: visible;
    }
  }
  /* On a touch screen, not laid out at all until a tap opens it, so it
     can't widen the page while unseen. */
  @media (hover: none) {
    display: none;
    ${PeopleSpot}[data-open] & {
      display: block;
      visibility: visible;
    }
  }
`

/** The note's title: which kind of cosigns it lists, in Lexend as the
 * popup's titles over its lists are (EntryModal's GroupHead). */
const TipTitle = styled.span`
  display: block;
  padding: 4px 0;
  font-family: var(--maple-font-heading);
  white-space: nowrap;
`

/** Everyone the count counts, eight lines tall at most, then it scrolls
 * under the title; a scroll that reaches its end stops there rather than
 * moving the page. */
const TipNames = styled.span`
  display: block;
  max-height: calc(8 * (1.5em + 8px));
  overflow-y: auto;
  overscroll-behavior: contain;
`

/** A person in the note, a line each, their name on one line however long,
 * the note as wide as the longest. */
const TipLine = styled.span`
  display: block;
  padding: 4px 0;
  white-space: nowrap;
`

/** What a note over a count says (PeopleTip): which kind it lists, then
 * each of them by name, the reader's own first, since the note carries no
 * dates to order by. */
function TipBody({
  type,
  people,
  mine
}: {
  type: "individual" | "organization"
  people: ConferenceTestimony[]
  mine?: ConferenceTestimony
}) {
  const { t } = useTranslation("conferences")
  const listed =
    mine && people.includes(mine)
      ? [mine, ...people.filter(c => c !== mine)]
      : people
  return (
    <>
      <TipTitle>{t(`input.cosigns_title_${type}`)}</TipTitle>
      <TipNames>
        {listed.map(c => (
          <TipLine key={`${c.authorUid}-${c.id}`}>
            {nameOf(c)}
            {c === mine && <YouTag>{t("input.you")}</YouTag>}
          </TipLine>
        ))}
      </TipNames>
    </>
  )
}

/** How many of one kind cosigned: its icon and number, and who, in a note
 * over it (PeopleTip) where the floor offers one: on hover, or on a touch
 * screen a tap, which a tap anywhere else puts away. */
function People({
  type,
  people,
  mine,
  tip: withTip = true
}: {
  type: "individual" | "organization"
  people: ConferenceTestimony[]
  mine?: ConferenceTestimony
  /** The names over the count (PeopleTip). */
  tip?: boolean
}) {
  const { t } = useTranslation("conferences")
  const key =
    type === "individual"
      ? "input.cosigners_individual"
      : "input.cosigners_organization"
  // Above the count, unless the bars pinned at the top would cover it there:
  // their foot read from the card's own parking place under them
  // (PublicInput's Spot, parked, 1.5rem below it), the note's height from
  // the note laid out while hidden.
  const spot = useRef<HTMLSpanElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const [down, setDown] = useState(false)
  // How far left of the count it starts, where starting at it would run it
  // past the window's right edge: 16px short of that edge.
  const [shift, setShift] = useState(0)
  const place = () => {
    const s = spot.current
    const n = tip.current
    if (!s || !n) return
    const card = s.closest<HTMLElement>("[data-input]")
    const bars = card
      ? parseFloat(getComputedStyle(card).scrollMarginTop) - 24
      : 0
    const box = s.getBoundingClientRect()
    setDown(box.top - 8 - n.offsetHeight < bars)
    const past =
      box.left + n.offsetWidth - (document.documentElement.clientWidth - 16)
    setShift(Math.max(0, past))
  }
  // Open on a touch screen, from a tap on the count until a tap elsewhere;
  // placed once open, as it isn't laid out before (PeopleTip).
  const [tapped, setTapped] = useState(false)
  const touch = useRef(false)
  useEffect(() => {
    if (!tapped) return
    place()
    const away = (e: PointerEvent) => {
      if (!spot.current?.contains(e.target as Node)) setTapped(false)
    }
    document.addEventListener("pointerdown", away)
    return () => document.removeEventListener("pointerdown", away)
  }, [tapped])
  return (
    <PeopleSpot
      ref={spot}
      onPointerEnter={place}
      onFocus={place}
      data-open={tapped || undefined}
    >
      <Kind
        as={withTip ? "button" : "span"}
        type={withTip ? "button" : undefined}
        onPointerDown={(e: React.PointerEvent) => {
          touch.current = e.pointerType === "touch"
        }}
        onClick={() => {
          if (!withTip || !touch.current) return
          setTapped(was => !was)
        }}
      >
        {type === "individual" ? (
          <TypeIcon type="individual" size={16} />
        ) : (
          <TypeIcon type="organization" size={17} strokeWidth={1.88} />
        )}
        <b>{people.length}</b>
        <Word>{t(key, { count: people.length })}</Word>
      </Kind>
      {withTip && (
        <PeopleTip
          ref={tip}
          data-down={down || undefined}
          style={shift ? { left: -shift } : undefined}
        >
          <TipBody type={type} people={people} mine={mine} />
        </PeopleTip>
      )}
    </PeopleSpot>
  )
}

/** Shaped as a cosign's row (Entry's Head): the disc and the gap after it
 * at a row's sizes, the words at the name line's, in the grey of its
 * "cosigned this position." (Entry's Cosigned). */
const Wordless = styled.div<{ $wide: boolean }>`
  display: flex;
  /* The words wrap beside the initials, dropping below them only where a
     long run leaves them under 12em; on a narrow card the date takes a line
     of its own (LatestWhen). */
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ $wide }) => ($wide ? "18px" : "14px")};
  margin: 0;
  font-size: 15px;
  line-height: 1;
  color: ${ink.mid};

  @media (max-width: 450px) {
    gap: ${({ $wide }) => ($wide ? "18px" : "9px")};
    font-size: 14px;
  }
`

/** The discs, overlapping, each from the second on over two thirds of the
 * one before. */
const Pile = styled.span`
  display: flex;
  flex-shrink: 0;

  /* Set here rather than on the disc (Face), whose own class differs for
     the reader's own, so every disc after the first overlaps alike. */
  > * + * {
    margin-left: calc(var(--disc) * -0.67);
  }
`

/** One of them, at a row's size (Entry's Head): 40px, 34px under 768px,
 * 26px on a phone; a white edge setting it off from the one it overlaps.
 * The reader's own on a plain 2px MAPLE blue edge instead of the card's
 * ring, its YOU pill over its foot (YouBand). */
const Face = styled(Disc)`
  && {
    /* The reader's own 1px larger all round, its edge as thick, the row no
       taller for it. */
    --grow: ${({ $own }) => ($own ? "2px" : "0px")};
    --disc: calc(40px + var(--grow));
    /* Each over the one before it, in order: the reader's own, last, over
       the rest. */
    position: relative;
    box-shadow: 0 0 0 2px var(--maple-surface-base);
    ${({ $own }) =>
      $own
        ? "border: 2px solid var(--maple-brand-primary); margin-block: -1px;"
        : ""}
  }
  ${YouBand} {
    z-index: 1;
  }
  @media (max-width: 767px) {
    && {
      --disc: calc(34px + var(--grow));
    }
  }
  @media (max-width: 450px) {
    && {
      --disc: calc(26px + var(--grow));
    }
  }
`

/** The row's date, in a row's corner date's size and grey (Entry's When),
 * lined up with the rows' dates, the room of their menu left empty: its
 * 30px box, the 2px gap and the date's own 2px, less the 6px the corner
 * reaches out (Entry's Corner). */
const LatestWhen = styled(When)<{ $wide: boolean }>`
  margin-left: auto;
  margin-right: 28px;

  /* On a narrow card, at the foot on the right, as a row's date is there
     (Entry's FootDate). */
  ${({ $wide }) =>
    $wide ? "" : "flex-basis: 100%; margin-right: 0; text-align: right;"}
`

/** The words beside the initials, wrapping there, a little apart. */
const WordlessWords = styled.span`
  flex: 1 1 12em;
  min-width: 0;
  line-height: 1.4;
`

/** A single one's name, set as a row's name is (Entry's NameRow). */
const OneName = styled.span`
  font-weight: 500;
  letter-spacing: 0.02em;
  color: ${ink.strong};
`

/** The single one's account icon after their name, as a row's is (Entry's
 * NameRow and Person): 15px, 13px under 768px, 12px on a phone, in the
 * name's ink, dropped a little below the line, 6px either side (4px on a
 * phone). */
const OneMark = styled.span`
  display: inline-flex;
  margin: 0 6px;
  color: ${ink.strong};

  svg {
    position: relative;
    top: 0.09em;
    width: 15px;
    height: 15px;
  }
  @media (max-width: 767px) {
    svg {
      width: 13px;
      height: 13px;
    }
  }
  @media (max-width: 450px) {
    margin: 0 4px;
    svg {
      width: 12px;
      height: 12px;
    }
  }
`

/** A link set as a cosign's link to what it cosigned is (Entry's
 * ParentName): in a name's ink, over a dotted line 4px under it, the room
 * that takes given back so the line is no taller. */
const ViewAll = styled.button`
  padding: 0 0 4px;
  margin-bottom: -5px;
  border: 0;
  border-bottom: 1px dotted ${ink.faint};
  background: none;
  font: inherit;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: ${ink.strong};

  &:hover {
    border-bottom-color: ${ink.mid};
  }
`

/** Who cosigned a card without content, as one more row under its list:
 * with no words to read, they take no row each. All their initials,
 * overlapping, the newest over the rest and the reader's own over all,
 * then that they cosigned without input, a single one by name. */
export function WordlessCount({
  cosigns,
  mine,
  wide,
  onOpen
}: {
  /** Newest first. */
  cosigns: ConferenceTestimony[]
  mine?: ConferenceTestimony
  /** The rows are laid out wide (Entry's `hung`). */
  wide: boolean
  /** Opens the popup's Who Cosigned, where they are named. */
  onOpen?: () => void
}) {
  const { t } = useTranslation("conferences")
  const own = mine && cosigns.includes(mine) ? mine : undefined
  // Oldest first, so the newest is over the rest; the reader's own over all.
  const faces = [
    ...cosigns.filter(c => c !== own).reverse(),
    ...(own ? [own] : [])
  ]
  return (
    <Wordless $wide={wide}>
      <Pile aria-hidden>
        {faces.map(c => (
          <Face
            key={`${c.authorUid}-${c.id}`}
            $own={c === own}
            title={nameOf(c)}
          >
            {initialsOf(nameOf(c))}
            {c === own && <YouBand data-label={t("input.you")} />}
          </Face>
        ))}
      </Pile>
      <WordlessWords>
        {cosigns.length === 1 && (
          <>
            <OneName>{nameOf(cosigns[0])}</OneName>
            <OneMark>
              <AccountMark type={accountTypeOf(cosigns[0].authorRole)} />
            </OneMark>
          </>
        )}
        {t("input.cosigned_wordless")}
        {onOpen && (
          <>
            {" "}
            <ViewAll type="button" onClick={onOpen}>
              {t("input.view_all_cosigns")}
            </ViewAll>
          </>
        )}
      </WordlessWords>
      {/* The newest of them, at the far right, as a row's date is. */}
      <LatestWhen $wide={wide}>
        <FiledOn testimony={cosigns[0]} />
      </LatestWhen>
    </Wordless>
  )
}

/** The way into the card's View submission, after the counts: shown while
 * the pointer is on the card but not on the cosigns under it (marked
 * data-hung), or while it has the keyboard's focus, its room kept the rest
 * of the time so nothing moves. Not on a touch screen, which has no hover;
 * the card's menu has View Submission there. */
const Details = styled.button`
  margin-left: 13px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  white-space: nowrap;
  color: ${ink.mid};
  text-decoration: underline;
  text-underline-offset: 3px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 120ms;

  ${Card}:hover:not(:has([data-hung]:hover)) &,
  &:focus-visible {
    opacity: 1;
    pointer-events: auto;
  }
  &:hover {
    color: ${ink.strong};
  }
  @media (hover: none) {
    display: none;
  }
`

/** The card's floor: how many of each kind cosigned, which opens everyone
 * who did, and the way to show or hide the cosigns under the card (at the
 * right, or on mobile first, Collapse). */
export function Floor({
  wide = false,
  open,
  onToggle,
  cosigners = [],
  mine,
  onDetails,
  tips = true
}: {
  /** The card is wide (Entry's `wide`). */
  wide?: boolean
  /** The cosigns under the card are shown. */
  open?: boolean
  /** On every cosigned card, with input under it or not (NoInput). */
  onToggle?: () => void
  cosigners?: ConferenceTestimony[]
  /** The reader's own filing, first in the names it is among (People). */
  mine?: ConferenceTestimony
  /** Opens the card in the popup (View Details); none in the popup. */
  onDetails?: () => void
  /** The names over a kind's count (PeopleTip). False in the popup, whose
   * Who Cosigned tab lists them. */
  tips?: boolean
}) {
  const { t } = useTranslation("conferences")
  const individuals = cosigners.filter(
    c => accountTypeOf(c.authorRole) === "individual"
  )
  const organizations = cosigners.filter(
    c => accountTypeOf(c.authorRole) === "organization"
  )
  return (
    <Base data-spread={wide ? undefined : ""}>
      <Count>
        {(individuals.length > 0 || organizations.length > 0) && (
          <Kinds>
            {individuals.length > 0 && (
              <People
                type="individual"
                people={individuals}
                mine={mine}
                tip={tips}
              />
            )}
            {organizations.length > 0 && (
              <People
                type="organization"
                people={organizations}
                mine={mine}
                tip={tips}
              />
            )}
          </Kinds>
        )}
        {onDetails && (
          <Details type="button" onClick={onDetails}>
            {t("input.view_details")}
          </Details>
        )}
      </Count>
      {onToggle && (
        <Collapse type="button" aria-expanded={open} onClick={onToggle}>
          <ChevronDown size={14} />
          <Swap>
            <span data-off={open ? undefined : ""}>
              {t("input.cosigns_hide")}
            </span>
            <span data-off={open ? "" : undefined}>
              {t("input.cosigns_show")}
            </span>
          </Swap>
        </Collapse>
      )}
    </Base>
  )
}

/** The cosigns under a card, each a cosign in the context of that card's
 * input (Entry's `inContext`), under a hairline. */
const List = styled.div<{ $wide: boolean }>`
  margin: 20px -20px 0;
  /* At the foot, the room the last cosign's words no longer keep under
     themselves in context (Entry's Text), so the card ends as it did. */
  padding: 16px 20px 8px ${({ $wide }) => ($wide ? "78px" : "20px")};
  border-top: 1px solid ${line.default};

  @media (max-width: 450px) {
    margin: 16px -14px 0;
    padding: 14px 0 4px;
  }
`

const Rows = styled.ul<{ $wide: boolean }>`
  display: flex;
  flex-direction: column;
  max-height: ${({ $wide }) => ($wide ? "35rem" : "41rem")};
  /* Room inside the scroll edge for what sits above the first row: your own
     avatar's ring and the kebab, which reach up to 12px. */
  margin: -12px -8px -8px;
  padding: 12px 8px 8px;
  overflow-y: auto;
  list-style: none;

  &:has([data-expanded]) {
    max-height: none;
  }

  /* Runs cosign dividers edge to edge on phones; each row adds its padding
     back (Row). */
  @media (max-width: 450px) {
    margin-inline: 0;
    padding-inline: 0;
  }
`

/** One cosign, which a jump to the reader's own parks under the bars. From
 * the second on, a faint line between it and the one above, the line
 * holding the room on both sides of itself: 20px over it and 24px under
 * (18px and 22px on a phone), the 4px more under making up for the room the
 * words above keep under their last line. Its black at 7%, between the
 * panel's two washes (wash.default's 5% and wash.strong's 9%). */
const Row = styled.li`
  ${parked}

  & + &::before {
    content: "";
    display: block;
    height: 1px;
    margin: 20px 0 24px;
    background: rgba(0, 0, 0, 0.07);
  }
  @media (max-width: 450px) {
    padding-inline: 14px;
    & + &::before {
      margin: 18px -14px 22px;
    }
  }
`

/** A cosign's initials (Disc) where the cosign is drawn on its own, as the
 * cosign form's preview draws it: a step under the card's (Entry's
 * Portrait) on its 6px scale, where each step takes 2px off the letters:
 * 34px (11px letters), 28px under 768px, 22px on a phone. Doubled (&&) so it
 * holds over Disc's own size whatever order the styles load in. */
export const CosignDisc = styled(Disc)`
  && {
    --disc: 34px;
  }
  @media (max-width: 767px) {
    && {
      --disc: 28px;
    }
  }
  @media (max-width: 450px) {
    && {
      --disc: 22px;
    }
  }
`

/** Under a cosigned card whose cosigns have no input of their own, shown,
 * where the list would be (CosignList), that there is none yet. In the
 * quiet italic of a cosign without words (Entry's NoWords). */
export function NoInput({ wide }: { wide: boolean }) {
  const { t } = useTranslation("conferences")
  return (
    <List $wide={wide} data-hung>
      <NoWords $small={!wide}>{t("input.no_cosign_input")}</NoWords>
    </List>
  )
}

/** The cosigns listed under the card they cosign, newest first. */
export function CosignList({
  cosigns,
  mine,
  wide,
  actions,
  showNoWords = false,
  anchored = true,
  unnamed = false,
  summary,
  summaryAt
}: {
  cosigns: ConferenceTestimony[]
  /** The reader's own filing: if it is one of these, its row is theirs. */
  mine?: ConferenceTestimony
  /** The reader's own row carries the feed's anchor to it (#your-input).
   * False for a second copy of the list (EntryModal's), so there is one. */
  anchored?: boolean
  /** The card is wide enough to hang the list under its words. */
  wide: boolean
  /** The kebab on each cosign. */
  actions: (cosign: ConferenceTestimony) => ReactNode
  /** A cosign without words says so (Entry's `showNoWords`). Off by
   * default. */
  showNoWords?: boolean
  /** Without "cosigned this position." (Entry's `unnamed`). */
  unnamed?: boolean
  /** One row more among them, as the line for the card's cosigns without
   * content (WordlessCount), placed by `summaryAt`, its newest, among the
   * rows, newest first. */
  summary?: ReactNode
  summaryAt?: Date
}) {
  if (cosigns.length === 0 && !summary) return null
  const rows = cosigns.map(c => (
    <Row
      key={`${c.authorUid}-${c.id}`}
      id={anchored && c === mine ? "your-input" : undefined}
    >
      <Entry
        testimony={c}
        inContext
        showNoWords={showNoWords}
        // No byline on a cosign without words: its name and that it
        // cosigned are all it shows.
        bylined={!!c.content}
        unnamed={unnamed}
        hung={wide}
        own={c === mine}
        actions={actions(c)}
      />
    </Row>
  ))
  if (summary) {
    const older = cosigns.findIndex(
      c => c.publishedAt.toDate() < (summaryAt ?? new Date(0))
    )
    rows.splice(
      older < 0 ? rows.length : older,
      0,
      <Row key="summary">{summary}</Row>
    )
  }
  return (
    <List $wide={wide} data-hung>
      <Rows $wide={wide}>{rows}</Rows>
    </List>
  )
}
