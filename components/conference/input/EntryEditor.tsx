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
import { ink, wash } from "./tokens"
import Select from "react-select"
import {
  Actions,
  Field,
  Label,
  LabelRow,
  Missing,
  Primary,
  Problem,
  Quiet,
  ReasonField
} from "./InputForm"
import { conferencePositions, positionColours } from "./positions"
import { Delivery, useLegislators } from "./Review"
import { nameOf } from "./accounts"
import { usePost } from "./usePost"

/** The position, a dropdown set by its class names (classNamePrefix
 * "position-select"): closed, it looks as the panel's picked position does
 * (InputForm's Option), in the position's own colours, its name and what it
 * means, with an arrow to open it; open, each position and what it means,
 * the one the arrows or pointer are on washed, the picked one in its own
 * colour. */
const PositionField = styled.div<{ $position: ConferencePosition }>`
  font-family: var(--maple-font-body);
  font-size: 0.8125rem;

  .position-select__control {
    border: 1px solid ${({ $position }) => positionColours[$position].onBorder};
    border-radius: 8px;
    background: ${({ $position }) => positionColours[$position].onBg};
    box-shadow: none;
    cursor: pointer;
  }
  .position-select__control--is-focused {
    outline: 2px solid var(--maple-focus-ring);
    outline-offset: 2px;
  }
  .position-select__value-container {
    padding: 10px 14px;
  }
  /* Its name and what it means on lines of their own, not cut short. */
  .position-select__single-value {
    margin: 0;
    overflow: visible;
    white-space: normal;
    color: ${({ $position }) => positionColours[$position].onInk};
  }
  .position-select__indicator-separator {
    display: none;
  }
  .position-select__indicator {
    color: ${({ $position }) => positionColours[$position].onInk};
  }
  .position-select__option {
    background: none;
    color: ${ink.strong};
    cursor: pointer;
  }
  .position-select__option--is-focused {
    background: ${wash.default};
  }
`

/** The positions as the dropdown takes them, objects rather than bare
 * names, which it can't tell from groups of options. */
type PositionOption = { value: ConferencePosition }
const positionOptions: PositionOption[] = conferencePositions.map(value => ({
  value
}))

/** A position's name, in Lexend as the panel's are (InputForm's
 * OptionTitle), and under it what it means. */
const PositionName = styled.span<{ $picked?: boolean }>`
  display: block;
  font-family: var(--maple-font-heading);
  font-weight: ${({ $picked }) => ($picked ? 600 : 400)};
`
const PositionMeaning = styled.span<{ $picked?: boolean }>`
  display: block;
  margin-top: 2px;
  font-size: 0.75rem;
  font-weight: 300;
  ${({ $picked }) => ($picked ? "" : `color: ${ink.mid};`)}
`

/** What's asked or said one step at a time, kept out of sight, its room
 * held so nothing moves, until it's wanted, then shown at once: the reason
 * once something has changed, and where the update goes once Save has all
 * it needs, read just before saving. */
const Reveal = styled.div<{ $shown: boolean }>`
  visibility: ${({ $shown }) => ($shown ? "visible" : "hidden")};
`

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
 * The reader's own post, edited where the popup shows it (EntryModal):
 * input's position and words, or a cosign's words alone, empty for none;
 * the reason a change needs; where the update goes; and Save. Saved through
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
  const positionId = useId()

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
  // All Save needs: where it goes shown from then on (Reveal).
  const ready = changed && written && !!reason.trim()
  const canSave = ready && !busy

  const failed = edit.error || saveDraft.error || publishTestimony.error
  const refusal = refusalOf(publishTestimony.error)
  const helpOf = (p: ConferencePosition) =>
    t(`input.position.${p}.help`, {
      senate: bills?.split(" · ")[0] ?? "",
      house: bills?.split(" · ")[1] ?? "",
      defaultValue: ""
    })

  const delivery = (quiet: boolean) => (
    <Reveal $shown={ready}>
      <Delivery
        update
        quiet={quiet}
        cosign={parent && nameOf(parent)}
        representative={representative}
        senator={senator}
      />
    </Reveal>
  )
  // A dropdown rather than the panel's cards, as the position is already
  // chosen and changing it is the rarer edit. Not typed into, so a phone
  // shows no keyboard for it.
  const positions = !cosign && (
    <div>
      <Label id={positionId}>{t("input.position_label")}</Label>
      <PositionField $position={position}>
        <Select<PositionOption>
          aria-labelledby={positionId}
          options={positionOptions}
          value={positionOptions.find(o => o.value === position)}
          onChange={o => o && setPosition(o.value)}
          isSearchable={false}
          getOptionLabel={({ value }) => t(`input.position.${value}.long`)}
          // The same in the field and in the list; in the field, as the
          // panel's picked position reads, bolder and in its colour.
          formatOptionLabel={({ value }, { context }) => (
            <>
              <PositionName $picked={context === "value"}>
                {t(`input.position.${value}.long`)}
              </PositionName>
              {helpOf(value) && (
                <PositionMeaning $picked={context === "value"}>
                  {helpOf(value)}
                </PositionMeaning>
              )}
            </>
          )}
          classNamePrefix="position-select"
        />
      </PositionField>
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
      {/* Its room always there, so nothing moves; shown once anything has
          changed, when Save needs it. */}
      <Reveal $shown={changed}>
        <ReasonField value={reason} onChange={setReason} />
      </Reveal>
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
      {positions}
      <div>
        {label}
        {words(false)}
        {after}
      </div>
      {/* Where it goes last, just above Save, as on a phone. */}
      {delivery(false)}
      {actions}
    </Editor>
  )
}
