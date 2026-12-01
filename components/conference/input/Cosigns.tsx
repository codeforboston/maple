import { ReactNode } from "react"
import { useTranslation } from "next-i18next"
import styled, { css } from "styled-components"
import { TABS_H } from "../ConferenceTabs"
import { ConferenceTestimony } from "components/db"
import { jumpToSection } from "../navbar"
import { MOBILE_LAYOUT } from "../styles"
import { Pill, useCosign } from "./CosignButton"
import { Disc, Entry } from "./Entry"
import { TypeIcon } from "./Pickers"
import { BadgeCheck, ChevronDown, SquareText, UsersRound, X } from "./icons"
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
        {kind
          ? t(`input.cosign_count_${kind}`, { count })
          : t("input.cosign_count", { count })}
        {yours && (
          <>
            {t(
              org
                ? "input.cosign_including_you_organization"
                : "input.cosign_including_you"
            )}
            <Link
              type="button"
              onClick={onView ?? (() => jumpToSection("your-input"))}
            >
              {t("input.cosign_view_yours")}
            </Link>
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
  display: flow-root;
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
  float: left;
  display: flex;
  align-items: center;
  gap: 4px;

  @media (max-width: 450px) {
    [data-spread] & {
      display: contents;
    }
  }
`

const Total = styled.span`
  display: flex;
  align-items: center;
  gap: 4px;

  svg {
    margin-right: 2px;
  }
`

/** Hides or shows the cosigns under the card, at the floor's right; its
 * chevron points up while they're shown. In the floor's grey, darker on
 * hover, without the links' underline. On a wide card, out over the words'
 * 12px right padding (Entry's Text), to the card's edge. */
const Collapse = styled(Link)<{ $wide: boolean }>`
  display: flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  white-space: nowrap;
  color: ${ink.mid};
  text-decoration: none;

  &:hover {
    color: ${ink.mid};
  }

  svg {
    margin-right: 2px;
    transition: transform 120ms;
  }
  &[aria-expanded="true"] svg {
    transform: rotate(180deg);
  }

  @media ${MOBILE_LAYOUT} {
    position: relative;
    &::after {
      content: "";
      position: absolute;
      inset: -12px -8px;
    }
  }
`

/** Both labels in one place, the one not in use hidden, so the toggle keeps
 * the wider one's width and what follows it stays put. */
const Swap = styled.span`
  display: inline-grid;
  justify-items: start;

  > * {
    grid-area: 1 / 1;
  }
  > [data-off] {
    visibility: hidden;
  }
`

const Kinds = styled.span`
  display: flex;
  gap: 5px;
  margin-left: 17px;

  &&:first-child {
    margin-left: 0;
  }
  @media (hover: hover) {
    &&:first-child {
      margin-left: -12px;
    }
    &&:first-child:has(> :first-child[aria-pressed="true"]) {
      margin-left: 0;
    }
  }

  @media (max-width: 450px) {
    [data-spread] & {
      gap: 12px;
      margin-left: auto;
    }
  }
`

const Kind = styled.button`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 3.8em;
  margin-block: -4px;
  padding: 3px 9px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: none;
  font: inherit;
  color: inherit;

  @media (max-width: 450px) {
    [data-spread] & {
      min-width: max(3.8em, 3.8em + (100cqi - 320px) / 3);
    }
  }
  svg:last-child {
    margin: 0 -0.5px 0 3.5px;
  }
  @media (hover: hover) {
    &:enabled:hover {
      background: ${wash.default};
      color: ${ink.strong};
    }
  }
  @media (hover: none) {
    &:enabled {
      border-color: ${line.default};
    }
  }
  &&[aria-pressed="true"] {
    border-color: transparent;
    background: var(--maple-brand-primary);
    color: #fff;
  }

  @media ${MOBILE_LAYOUT} {
    &::after {
      content: "";
      position: absolute;
      inset: -9px 0;
    }
  }
`

/** The card's floor: how many cosigned, and, where cosigns are listed under
 * the card, the way to hide or show them. */
export function Floor({
  testimony,
  wide = false,
  open,
  onToggle,
  individuals,
  organizations,
  filter,
  onFilter
}: {
  testimony: ConferenceTestimony
  /** The card is wide (Entry's `wide`). */
  wide?: boolean
  /** The cosigns under the card are shown. */
  open?: boolean
  onToggle?: () => void
  individuals?: number
  organizations?: number
  filter?: "individual" | "organization"
  onFilter?: (kind: "individual" | "organization") => void
}) {
  const { t } = useTranslation("conferences")
  const total = (
    <>
      <BadgeCheck size={16} />
      <b>{testimony.cosignCount}</b>
      <span>{t("input.cosigned")}</span>
    </>
  )
  return (
    <Base data-spread={wide ? undefined : ""}>
      <Count>
        {!!individuals || !!organizations ? null : onToggle ? (
          <Collapse
            type="button"
            aria-expanded={open}
            onClick={onToggle}
            $wide={wide}
          >
            <ChevronDown size={16} />
            <Swap>
              <span data-off={open ? undefined : ""}>
                {t("input.cosigns_hide")}
              </span>
              <span data-off={open ? "" : undefined}>
                {t("input.cosigns_show")}
              </span>
            </Swap>
          </Collapse>
        ) : (
          <Total>{total}</Total>
        )}
        {(!!individuals || !!organizations) && (
          <Kinds>
            {!!individuals && (
              <Kind
                type="button"
                disabled={!onFilter}
                aria-pressed={filter === "individual"}
                onClick={() => onFilter?.("individual")}
              >
                <TypeIcon type="individual" size={16} />
                <b>{individuals}</b>
                <span className="visually-hidden">
                  {t("input.cosigners_individual", { count: individuals })}
                </span>
                {filter === "individual" && <X size={13} />}
              </Kind>
            )}
            {!!organizations && (
              <Kind
                type="button"
                disabled={!onFilter}
                aria-pressed={filter === "organization"}
                onClick={() => onFilter?.("organization")}
              >
                <TypeIcon type="organization" size={17} strokeWidth={1.88} />
                <b>{organizations}</b>
                <span className="visually-hidden">
                  {t("input.cosigners_organization", { count: organizations })}
                </span>
                {filter === "organization" && <X size={13} />}
              </Kind>
            )}
          </Kinds>
        )}
      </Count>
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
  box-shadow: inset 0 6px 6px -6px rgba(20, 20, 19, 0.12);

  @media (max-width: 450px) {
    margin: 16px -14px 0;
    padding: 14px 14px 4px;
  }
`

const Rows = styled.ul<{ $wide: boolean }>`
  display: flex;
  flex-direction: column;
  max-height: ${({ $wide }) => ($wide ? "35rem" : "41rem")};
  margin: -8px;
  padding: 8px;
  overflow-y: auto;
  list-style: none;

  &:has([data-expanded]) {
    max-height: none;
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
    & + &::before {
      margin: 18px 0 22px;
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

const Heading = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: -4px 0 18px;
  font-family: var(--maple-font-heading);
  font-size: 1rem;
  color: ${ink.mid};
`

const Soft = styled(Kind)`
  font-family: var(--maple-font-body);
  font-size: 0.8125rem;
  font-weight: 400;

  &&&[aria-pressed="true"] {
    border-color: transparent;
    background: ${brand.soft};
    color: var(--maple-brand-primary);
  }
`

/** The cosigns listed under the card they cosign, newest first. */
export function CosignList({
  cosigns,
  mine,
  wide,
  actions,
  showNoWords = false,
  heading,
  written = 0,
  hushed = false,
  onHush
}: {
  heading?: ReactNode
  written?: number
  hushed?: boolean
  onHush?: () => void
  cosigns: ConferenceTestimony[]
  /** The reader's own filing: if it is one of these, its row is theirs. */
  mine?: ConferenceTestimony
  /** The card is wide enough to hang the list under its words. */
  wide: boolean
  /** The kebab on each cosign. */
  actions: (cosign: ConferenceTestimony) => ReactNode
  /** A cosign without words says so (Entry's `showNoWords`). Off by
   * default. */
  showNoWords?: boolean
}) {
  const { t } = useTranslation("conferences")
  if (cosigns.length === 0) return null
  return (
    <List $wide={wide}>
      {heading && (
        <Heading>
          <span>{heading}</span>
          {onHush && (
            <Soft type="button" aria-pressed={hushed} onClick={onHush}>
              <SquareText size={16} />
              <b>{written}</b>
              <span className="visually-hidden">
                {t("input.cosigns_with_input")}
              </span>
              {hushed && <X size={13} />}
            </Soft>
          )}
        </Heading>
      )}
      <Rows $wide={wide} data-rows="">
        {cosigns.map(c => (
          <Row
            key={`${c.authorUid}-${c.id}`}
            id={c === mine ? "your-input" : undefined}
          >
            <Entry
              testimony={c}
              inContext
              showNoWords={showNoWords}
              own={c === mine}
              actions={actions(c)}
            />
          </Row>
        ))}
      </Rows>
    </List>
  )
}
