import { ReactNode, useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Trans, useTranslation } from "next-i18next"
import { Internal, maple } from "components/links"
import styled from "styled-components"
import { ConferenceTestimony, Testimony } from "components/db"
import { dbService } from "components/db/api"
import { MOBILE_LAYOUT } from "../styles"
import { useInputContext } from "./context"
import { Kebab, PostAction, usePostActions } from "./Kebab"
import { useTooltip } from "./Tooltip"
import { useLockedScroll } from "./useLockedScroll"
import { Close } from "./Close"
import { PersonRow, SmallDisc, YouTag } from "./Cosigns"
import { Entry, FiledOn, filedOn } from "./Entry"
import { EntryEditor } from "./EntryEditor"
import { TypeIcon } from "./Pickers"
import { accountTypeOf, initialsOf, nameOf } from "./accounts"
import { ChevronLeft, X } from "./icons"
import Select from "react-select"
import { brand, ink, line, positive, wash } from "./tokens"

/** Which of the popup's tabs is shown: the entry itself, or who cosigned
 * it. */
export type EntryView = "input" | "cosigns" | "cosigns3"

/** A kind of cosigner, a column each on the Who Cosigned tab. */
type CosignerGroup = "individual" | "organization"

/** The kind a cosigner is listed as. */
const cosignerGroup = (c: ConferenceTestimony): CosignerGroup =>
  accountTypeOf(c.authorRole) === "organization" ? "organization" : "individual"

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1045;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(3px);

  @media (min-width: 950px) {
    padding: 32px;
  }
`

const Dialog = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  max-height: 100%;
  overflow-y: auto;
  background: var(--maple-surface-page);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.28);

  /* The window's height, less the backdrop's 32px above and below, whichever
     tab shows, so switching tabs neither resizes nor moves it; what doesn't
     fit scrolls inside. */
  @media (min-width: 950px) {
    height: 100%;
    max-width: 1040px;
    border-radius: 12px;
  }

  /* While a post is edited here (EntryEditor), everything but it and the X
     faded, and inert so nothing else can be pressed. The side's cards one by
     one, as the side itself lays out no box when stacked (Side). */
  [data-held],
  [data-held-side] > * {
    opacity: 0.4;
    transition: opacity 0.15s linear;
  }
`

/** The popup's title and its way out, and under them its tabs (Tabs), held
 * at the top as the rest scrolls. 20px under the tabs' line, more than the
 * 16px between the things on a tab, so the tabs stand apart from what they
 * show. The X, and the back chevron where there is one, kept to the top,
 * so a title that wraps, as on a phone, doesn't pull them down to its
 * middle. */
const Header = styled.div`
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
  padding: 20px;
  background: var(--maple-surface-page);
  @media (min-width: 950px) {
    border-radius: 12px 12px 0 0;
  }
`

/** Between the entry and who cosigned it, under the title, on their own
 * line, a hairline under them, the one shown underlined in MAPLE blue, as
 * the conference page's tabs are. In Lexend, as the popup's labels. 24px
 * under the title's line (the Header's 12px gap and 12px more), so the title
 * and the tabs read as separate rows. */
const Tabs = styled.div`
  display: flex;
  flex-basis: 100%;
  gap: 24px;
  margin-top: 12px;
  /* The hairline drawn inside the row, under the tabs, so the one shown can
     lay its rule over it without reaching outside the row, which scrolls. */
  box-shadow: inset 0 -1px 0 ${line.default};

  /* Where the tabs don't fit, as on a phone, the row scrolls sideways
     rather than wrapping each tab, as the conference page's tabs do
     (ConferenceTabs), with no bar showing. */
  overflow-x: auto;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }

  /* On a phone, out to the popup's edges over the header's 20px sides, so a
     tab cut off at the edge shows there is more to scroll to. */
  @media (max-width: 575.98px) {
    flex-basis: calc(100% + 40px);
    margin-right: -20px;
    margin-left: -20px;
    padding: 0 20px;
  }
`

