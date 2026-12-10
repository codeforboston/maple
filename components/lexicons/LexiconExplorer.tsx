import { useTranslation } from "next-i18next"
import { useRouter } from "next/router"
import React, { useMemo } from "react"
import { Container, Form } from "components/bootstrap"
import { DATA_PALETTE } from "components/lobbying/chartTheme"
import { Anatomy } from "./Anatomy"
import { ColoredThread, River } from "./River"
import {
  anatomy,
  deadlines,
  domain,
  lanes as procedureLanes,
  Sample,
  SampleIndex,
  thread,
  ThreadPoint
} from "./records"

export type LexiconExplorerProps = {
  samples: Sample[]
  placeKinds: string[]
}

const rkey = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1)

const pick = <T extends { uri: string }>(items: T[], key: unknown) =>
  items.find(i => rkey(i.uri) === key) ?? items[0]

export const LexiconExplorer = ({
  samples,
  placeKinds
}: LexiconExplorerProps) => {
  const { t } = useTranslation("lexicons")
  const router = useRouter()
  const index = useMemo(() => new SampleIndex(samples), [samples])

  const jurisdictions = index.jurisdictions()
  const jurisdiction = pick(jurisdictions, router.query.jurisdiction)
  const periods = jurisdiction ? index.periods(jurisdiction.uri) : []
  const period = pick(periods, router.query.period)
  const procedure = period ? index.procedureOf(period.uri) : undefined
  const periodRecord = period ? index.get(period.uri) : undefined

  const lanes = procedure ? procedureLanes(procedure, placeKinds) : []
  const laneName = new Map(lanes.map(l => [l.id, l.name]))
  const threads: ColoredThread[] = (period ? index.measures(period.uri) : [])
    .map(({ uri, record }) => thread(uri, record))
    .sort((a, b) =>
      (a.points[0]?.date ?? "") < (b.points[0]?.date ?? "") ? -1 : 1
    )
    .map((th, i) => ({ ...th, color: DATA_PALETTE[i % DATA_PALETTE.length] }))
  const due = periodRecord ? deadlines(periodRecord, procedure) : []
  const span = domain([
    periodRecord?.start,
    periodRecord?.end,
    ...due.map(d => d.date),
    ...threads.flatMap(th => th.points.map(p => p.date))
  ])
  const selected = threads.find(th => rkey(th.uri) === router.query.measure)
  const here = {
    jurisdiction: jurisdiction && rkey(jurisdiction.uri),
    period: period && rkey(period.uri)
  }

  const navigate = (query: Record<string, string | undefined>) =>
    void router.replace(
      {
        pathname: router.pathname,
        query: Object.fromEntries(
          Object.entries(query).filter(([, v]) => v !== undefined)
        ) as Record<string, string>
      },
      undefined,
      { shallow: true, scroll: false }
    )

  const describe = (th: ColoredThread) => (p: ThreadPoint) => {
    const event = th.measure.events[p.event]
    const place = laneName.get(p.lane) ?? p.lane
    return [
      `${p.date} · ${place}${p.reading ? ` (${p.reading})` : ""}`,
      [index.name(event.body), p.holder && index.name(p.holder)]
        .filter(Boolean)
        .join(" → "),
      event.text
    ]
      .filter(Boolean)
      .join("\n")
  }

  return (
    <Container className="py-4">
      <h1>{t("title")}</h1>
      <p className="text-secondary" style={{ maxWidth: "48em" }}>
        {t("intro")}
      </p>

      <div className="d-flex flex-wrap gap-3 align-items-end mb-3">
        <Form.Group controlId="lexicons-jurisdiction">
          <Form.Label className="small mb-1">{t("jurisdiction")}</Form.Label>
          <Form.Select
            value={jurisdiction ? rkey(jurisdiction.uri) : ""}
            onChange={e => navigate({ jurisdiction: e.target.value })}
          >
            {jurisdictions.map(j => (
              <option key={j.uri} value={rkey(j.uri)}>
                {j.record.name}
              </option>
            ))}
          </Form.Select>
        </Form.Group>
        {periods.length > 1 ? (
          <Form.Group controlId="lexicons-period">
            <Form.Label className="small mb-1">{t("period")}</Form.Label>
            <Form.Select
              value={period ? rkey(period.uri) : ""}
              onChange={e =>
                navigate({
                  jurisdiction: here.jurisdiction,
                  period: e.target.value
                })
              }
            >
              {periods.map(p => (
                <option key={p.uri} value={rkey(p.uri)}>
                  {p.name}
                </option>
              ))}
            </Form.Select>
          </Form.Group>
        ) : null}
      </div>

      {period && procedure ? (
        <section aria-labelledby="lexicons-river">
          <h2 id="lexicons-river" className="h4 mb-0">
            {t("river.heading", { period: period.name })}
          </h2>
          <p className="small text-secondary mb-1">
            {t("river.procedure", { name: procedure.name })}
          </p>
          {threads.length ? (
            <River
              lanes={lanes}
              threads={threads}
              deadlines={due}
              domain={span}
              selected={selected?.uri}
              describe={describe}
              onSelect={uri =>
                navigate({
                  ...here,
                  measure: uri === selected?.uri ? undefined : rkey(uri)
                })
              }
              ariaLabel={t("river.heading", { period: period.name })}
            />
          ) : (
            <p>{t("river.noMeasures")}</p>
          )}
        </section>
      ) : null}

      {selected ? (
        <Anatomy
          lanes={lanes}
          thread={selected}
          anatomy={anatomy(index, selected)}
          describe={describe(selected)}
          onClose={() => navigate(here)}
        />
      ) : threads.length ? (
        <p className="mt-4 text-secondary">{t("anatomy.prompt")}</p>
      ) : null}
    </Container>
  )
}
