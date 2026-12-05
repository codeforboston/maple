import { useTranslation } from "next-i18next"
import { useId, useState } from "react"
import {
  InstantSearch,
  useConfigure,
  useHits,
  useInstantSearch,
  useSearchBox,
  useSortBy
} from "react-instantsearch"
import styled from "styled-components"
import TypesenseInstantSearchAdapter from "typesense-instantsearch-adapter"
import { Form, Spinner } from "components/bootstrap"
import { formatBillId } from "components/formatting"
import type { TopicKey } from "components/homepage/TopicChips"
import { topicIndexValues } from "components/homepage/topicSubtopics"
import { billsRelevanceIndex } from "components/search/bills/useBillSort"
import { getServerConfig } from "components/search/common"
import { billsSearchParams } from "components/search/searchParams"
import { currentGeneralCourt } from "functions/src/shared"

/** A bill as the search returns it: the fields a choice shows. */
export type BillChoiceRecord = {
  number: string
  title: string
  /** The plain-language description written by AI, where a bill has one. */
  summary?: string
  currentCommittee?: string
  /** In milliseconds. */
  nextHearingAt?: number
  testimonyCount: number
  /** How many pieces of its testimony take each position. */
  endorseCount?: number
  opposeCount?: number
  neutralCount?: number
  primarySponsor?: string
  /** How many legislators have signed on besides the lead sponsor. */
  cosponsorCount?: number
}

/** How many bills to offer at once: a phone's screen or two, to read and
 * choose from, rather than a list to page through. */
const CHOICES = 5

/** As long a summary as a choice shows. */
const SUMMARY_LENGTH = 180

// The site's bill search, ranked as Browse Bills ranks it under "Relevance":
// by how well a bill matches what is typed, and with nothing typed, by how
// much testimony it has. That is the tour's "most talked about".
const searchClient = new TypesenseInstantSearchAdapter({
  server: getServerConfig(),
  additionalSearchParameters: billsSearchParams
}).searchClient

const ChoiceList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  row-gap: 0.75rem;
`

/** A bill to choose: the whole card is the button. */
const Choice = styled.button`
  display: grid;
  row-gap: 0.25rem;
  width: 100%;
  padding: 0.75rem;
  border: 1px solid var(--maple-surface-border);
  border-radius: var(--maple-radius-lg);
  background: var(--maple-surface-base);
  color: var(--maple-text-body);
  text-align: left;

  @media (hover: hover) {
    &:hover {
      background: var(--maple-color-blue-subtle-bg);
      border-color: var(--maple-color-blue-subtle-border);
    }
  }
  &:focus-visible {
    outline: 2px solid var(--maple-brand-primary);
    outline-offset: 2px;
  }
  .name {
    font-weight: 700;
    line-height: 1.35;
    color: var(--maple-text-strong);
  }
  .summary,
  .facts {
    font-size: 0.9375rem;
  }
  .facts {
    color: var(--maple-text-muted);
  }
  .voices {
    color: var(--maple-text-strong);
  }
  .choose {
    font-weight: 700;
    color: var(--maple-brand-primary);
  }