const Tab = styled.button`
  display: inline-flex;
  flex-shrink: 0;
  align-items: baseline;
  gap: 6px;
  padding: 4px 2px 10px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  font-family: var(--maple-font-heading);
  font-size: 0.875rem;
  white-space: nowrap;
  color: ${ink.mid};

  &:hover {
    color: ${ink.strong};
  }
  &[aria-selected="true"] {
    border-bottom-color: var(--maple-brand-primary);
    color: ${ink.strong};
  }
`

/** How many cosigned, after the Who Cosigned tab's name or a kind's title. */
const TabCount = styled.span`
  font-size: 0.8125rem;
  color: ${ink.faint};
`

/** A cosign's card on the Cosigners' Posts tab, on the testimony card's edge
 * (Main); the card pads itself. */
const Original = styled.div`
  min-width: 0;
  background: var(--maple-surface-base);
  border: 1px solid ${line.default};
  border-radius: 3px;
`

/** A cosign picked on the Cosigners' Posts tab, in the Testimony tab's
 * columns (Columns, Main): its card at least 600px, and beside it from
 * 950px its Side at the Testimony tab's 300px, which below that joins the
 * column, the Actions over the card. */
const Solo = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;

  > ${Original} {
    flex: none;
  }
  @media (min-width: 950px) {
    flex-direction: row;

    > ${Original} {
      flex: 1;
      align-self: flex-start;
      min-width: 600px;
    }
  }
`

/** The Who Cosigned tab: individuals on the left and organizations on the
 * right, a column each (Cosigners); one under the other on a narrower
 * screen. A kind no one cosigned as has no column, and the other keeps its
 * half. */
const CosignsBody = styled.div`
  display: grid;
  align-items: start;
  gap: 16px;
  padding: 0 20px 20px;

  @media (min-width: 950px) {
    grid-template-columns: 1fr 1fr;
  }
`

/** The Cosigners' Posts tab: its search, and under it the cosign picked in
 * it, if any. */
const PostsBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  padding: 0 20px 20px;
`

/** The search, set by its class names (classNamePrefix "cosign-search"),
 * as the search pages' sort menu is set (search/SortBy.tsx): a white field
 * on a light edge, squared at 3px, MAPLE blue round it while typed in; in
 * its list, the name the arrows or pointer are on washed, the picked one in
 * MAPLE blue and bold. Across the tab, and the title of the post picked. */
const SearchBox = styled.div`
  position: relative;
  font-family: var(--maple-font-body);
  font-size: 0.875rem;

  .cosign-search__control {
    min-height: 38px;
    border-color: ${line.default};
    border-radius: 3px;
    box-shadow: none;
  }
  .cosign-search__control:hover {
    border-color: ${line.default};
  }
  .cosign-search__control--is-focused,
  .cosign-search__control--is-focused:hover {
    border-color: ${brand.fill};
  }
  .cosign-search__placeholder {
    color: ${ink.mid};
  }
  /* What it says in the field, the search's prompt or whose post is
     showing ("Name's Post"), at the size of a heading in Lexend, so the
     field is also the post's title and hard to pass over; its list keeps
     Nunito. */
  .cosign-search__value-container {
    padding-top: 6px;
    padding-bottom: 6px;
    font-family: var(--maple-font-heading);
    font-size: 1rem;
    font-weight: 500;
    color: ${ink.strong};
  }
  .cosign-search__placeholder {
    font-weight: 400;
  }
  .cosign-search__option {
    background: none;
    color: ${ink.strong};
    font-weight: 500;
    cursor: pointer;
  }
  .cosign-search__option--is-selected {
    color: ${brand.fill};
    font-weight: 600;
  }
  .cosign-search__option--is-focused {
    background: ${wash.default};
  }
  /* On mobile, the clear X alone, without the dropdown's arrow, so the
     name has the room. */
  @media ${MOBILE_LAYOUT} {
    .cosign-search__indicator-separator,
    .cosign-search__dropdown-indicator {
      display: none;
    }
  }
`

