import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { billUrl, external } from "./links"
import { ChamberChip, formatBillNumber } from "./ChamberChip"
import { ChevronIcon } from "./Icons"
import { TestimonySplit, type TestimonyCounts } from "./TestimonySplit"

/** Mirrors chat-agent's search_bills result; cards render only from tool results, never model text. */
export type ChatBill = {
  id: string
  court: number
  title: string | null
  primarySponsor: string | null
  committee: string | null
  testimonyCounts: TestimonyCounts
  /** The last entry in the bill's history, as the Legislature worded it. */
  latestAction?: { date: string | null; action: string } | null
}

/** "2026-02-19T00:00:00" → a short local date; the day is read from the text so a time zone can't move it. */
export function formatActionDate(date: string | null | undefined) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "")
  if (!m) return null
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  })
}

const Card = styled.a`
  display: flex;
  flex-direction: column;
  gap: var(--maple-space-sm);
  padding: 14px 16px;
  border-radius: var(--maple-radius-xl);
  background: var(--maple-surface-base);
  /* The site's resting shadow is "none", so the border is what marks a card off from the answer. */
  border: 1px solid var(--maple-surface-border);
  box-shadow: var(--maple-shadow-sm);
  color: inherit;
  text-decoration: none;
  transition: box-shadow var(--maple-transition-base),
    transform var(--maple-transition-base);

  &:hover {
    box-shadow: var(--maple-shadow-hover);
    transform: translateY(-1px);
    color: inherit;
  }

  &:focus-visible {
    outline: 3px solid var(--maple-chat-focus);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
    &:hover {
      transform: none;
    }
  }
`

const Top = styled.span`
  display: flex;
  align-items: center;
  gap: var(--maple-space-sm);
`

const Number = styled.span`
  font-weight: 800;
  color: var(--maple-text-strong);
  font-variant-numeric: tabular-nums;
`

const Title = styled.span`
  color: var(--maple-text-strong);
  font-weight: 700;
  line-height: 1.35;
`

const Meta = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 0.84rem;
  color: var(--maple-text-muted);
`

const Action = styled.span`
  color: var(--maple-text-body);
`

const Open = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--maple-brand-primary);
`

export function BillRecord({ bill }: { bill: ChatBill }) {
  const { t } = useTranslation("chat")
  const number = formatBillNumber(bill.id)
  const action = bill.latestAction?.action?.trim()
  const actionDate = formatActionDate(bill.latestAction?.date)

  return (
    <Card href={billUrl(bill)} {...external}>
      <Top>
        <ChamberChip billId={bill.id} />
        <Number>{number}</Number>
      </Top>
      {bill.title && <Title>{bill.title.trim()}</Title>}
      {(bill.primarySponsor || bill.committee || action) && (
        <Meta>
          {bill.primarySponsor && (
            <span>{t("record.sponsor", { name: bill.primarySponsor })}</span>
          )}
          {bill.committee && (
            <span>{t("record.committee", { name: bill.committee })}</span>
          )}
          {action && (
            <Action>
              {actionDate
                ? t("record.latestActionOn", { date: actionDate, action })
                : t("record.latestAction", { action })}
            </Action>
          )}
        </Meta>
      )}
      <TestimonySplit counts={bill.testimonyCounts} />
      <Open>
        {t("record.open", { bill: number })}
        <ChevronIcon />
      </Open>
    </Card>
  )
}

const Heading = styled.h2`
  margin: 0 0 10px;
  font-size: 0.82rem;
  font-weight: 800;
  color: var(--maple-text-muted);
`

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: var(--maple-space-md);

  @media (max-width: 820px) {
    grid-template-columns: 1fr;
  }
`

export function BillRecords({
  bills,
  lookedAt
}: {
  bills: ChatBill[]
  /** How many bills this turn's steps returned, when the cards are some of them. */
  lookedAt?: number
}) {
  const { t } = useTranslation("chat")
  if (bills.length === 0) return null
  return (
    <section>
      <Heading>
        {lookedAt && lookedAt > bills.length
          ? t("record.sourcesHeadingOf", {
              shown: bills.length,
              total: lookedAt
            })
          : t("record.sourcesHeading")}
      </Heading>
      <Grid>
        {bills.map(b => (
          <BillRecord key={`${b.court}/${b.id}`} bill={b} />
        ))}
      </Grid>
    </section>
  )
}
