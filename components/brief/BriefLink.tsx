import { useTranslation } from "next-i18next"
import Link from "next/link"
import styled from "styled-components"
import { BetaTag } from "components/shared/CommonComponents"

const Card = styled.div`
  border: 1px solid var(--maple-surface-border, #dee2e6);
  border-radius: var(--maple-radius-lg, 12px);
  padding: 1rem;

  h2 {
    font-size: 1rem;
    font-weight: 700;
    margin: 0 0 0.35rem;
  }

  p {
    font-size: 0.9rem;
    margin: 0 0 0.6rem;
  }
`

/** On the bill page, where the legislatorBrief flag is on: the way into the research brief. */
export function BriefLink({
  court,
  billId,
  className
}: {
  court: number
  billId: string
  className?: string
}) {
  const { t } = useTranslation("common")
  return (
    <Card className={className}>
      <h2>
        {t("bill.brief_heading")}
        <BetaTag>{t("bill.brief_beta")}</BetaTag>
      </h2>
      <p>{t("bill.brief_description")}</p>
      <Link
        href={`/brief/${court}/${billId}`}
        className="btn btn-sm btn-outline-secondary"
      >
        {t("bill.brief_link")}
      </Link>
    </Card>
  )
}