/** A name offered by the search: their kind's icon, the name, and YOU on
 * the reader's own. */
const OptionRow = styled.span`
  display: flex;
  align-items: center;
  gap: 8px;

  svg {
    flex-shrink: 0;
    color: ${ink.mid};
  }
`

/** The title and, under it, the subtitle (Subtitle), beside the X at every
 * width, wrapping in its own column. */
const TitleBlock = styled.div`
  flex: 1;
  min-width: 0;
`

/** The committee and its bills: "Conference Committee on Subject (S.1 ·
 * H.2)". */
const Title = styled.p`
  margin: 0;
  font-size: 1.25rem;
  font-weight: 400;
  color: ${ink.strong};
  /* Where it wraps, as on a phone, its lines evened out rather than one
     word left alone on the last. */
  text-wrap: balance;

  /* A step down on a phone, where the card's own text steps down (Entry),
     so the title takes fewer lines. */
  @media (max-width: 450px) {
    font-size: 1.125rem;
  }
`

/** The committee's name in the title, to its page: MAPLE's brand blue,
 * bolder than the title, a thin line a little under it. */
const TitleLink = styled(Internal)`
  color: var(--maple-brand-primary);
  font-weight: 600;
  text-decoration: underline;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 0.15em;
`

/** Who filed it and their position written out, under the title: "From
 * Name: Pass the Senate version", in one grey, Nunito, medium, at the size
 * of a card's words and more, so it reads as the second line of the title
 * rather than a note under it. The chip is the card's. */
const Subtitle = styled.p`
  margin: 4px 0 0;
  font-family: var(--maple-font-body);
  font-size: 1rem;
  font-weight: 500;
  color: ${ink.mid};
`

const Columns = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: stretch;
  gap: 16px;
  padding: 0 20px 20px;

  @media (min-width: 950px) {
    flex-direction: row;
  }
`

/** The testimony card, on a light edge and squared as the Who Cosigned boxes
 * are (Cosigners). Ends where its content ends instead of stretching to fill
 * the popup. */
const Main = styled.div`
  flex: none;
  min-width: 0;
  background: var(--maple-surface-base);
  border: 1px solid ${line.default};
  border-radius: 3px;

  @media (min-width: 950px) {
    flex: 1;
    align-self: flex-start;
    min-width: 600px;
  }
`

/** Beside the card, on the page's grey: its actions, its latest cosigns and
 * its revision history. */
const Side = styled.div<{ $narrow?: boolean }>`
  flex-shrink: 0;
  align-self: flex-start;
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;

  /* Beside a cosign, which has no cosigners of its own to list, only its
     actions: as narrow as the site's Actions card is, so the cosign has
     the room. */
  @media (min-width: 950px) {
    position: sticky;
    top: 68px;
    width: ${({ $narrow }) => ($narrow ? "200px" : "300px")};
  }

  /* Stacked, below 950px, its cards join the column the card is in
     (Columns): the Actions over the card (ActionsCard), the rest under it. */
  @media (max-width: 949.98px) {
    display: contents;
  }
`

/** A white card beside the entry, as the Actions card is on the site, on
 * the light edge and squared as the testimony card is (Main). */
const Panel = styled.div`
  padding: 16px;
  background: var(--maple-surface-base);
  border: 1px solid ${line.default};
  border-radius: 3px;
`

/** One of the Actions card's buttons, set as the site's are. */
const Action = styled.button`
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  text-align: left;
  font-size: 0.8125rem;
  font-weight: 600;
  color: ${brand.fill};
  /* Its icon first, as the three-dot menu's items have theirs (Kebab). */
  svg {
    flex-shrink: 0;
  }
  &:hover:not([aria-disabled="true"]) {
    background: ${wash.default};
  }
  /* One that can't be done here, as a private profile's View User: greyed
     out, why shown in a tip on hover or focus (useTooltip). Marked, not
     disabled, so a pointer or the keyboard can still reach it for that. */
  &[aria-disabled="true"] {
    color: ${ink.faint};
    cursor: default;
  }
  /* Done already, as the reader's cosign: in ink, lighter, its check
     green, as the menu has it (Kebab's Item). */
  &[data-done] {
    color: ${ink.strong};
    font-weight: 400;
  }
  &[data-done] svg {
    color: ${positive};
  }
