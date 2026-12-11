import { useTranslation } from "next-i18next"
import { useEffect, useId, useMemo, useState } from "react"
import {
  InstantSearch,
  useConfigure,
  useHits,
  useInstantSearch,
  useSearchBox,
  useSortBy
} from "react-instantsearch"
import TypesenseInstantSearchAdapter from "typesense-instantsearch-adapter"
import { Form, Spinner } from "components/bootstrap"
import type { TopicKey } from "components/homepage/TopicChips"
import { topicIndexValues } from "components/homepage/topicSubtopics"
import { billsRelevanceIndex } from "components/search/bills/useBillSort"
import { getServerConfig } from "components/search/common"
import {
  billsRelevanceSort,
  billsSearchParams
} from "components/search/searchParams"
import { currentGeneralCourt } from "functions/src/shared"
import { BillChoice, ChoiceList } from "./BillChoice"
import { Seats, useYours } from "./closeToHome"
import { BillRecord, countUpcomingHearings } from "./hearings"

export { BillChoice }

/** A bill as the search returns it: the fields a choice shows. */
export type BillChoiceRecord = BillRecord

/** How many bills to offer at once: a phone's screen or two, to read and
 * choose from, rather than a list to page through. */
const CHOICES = 5

// The site's bill search, with the weights Browse Bills gives a bill's number,
// title and text. The order comes from the index named below.
const searchClient = new TypesenseInstantSearchAdapter({
  server: getServerConfig(),
  additionalSearchParameters: billsSearchParams
}).searchClient

/** Browse Bills' sort by the next hearing, soonest first. The tour pairs
 * it with a filter to hearings still to come, as that page does. */
const hearingsIndex = "bills/sort/nextHearingAt:asc"

/**
 * Browse Bills' "Relevance" with the number of co-sponsors, not of testimony,
 * settling ties. With nothing typed every bill ties, so the most co-sponsored
 * come first; with words typed, the best matches still lead.
 */
export const cosponsoredIndex = `bills/sort/${billsRelevanceSort.replace(
  "testimonyCount:desc",
  "cosponsorCount:desc"
)}`

/**
 * The orders the tour offers. Co-sponsors come first because every bill has
 * that count from the day it is filed; testimony on MAPLE is still sparse,
 * and hearings come in seasons, so that order is offered only while a bill
 * has one coming.
 */
const ORDERS = [
  { key: "cosponsored", index: cosponsoredIndex },
  { key: "talked", index: billsRelevanceIndex },
  { key: "hearings", index: hearingsIndex }
] as const
type Order = (typeof ORDERS)[number]["key"]

function Search({
  topic,
  seats,
  onChoose
}: {
  topic: TopicKey | null
  seats?: Seats | null
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation("getStarted")
  const { t: tHome } = useTranslation("homepage")
  const fieldId = useId()
  const { yoursFor } = useYours(currentGeneralCourt, seats)
  // The search starts on the chosen topic's bills. A person whose bill is
  // filed under another topic can look through all of them.
  const [onTopic, setOnTopic] = useState(true)
  // Which bills come first. See ORDERS.
  const [order, setOrder] = useState<Order>("cosponsored")
  const { refine: sortBy } = useSortBy({
    items: ORDERS.map(({ key, index }) => ({ label: key, value: index }))
  })
  const [now] = useState(() => Date.now())
  // Whether any bill here has a hearing still to come, which decides whether
  // that order is offered. Late in a session few do, and those are bills
  // filed late; asked for and found empty, the order reads as a dead end.
  const topics = useMemo(
    () => (topic && onTopic ? topicIndexValues(topic) : []),
    [topic, onTopic]
  )
  const [hasHearings, setHasHearings] = useState(false)
  useEffect(() => {
    let wanted = true
    countUpcomingHearings(currentGeneralCourt, topics).then(
      count => wanted && setHasHearings(count > 0),
      () => wanted && setHasHearings(false)
    )
    return () => {
      wanted = false
    }
  }, [topics])
  const choose = (to: Order) => {
    setOrder(to)
    sortBy(ORDERS.find(o => o.key === to)!.index)
  }
  // Left on hearings when the bills in view no longer have any, the search
  // goes back to its first order.
  useEffect(() => {
    if (order === "hearings" && !hasHearings) choose("cosponsored")
    // Only when the answer changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasHearings])
  const orders = ORDERS.filter(({ key }) => key !== "hearings" || hasHearings)
  // The adapter turns these into the search's own filter, escaping the
  // subtopics' names. (Cast as the site's other searches cast theirs: the
  // hook's type leaves out the number of results.)
  useConfigure({
    hitsPerPage: CHOICES,
    facetFilters: [
      `court:${currentGeneralCourt}`,
      ...(topics.length > 0
        ? [topics.map(value => `topics.lvl1:${value}`)]
        : [])
    ],
    // Hearings still to come only, when those are asked for first.
    numericFilters: order === "hearings" ? [`nextHearingAt>=${now}`] : []
  } as any)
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
        {orders.map(({ key }) => (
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
                  <BillChoice
                    bill={bill}
                    yours={yoursFor(bill.number)}
                    onChoose={onChoose}
                  />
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
  /** The person's own legislators, where the tour knows them, to say which
   * bills they filed or signed on to. */
  seats?: Seats | null
  /** Called with the bill's id, as MAPLE writes it ("H1234"). */
  onChoose: (id: string) => void
}) {
  return (
    <InstantSearch indexName={cosponsoredIndex} searchClient={searchClient}>
      <Search {...props} />
    </InstantSearch>
  )
}
