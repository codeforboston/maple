import { useMemo } from "react"
import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { maple } from "components/links"
import { courtOrdinal, courtYears } from "components/lobbying/sessions"
import { BarList } from "./BarList"
import { formatCount, formatDate, formatMonth } from "./format"
import { LawTable } from "./LawTable"
import { MonthChart } from "./MonthChart"
import {
  allPlaces,
  countByMonth,
  countByPlace,
  countByType,
  filterLaws,
  hasFilters,
  outsideSections,
  sessionMonths,
  sortLaws,
  summarize
} from "./stats"
import {
  LAW_TYPES,
  LawFilters,
  LawType,
  WrappedConference,
  WrappedPageProps
} from "./types"
import { useLawFilters } from "./useLawFilters"

const TOP_PLACES = 10
const LIST_ID = "laws"

const STATUS_ORDER: WrappedConference["status"][] = [
  "enacted",
  "reportFiled",
  "appointed",
  "dissolved"
]

/** A recap of the laws a session made: what kind, when, where, and every
 * law in a list that the charts and filters narrow. */
export function Wrapped({ data, conferences }: WrappedPageProps) {
  const { t } = useTranslation("wrapped")
  const laws = data.laws
  const places = useMemo(() => allPlaces(laws), [laws])
  const months = useMemo(() => sessionMonths(laws), [laws])
  const summary = useMemo(() => summarize(laws), [laws])
  const { filters, sort, setFilters, setFilter, setSort } =
    useLawFilters(places)

  const listed = useMemo(
    () => sortLaws(filterLaws(laws, filters), sort),
    [laws, filters, sort]
  )
  const typeRows = useMemo(
    () =>
      countByType(filterLaws(laws, filters, "type")).map(c => ({
        key: c.key,
        label: t(`types.${c.key}`),
        count: c.count
      })),
    [laws, filters, t]
  )
  const monthRows = useMemo(
    () => countByMonth(filterLaws(laws, filters, "month"), months),
    [laws, filters, months]
  )
  const placeRows = useMemo(
    () =>
      countByPlace(filterLaws(laws, filters, "place"), TOP_PLACES).map(c => ({
        key: c.key,
        label: c.key,
        count: c.count
      })),
    [laws, filters]
  )

  /** Filters the list to `next` and brings it into view. */
  const showInList = (next: LawFilters) => {
    setFilters(next)
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches
    document
      .getElementById(LIST_ID)
      ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" })
  }

  const figures: { type?: LawType; count: number; label: string }[] = [
    { count: summary.total, label: t("figures.total") },
    { type: "local", count: summary.byType.local, label: t("figures.local") },
    {
      type: "statewide",
      count: summary.byType.statewide,
      label: t("figures.statewide")
    },
    {
      type: "ballot",
      count: summary.byType.ballot,
      label: t("figures.ballot")
    },
    { type: "budget", count: summary.byType.budget, label: t("figures.budget") }
  ]

  const chips: { key: keyof LawFilters; label: string }[] = [
    filters.type && { key: "type" as const, label: t(`types.${filters.type}`) },
    filters.place && { key: "place" as const, label: filters.place },
    filters.month && {
      key: "month" as const,
      label: formatMonth(filters.month)
    },
    filters.q && {
      key: "q" as const,
      label: t("explore.matching", { query: filters.q })
    }
  ].filter(Boolean) as { key: keyof LawFilters; label: string }[]

  const sections = data.budgets.reduce((n, b) => n + outsideSections(b), 0)

  return (
    <Page>
      <header>
        <Eyebrow>{t("eyebrow", { court: courtOrdinal(data.court) })}</Eyebrow>
        <h1>{t("title", { years: courtYears(data.court) })}</h1>
        <Lede>
          {t("lede", {
            last: summary.last ? formatDate(summary.last, true) : "",
            total: formatCount(summary.total),
            local: formatCount(summary.byType.local),
            percent: summary.localPercent
          })}
        </Lede>
        <Figures>
          {figures.map(f => (
            <li key={f.label}>
              <Figure
                type="button"
                aria-label={t("figures.show", {
                  count: f.count,
                  label: f.label
                })}
                onClick={() => showInList(f.type ? { type: f.type } : {})}
              >
                <FigureValue>{formatCount(f.count)}</FigureValue>
                <FigureLabel>{f.label}</FigureLabel>
              </Figure>
            </li>
          ))}
        </Figures>
      </header>

      <section aria-labelledby="highlights">
        <h2 id="highlights">{t("highlights.title")}</h2>
        <Highlights>
          {summary.busiestMonth && (
            <div>
              <dt>{t("highlights.busiestMonth")}</dt>
              <dd>
                <TextButton
                  type="button"
                  onClick={() =>
                    showInList({ month: summary.busiestMonth!.key })
                  }
                >
                  {formatMonth(summary.busiestMonth.key)}
                </TextButton>
                {", "}
                {t("highlights.laws", { count: summary.busiestMonth.count })}
              </dd>
            </div>
          )}
          {summary.busiestDay && (
            <div>
              <dt>{t("highlights.busiestDay")}</dt>
              <dd>
                {formatDate(summary.busiestDay.key, true)}
                {", "}
                {t("highlights.laws", { count: summary.busiestDay.count })}
              </dd>
            </div>
          )}
          {summary.topPlace && (
            <div>
              <dt>{t("highlights.topPlace")}</dt>
              <dd>
                <TextButton
                  type="button"
                  onClick={() => showInList({ place: summary.topPlace!.key })}
                >
                  {summary.topPlace.key}
                </TextButton>
                {", "}
                {t("highlights.laws", { count: summary.topPlace.count })}
              </dd>
            </div>
          )}
          <div>
            <dt>{t("highlights.places")}</dt>
            <dd>{formatCount(summary.places)}</dd>
          </div>
        </Highlights>
      </section>

      <section aria-labelledby="explore">
        <h2 id="explore">{t("explore.title")}</h2>
        <Muted>{t("explore.intro")}</Muted>

        <Filters role="search">
          <label className="search">
            <span>{t("explore.search")}</span>
            <input
              type="search"
              className="form-control"
              value={filters.q ?? ""}
              placeholder={t("explore.searchPlaceholder")}
              onChange={e => setFilter("q", e.target.value || undefined)}
            />
          </label>
          <label>
            <span>{t("explore.type")}</span>
            <select
              className="form-select"
              value={filters.type ?? ""}
              onChange={e =>
                setFilter("type", (e.target.value || undefined) as LawType)
              }
            >
              <option value="">{t("explore.anyType")}</option>
              {LAW_TYPES.map(type => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("explore.place")}</span>
            <select
              className="form-select"
              value={filters.place ?? ""}
              onChange={e => setFilter("place", e.target.value || undefined)}
            >
              <option value="">{t("explore.anyPlace")}</option>
              {places.map(place => (
                <option key={place} value={place}>
                  {place}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("explore.month")}</span>
            <select
              className="form-select"
              value={filters.month ?? ""}
              onChange={e => setFilter("month", e.target.value || undefined)}
            >
              <option value="">{t("explore.anyMonth")}</option>
              {months.map(month => (
                <option key={month} value={month}>
                  {formatMonth(month)}
                </option>
              ))}
            </select>
          </label>
        </Filters>

        <Charts>
          <Card className="types">
            <h3>{t("charts.types")}</h3>
            <BarList
              rows={typeRows}
              selected={filters.type}
              onSelect={key => setFilter("type", key as LawType | undefined)}
              empty={t("charts.noLaws")}
            />
            <details>
              <summary>{t("definitionsTitle")}</summary>
              <Definitions>
                {LAW_TYPES.map(type => (
                  <div key={type}>
                    <dt>{t(`types.${type}`)}</dt>
                    <dd>{t(`typeDefinitions.${type}`)}</dd>
                  </div>
                ))}
              </Definitions>
            </details>
          </Card>
          <Card className="places">
            <h3>{t("charts.places")}</h3>
            <BarList
              rows={placeRows}
              selected={filters.place}
              onSelect={key => setFilter("place", key)}
              empty={t("charts.noPlaces")}
            />
          </Card>
          <Card className="months">
            <h3>{t("charts.months")}</h3>
            <MonthChart
              months={monthRows}
              selected={filters.month}
              onSelect={month => setFilter("month", month)}
            />
          </Card>
        </Charts>

        <ListHead id={LIST_ID} tabIndex={-1}>
          <Showing aria-live="polite">
            <strong>{t("explore.showing", { count: listed.length })}</strong>{" "}
            {hasFilters(filters) &&
              t("explore.of", { total: formatCount(laws.length) })}
          </Showing>
          {chips.map(chip => (
            <Chip
              key={chip.key}
              type="button"
              aria-label={t("explore.remove", { label: chip.label })}
              onClick={() => setFilter(chip.key, undefined)}
            >
              {chip.label} <span aria-hidden>×</span>
            </Chip>
          ))}
          {hasFilters(filters) && (
            <button
              type="button"
              className="btn btn-link p-0"
              onClick={() => setFilters({})}
            >
              {t("explore.clear")}
            </button>
          )}
          <label className="sort">
            <span>{t("explore.sort")}</span>
            <select
              className="form-select form-select-sm"
              value={sort}
              onChange={e => setSort(e.target.value as "newest" | "oldest")}
            >
              <option value="newest">{t("explore.newest")}</option>
              <option value="oldest">{t("explore.oldest")}</option>
            </select>
          </label>
        </ListHead>
        <Card>
          <LawTable laws={listed} />
          <Muted className="mt-3 mb-0">{t("table.note")}</Muted>
        </Card>
      </section>

      <section aria-labelledby="budget">
        <h2 id="budget">{t("budget.title")}</h2>
        <p>
          {t("budget.body", {
            acts: formatCount(summary.byType.budget),
            sections: formatCount(sections)
          })}
        </p>
        <ul>
          {data.budgets.map(b => (
            <li key={b.fiscalYear}>
              {t("budget.row", {
                fiscalYear: b.fiscalYear,
                count: outsideSections(b)
              })}{" "}
              (
              <a href={b.sectionsUrl} target="_blank" rel="noreferrer">
                {t("budget.list")}
              </a>
              )
            </li>
          ))}
        </ul>
        <Muted>{t("budget.explain")}</Muted>
        <button
          type="button"
          className="btn btn-outline-secondary mt-2"
          onClick={() => showInList({ type: "budget" })}
        >
          {t("budget.show")}
        </button>
      </section>

      {conferences && conferences.length > 0 && (
        <section aria-labelledby="conferences">
          <h2 id="conferences">{t("conferences.title")}</h2>
          <p>{t("conferences.body", { count: conferences.length })}</p>
          <ConferenceGroups>
            {STATUS_ORDER.map(status => {
              const group = conferences
                .filter(c => c.status === status)
                .sort((a, b) => a.name.localeCompare(b.name))
              if (group.length === 0) return null
              return (
                <Card as="div" key={status}>
                  <h3>
                    {t(`conferences.status.${status}`)}{" "}
                    <CountBadge>{group.length}</CountBadge>
                  </h3>
                  <ul>
                    {group.map(c => (
                      <li key={c.id}>
                        <a href={maple.conference(c)}>{c.name}</a>
                      </li>
                    ))}
                  </ul>
                </Card>
              )
            })}
          </ConferenceGroups>
          <Muted>{t("conferences.note")}</Muted>
        </section>
      )}

      <About>
        <summary>{t("about.title")}</summary>
        <ul>
          <li>
            {t("about.sources", { readOn: formatDate(data.readOn, true) })}{" "}
            <a href={data.sources["2025"]} target="_blank" rel="noreferrer">
              {t("about.sources2025")}
            </a>
            {", "}
            <a href={data.sources["2026"]} target="_blank" rel="noreferrer">
              {t("about.sources2026")}
            </a>
          </li>
          <li>
            {t("about.through", {
              last: summary.last ? formatDate(summary.last, true) : ""
            })}
          </li>
          <li>{t("about.ai")}</li>
          <li>{t("about.crossCheck")}</li>
          <li>{t("about.ballot")}</li>
          <li>
            {t("about.budgets")}{" "}
            {data.budgets.map((b, i) => (
              <span key={b.fiscalYear}>
                {i > 0 && ", "}
                <a href={b.sectionsUrl} target="_blank" rel="noreferrer">
                  {b.fiscalYear}
                </a>
              </span>
            ))}
          </li>
          {conferences && <li>{t("about.conferences")}</li>}
        </ul>
      </About>
    </Page>
  )
}

const Page = styled.div`
  max-width: 64rem;
  margin: 2rem auto 4rem;
  padding: 0 2rem;
  display: flex;
  flex-direction: column;
  gap: 3rem;
  color: var(--maple-text-body);

  @media (max-width: 36rem) {
    padding: 0 1rem;
    gap: 2.5rem;
  }

  h1 {
    font-size: clamp(2rem, 6vw, 3rem);
    margin: 0.25rem 0 1rem;
    color: var(--maple-text-strong);
  }

  h2 {
    font-size: clamp(1.4rem, 4vw, 1.9rem);
    margin: 0 0 0.75rem;
    color: var(--maple-text-strong);
  }

  h3 {
    font-size: 1rem;
    font-weight: 700;
    margin: 0 0 0.75rem;
    color: var(--maple-text-strong);
  }
`

const Eyebrow = styled.p`
  margin: 0;
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--maple-text-muted);
`

const Lede = styled.p`
  font-size: 1.2rem;
  max-width: 44rem;
  margin-bottom: 1.5rem;
`

const Figures = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.75rem;
`

const Figure = styled.button`
  width: 100%;
  height: 100%;
  min-height: 6.5rem;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.25rem;
  padding: 1rem 1.25rem;
  text-align: left;
  background: var(--maple-surface-base);
  border: 1px solid var(--maple-card-edge);
  border-radius: 0.75rem;
  color: inherit;
  cursor: pointer;

  &:hover {
    border-color: var(--maple-brand-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--maple-brand-primary);
    outline-offset: 2px;
  }
`

const FigureValue = styled.span`
  font-family: var(--maple-font-heading);
  font-size: clamp(2rem, 6vw, 2.75rem);
  line-height: 1;
  color: var(--maple-brand-primary);
  font-variant-numeric: tabular-nums;
`

const FigureLabel = styled.span`
  font-size: 0.85rem;
  color: var(--maple-text-muted);
`

const Highlights = styled.dl`
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 0.75rem 1.5rem;

  dt {
    font-size: 0.8rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--maple-text-muted);
    font-weight: 400;
  }

  dd {
    margin: 0.125rem 0 0;
    font-size: 1.1rem;
    color: var(--maple-text-strong);
  }
`

const TextButton = styled.button`
  padding: 0;
  border: none;
  background: none;
  color: var(--maple-brand-primary);
  text-decoration: underline;
  font: inherit;
  cursor: pointer;
`

const Muted = styled.p`
  color: var(--maple-text-muted);
  font-size: 0.9rem;
  max-width: 48rem;
`

const Filters = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 2fr) repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 1rem 0 1.25rem;

  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0;
    font-size: 0.85rem;
    font-weight: 700;
    color: var(--maple-text-strong);
  }

  @media (max-width: 48rem) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);

    .search {
      grid-column: 1 / -1;
    }
  }
`

const Charts = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 1rem;

  .months {
    grid-column: 1 / -1;
  }

  @media (max-width: 48rem) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const Card = styled.div`
  background: var(--maple-surface-base);
  border: 1px solid var(--maple-card-edge);
  border-radius: 0.75rem;
  padding: 1.25rem;

  details {
    margin-top: 0.75rem;
    font-size: 0.9rem;
  }

  summary {
    cursor: pointer;
    color: var(--maple-brand-primary);
  }

  & > ul {
    margin: 0;
    padding-left: 1.25rem;
  }
`

const Definitions = styled.dl`
  margin: 0.5rem 0 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;

  dt {
    font-weight: 700;
  }

  dd {
    margin: 0;
    color: var(--maple-text-muted);
  }
`

const ListHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin: 2rem 0 0.75rem;
  scroll-margin-top: calc(var(--maple-navbar-sticky-offset, 0px) + 1rem);

  &:focus {
    outline: none;
  }

  .sort {
    margin: 0 0 0 auto;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.85rem;
    white-space: nowrap;
  }
`

const Showing = styled.span`
  font-size: 1.05rem;
`

const Chip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 2rem;
  padding: 0.125rem 0.75rem;
  border: 1px solid var(--maple-brand-primary);
  border-radius: 999px;
  background: var(--maple-surface-base);
  color: var(--maple-brand-primary);
  font-size: 0.85rem;
  cursor: pointer;

  &:hover {
    background: var(--maple-surface-muted);
  }
`

const ConferenceGroups = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 1rem;
  margin-bottom: 0.75rem;
`

const CountBadge = styled.span`
  color: var(--maple-text-muted);
  font-weight: 400;
`

const About = styled.details`
  font-size: 0.9rem;

  summary {
    cursor: pointer;
    font-weight: 700;
    color: var(--maple-text-strong);
  }

  ul {
    margin: 0.75rem 0 0;
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    color: var(--maple-text-muted);
  }
`