`

/** The Actions card: its label, then its buttons down to its foot (no
 * padding there), the last one's hover rounded to the card's corners
 * (ActionGroup). */
const ActionsCard = styled(Panel)`
  padding-bottom: 0;

  /* Stacked, over the card rather than under it (Side). */
  @media (max-width: 949.98px) {
    order: -1;
  }
  /* Not on mobile, where the card's menu has its actions. */
  @media ${MOBILE_LAYOUT} {
    display: none;
  }
`

/** The Actions card's buttons joined as one group: out to the card's edges
 * over its 16px padding (Panel), their words in line with the label above,
 * a hairline over each, the first's under the label. */
const ActionGroup = styled.div`
  margin: 0 -16px;

  > ${Action} {
    padding: 10px 16px;
    border-top: 1px solid ${line.default};
    border-radius: 0;
  }
  /* The last one's hover rounded as the card's foot is (Panel's 3px). */
  > ${Action}:last-child {
    border-radius: 0 0 2px 2px;
  }
  /* Inside the row, so the card's edge doesn't cut it. */
  > ${Action}:focus-visible {
    outline: 2px solid var(--maple-brand-primary);
    outline-offset: -2px;
  }
`

const History = styled.ol`
  margin: 0;
  padding: 0;
  list-style: none;
  font-family: var(--maple-font-body);
  font-size: 0.8125rem;
  color: ${ink.mid};

  li + li {
    margin-top: 8px;
  }
  b {
    font-weight: 600;
    color: ${ink.strong};
  }
`

const Reason = styled.p`
  margin: 2px 0 0;
  color: ${ink.faint};
`

/** One kind on the Who Cosigned tab: its title (GroupHead), then its names
 * (People), in a white box on the page's grey, on a light edge, squared
 * nearly as the site's inputs and panels are (3px). Less on the right,
 * where the row's menu has room of its own. In Nunito, as the card's floor
 * is; the popup around it is in Lexend. */
const Cosigners = styled.div`
  padding: 16px 10px 10px 16px;
  background: var(--maple-surface-base);
  border: 1px solid ${line.default};
  border-radius: 3px;
  font-family: var(--maple-font-body);
`

/** A kind's title, and how many (TabCount). */
const GroupHead = styled.p`
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0 0 4px;
  font-family: var(--maple-font-heading);
  font-size: 0.8125rem;
  color: ${ink.strong};

  /* The kind's icon first, as a card's counts have it. */
  svg {
    align-self: center;
    flex-shrink: 0;
    color: ${ink.mid};
  }
`

/** Who cosigned, beside the entry under Actions, newest first as the feed
 * is, in a card as Actions is. In Nunito, as the card's floor is. */
const SideCosigners = styled(Panel)`
  font-family: var(--maple-font-body);
`

/** As many cosigners as the list beside the entry names; everyone is on the
 * Who Cosigned tab. */
const SIDE_NAMES = 5

/** A person a line, as a feed lists them: the icon for their kind, sized to
 * the name as a card's is to its own (Entry's AccountMark, 16px by a 15px
 * name), their name (Name), the reader's YOU (ListYou), and at the line's
 * end when they cosigned (SignedOn). */
const Names = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.5;
  color: ${ink.strong};

  /* Set as the Actions card's buttons are (Action), in the names' ink
     rather than their blue, since a name does nothing pressed; the icons in
     line with the label above. */
  > li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 0;
  }
  svg {
    flex-shrink: 0;
    color: ${ink.mid};
  }
`

/** Cut short with an ellipsis rather than run into the date. */
const Name = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

/** YOU after the reader's name, outside it so a cut name keeps it, as far
 * from the name as it sits elsewhere (8px with the row's gap). */