`

/** Browse Bills' own sort by the next hearing, soonest first. The tour pairs
 * it with a filter to hearings still to come, as that page does. */
const hearingsIndex = "bills/sort/nextHearingAt:asc"

/** The two orders the tour offers. */
const ORDERS = [
  { key: "talked", index: billsRelevanceIndex },
  { key: "hearings", index: hearingsIndex }
] as const
type Order = (typeof ORDERS)[number]["key"]

/** A summary cut to the length a choice shows. */
const abridged = (text: string) =>
  text.length > SUMMARY_LENGTH
    ? `${text.slice(0, SUMMARY_LENGTH).trimEnd()}…`
    : text

/** One bill from the search, as a button that chooses it. */
export function BillChoice({
  bill,
  onChoose
}: {
  bill: BillChoiceRecord
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation("getStarted")
  const { t: tCommon } = useTranslation("common")
  // A hearing still to come; one already held is the bill's history.
  const hearing =
    bill.nextHearingAt && bill.nextHearingAt >= Date.now()
      ? new Date(bill.nextHearingAt)
      : null
  return (
    <Choice type="button" onClick={() => onChoose(bill.number)}>
      <span className="name">
        {formatBillId(bill.number)}: {bill.title}
      </span>
      {bill.summary && (
        <span className="summary">{abridged(bill.summary)}</span>
      )}
      {/* Who is weighing in, where anyone has: the point of looking. */}
      {bill.testimonyCount > 0 && (
        <span className="facts voices">
          {t("bill.voicesShort", { count: bill.testimonyCount })}{" "}
          {t("bill.positions", {
            endorse: bill.endorseCount ?? 0,
            oppose: bill.opposeCount ?? 0,
            neutral: bill.neutralCount ?? 0
          })}
        </span>
      )}
      {/* The sponsor as Browse Bills words it. */}
      {bill.primarySponsor && (
        <span className="facts">
          {tCommon("sponsor")}: {bill.primarySponsor}
          {(bill.cosponsorCount ?? 0) > 0 &&
            ` ${tCommon("bill.and_others", { count: bill.cosponsorCount })}`}
        </span>
      )}
      {bill.currentCommittee && (
        <span className="facts">
          {tCommon("bill.committee")}: {bill.currentCommittee}
        </span>
      )}
      {hearing && (
        <span className="facts">
          {tCommon("bill.hearing_scheduled_for", { date: hearing })}
        </span>
      )}
      <span className="choose">{t("bill.choose")}</span>
    </Choice>
  )
}

function Search({
  topic,
  onChoose
}: {
  topic: TopicKey | null
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation("getStarted")
  const { t: tHome } = useTranslation("homepage")
  const fieldId = useId()
  // The search starts on the chosen topic's bills. A person whose bill is
  // filed under another topic can look through all of them.
  const [onTopic, setOnTopic] = useState(true)
  // Which bills come first: the ones with the most testimony, or the ones
  // with a hearing coming up, which is when a committee asks to hear from
  // the public.
  const [order, setOrder] = useState<Order>("talked")
  const { refine: sortBy } = useSortBy({
    items: ORDERS.map(({ key, index }) => ({ label: key, value: index }))
  })
  const [now] = useState(() => Date.now())
  // The adapter turns these into the search's own filter, escaping the
  // subtopics' names. (Cast as the site's other searches cast theirs: the
  // hook's type leaves out the number of results.)
  useConfigure({
    hitsPerPage: CHOICES,
    facetFilters: [
      `court:${currentGeneralCourt}`,
      ...(topic && onTopic
        ? [topicIndexValues(topic).map(value => `topics.lvl1:${value}`)]
        : [])
    ],
    // Hearings still to come only, when those are asked for first.
    numericFilters: order === "hearings" ? [`nextHearingAt>=${now}`] : []
  } as any)
  const choose = (to: Order) => {
    setOrder(to)
    sortBy(ORDERS.find(o => o.key === to)!.index)
  }
  const { query, refine } = useSearchBox()
  const { hits } = useHits<BillChoiceRecord>()
  const { status, error } = useInstantSearch({ catchError: true })
  const searching = status === "loading" || status === "stalled"

  return (
    <div>
      <Form.Group className="mb-2" controlId={`${fieldId}-search`}>
        <Form.Label className="h6">{t("bill.search.label")}</Form.Label>
        <Form.Text as="p" className="mt-0 mb-2">
          {t("bill.search.help")}
        </Form.Text>
        <Form.Control
          type="search"
          value={query}
          onChange={e => refine(e.target.value)}
        />
      </Form.Group>
      {topic && (
        <Form.Check
          className="mb-3"
          type="checkbox"
          id={`${fieldId}-topic`}
          label={t("bill.search.onTopic", { topic: tHome(`topics.${topic}`) })}
          checked={onTopic}
          onChange={e => setOnTopic(e.target.checked)}
        />
      )}
      <Form.Group as="fieldset" className="mb-3">
        <Form.Label as="legend" className="h6">
          {t("bill.search.order")}
        </Form.Label>
        {ORDERS.map(({ key }) => (
          <Form.Check
            key={key}
            inline
            type="radio"
            name={`${fieldId}-order`}
            id={`${fieldId}-order-${key}`}
            label={t(`bill.search.${key}`)}
            checked={order === key}
            onChange={() => choose(key)}
          />
        ))}
      </Form.Group>
      <div aria-live="polite">
        {error ? (
          <p className="mb-0" role="alert">
            {t("bill.search.failed")}
          </p>
        ) : hits.length > 0 ? (
          <>
            <ChoiceList>
              {hits.map(bill => (
                <li key={bill.number}>
                  <BillChoice bill={bill} onChoose={onChoose} />
                </li>
              ))}
            </ChoiceList>
            <p className="note">{t("bill.search.more", { count: CHOICES })}</p>
          </>
        ) : searching ? (
          <Spinner animation="border" size="sm" role="status">
            <span className="visually-hidden">{t("bill.search.loading")}</span>
          </Spinner>
        ) : (
          <p className="mb-0">
            {t(
              order === "hearings" && !query
                ? "bill.search.noHearings"
                : "bill.search.none"
            )}
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * The bills to choose from in the guided sign-up: the site's own bill search,
 * a few results at a time, each a button. It is its own file so the search
 * libraries load only when the tour reaches this step.
 */
export default function BillPicker(props: {
  /** The topic chosen earlier, to start the search on its bills. */
  topic: TopicKey | null
  /** Called with the bill's id, as MAPLE writes it ("H1234"). */
  onChoose: (id: string) => void
}) {
  return (
    <InstantSearch indexName={billsRelevanceIndex} searchClient={searchClient}>
      <Search {...props} />
    </InstantSearch>
  )
}
