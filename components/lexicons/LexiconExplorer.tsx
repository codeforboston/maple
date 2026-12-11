import { useTranslation } from "next-i18next"
import { useRouter } from "next/router"
import React, { useMemo } from "react"
import { Container, Form, Nav } from "components/bootstrap"
import { DATA_PALETTE } from "components/lobbying/chartTheme"
import { Anatomy } from "./Anatomy"
import { Lexicon, Lexicons, rkey } from "./fields"
import { Reference } from "./Reference"
import { ColoredThread, River } from "./River"
import {
  anatomy,
  deadlines,
  domain,
  lanes as procedureLanes,
  read,
  Sample,
  SampleIndex,
  thread,
  ThreadPoint,
  Wire
} from "./records"
import { Wired, WiringPanel, WiringProvider } from "./Wiring"

export type LexiconExplorerProps = {
  samples: Sample[]
  lexicons: Lexicon[]
}

const pick = <T extends { uri: string }>(items: T[], key: unknown) =>
  items.find(i => rkey(i.uri) === key) ?? items[0]

export const LexiconExplorer = ({
  samples,
  lexicons: docs
}: LexiconExplorerProps) => {
  const { t } = useTranslation("lexicons")
  const router = useRouter()
  const lexicons = useMemo(() => new Lexicons(docs), [docs])
  const index = useMemo(
    () => new SampleIndex(samples, lexicons),
    [samples, lexicons]
  )
  const wiring = router.query.wiring === "on"
  const view = router.query.view === "reference" ? "reference" : "drawing"

  const jurisdictions = index.jurisdictions()
  const jurisdiction = pick(jurisdictions, router.query.jurisdiction)
  const periods = jurisdiction ? index.periods(jurisdiction.uri) : []
  const period = pick(periods, router.query.period)
  const via: Wire[] = []
  const procedure = period ? index.procedureOf(period.uri, via) : undefined
  const periodSample = period ? index.sample(period.uri) : undefined
  const procedureWires: Wire[] = []
  const procedureName = read(procedureWires, "label", procedure, "name")

  const lanes = procedure
    ? procedureLanes(procedure, lexicons.placeKinds(), via)
    : []
  const laneName = new Map(lanes.map(l => [l.id, l.name]))
  const threads: ColoredThread[] = (period ? index.measures(period.uri) : [])
    .map(m => thread(index, m))
    .sort((a, b) =>
      (a.points[0]?.date ?? "") < (b.points[0]?.date ?? "") ? -1 : 1
    )
    .map((th, i) => ({ ...th, color: DATA_PALETTE[i % DATA_PALETTE.length] }))
  const due =
    periodSample && procedure ? deadlines(periodSample, procedure) : []
  const span = domain([
    periodSample?.record.start,
    periodSample?.record.end,
    ...due.map(d => d.date),
    ...threads.flatMap(th => th.points.map(p => p.date))
  ])
  const selected = threads.find(th => rkey(th.uri) === router.query.measure)
  const here = {
    jurisdiction: jurisdiction && rkey(jurisdiction.uri),
    period: period && rkey(period.uri),
    wiring: wiring ? "on" : undefined
  }
  /** The drawing as it is now, so a trip to the reference comes back to it. */
  const drawn = { ...here, measure: router.query.measure as string | undefined }

  /** Goes to the query, keeping the wiring switch unless the query sets it. */
  const navigate = (query: Record<string, string | undefined>) =>
    void router.replace(
      {
        pathname: router.pathname,
        query: Object.fromEntries(
          Object.entries({ wiring: here.wiring, ...query }).filter(
            ([, v]) => v !== undefined
          )
        ) as Record<string, string>
      },
      undefined,
      { shallow: true, scroll: false }
    )

  const describe = (p: ThreadPoint) => {
    const place = laneName.get(p.lane) ?? p.lane
    return [
      `${p.date} · ${place}${p.reading ? ` (${p.reading})` : ""}`,
      [p.body, p.holder].filter(Boolean).join(" → "),
      p.text
    ]
      .filter(Boolean)
      .join("\n")
  }

  const drawing = (
    <>
      {period && procedure ? (
        <section aria-labelledby="lexicons-river">
          <h2 id="lexicons-river" className="h4 mb-0">
            <Wired wires={period.wires}>
              {t("river.heading", { period: period.name })}
            </Wired>
          </h2>
          <p className="small text-secondary mb-1">
            <Wired wires={procedureWires}>
              {t("river.procedure", { name: procedureName })}
            </Wired>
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
          describe={describe}
          onClose={() => navigate(here)}
        />
      ) : threads.length ? (
        <p className="mt-4 text-secondary">{t("anatomy.prompt")}</p>
      ) : null}
    </>
  )

  const drawingTab = (
    <>
      <p className="text-secondary" style={{ maxWidth: "48em" }}>
        {t("intro")}
      </p>

      <div className="d-flex flex-wrap gap-3 align-items-end mb-3">
        <Wired as="div" wires={jurisdiction?.wires ?? []}>
          <Form.Group controlId="lexicons-jurisdiction">
            <Form.Label className="small mb-1">{t("jurisdiction")}</Form.Label>
            <Form.Select
              value={jurisdiction ? rkey(jurisdiction.uri) : ""}
              onChange={e => navigate({ jurisdiction: e.target.value })}
            >
              {jurisdictions.map(j => (
                <option key={j.uri} value={rkey(j.uri)}>
                  {j.name}
                </option>
              ))}
            </Form.Select>
          </Form.Group>
        </Wired>
        {periods.length > 1 && period ? (
          <Wired as="div" wires={period.wires}>
            <Form.Group controlId="lexicons-period">
              <Form.Label className="small mb-1">{t("period")}</Form.Label>
              <Form.Select
                value={rkey(period.uri)}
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
          </Wired>
        ) : null}
        <Form.Check
          type="switch"
          id="lexicons-wiring"
          className="mb-2"
          label={t("wiring.toggle")}
          checked={wiring}
          onChange={e =>
            navigate({ ...drawn, wiring: e.target.checked ? "on" : undefined })
          }
        />
      </div>

      <div className="row">
        <div className={wiring ? "col-lg-8" : "col-12"}>{drawing}</div>
        {wiring ? (
          <div className="col-lg-4">
            <WiringPanel />
          </div>
        ) : null}
      </div>
    </>
  )

  const page = (
    <Container className="py-4">
      <h1>{t("title")}</h1>
      <Nav
        variant="tabs"
        className="mb-3"
        activeKey={view}
        onSelect={key =>
          navigate({
            ...drawn,
            view: key === "reference" ? "reference" : undefined
          })
        }
      >
        <Nav.Item>
          <Nav.Link eventKey="drawing">{t("tabs.drawing")}</Nav.Link>
        </Nav.Item>
        <Nav.Item>
          <Nav.Link eventKey="reference">{t("tabs.reference")}</Nav.Link>
        </Nav.Item>
      </Nav>
      {view === "reference" ? <Reference lexicons={lexicons} /> : drawingTab}
    </Container>
  )

  return (
    <WiringProvider on={wiring} lexicons={lexicons}>
      {page}
    </WiringProvider>
  )
}