const ListYou = styled(YouTag)`
  flex: none;
  margin-left: 2px;
`

/** When they cosigned, at the line's end, in the card's date size and grey
 * (Entry's When). */
const SignedOn = styled.span`
  flex: none;
  margin-left: auto;
  padding-left: 12px;
  font-size: 0.8125rem;
  font-weight: 400;
  white-space: nowrap;
  color: ${ink.muted};
`

/** A cosign's day, short as a feed gives it: the month's first three letters
 * and the day, and the year only when it isn't this one. Read out in full,
 * as a card's is (filedOn). */
function ShortDate({ testimony }: { testimony: ConferenceTestimony }) {
  const { i18n } = useTranslation("conferences")
  const day = testimony.publishedAt.toDate()
  const short = day.toLocaleDateString(i18n.language, {
    month: "short",
    day: "numeric",
    year: day.getFullYear() === new Date().getFullYear() ? undefined : "numeric"
  })
  return (
    <>
      <span aria-hidden>{short}</span>
      <span className="visually-hidden">
        {filedOn(testimony, i18n.language)}
      </span>
    </>
  )
}

/** Everyone of the column's kind, as many as there are, a row each
 * (PersonRow), set in a little from the title's icon. */
const People = styled.ul`
  margin: 0;
  padding: 0 0 0 4px;
  list-style: none;
`

/* In Lexend in every panel. */
const Label = styled.p`
  margin: 0 0 10px;
  font-family: var(--maple-font-heading);
  font-size: 0.6875rem;
  font-weight: 600;
  color: ${ink.mid};
`

/** What an entry's Actions card offers, the same as its three-dot menu
 * (usePostActions), with its report's modal and copied link's toast; and
 * every published version of it, newest first, the current one included.
 * For the entry the popup opened and for a cosign picked on the Cosigners'
 * Posts tab (PickedCosign) alike. The committee's page is the title's
 * link. */
function useEntrySide(
  testimony: ConferenceTestimony,
  onClose: () => void,
  onEditHere: () => void
) {
  const { items: actions, node } = usePostActions(testimony, {
    beforeEdit: onClose,
    onEditHere,
    post: true
  })
  const [versions, setVersions] = useState<Testimony[]>([])
  useEffect(() => {
    let live = true
    dbService()
      .getArchivedTestimony({
        authorUid: testimony.authorUid,
        billId: testimony.billId,
        court: testimony.court,
        conferenceId: testimony.conferenceId ?? undefined
      })
      .then(found => live && setVersions(found))
      .catch(() => live && setVersions([]))
    return () => {
      live = false
    }
  }, [testimony])
  return { actions, versions, node }
}

/** One of the Actions card's buttons: greyed out where it can't be done,
 * with why in a tip (useTooltip), or done already, as the reader's cosign. */
function ActionButton({
  action: { label, icon, act, unavailable, done }
}: {
  action: PostAction
}) {
  const tip = useTooltip(unavailable)
  return (
    <Action
      type="button"
      onClick={act}
      aria-disabled={unavailable || done ? true : undefined}
      data-done={done ? "" : undefined}
      {...tip.props}
    >
      {icon}
      {label}
      {tip.node}
    </Action>
  )
}

/** Beside an entry's card: its Actions, then what is given (the Latest
 * Cosigns), then its revision history where it has been revised. There even
 * when it holds none of these, its width kept, so the card beside it stays
 * as wide as ever rather than taking the popup's whole width. */
