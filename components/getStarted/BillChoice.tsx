import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { formatBillId } from "components/formatting"
import type { Yours } from "./closeToHome"
import type { BillRecord } from "./hearings"

/** As long a summary as a choice shows. */
const SUMMARY_LENGTH = 180

export const ChoiceList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  row-gap: 0.75rem;
`

/** Something to choose, a bill or a group of them: the whole card is the
 * button. */
export const Choice = styled.button`
  display: grid;
  row-gap: 0.25rem;
  width: 100%;
  padding: 0.75rem;
  border: 1px solid var(--maple-surface-border);
  border-radius: var(--maple-radius-lg);
  background: var(--maple-surface-base);
  color: var(--maple-text-body);
  text-align: left;

  @media (hover: hover) {
    &:hover {
      background: var(--maple-color-blue-subtle-bg);
      border-color: var(--maple-color-blue-subtle-border);
    }
  }
  &:focus-visible {
    outline: 2px solid var(--maple-brand-primary);
    outline-offset: 2px;
  }
  .name {
    font-weight: 700;
    line-height: 1.35;
    color: var(--maple-text-strong);
  }
  .summary,
  .facts {
    font-size: 0.9375rem;
  }
  .facts {
    color: var(--maple-text-muted);
  }
  .voices {
    color: var(--maple-text-strong);
  }
  .choose {
    font-weight: 700;
    color: var(--maple-brand-primary);
  }
`

/** A summary cut to the length a choice shows. */
const abridged = (text: string) =>
  text.length > SUMMARY_LENGTH
    ? `${text.slice(0, SUMMARY_LENGTH).trimEnd()}…`
    : text

/** One bill, as a button that chooses it. */
export function BillChoice({
  bill,
  mentions = 0,
  yours = [],
  onChoose
}: {
  bill: BillRecord
  /** How many times the bill was named at its hearing, where that is known. */
  mentions?: number
  /** Where the bill has the person's own legislators, where the tour knows
   * who they are. */
  yours?: Yours[]
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation("getStarted")
  const { t: tCommon } = useTranslation("common")
  const others = Math.max((bill.cosponsorCount ?? 0) - 1, 0)
  // A hearing still to come; one already held is the bill's history.
  const hearing =
    bill.nextHearingAt && bill.nextHearingAt >= Date.now()
      ? new Date(bill.nextHearingAt)
      : null
  return (
    <Choice type="button" onClick={() => onChoose(bill.number)}>
      <span className="name">
        {formatBillId(bill.number)}: {bill.title}
      </span>
      {bill.summary && (
        <span className="summary">{abridged(bill.summary)}</span>
      )}
      {/* The person's own legislators, where they filed it or signed on:
          the reason to look at it first. */}
      {yours.map(({ role, name, how }) => (
        <span key={role} className="facts voices">
          {t(`bill.yours.${how}`, {
            name,
            role: t(`legislators.${role}`)
          })}
        </span>
      ))}
      {/* Who is weighing in, where anyone has: the point of looking. */}
      {mentions > 0 && (
        <span className="facts voices">
          {t("bill.mentioned", { count: mentions })}
        </span>
      )}
      {bill.testimonyCount > 0 && (
        <span className="facts voices">
          {t("bill.voicesShort", { count: bill.testimonyCount })}{" "}
          {t("bill.positions", {
            endorse: bill.endorseCount ?? 0,
            oppose: bill.opposeCount ?? 0,
            neutral: bill.neutralCount ?? 0
          })}
        </span>
      )}
      {/* The sponsor as Browse Bills words it. The search's count of
          co-sponsors includes the lead sponsor, so the others are one fewer,
          as the bill's brief counts them. */}
      {bill.primarySponsor && (
        <span className="facts">
          {tCommon("sponsor")}: {bill.primarySponsor}
          {others > 0 && ` ${tCommon("bill.and_others", { count: others })}`}
        </span>
      )}
      {bill.currentCommittee && (
        <span className="facts">
          {tCommon("bill.committee")}: {bill.currentCommittee}
        </span>
      )}
      {hearing && (
        <span className="facts">
          {tCommon("bill.hearing_scheduled_for", { date: hearing })}
        </span>
      )}
      <span className="choose">{t("bill.choose")}</span>
    </Choice>
  )
}
