import { useState } from "react"
import { useTranslation } from "next-i18next"
import styled from "styled-components"
import type { Count } from "./stats"
import { formatMonth } from "./format"

/**
 * A column for each month of the session, each a button that picks its
 * month as a filter. The line under the chart reads out the month pointed
 * at or focused, since the columns are too narrow to label on a phone.
 */
export function MonthChart({
  months,
  selected,
  onSelect
}: {
  months: Count[]
  selected?: string
  onSelect: (month: string | undefined) => void
}) {
  const { t } = useTranslation("wrapped")
  const [shown, setShown] = useState<Count | undefined>()
  const max = Math.max(...months.map(m => m.count), 1)
  const label = (m: Count) =>
    t("charts.barLabel", { label: formatMonth(m.key), count: m.count })
  const picked = months.find(m => m.key === selected)
  const readout = shown ?? picked

  return (
    <figure style={{ margin: 0 }}>
      <Columns role="group" aria-label={t("charts.monthsLabel")}>
        {months.map(m => {
          const on = m.key === selected
          return (
            <Column key={m.key}>
              <Bar
                type="button"
                aria-pressed={on}
                aria-label={label(m)}
                $dim={selected !== undefined && !on}
                onClick={() => onSelect(on ? undefined : m.key)}
                onPointerEnter={() => setShown(m)}
                onPointerLeave={() => setShown(undefined)}
                onFocus={() => setShown(m)}
                onBlur={() => setShown(undefined)}
              >
                <Count aria-hidden>{m.count > 0 ? m.count : ""}</Count>
                <Fill
                  aria-hidden
                  style={{ height: `${(100 * m.count) / max}%` }}
                />
              </Bar>
              <Tick aria-hidden>
                {/(01|07)$/.test(m.key) ? formatMonth(m.key, "short") : ""}
              </Tick>
              <Tick aria-hidden>
                {m.key.endsWith("-01") ? m.key.slice(0, 4) : ""}
              </Tick>
            </Column>
          )
        })}
      </Columns>
      <Readout aria-live="polite">
        {readout ? label(readout) : t("charts.monthPrompt")}
      </Readout>
    </figure>
  )
}

const Columns = styled.div`
  display: flex;
  align-items: stretch;
  gap: 2px;
`

const Column = styled.div`
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
`

const Bar = styled.button<{ $dim: boolean }>`
  height: 11rem;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: stretch;
  padding: 0;
  border: none;
  border-bottom: 1px solid var(--maple-card-edge);
  background: none;
  cursor: pointer;
  opacity: ${p => (p.$dim ? 0.45 : 1)};

  &:hover,
  &:focus-visible {
    opacity: 1;
    background: var(--maple-surface-muted);
  }

  &:focus-visible {
    outline: 2px solid var(--maple-brand-primary);
    outline-offset: 1px;
  }

  &[aria-pressed="true"] > span:last-child {
    background: var(--maple-brand-primary-strong);
  }
`

const Count = styled.span`
  font-size: 0.7rem;
  line-height: 1.4;
  color: var(--maple-text-muted);
  font-variant-numeric: tabular-nums;
  text-align: center;

  @media (max-width: 48rem) {
    display: none;
  }
`

const Fill = styled.span`
  display: block;
  min-height: 1px;
  border-radius: 2px 2px 0 0;
  background: var(--maple-brand-primary);
`

const Tick = styled.span`
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--maple-text-muted);
  white-space: nowrap;
  overflow: visible;
`

const Readout = styled.figcaption`
  margin-top: 0.5rem;
  font-size: 0.9rem;
  color: var(--maple-text-body);
  min-height: 1.5em;
`