function SideColumn({
  narrow,
  actions,
  held = false,
  versions,
  node,
  children
}: {
  /** A cosign's, as narrow as the site's Actions card is (Side). */
  narrow: boolean
  actions: PostAction[]
  /** Its post being edited (EntryEditor): faded and inert until it's saved
   * or cancelled (Dialog). */
  held?: boolean
  versions: Testimony[]
  /** The report's modal and copied link's toast (usePostActions). */
  node?: ReactNode
  children?: ReactNode
}) {
  const { t } = useTranslation("conferences")
  return (
    <Side $narrow={narrow} inert={held} data-held-side={held ? "" : undefined}>
      {node}
      {actions.length > 0 && (
        <ActionsCard>
          <Label>{t("input.actions")}</Label>
          <ActionGroup role="group" aria-label={t("input.actions")}>
            {actions.map(a => (
              <ActionButton key={a.id} action={a} />
            ))}
          </ActionGroup>
        </ActionsCard>
      )}
      {children}
      {versions.length > 1 && (
        <Panel>
          <Label>{t("input.revision_history")}</Label>
          <History>
            {versions.map(v => (
              <li key={v.version}>
                <b>{t("input.revision_version", { version: v.version })}</b>{" "}
                <FiledOn testimony={v} />
                {v.editReason && <Reason>{v.editReason}</Reason>}
              </li>
            ))}
          </History>
        </Panel>
      )}
    </Side>
  )
}

/** A cosign picked on the Cosigners' Posts tab, where a cosign is read: its
 * card, and beside it its Actions and revision history (SideColumn), with
 * its report's modal and toast. No View Position, the position it cosigns
 * being the popup's own. */
function PickedCosign({
  cosign,
  mine,
  onClose,
  editing,
  onEditing
}: {
  cosign: ConferenceTestimony
  mine?: ConferenceTestimony
  onClose: () => void
  /** Being edited here, the reader's own (EntryEditor). */
  editing: boolean
  onEditing: (id?: string) => void
}) {
  const editHere = () => onEditing(cosign.id)
  const { actions, versions, node } = useEntrySide(cosign, onClose, editHere)
  return (
    <Solo>
      <Original>
        {editing ? (
          <EntryEditor testimony={cosign} onDone={() => onEditing(undefined)} />
        ) : (
          <Entry
            testimony={cosign}
            own={cosign === mine}
            bare
            fullBody
            plainParent
            actions={
              <Kebab
                testimony={cosign}
                raised
                post
                beforeEdit={onClose}
                onEditHere={editHere}
              />
            }
          />
        )}
      </Original>
      <SideColumn
        narrow={false}
        actions={actions}
        held={editing}
        versions={versions}
        node={node}
      />
    </Solo>
  )
}

/** An entry opened in place, whole. The card the reader pressed is the card
 * they get. */
