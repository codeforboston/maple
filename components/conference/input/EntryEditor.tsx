import { ChangeEvent, useEffect, useId, useRef, useState } from "react"
import { useTranslation } from "next-i18next"
import styled from "styled-components"
import {
  ConferencePosition,
  ConferenceTestimony,
  hasDraftChanged,
  Testimony,
  useEditConferenceTestimony,
  WorkingDraft
} from "components/db"
import { useMatches } from "../hooks"
import { MOBILE_LAYOUT } from "../styles"
import { Close } from "./Close"
import { useInputContext } from "./context"
import { Optional, refusalOf } from "./CosignForm"
import { X } from "./icons"
import { ink } from "./tokens"
import {
  Actions,
  Field,
  Label,
  LabelRow,
  Missing,
  Option,
  OptionHelp,
  OptionTitle,
  Options,
  Primary,
  Problem,
  Quiet,
  ReasonField
} from "./InputForm"
import { conferencePositions } from "./positions"
import { Delivery, useLegislators } from "./Review"
import { nameOf } from "./accounts"
import { usePost } from "./usePost"

/** In the popup's card, in its place, at the card's padding. */
const Editor = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 20px;
`

/** The words, grown to fit them rather than held to the panel's height; on
 * a phone's sheet (`$fill`), taking the room the rest leaves. */
const Words = styled(Field)<{ $fill?: boolean }>`
  && {
    flex: ${({ $fill }) => ($fill ? "1" : "none")};
    max-height: none;
    ${({ $fill }) => ($fill ? "min-height: 160px;" : "")}
  }
`

/** On a phone, the editor over the whole popup, as the panel covers the
 * window there (Panel): its title and X, what's written, and Save kept at
 * the foot. Over the popup's header (Header's 20). */
const Sheet = styled.div`
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  background: var(--maple-surface-page);
  font-family: var(--maple-font-body);
`

/** The sheet's title and X, set as the panel's are (Panel's Header). */
const SheetBar = styled.div`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 12px;
  padding: 12px 18px 4px;

  > button {
    margin-left: auto;
  }
`

/** As the panel's title is (Panel's Title). */
const SheetTitle = styled.p`
  margin: 0;
  font-family: var(--maple-font-heading);
  font-size: 1.25rem;
  font-weight: 400;
  line-height: 1.4;
  color: ${ink.strong};
`

/** What scrolls between the title and Save. */
const SheetBody = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 20px;
  min-height: 0;
  padding: 12px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
`

/** The words and what follows them, the field taking the room left. */
const SheetWriting = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
`

/** Cancel and Save at the sheet's foot, as the panel's Continue is. */
const SheetFoot = styled.div`
  flex-shrink: 0;
  padding: 14px 18px 22px;
