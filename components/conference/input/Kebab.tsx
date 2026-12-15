import { ReactNode, useState } from "react"
import { useTranslation } from "next-i18next"
import { useRouter } from "next/router"
import styled from "styled-components"
import { Toast, ToastContainer } from "react-bootstrap"
import { Dropdown } from "components/bootstrap"
import { ConferenceTestimony, Testimony, usePublicProfile } from "components/db"
import { useReportTestimony } from "components/api/report"
import {
  ReportModal,
  RequestDeleteOwnTestimonyModal
} from "components/TestimonyCard/ReportModal"
import ReportToast from "components/TestimonyCard/ReportToast"
import { useInputContext } from "./context"
import { useCosign } from "./CosignButton"
import { uncosignable } from "functions/src/testimony/cosign"
import {
  BadgeCheck,
  Check,
  EllipsisVertical,
  FileText,
  Flag,
  Link2,
  SquarePen,
  UserRound
} from "./icons"
import { ink, positive, wash } from "./tokens"
import { MOBILE_LAYOUT } from "../styles"
import { useTooltip } from "./Tooltip"
import { Anchor, Floating, Menu, Toggle } from "./menu"
import { authStepChanged } from "components/auth/redux"
import { useAppDispatch } from "components/hooks"
import { nameOf } from "./accounts"

const Trigger = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: ${ink.mid};
  &:hover {
    color: ${ink.strong};
    background: ${wash.default};
  }
`

const KebabMenu = styled(Menu)<{ $raised?: boolean }>`
  && {
    --bs-dropdown-min-width: 180px;
    /* Over the popup (EntryModal's 1045) when it opens there. */
    ${({ $raised }) => ($raised ? "--bs-dropdown-zindex: 1050;" : "")}
  }
`

const Item = styled.button`
  --bs-dropdown-item-padding-y: 7px;
  --bs-dropdown-item-padding-x: 12px;
  && {
    display: flex;
    align-items: center;
    gap: 9px;
    font-weight: 500;
  }
  /* Bootstrap's disabled items take no pointer, which would keep the tip
     (useTooltip) from showing. */
  &&.disabled {
    pointer-events: auto;
    cursor: default;
  }
  /* One that can't be done, as a private profile's View User: greyed out,
     as the Actions card has it (EntryModal's Action). */
  &&[data-unavailable],
  &[data-unavailable] svg {
    color: ${ink.faint};
  }
  svg {
    flex-shrink: 0;
    color: ${ink.mid};
  }
  /* Done already, as the reader's cosign: shown, not pressed, in the
     menu's ink but lighter, its check green. */
  &&[data-done] {
    color: ${ink.strong};
    font-weight: 400;
  }
  &[data-done] svg {
    color: ${positive};
  }
`

/** The popup's post's menu, only where its Actions card isn't (EntryModal's
 * ActionsCard, not on mobile), which lists the same: so on mobile alone. */
const OnMobile = styled.span`
  display: contents;

  @media not all and ${MOBILE_LAYOUT} {
    display: none;
  }
