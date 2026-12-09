import { ReactNode, useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Trans, useTranslation } from "next-i18next"
import styled from "styled-components"
import { ConferenceTestimony, Testimony } from "components/db"
import { dbService } from "components/db/api"
import { Internal, maple } from "components/links"
import { MOBILE_LAYOUT } from "../styles"
import { useInputContext } from "./context"
import { useCosign } from "./CosignButton"
import { Kebab, useReport } from "./Kebab"
import { useToggleFollow } from "./useToggleFollow"
import { useLockedScroll } from "./useLockedScroll"
import { Close } from "./Close"
import { PersonRow, SmallDisc, YouTag } from "./Cosigns"
import { Entry, FiledOn, filedOn } from "./Entry"
import { TypeIcon } from "./Pickers"
import { accountTypeOf, initialsOf, nameOf } from "./accounts"
import { ChevronLeft, X } from "./icons"
import { brand, ink, line, wash } from "./tokens"

/** Which of the popup's tabs is shown: the entry itself, or who cosigned
 * it. */
export type EntryView = "input" | "cosigns"

/** A kind of cosigner, a column each on the Who Cosigned tab. */
export type CosignerGroup = "individual" | "organization"

/** The kind a cosigner is listed as. */
export const cosignerGroup = (c: ConferenceTestimony): CosignerGroup =>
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
`

/** The popup's title and its way out, and under them its tabs (Tabs), held
 * at the top as the rest scrolls. */
const Header = styled.div`
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 20px 20px 12px;
  background: var(--maple-surface-page);
  @media (min-width: 950px) {
    border-radius: 12px 12px 0 0;
  }
`

/** Between the entry and who cosigned it, under the title, on their own
 * line, a hairline under them, the one shown underlined in MAPLE blue, as
 * the conference page's tabs are. In Lexend, as the popup's labels. */
const Tabs = styled.div`
  display: flex;
  flex-basis: 100%;
  gap: 24px;
  margin-top: 4px;
  border-bottom: 1px solid ${line.default};
`

const Tab = styled.button`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: -1px;
  padding: 4px 2px 10px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  font-family: var(--maple-font-heading);
  font-size: 0.875rem;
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

const Title = styled.p`
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 1.25rem;
  color: ${ink.strong};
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

/** The testimony card, on a light edge as the Who Cosigned boxes are. Ends
 * where its content ends instead of stretching to fill the popup. */
const Main = styled.div`
  flex: none;
  min-width: 0;
  background: var(--maple-surface-base);
  border: 1px solid ${line.default};
  border-radius: 8px;

  @media (min-width: 950px) {
    flex: 1;
    align-self: flex-start;
    min-width: 600px;
  }
`

/** The cosigns, on the page's grey beside the card. */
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

  /* On mobile, only the revision history, where there is one: the card's
     menu has the actions, and the Who Cosigned tab the cosigners. */
  @media ${MOBILE_LAYOUT} {
    > [data-wide-only] {
      display: none;
    }
    &:not(:has(> :not([data-wide-only]))) {
      display: none;
    }
  }
`

/** A white card beside the entry, as the Actions card is on the site, on
 * the light edge the testimony card has (Main). */
const Panel = styled.div`
  padding: 16px;
  background: var(--maple-surface-base);
  border: 1px solid ${line.default};
  border-radius: 8px;
`

/** One of the Actions card's buttons, set as the site's are. */
const Action = styled.button`
  display: block;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  text-align: left;
  font-size: 0.8125rem;
  font-weight: 600;
  color: ${brand.fill};
  &:hover {
    background: ${wash.default};
  }
`

/** The Actions card: its label, then its buttons down to its foot (no
 * padding there), its rounded corners trimming the last one's hover. */
