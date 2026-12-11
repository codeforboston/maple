import { useEffect, useState } from "react"
import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { formatDate } from "./format"
import { lawKey, lawUrl } from "./stats"
import type { SessionLaw } from "./types"

const PAGE = 25

/** The laws the filters leave, a page at a time, each linked to its official
 * text. */
export function LawTable({ laws }: { laws: SessionLaw[] }) {
  const { t } = useTranslation("wrapped")
  const [shown, setShown] = useState(PAGE)
  // A new set of laws starts from its first page.
  useEffect(() => setShown(PAGE), [laws])

  if (laws.length === 0) return <None>{t("table.none")}</None>
  const rest = laws.length - shown

  return (
    <>
      <Scroll>
        <Table>
          <caption className="visually-hidden">{t("table.caption")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("table.act")}</th>
              <th scope="col">{t("table.approved")}</th>
              <th scope="col">{t("table.type")}</th>
              <th scope="col">{t("table.place")}</th>
              <th scope="col">{t("table.description")}</th>
            </tr>
          </thead>
          <tbody>
            {laws.slice(0, shown).map(law => (
              <tr key={lawKey(law)}>
                <td className="act">
                  <a
                    href={lawUrl(law)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t("table.actLink", {
                      year: law.year,
                      chapter: law.chapter
                    })}
                  >
                    {t("table.actLabel", {
                      year: law.year,
                      chapter: law.chapter
                    })}
                  </a>
                </td>
                <td className="date">{formatDate(law.approved)}</td>
                <td>{t(`types.${law.type}`)}</td>
                <td>{law.places.join(", ")}</td>
                <td>{law.summary}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Scroll>
      {rest > 0 && (
        <More>
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => setShown(shown + PAGE)}
          >
            {t("table.more", { count: Math.min(PAGE, rest) })}
          </button>
          <button
            type="button"
            className="btn btn-link"
            onClick={() => setShown(laws.length)}
          >
            {t("table.all", { count: laws.length })}
          </button>
        </More>
      )}
    </>
  )
}

const Scroll = styled.div`
  overflow-x: auto;
`

const Table = styled.table`
  width: 100%;
  min-width: 40rem;
  border-collapse: collapse;
  font-size: 0.9rem;

  th,
  td {
    text-align: left;
    vertical-align: top;
    padding: 0.5rem 0.75rem 0.5rem 0;
    border-bottom: 1px solid var(--maple-card-edge);
  }

  th {
    font-weight: 700;
    color: var(--maple-text-strong);
    white-space: nowrap;
  }

  td.act,
  td.date {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
`

const More = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1rem;
`

const None = styled.p`
  margin: 0;
  color: var(--maple-text-muted);
`