export function EntryModal({
  testimony,
  onClose,
  cosigns = [],
  mine,
  view = "input",
  onView,
  card,
  onOpen,
  onBack,
  pickedCosign,
  editing,
  onEditing
}: {
  testimony: ConferenceTestimony
  onClose: () => void
  /** The reader's own post being edited here (EntryEditor), by id: the
   * entry itself or its picked cosign. */
  editing?: string
  onEditing: (id?: string) => void
  /** Its cosigns, newest first. */
  cosigns?: ConferenceTestimony[]
  mine?: ConferenceTestimony
  /** The tab shown; with no cosigns, the entry alone, and no tabs. */
  view?: EntryView
  onView?: (view: EntryView) => void
  /** The entry's card as the feed draws it, its cosigns under it
   * (PublicInput's popupCard). */
  card: ReactNode
  /** Opens another entry in the popup's place, on the tab given, as a
   * cosigner's View submission on the Who Cosigned tab does; Back (onBack)
   * returns. */
  onOpen?: (entry: ConferenceTestimony, view?: EntryView) => void
  /** Back to the entry this one was opened from inside the popup, as a
   * cosign's link to what it cosigns opens it; a chevron at the title's
   * left. */
  onBack?: () => void
  /** One of its cosigns, opened as a cosign opens: picked on the
   * Cosigners' Posts tab (useOpenedEntry). */
  pickedCosign?: ConferenceTestimony
}) {
  const { t } = useTranslation("conferences")
  const { subject, bills } = useInputContext()
  // Each kind someone cosigned as, individuals first, as a card's counts
  // are; the reader's own first in its kind.
  const groups = (["individual", "organization"] as const)
    .map(type => {
      const people = cosigns.filter(c => cosignerGroup(c) === type)
      return {
        type,
        people:
          mine && people.includes(mine)
            ? [mine, ...people.filter(c => c !== mine)]
            : people
      }
    })
    .filter(g => g.people.length > 0)
  // The one cosign picked in the Cosigners' Posts tab's search; none until
  // someone is, or until a cosign is opened, which picks it.
  const pickedId = pickedCosign?.id
  const [filterId, setFilterId] = useState(pickedId)
  useEffect(() => {
    if (pickedId) setFilterId(pickedId)
  }, [pickedId])
  const picked3 = cosigns.find(c => c.id === filterId)
  // A post being edited here holds the popup to it, the rest faded and
  // inert (Dialog), until it's saved or cancelled.
  const editingHere =
    editing === testimony.id || (!!picked3 && editing === picked3.id)
  // What's faded meanwhile (Dialog).
  const held = editingHere ? "" : undefined
  const tabbed = cosigns.length > 0
  const shown: EntryView = tabbed ? view : "input"
  // Each tab, and each entry opened in the popup, from its top.
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0
  }, [shown, testimony])
  const { actions, versions, node } = useEntrySide(testimony, onClose, () =>
    onEditing(testimony.id)
  )

  // Escape leaves an edit before it leaves the popup.
  const escape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (editingHere) onEditing(undefined)
      else onClose()
    },
    [onClose, onEditing, editingHere]
  )
  useEffect(() => {
    document.addEventListener("keydown", escape)
    return () => document.removeEventListener("keydown", escape)
  }, [escape])
  useLockedScroll(true)

  /** Everyone of one kind, a row each (PersonRow), as the Who Cosigned tab
   * lists them. */
  const peopleList = (people: ConferenceTestimony[]) => (
    <People>
      {people.map(c => (
        <li key={`${c.authorUid}-${c.id}`}>
          <PersonRow>
            <SmallDisc $own={c === mine}>{initialsOf(nameOf(c))}</SmallDisc>
            <span>
              {nameOf(c)}
              {c === mine && <YouTag>{t("input.you")}</YouTag>}
            </span>
            <Kebab
              testimony={c}
              raised
              listed
              onView={onOpen && (() => onOpen(c))}
            />
          </PersonRow>
        </li>
      ))}
    </People>
  )

  return createPortal(
    // Closed by a click on the backdrop itself. A click inside, or in a menu
    // the popup opened elsewhere on the page, carries on up to the page,
    // where an open menu hears it and closes.
    <Backdrop
      role="dialog"
      aria-modal="true"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <Dialog ref={dialog}>
        <Header>
          {onBack && (
            <Close
              type="button"
              onClick={onBack}
              aria-label={t("input.popup_back")}
            >
              <ChevronLeft size={20} />
            </Close>
          )}
          <TitleBlock inert={editingHere} data-held={held}>
            {/* The committee and its bills; under it, who filed it and
                their position's chip. */}
            <Title>
              <Trans
                t={t}
                i18nKey="input.modal_title"
                values={{ subject, bills: bills ?? "" }}
                components={{
                  committee: testimony.conferenceId ? (
                    <TitleLink
                      href={maple.conference({
                        court: testimony.court,
                        id: testimony.conferenceId
                      })}
                    />
                  ) : (
                    <span />
                  )
                }}
              />
            </Title>
            <Subtitle>
              {t("input.modal_subtitle", {
                name: nameOf(testimony),
                position: t(`input.position.${testimony.position}.long`)
              })}
            </Subtitle>
          </TitleBlock>
          <Close type="button" onClick={onClose} aria-label={t("input.close")}>
            <X size={19} />
          </Close>
          {tabbed && (
            <Tabs role="tablist" inert={editingHere} data-held={held}>
              <Tab
                type="button"
                role="tab"
                aria-selected={shown === "input"}
                onClick={() => onView?.("input")}
              >
                {t("input.tab_input")}
              </Tab>
              <Tab
                type="button"
                role="tab"
                aria-selected={shown === "cosigns"}
                onClick={() => onView?.("cosigns")}
              >
                {t("input.tab_cosigns")}
                <TabCount>{cosigns.length}</TabCount>
              </Tab>
              <Tab
                type="button"
                role="tab"
                aria-selected={shown === "cosigns3"}
                onClick={() => onView?.("cosigns3")}
              >
                {t("input.tab_cosigns3")}
              </Tab>
            </Tabs>
          )}
        </Header>
        {shown === "cosigns3" ? (
          <PostsBody role="tabpanel">
            {/* A search that is also a select, over every cosigner, newest
                first, and the title of the post picked. Typing narrows the
                names it offers; picking one, by click or Enter, shows their
                post under it, the field then saying "Name's Post"; its X a
                way back to no post. */}
            <SearchBox inert={editingHere} data-held={held}>
              <Select<ConferenceTestimony>
                options={cosigns}
                value={picked3 ?? null}
                onChange={c => setFilterId(c?.id)}
                getOptionLabel={nameOf}
                getOptionValue={c => c.id}
                // In the list, the name; in the field once picked, whose post
                // it is, as its title.
                formatOptionLabel={(c, { context }) => (
                  <OptionRow>
                    <TypeIcon type={accountTypeOf(c.authorRole)} size={15} />
                    {context === "value"
                      ? t("input.cosign_post_title", { name: nameOf(c) })
                      : nameOf(c)}
                    {c === mine && <YouTag>{t("input.you")}</YouTag>}
                  </OptionRow>
                )}
                isClearable
                placeholder={t("input.search_cosigners")}
                noOptionsMessage={() => t("input.no_cosigner_matches")}
                aria-label={t("input.search_cosigners")}
                classNamePrefix="cosign-search"
              />
            </SearchBox>
            {/* The one picked, as its own post, its Actions and revision
                history beside it; nothing until someone is. */}
            {picked3 && (
              <PickedCosign
                key={picked3.id}
                cosign={picked3}
                mine={mine}
                onClose={onClose}
                editing={editing === picked3.id}
                onEditing={onEditing}
              />
            )}
          </PostsBody>
        ) : shown === "cosigns" ? (
          <CosignsBody role="tabpanel">
            {groups.map(({ type, people }) => (
              <Cosigners key={type}>
                <GroupHead>
                  {type === "individual" ? (
                    <TypeIcon type="individual" size={16} />
                  ) : (
                    <TypeIcon
                      type="organization"
                      size={17}
                      strokeWidth={1.88}
                    />
                  )}
                  {t(`input.cosigns_title_${type}`)}
                  <TabCount>{people.length}</TabCount>
                </GroupHead>
                {peopleList(people)}
              </Cosigners>
            ))}
          </CosignsBody>
        ) : (
          <Columns>
            <Main>
              {editing === testimony.id ? (
                <EntryEditor
                  testimony={testimony}
                  onDone={() => onEditing(undefined)}
                />
              ) : (
                card
              )}
            </Main>
            <SideColumn
              narrow={!!testimony.cosignOfId}
              actions={actions}
              held={editing === testimony.id}
              versions={versions}
              node={node}
            >
              {tabbed && (
                <SideCosigners>
                  <Label>{t("input.latest_cosigns")}</Label>
                  <Names>
                    {cosigns.slice(0, SIDE_NAMES).map(c => (
                      <li key={`${c.authorUid}-${c.id}`}>
                        <TypeIcon
                          type={accountTypeOf(c.authorRole)}
                          size={15}
                        />
                        <Name>{nameOf(c)}</Name>
                        {c === mine && <ListYou>{t("input.you")}</ListYou>}
                        <SignedOn>
                          <ShortDate testimony={c} />
                        </SignedOn>
                      </li>
                    ))}
                  </Names>
                </SideCosigners>
              )}
            </SideColumn>
          </Columns>
        )}
      </Dialog>
    </Backdrop>,
    document.body
  )
}
