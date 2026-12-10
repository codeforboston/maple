import { useTranslation } from "next-i18next"
import Link from "next/link"
import { useRouter } from "next/router"
import { useEffect, useState } from "react"
import { Alert, Button, Container, Spinner, Table } from "react-bootstrap"
import styled from "styled-components"
import { chatFetch } from "components/chat/chatFetch"
import { formatBillId } from "components/formatting"
import { BetaTag } from "components/shared/CommonComponents"
import type { BillBrief as Brief, BriefAction } from "./types"

const Section = styled.section`
  background: var(--maple-surface-base, #fff);
  border: 1px solid var(--maple-surface-border, #dee2e6);
  border-radius: var(--maple-radius-lg, 12px);
  padding: 1.25rem;
  margin-bottom: 1rem;

  h2 {
    font-size: 1.15rem;
    font-weight: 700;
    margin: 0 0 0.75rem;
    color: var(--maple-text-strong, #212529);
  }

  ul {
    padding-left: 1.2rem;
    margin-bottom: 0;
  }

  li + li {
    margin-top: 0.35rem;
  }

  blockquote {
    margin: 0.35rem 0 0;
    padding-left: 0.75rem;
    border-left: 3px solid var(--maple-surface-border, #dee2e6);
    color: var(--maple-text-body, #495057);
  }
`

const Muted = styled.p`
  color: var(--maple-text-body, #6c757d);
  font-size: 0.9rem;
  margin: 0.5rem 0 0;
`

const AiTag = styled.span`
  display: inline-block;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  border: 1px solid currentColor;
  border-radius: 999px;
  padding: 0.05rem 0.45rem;
  margin-left: 0.5rem;
  vertical-align: middle;
  color: var(--maple-text-body, #6c757d);
`

const TableWrap = styled.div`
  overflow-x: auto;
`

const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "America/New_York"
      })
    : null

function ActionLine({ a }: { a: BriefAction }) {
  return (
    <>
      {a.date ? `${day(a.date)} · ` : ""}
      {a.branch ? `${a.branch}: ` : ""}
      {a.action}
    </>
  )
}

