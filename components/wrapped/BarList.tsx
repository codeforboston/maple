import { useTranslation } from "next-i18next"
import styled from "styled-components"

export type BarRow = { key: string; label: string; count: number }

/**
 * A list of horizontal bars, each a button that picks its row as a filter
 * and, picked again, lets it go. The bars share one scale, set by the
 * longest.
 */
export function BarList({
  rows,
  selected,
  onSelect,
  empty
}: {
  rows: BarRow[]
  selected?: string
  onSelect: (key: string | undefined) => void
  /** Shown where there are no rows. */
  empty: string
}) {
  const { t } = useTranslation("wrapped")
  if (rows.length === 0) return <Empty>{empty}</Empty>
  const max = Math.max(...rows.map(r => r.count), 1)
  return (
    <List>
      {rows.map(row => {
        const on = selected === row.key
        return (
          <li key={row.key}>
            <Row
              type="button"
              aria-pressed={on}
              $dim={selected !== undefined && !on}
              aria-label={t("charts.barLabel", {
                label: row.label,
                count: row.count
              })}
              onClick={() => onSelect(on ? undefined : row.key)}
            >
              <Label>{row.label}</Label>
              <Track aria-hidden>
                <Fill style={{ width: `${(100 * row.count) / max}%` }} />
              </Track>
              <Value aria-hidden>{row.count.toLocaleString("en-US")}</Value>
            </Row>
          </li>
        )
      })}
    </List>
  )
}

const List = styled.ul`
  /* "&&" so a parent card's list spacing does not indent the bars */
  && {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
`

const Row = styled.button<{ $dim: boolean }>`
  display: grid;
  grid-template-columns: minmax(6rem, 38%) minmax(0, 1fr) 3rem;
  gap: 0.75rem;
  align-items: center;
  width: 100%;
  min-height: 2.25rem;
  padding: 0.25rem 0.5rem;
  border: 1px solid transparent;
  border-radius: 0.5rem;
  background: none;
  text-align: left;
  color: var(--maple-text-body);
  opacity: ${p => (p.$dim ? 0.55 : 1)};
  cursor: pointer;

  &:hover {
    background: var(--maple-surface-muted);
    opacity: 1;
  }

  &[aria-pressed="true"] {
    border-color: var(--maple-brand-primary);
    background: var(--maple-surface-muted);
    font-weight: 700;
  }

  &:focus-visible {
    outline: 2px solid var(--maple-brand-primary);
    outline-offset: 1px;
  }
`

const Label = styled.span`
  font-size: 0.9rem;
  overflow-wrap: anywhere;
`

const Track = styled.span`
  display: block;
  height: 0.875rem;
  border-radius: 0.25rem;
  background: var(--maple-surface-muted);
`

const Fill = styled.span`
  display: block;
  height: 100%;
  min-width: 2px;
  border-radius: 0.25rem;
  background: var(--maple-brand-primary);
`

const Value = styled.span`
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-size: 0.9rem;
`

const Empty = styled.p`
  margin: 0;
  color: var(--maple-text-muted);
  font-size: 0.9rem;
`