`

/** Where an entry's toasts appear, over the panel and any opened entry. */
const TopToasts = ({ children }: { children: ReactNode }) => (
  <ToastContainer position="top-center" style={{ zIndex: 1100 }}>
    {children}
  </ToastContainer>
)

/** Reporting an entry, or asking for one's own to be deleted: the modal the
 * bill page's testimony uses, worded for input, and its toast. `start` sends a signed-out reader
 * to sign in first; `node` goes anywhere in the tree. */
export function useReport(testimony: ConferenceTestimony) {
  const { t } = useTranslation("conferences")
  const { t: tt } = useTranslation("testimony")
  const dispatch = useAppDispatch()
  const { uid, signedIn } = useInputContext()
  const own = !!uid && testimony.authorUid === uid
  const [open, setOpen] = useState(false)
  const report = useReportTestimony()
  const didReport = report.isError || report.isSuccess
  // The request reads the author and the id, which these share with Testimony.
  const send = (r: { reason: string; additionalInformation: string }) =>
    report.mutate({
      report: r,
      testimony: testimony as unknown as Testimony
    })

  const node = (
    <>
      {open &&
        (own ? (
          <RequestDeleteOwnTestimonyModal
            onClose={() => setOpen(false)}
            onReport={send}
            isLoading={report.isLoading}
            title={t("input.report_title")}
            wrongTarget={t("input.delete_wrong")}
          >
            {t("input.rescind")}
          </RequestDeleteOwnTestimonyModal>
        ) : (
          <ReportModal
            onClose={() => setOpen(false)}
            onReport={send}
            isLoading={report.isLoading}
            title={t("input.report_title")}
            additionalInformationLabel="Additional information:"
            reasons={[
              tt("reportModal.personalInformation"),
              tt("reportModal.offensive"),
              tt("reportModal.violent"),
              tt("reportModal.spam"),
              tt("reportModal.phishing")
            ]}
          />
        ))}
      {didReport && (
        <TopToasts>
          <ReportToast isSuccessful={report.isSuccess} />
        </TopToasts>
      )}
    </>
  )
  const start = () =>
    signedIn ? setOpen(true) : dispatch(authStepChanged("start"))
  return { own, start, node }
}

/** The way to cosign an entry, copied for passing round, and the toast that
 * says so (its node, to place); offered (linkable) while the conference
 * takes cosigns and the entry can be cosigned. Anyone may pass it round,
 * the author above all. The address is made only when it is copied; a
 * failed copy shows it instead. For the menu here and the popup's Actions
 * card (EntryModal) alike. */
export function useCopyCosignLink(testimony: ConferenceTestimony) {
  const { t } = useTranslation("conferences")
  const { cosignLink } = useInputContext()
  const linkable = !!cosignLink && !uncosignable(testimony)
  const [copied, setCopied] = useState<{ ok: boolean; link: string }>()
  const copy = () => {
    const link = cosignLink!(testimony)
    // No clipboard at all off https, as on a phone trying a LAN address.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(link))
      .then(
        () => setCopied({ ok: true, link }),
        () => setCopied({ ok: false, link })
      )
  }
  const node = copied && (
    <TopToasts>
      <Toast
        bg={copied.ok ? "success" : "danger"}
        onClose={() => setCopied(undefined)}
        delay={3000}
        autohide
      >
        <Toast.Body className="text-white">
          {copied.ok
            ? t("input.cosign_link_copied")
            : t("input.cosign_link_not_copied", { link: copied.link })}
        </Toast.Body>
      </Toast>
    </TopToasts>
  )
  return { linkable, copy, node }
}

/** One thing a reader can do with an entry, as its three-dot menu and the
 * popup's Actions card list it. */
export type PostAction = {
  id: string
  label: string
  icon: ReactNode
  act?: () => void
  /** Why it can't be done, as a private profile's View User: greyed out,
   * with why in a tip (useTooltip), in the menu and the Actions card
   * alike. */
  unavailable?: string
  /** Done already, as the reader's cosign: shown, not pressed. */
  done?: boolean
}

/** What a reader can do with one entry, in order, for its three-dot menu
 * and the popup's Actions card alike, so the two match; and the report's
 * modal and the copied link's toast, to place. Opening it first, where it
 * can be opened, as it's the one a reader wants; the rest act on the
 * submission or its author. */
export function usePostActions(
  testimony: ConferenceTestimony,
  {
    onView,
    beforeEdit,
    onEditHere,
    listed = false,
    post = false
  }: {
    onView?: () => void
    /** Closes the popup, so the edit or cosign panel isn't left under it. */
    beforeEdit?: () => void
    /** Edits the reader's own post in the popup (EntryEditor) rather than
     * in the panel. */
    onEditHere?: () => void
    /** In a list of names (EntryModal's Who Cosigned), away from the entry
     * itself: no Edit or Report, which are done from the entry. */
    listed?: boolean
    /** The post the popup shows (EntryModal): Cosign first, or the reader's
     * cosign of it, done. */
    post?: boolean
  } = {}
) {
  const { t } = useTranslation("conferences")
  const router = useRouter()
  const { uid, onEdit, byId, taking } = useInputContext()

  const report = useReport(testimony)
  // The author's profile, where the reader may open it, by the rule a bill's
  // testimony links its author's by (TestimonyCard/Author.tsx).
  const profile = usePublicProfile(testimony.authorUid)
  const { linkable, copy, node: copiedNode } = useCopyCosignLink(testimony)
  const cosign = useCosign(testimony)
  // The reader's one entry here, their input or their cosign, looked for
  // only on the popup's post.
  const mine =
    post && uid ? [...byId.values()].find(x => x.authorUid === uid) : undefined
  // On the popup's post, while the conference takes input and the post can
  // be cosigned, and isn't the reader's own: done, if the reader cosigned
  // it; greyed out, saying why, if they cosigned another or gave their own
  // input; otherwise Cosign.
  const cosignItem: PostAction | undefined =
    !post || !taking || uncosignable(testimony) || testimony.authorUid === uid
      ? undefined
      : mine?.cosignOfId === testimony.id
      ? {
          id: "cosigned",
          label: t("input.you_cosigned_this"),
          icon: <Check size={15} />,
          done: true
        }
      : mine
      ? {
          id: "cosign",
          label: t("input.cosign"),
          icon: <BadgeCheck size={15} />,
          unavailable: t(
            mine.cosignOfId
              ? "input.cosign_unavailable_cosigned"
              : "input.cosign_unavailable_input"
          )
        }
      : cosign
      ? {
          id: "cosign",
          label: t("input.cosign"),
          icon: <BadgeCheck size={15} />,
          act: () => {
            beforeEdit?.()
            cosign()
          }
        }
      : undefined
  const items: PostAction[] = [
    ...(cosignItem ? [cosignItem] : []),
    ...(onView
      ? [
          {
            id: "view",
            // A cosign is named as one.
            label: t(testimony.cosignOfId ? "input.view_cosign" : "input.view"),
            icon: <FileText size={15} />,
            act: onView
          }
        ]
      : []),
    ...(report.own && onEdit && !listed
      ? [
          {
            id: "edit",
            label: t("input.edit"),
            icon: <SquarePen size={15} />,
            act:
              onEditHere ??
              (() => {
                beforeEdit?.()
                onEdit()
              })
          }
        ]
      : []),
    ...(linkable
      ? [
          {
            id: "copy",
            label: t("input.copy_cosign_link"),
            icon: <Link2 size={15} />,
            act: copy
          }
        ]
      : []),
    // Not on the reader's own, where Edit stands in its place. Private, it
    // says so once looked up (unavailable).
    ...(report.own
      ? []
      : profile.result
      ? [
          {
            id: "user",
            label: t("input.view_user"),
            icon: <UserRound size={15} />,
            act: () => router.push(`/profile?id=${testimony.authorUid}`)
          }
        ]
      : !profile.loading
      ? [
          {
            id: "user",
            label: t("input.view_user"),
            icon: <UserRound size={15} />,
            unavailable: t("input.profile_private")
          }
        ]
      : []),
    // A cosign with no words of its own has nothing to report, unless it's
    // the reader's own: Report is how they ask for it to be deleted.
    ...(listed || (testimony.cosignOfId && !testimony.content && !report.own)
      ? []
      : [
          {
            id: "report",
            label: t("input.report"),
            icon: <Flag size={15} />,
            act: report.start
          }
        ])
  ]
  const node = (
    <>
      {report.node}
      {copiedNode}
    </>
  )
  return { items, node }
}

/** One of the menu's actions: greyed out where it can't be done, with why
 * in a tip (useTooltip), or done already, as the reader's cosign. */
function MenuItem({
  action: { label, icon, act, done, unavailable }
}: {
  action: PostAction
}) {
  const tip = useTooltip(unavailable)
  return (
    <Dropdown.Item
      as={Item}
      type="button"
      role="menuitem"
      onClick={act}
      disabled={done || !!unavailable}
      data-done={done ? "" : undefined}
      data-unavailable={unavailable ? "" : undefined}
      {...tip.props}
    >
      {icon}
      {label}
      {tip.node}
    </Dropdown.Item>
  )
}

/** An entry's three-dot menu: what a reader can do with it
 * (usePostActions). */
export function Kebab({
  testimony,
  onView,
  raised = false,
  beforeEdit,
  onEditHere,
  listed = false,
  post = false
}: {
  testimony: ConferenceTestimony
  onView?: () => void
  /** In the popup, so the menu opens over it. */
  raised?: boolean
  /** Closes the popup, so the edit or cosign panel isn't left under it. */
  beforeEdit?: () => void
  /** Edits in the popup instead (usePostActions' `onEditHere`). */
  onEditHere?: () => void
  /** In a list of names (usePostActions' `listed`). */
  listed?: boolean
  /** The post the popup shows (usePostActions' `post`); on mobile alone,
   * where its Actions card isn't (OnMobile). */
  post?: boolean
}) {
  const { t } = useTranslation("conferences")
  const actions = usePostActions(testimony, {
    onView,
    beforeEdit,
    onEditHere,
    listed,
    post
  })
  const { items } = actions
  // No dots that open nothing, as on the reader's own cosign without words.
  if (items.length === 0) return null

  const menu = (
    <Anchor align="end">
      <Toggle
        as={Trigger}
        type="button"
        aria-label={t("input.more_actions", { name: nameOf(testimony) })}
      >
        <EllipsisVertical size={19} />
      </Toggle>
      <Floating>
        <KebabMenu $gap={4} $portal $raised={raised} role="menu">
          {items.map(a => (
            <MenuItem key={a.id} action={a} />
          ))}
        </KebabMenu>
      </Floating>
    </Anchor>
  )
  return (
    <>
      {post ? <OnMobile>{menu}</OnMobile> : menu}
      {actions.node}
    </>
  )
}