const ActionsCard = styled(Panel)`
  padding-bottom: 0;
  overflow: hidden;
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
  group,
  onOpen,
  onBack
}: {
  testimony: ConferenceTestimony
  onClose: () => void
  /** Its cosigns, newest first. */
  cosigns?: ConferenceTestimony[]
  mine?: ConferenceTestimony
  /** The tab shown; with no cosigns, the entry alone, and no tabs. */
  view?: EntryView
  onView?: (view: EntryView) => void
  /** The entry's card as the feed draws it, its cosigns under it
   * (PublicInput's popupCard); otherwise the entry alone. */
  card?: ReactNode
  /** On the Who Cosigned tab, the kind whose count on a card opened it,
   * brought into view if it is out of it. */
  group?: CosignerGroup
  /** Opens another entry in the popup's place, on the tab given, as a
   * cosigner's View submission on the Who Cosigned tab does; Back (onBack)
   * returns. */
  onOpen?: (entry: ConferenceTestimony, view?: EntryView) => void
  /** Back to the entry this one was opened from inside the popup, as a
   * cosign's link to what it cosigns opens it; a chevron at the title's
   * left. */
  onBack?: () => void
}) {
  const { t } = useTranslation("conferences")
  const { subject, onEdit, byId } = useInputContext()
  // What a cosign cosigned, where it is here.
  const parent = testimony.cosignOfId
    ? byId.get(testimony.cosignOfId)
    : undefined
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
  const tabbed = cosigns.length > 0
  const shown: EntryView = tabbed ? view : "input"
  // Each tab, and each entry opened in the popup, from its top. Then the
  // kind a card's count named, brought into view where it is out of it, as
  // on a phone, where Organizations sits under Individuals: to just under
  // the title and tabs held at the top. Both by scrolling the popup alone;
  // scrolling into view would move the page behind the popup too.
  const dialog = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLDivElement>(null)
  const named = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    d.scrollTop = 0
    const el = named.current
    if (shown !== "cosigns" || !el) return
    const top = header.current?.getBoundingClientRect().bottom ?? 0
    const box = el.getBoundingClientRect()
    if (box.top >= top && box.bottom <= d.getBoundingClientRect().bottom) return
    d.scrollTop += box.top - top - 12
  }, [shown, group, testimony])
  // Not offered to a reader who has cosigned it already.
  const cosign = useCosign(testimony)
  const cosigned = mine?.cosignOfId === testimony.id
  // A cosign with no words of its own has nothing to report.
  const wordless = !!testimony.cosignOfId && !testimony.content
  const report = useReport(testimony)
  // Whether any action applies, for the Actions card to show at all.
  const hasActions =
    (!!cosign && !cosigned) ||
    (report.own && !!onEdit) ||
    !report.own ||
    !wordless ||
    (!!parent && !!onOpen)
  const { following, toggle: toggleFollow } = useToggleFollow(
    testimony.authorUid
  )
  // Every published version, newest first, the current one included.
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

  const escape = useCallback(
    (e: KeyboardEvent) => e.key === "Escape" && onClose(),
    [onClose]
  )
  useEffect(() => {
    document.addEventListener("keydown", escape)
    return () => document.removeEventListener("keydown", escape)
  }, [escape])
  useLockedScroll(true)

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
        <Header ref={header}>
          {onBack && (
            <Close
              type="button"
              onClick={onBack}
              aria-label={t("input.popup_back")}
            >
              <ChevronLeft size={20} />
            </Close>
          )}
          {/* Whose input, for which conference, its name linking to the
              conference's page. */}
          <Title>
            <Trans
              t={t}
              i18nKey="input.modal_title"
              values={{ name: nameOf(testimony), subject }}
              components={{
                1: testimony.conferenceId ? (
                  <Internal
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
          <Close type="button" onClick={onClose} aria-label={t("input.close")}>
            <X size={19} />
          </Close>
          {tabbed && (
            <Tabs role="tablist">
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
            </Tabs>
          )}
        </Header>
        {shown === "cosigns" ? (
          <CosignsBody role="tabpanel">
            {groups.map(({ type, people }) => (
              <Cosigners key={type} ref={type === group ? named : undefined}>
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
                <People>
                  {people.map(c => (
                    <li key={`${c.authorUid}-${c.id}`}>
                      <PersonRow>
                        <SmallDisc $own={c === mine}>
                          {initialsOf(nameOf(c))}
                        </SmallDisc>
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
              </Cosigners>
            ))}
          </CosignsBody>
        ) : (
          <Columns>
            <Main>
              {card ?? (
                <Entry
                  testimony={testimony}
                  fullBody
                  bare
                  actions={
                    <Kebab testimony={testimony} raised beforeEdit={onClose} />
                  }
                />
              )}
            </Main>
            {(hasActions || tabbed || versions.length > 1) && (
              <Side $narrow={!!testimony.cosignOfId}>
                {/* Cosign closes the popup first, so the cosign panel isn't left
                under it. */}
                {hasActions && (
                  <ActionsCard data-wide-only>
                    <Label>{t("input.actions")}</Label>
                    <ActionGroup role="group" aria-label={t("input.actions")}>
                      {cosign && !cosigned && (
                        <Action
                          type="button"
                          onClick={() => {
                            onClose()
                            cosign()
                          }}
                        >
                          {t("input.cosign_this")}
                        </Action>
                      )}
                      {/* The reader's own, while the conference takes input;
                        closing the popup first, so the panel isn't left
                        under it. */}
                      {report.own && onEdit && (
                        <Action
                          type="button"
                          onClick={() => {
                            onClose()
                            onEdit()
                          }}
                        >
                          {t("input.edit")}
                        </Action>
                      )}
                      {!report.own && (
                        <Action type="button" onClick={toggleFollow}>
                          {t(
                            following
                              ? "input.unfollow_account"
                              : "input.follow_account"
                          )}
                        </Action>
                      )}
                      {!wordless && (
                        <Action type="button" onClick={report.start}>
                          {t("input.report")}
                        </Action>
                      )}
                      {/* On a cosign, what it cosigned, and everyone who
                        cosigned that, in the popup's place. */}
                      {parent && onOpen && (
                        <>
                          <Action type="button" onClick={() => onOpen(parent)}>
                            {t("input.view_position")}
                          </Action>
                          <Action
                            type="button"
                            onClick={() => onOpen(parent, "cosigns")}
                          >
                            {t("input.view_all_cosigns")}
                          </Action>
                        </>
                      )}
                    </ActionGroup>
                  </ActionsCard>
                )}
                {tabbed && (
                  <SideCosigners data-wide-only>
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
                {versions.length > 1 && (
                  <Panel>
                    <Label>{t("input.revision_history")}</Label>
                    <History>
                      {versions.map(v => (
                        <li key={v.version}>
                          <b>
                            {t("input.revision_version", {
                              version: v.version
                            })}
                          </b>{" "}
                          <FiledOn testimony={v} />
                          {v.editReason && <Reason>{v.editReason}</Reason>}
                        </li>
                      ))}
                    </History>
                  </Panel>
                )}
              </Side>
            )}
          </Columns>
        )}
        {/* The report's modal and toast, outside the Actions card, whose
            rounded corners would trim them. */}
        {report.node}
      </Dialog>
    </Backdrop>,
    document.body
  )
}