/** The brief itself: records first, AI-written sections marked as such. */
export function BillBriefView({ brief }: { brief: Brief }) {
  const { t } = useTranslation("brief")
  const { facts, testimony, lobbying } = brief
  const position = (p: string) => t(`position.${p}`)

  return (
    <>
      <Section aria-labelledby="brief-facts">
        <h2 id="brief-facts">{t("facts.heading")}</h2>
        <ul>
          <li>
            {t("facts.sponsor")}: {facts.primarySponsor ?? t("none")}
          </li>
          <li>
            {t("facts.cosponsors", { count: facts.cosponsors.length })}
            {facts.cosponsors.length > 0 && (
              <details>
                <summary>{t("facts.showCosponsors")}</summary>
                {facts.cosponsors.join(", ")}
              </details>
            )}
          </li>
          <li>
            {t("facts.committee")}: {facts.committee ?? t("none")}
          </li>
          {facts.latestAction && (
            <li>
              {t("facts.latestAction")}: <ActionLine a={facts.latestAction} />
            </li>
          )}
        </ul>
        {facts.recentActions.length > 1 && (
          <details className="mt-2">
            <summary>{t("facts.recentActions")}</summary>
            <ul>
              {facts.recentActions.map((a, i) => (
                <li key={i}>
                  <ActionLine a={a} />
                </li>
              ))}
            </ul>
          </details>
        )}
        <Muted>
          <a href={facts.url} target="_blank" rel="noreferrer">
            {t("facts.officialPage")}
          </a>
          {" · "}
          <Link href={facts.mapleUrl}>{t("facts.maplePage")}</Link>
        </Muted>
      </Section>

      <Section aria-labelledby="brief-does">
        <h2 id="brief-does">
          {t("does.heading")}
          <AiTag>{t("aiWritten")}</AiTag>
        </h2>
        {brief.whatItDoes.length ? (
          <ul>
            {brief.whatItDoes.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        ) : (
          <p className="mb-0">{t("does.unavailable")}</p>
        )}
        <Muted>{t("does.caution")}</Muted>
      </Section>

      <Section aria-labelledby="brief-laws">
        <h2 id="brief-laws">{t("laws.heading")}</h2>
        {brief.laws.length ? (
          <ul>
            {brief.laws.map(l => (
              <li key={`${l.chapter}/${l.section}`}>
                <a href={l.url} target="_blank" rel="noreferrer">
                  {t("laws.citation", {
                    chapter: l.chapter,
                    section: l.section
                  })}
                </a>
                {l.name && `: ${l.name}`}
                {l.isRepealed && ` (${t("laws.repealed")})`}
                {l.status === "not_found" && ` (${t("laws.notFound")})`}
                {l.status === "unavailable" && ` (${t("laws.unavailable")})`}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-0">{t("laws.none")}</p>
        )}
        <Muted>{t("laws.caution")}</Muted>
      </Section>

      <Section aria-labelledby="brief-hearings">
        <h2 id="brief-hearings">{t("hearings.heading")}</h2>
        {brief.hearings.length ? (
          <ul>
            {brief.hearings.map(h => (
              <li key={h.id}>
                {day(h.startsAt)}
                {h.title && ` · ${h.title}`}
                {h.agendaTopic && ` · ${h.agendaTopic}`}
                <br />
                <Link href={h.mapleUrl}>{t("hearings.maplePage")}</Link>
                {h.videoUrl && (
                  <>
                    {" · "}
                    <a href={h.videoUrl} target="_blank" rel="noreferrer">
                      {t("hearings.video")}
                    </a>
                  </>
                )}
                {h.hasTranscript && ` · ${t("hearings.transcript")}`}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-0">{t("hearings.none")}</p>
        )}
      </Section>

      <Section aria-labelledby="brief-testimony">
        <h2 id="brief-testimony">{t("testimony.heading")}</h2>
        {testimony.total === 0 ? (
          <p className="mb-0">{t("testimony.none")}</p>
        ) : (
          <>
            <p>
              {t("testimony.counts", {
                total: testimony.total,
                support: testimony.counts.support,
                oppose: testimony.counts.oppose,
                neutral: testimony.counts.neutral
              })}
            </p>
            <p>
              {t("testimony.byKind", {
                organization: testimony.byKind.organization,
                legislator: testimony.byKind.legislator,
                individual:
                  testimony.byKind.individual + testimony.byKind.private
              })}
            </p>
            {testimony.formLetterGroups.length > 0 && (
              <>
                <h3 className="h6">{t("testimony.formLetters")}</h3>
                <ul>
                  {testimony.formLetterGroups.map((g, i) => (
                    <li key={i}>
                      {t("testimony.formLetter", {
                        size: g.size,
                        position: position(g.position)
                      })}
                      <blockquote>{g.preview}…</blockquote>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3 className="h6 mt-3">
              {t("testimony.themes")}
              <AiTag>{t("aiWritten")}</AiTag>
            </h3>
            {testimony.themes.length ? (
              <ul>
                {testimony.themes.map((th, i) => (
                  <li key={i}>
                    <strong>{position(th.position)}</strong>
                    {" · "}
                    {t("testimony.submissions", { count: th.submissions })}
                    {": "}
                    {th.theme}
                    {th.quote && (
                      <blockquote>
                        “{th.quote.text}”
                        {th.quote.author && ` (${th.quote.author})`}
                      </blockquote>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-0">{t("testimony.noThemes")}</p>
            )}
          </>
        )}
        <Muted>{t("testimony.caution")}</Muted>
      </Section>

      <Section aria-labelledby="brief-lobbying">
        <h2 id="brief-lobbying">{t("lobbying.heading")}</h2>
        {lobbying.total === 0 ? (
          <p className="mb-0">{t("lobbying.none")}</p>
        ) : (
          <>
            <p>
              {t("lobbying.counts", {
                total: lobbying.total,
                clients: lobbying.clients,
                support: lobbying.byPosition.support,
                oppose: lobbying.byPosition.oppose,
                neutral: lobbying.byPosition.neutral,
                none: lobbying.byPosition.none
              })}
            </p>
            <TableWrap>
              <Table size="sm" className="mb-0">
                <thead>
                  <tr>
                    <th>{t("lobbying.client")}</th>
                    <th>{t("lobbying.firm")}</th>
                    <th>{t("lobbying.position")}</th>
                    <th>{t("lobbying.period")}</th>
                  </tr>
                </thead>
                <tbody>
                  {lobbying.filings.map((f, i) => (
                    <tr key={i}>
                      <td>{f.clientName}</td>
                      <td>{f.entityName}</td>
                      <td>{f.position || t("lobbying.noPosition")}</td>
                      <td>
                        {f.disclosureUrl ? (
                          <a
                            href={f.disclosureUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {[f.periodStart, f.periodEnd]
                              .filter(Boolean)
                              .join(" – ")}
                          </a>
                        ) : (
                          [f.periodStart, f.periodEnd]
                            .filter(Boolean)
                            .join(" – ")
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          </>
        )}
        <Muted>{t("lobbying.caution")}</Muted>
      </Section>

      <Section aria-labelledby="brief-related">
        <h2 id="brief-related">{t("related.heading")}</h2>
        {brief.related.length ? (
          <ul>
            {brief.related.map(r => (
              <li key={r.id}>
                <Link href={r.mapleUrl}>{formatBillId(r.id)}</Link>
                {r.title && `: ${r.title}`}
                {r.primarySponsor && ` · ${r.primarySponsor}`}
                {r.textSimilarity !== null &&
                  ` · ${t(
                    r.textSimilarity >= 0.9
                      ? "related.nearlyIdentical"
                      : r.textSimilarity >= 0.5
                      ? "related.similarText"
                      : "related.differentText"
                  )}`}
                {r.latestAction && (
                  <Muted as="span" className="d-block">
                    {r.latestAction}
                  </Muted>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-0">{t("related.none")}</p>
        )}
        <Muted>{t("related.caution")}</Muted>
      </Section>

      <Section aria-labelledby="brief-about">
        <h2 id="brief-about">{t("about.heading")}</h2>
        <ul>
          {brief.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
        <Muted>
          {t("about.generated", {
            date: day(brief.generatedAt),
            model: brief.model
          })}{" "}
          {t("about.sameForEveryone")}
        </Muted>
        {(brief.checks.removedSentences.length > 0 ||
          brief.checks.droppedThemes > 0 ||
          brief.checks.droppedQuotes > 0) && (
          <details className="mt-2">
            <summary>
              {t("about.checks", {
                sentences: brief.checks.removedSentences.length,
                themes: brief.checks.droppedThemes,
                quotes: brief.checks.droppedQuotes
              })}
            </summary>
            <ul>
              {brief.checks.removedSentences.map((r, i) => (
                <li key={i}>
                  {r.sentence} ({r.problems.join(", ")})
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>
    </>
  )
}

type State =
  | { status: "loading" }
  | { status: "ready"; brief: Brief }
  | { status: "error"; code: "notFound" | "budget" | "failed" }

/** /brief/[court]/[billId]: loads the brief for the signed-in user. */
export function BillBriefPage() {
  const { t } = useTranslation("brief")
  const router = useRouter()
  const court = Number(router.query.court)
  const billId = String(router.query.billId ?? "")
  const [state, setState] = useState<State>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!router.isReady) return
    let live = true
    setState({ status: "loading" })
    chatFetch("/api/briefs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ court, billId })
    })
      .then(async res => {
        if (!live) return
        if (res.ok)
          return setState({ status: "ready", brief: await res.json() })
        setState({
          status: "error",
          code:
            res.status === 404
              ? "notFound"
              : res.status === 429
              ? "budget"
              : "failed"
        })
      })
      .catch(() => live && setState({ status: "error", code: "failed" }))
    return () => {
      live = false
    }
  }, [router.isReady, court, billId, attempt])

  return (
    <Container className="my-4" style={{ maxWidth: 860 }}>
      <Link href={`/bills/${court}/${billId}`}>{t("back")}</Link>
      <h1 className="h3 mt-2 mb-1">
        {t("heading", { bill: formatBillId(billId) })}
        <BetaTag>{t("beta")}</BetaTag>
      </h1>
      {state.status === "ready" && state.brief.title && (
        <p className="lead mb-2">{state.brief.title}</p>
      )}
      <Alert variant="light" className="border">
        {t("intro")}
      </Alert>

      {state.status === "loading" && (
        <div className="d-flex align-items-center gap-2 my-4" role="status">
          <Spinner animation="border" size="sm" />
          <span>{t("loading")}</span>
        </div>
      )}
      {state.status === "error" && (
        <Alert variant={state.code === "failed" ? "danger" : "warning"}>
          {t(`error.${state.code}`)}
          {state.code === "failed" && (
            <div className="mt-2">
              <Button size="sm" onClick={() => setAttempt(a => a + 1)}>
                {t("retry")}
              </Button>
            </div>
          )}
        </Alert>
      )}
      {state.status === "ready" && <BillBriefView brief={state.brief} />}
    </Container>
  )
}