`

/**
 * The reader's own post, edited where the popup shows it (EntryModal): where
 * the update goes, then input's position and words, or a cosign's words
 * alone, empty for none; the reason a change needs; and Save. Saved through
 * the same draft and publish as the panel (usePost), so the versions and
 * revision history are the panel's. A first post still goes through the
 * panel.
 */
export function EntryEditor({
  testimony,
  onDone
}: {
  testimony: ConferenceTestimony
  /** Saved or cancelled: back to the card. */
  onDone: () => void
}) {
  const { t } = useTranslation("conferences")
  const { uid, byId, bills } = useInputContext()
  const edit = useEditConferenceTestimony(
    uid ?? "",
    testimony.court,
    testimony.billId,
    testimony.conferenceId ?? ""
  )
  const { saveDraft, publishTestimony } = edit
  const { representative, senator } = useLegislators(testimony.court)
  const cosign = !!testimony.cosignOfId
  const parent = cosign ? byId.get(testimony.cosignOfId!) : undefined

  const [position, setPosition] = useState<ConferencePosition>(
    testimony.position
  )
  const [content, setContent] = useState(testimony.content ?? "")
  const [reason, setReason] = useState("")
  const field = useRef<HTMLTextAreaElement>(null)
  const phone = useMatches(MOBILE_LAYOUT)
  const titleId = useId()

  // Ready to type on arrival, the caret after what is there.
  useEffect(() => {
    const el = field.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])

  const { posting, post } = usePost({
    edit,
    fields: { position, content, reason },
    matches: (draft, f) =>
      (draft?.cosignOfId ?? undefined) ===
        (testimony.cosignOfId ?? undefined) &&
      draft?.content === f.content &&
      draft?.position === f.position &&
      (draft?.editReason ?? "") === f.reason,
    write: f =>
      saveDraft.execute({
        position: f.position,
        content: f.content,
        cosignOfId: testimony.cosignOfId ?? undefined,
        cosignOfAuthorUid: testimony.cosignOfAuthorUid ?? undefined,
        editReason: f.reason || undefined
      }),
    onPosted: onDone
  })

  // A change needs a reason, as republishing does everywhere else. Input
  // needs words; a cosign may have none.
  const changed = hasDraftChanged(
    { position, content } as unknown as WorkingDraft,
    testimony as unknown as Testimony
  )
  const written = cosign || !!content.trim()
  const busy = posting || publishTestimony.loading
  const canSave = changed && written && !!reason.trim() && !busy

  const failed = edit.error || saveDraft.error || publishTestimony.error
  const refusal = refusalOf(publishTestimony.error)
  const helpOf = (p: ConferencePosition) =>
    t(`input.position.${p}.help`, {
      senate: bills?.split(" · ")[0] ?? "",
      house: bills?.split(" · ")[1] ?? "",
      defaultValue: ""
    })

  const delivery = (quiet: boolean) => (
    <div>
      <Delivery
        update
        quiet={quiet}
        cosign={parent && nameOf(parent)}
        representative={representative}
        senator={senator}
      />
    </div>
  )
  const positions = !cosign && (
    <div>
      <Label>{t("input.position_label")}</Label>
      <Options $asking={false}>
        {conferencePositions.map(p => {
          const help = helpOf(p)
          return (
            <Option
              key={p}
              type="button"
              $on={p === position}
              $position={p}
              aria-pressed={p === position}
              onClick={() => setPosition(p)}
            >
              <OptionTitle>{t(`input.position.${p}.long`)}</OptionTitle>
              {help && <OptionHelp $on={p === position}>{help}</OptionHelp>}
            </Option>
          )
        })}
      </Options>
    </div>
  )
  const label = (
    <LabelRow>
      {cosign ? (
        <Label>
          {t("input.cosign_body_label")}{" "}
          <Optional>{t("input.cosign_optional")}</Optional>
        </Label>
      ) : (
        <Label>{t("input.body_label")}</Label>
      )}
      {!written && <Missing role="alert">{t("input.empty_hint")}</Missing>}
    </LabelRow>
  )
  const words = (fill: boolean) => (
    <Words
      $fill={fill}
      ref={field}
      rows={5}
      value={content}
      placeholder={t(
        cosign ? "input.cosign_prompt" : `input.position.${position}.prompt`
      )}
      $refused={!written}
      $asking={false}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
        setContent(e.target.value)
      }
    />
  )
  const after = (
    <>
      {/* Always there, so it's no surprise; Save needs it once anything
          has changed. */}
      <ReasonField value={reason} onChange={setReason} />
      {failed && (
        <Problem role="alert">
          {t(
            refusal === "cosignParentGone"
              ? "input.cosign_parent_gone"
              : refusal === "conferenceClosed"
              ? "input.cosign_closed"
              : "input.error"
          )}
        </Problem>
      )}
    </>
  )
  const actions = (
    <Actions style={{ paddingTop: 0 }}>
      <Quiet type="button" onClick={onDone} disabled={busy}>
        {t("input.cancel")}
      </Quiet>
      <Primary type="button" disabled={!canSave} loading={busy} onClick={post}>
        {t("input.save")}
      </Primary>
    </Actions>
  )

  // On a phone, a sheet over the whole popup: what's written first, where it
  // goes just above Save, and Save kept at the foot.
  if (phone)
    return (
      <Sheet role="dialog" aria-modal aria-labelledby={titleId}>
        <SheetBar>
          <SheetTitle id={titleId}>{t("input.edit_title")}</SheetTitle>
          <Close
            type="button"
            onClick={onDone}
            aria-label={t("input.cancel_edit")}
          >
            <X size={19} />
          </Close>
        </SheetBar>
        <SheetBody>
          {positions}
          <SheetWriting>
            {label}
            {words(true)}
            {after}
          </SheetWriting>
          {delivery(true)}
        </SheetBody>
        <SheetFoot>{actions}</SheetFoot>
      </Sheet>
    )

  return (
    <Editor>
      {delivery(false)}
      {positions}
      <div>
        {label}
        {words(false)}
        {after}
      </div>
      {actions}
    </Editor>
  )
}
