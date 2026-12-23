import { useTranslation } from "next-i18next"
import styled from "styled-components"

export type TestimonyCounts = {
  support: number
  oppose: number
  neutral: number
}

const POSITIONS = ["support", "oppose", "neutral"] as const

const Bar = styled.span`
  display: flex;
  height: 8px;
  border-radius: var(--maple-radius-pill);
  overflow: hidden;
  background: var(--maple-color-gray-subtle-border);
`

const Segment = styled.span<{ $position: string; $share: number }>`
  height: 100%;
  width: ${p => p.$share}%;
  background: var(--maple-testimony-${p => p.$position});
`

const Legend = styled.span`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 0.82rem;
  color: var(--maple-text-body);
  font-variant-numeric: tabular-nums;
`

const Dot = styled.i<{ $position: string }>`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 5px;
  vertical-align: 1px;
  background: var(--maple-testimony-${p => p.$position});
`

const Source = styled.span`
  flex-basis: 100%;
  color: var(--maple-text-muted);
`

const None = styled.span`
  font-size: 0.82rem;
  color: var(--maple-text-muted);
`

/**
 * Below this many submissions the bar is left out: a bar drawn from a handful of
 * comments reads as a result (one supporter fills it). The counts always show.
 */
export const MIN_TESTIMONY_FOR_BAR = 10

/** Signature element: how residents testified on MAPLE. The visible counts mean colour is never the only signal. */
export function TestimonySplit({ counts }: { counts: TestimonyCounts }) {
  const { t } = useTranslation("chat")
  const total = counts.support + counts.oppose + counts.neutral
  if (total === 0) return <None>{t("split.none")}</None>
  const bar = total >= MIN_TESTIMONY_FOR_BAR

  return (
    <>
      {bar && (
        <Bar role="img" aria-label={t("split.label", counts)}>
          {POSITIONS.map(p => (
            <Segment key={p} $position={p} $share={(counts[p] / total) * 100} />
          ))}
        </Bar>
      )}
      {/* With a bar, its label already reads the counts out; without one, this line is the only source. */}
      <Legend aria-hidden={bar ? "true" : undefined}>
        <Source>{t("split.heading")}</Source>
        {POSITIONS.map(p => (
          <span key={p}>
            <Dot $position={p} />
            {t(`split.${p}`, { count: counts[p] })}
          </span>
        ))}
      </Legend>
    </>
  )
}
