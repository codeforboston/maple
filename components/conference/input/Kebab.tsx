import { ReactNode, useState } from "react"
import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { Toast, ToastContainer } from "react-bootstrap"
import { Dropdown } from "components/bootstrap"
import { ConferenceTestimony, Testimony } from "components/db"
import { useReportTestimony } from "components/api/report"
import {
  ReportModal,
  RequestDeleteOwnTestimonyModal
} from "components/TestimonyCard/ReportModal"
import ReportToast from "components/TestimonyCard/ReportToast"
import { useInputContext } from "./context"
import { useToggleFollow } from "./useToggleFollow"
import { uncosignable } from "functions/src/testimony/cosign"
import {
  BellPlus,
  EllipsisVertical,
  FileText,
  Flag,
  Link2,
  SquarePen
} from "./icons"
import { ink, wash } from "./tokens"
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
  svg {
    flex-shrink: 0;
    color: ${ink.mid};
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

/** What a reader can do with one entry. The first, opening it, is the one a
 * reader wants; the rest act on the submission or its author. */
export function Kebab({
  testimony,
  onView,
  raised = false,
  beforeEdit,
  listed = false
}: {
  testimony: ConferenceTestimony
  onView?: () => void
  /** In the popup, so the menu opens over it. */
  raised?: boolean
  /** Closes the popup, so the edit panel isn't left under it. */
  beforeEdit?: () => void
  /** In a list of names (EntryModal's Who Cosigned), away from the entry
   * itself: no Edit or Report, which are done from the entry (View
   * submission). */
  listed?: boolean
}) {
  const { t } = useTranslation("conferences")
  const { onEdit, cosignLink } = useInputContext()
  const { following, toggle: toggleFollow } = useToggleFollow(
    testimony.authorUid
  )

  const report = useReport(testimony)
  // Anyone may pass round the way to cosign, the author above all. The
  // address is made only when it is copied; a failed copy shows it instead.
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
  const items: { label: string; icon: ReactNode; act: () => void }[] = [
    ...(onView
      ? [{ label: t("input.view"), icon: <FileText size={15} />, act: onView }]
      : []),
    ...(report.own && onEdit && !listed
      ? [
          {
            label: t("input.edit"),
            icon: <SquarePen size={15} />,
            act: () => {
              beforeEdit?.()
              onEdit()
            }
          }
        ]
      : []),
    ...(linkable
      ? [
          {
            label: t("input.copy_cosign_link"),
            icon: <Link2 size={15} />,
            act: copy
          }
        ]
      : []),
    ...(report.own
      ? []
      : [
          {
            label: following
              ? t("input.unfollow_user")
              : t("input.follow_user"),
            icon: <BellPlus size={15} />,
            act: toggleFollow
          }
        ]),
    // A cosign with no words of its own has nothing to report.
    ...(listed || (testimony.cosignOfId && !testimony.content)
      ? []
      : [
          {
            label: t("input.report"),
            icon: <Flag size={15} />,
            act: report.start
          }
        ])
  ]
  // No dots that open nothing, as on the reader's own cosign without words.
  if (items.length === 0) return null

  return (
    <>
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
            {items.map(({ label, icon, act }) => (
              <Dropdown.Item
                key={label}
                as={Item}
                type="button"
                role="menuitem"
                onClick={act}
              >
                {icon}
                {label}
              </Dropdown.Item>
            ))}
          </KebabMenu>
        </Floating>
      </Anchor>
      {report.node}
      {copied && (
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
      )}
    </>
  )
}
