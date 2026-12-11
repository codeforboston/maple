import { useTranslation } from "next-i18next"
import { ReactNode, useMemo, useState } from "react"
import { useAsync } from "react-async-hook"
import { Button, Spinner } from "components/bootstrap"
import type { TopicKey } from "components/homepage/TopicChips"
import { topicIndexValues } from "components/homepage/topicSubtopics"
import { currentGeneralCourt } from "functions/src/shared"
import { BillChoice, ChoiceList } from "./BillChoice"
import {
  listTownBills,
  rankSeatBills,
  Seats,
  townName,
  useYours,
  Yours
} from "./closeToHome"
import { BillRecord, billIdsOf, listBills, listIssueHearings } from "./hearings"
import { IssueKey, issueOf } from "./issues"

/** How many bills each list shows at first, and adds at a time: they sit
 * beside the bills the person chose to look at, so they start short. */
const FIRST = 3
const MORE = 5

/** Keeps the bills already shown while more load, rather than a spinner in
 * their place. */
const keepShowing = {
  setLoading: <T,>(state: T) => ({ ...state, loading: true })
}

/** A list of bills under its heading, a few at a time. */
function Group({
  heading,
  lead,
  bills,
  total,
  loading,
  failed,
  loadingLabel,
  yoursFor,
  onMore,
  onChoose
}: {
  heading: string
  lead: ReactNode
  bills: BillRecord[]
  /** How many there are in all, shown or not. */
  total: number
  loading: boolean
  failed: string | null
  loadingLabel: string
  yoursFor: (id: string) => Yours[]
  onMore: () => void
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation("getStarted")
  return (
    <section className="mb-4">
      <h3 className="subheading mt-0">{heading}</h3>
      {failed ? (
        <p role="alert">{failed}</p>
      ) : loading && bills.length === 0 ? (
        <Spinner animation="border" size="sm" role="status">
          <span className="visually-hidden">{loadingLabel}</span>
        </Spinner>
      ) : (
        <>
          {lead}
          {bills.length > 0 && (
            <ChoiceList>
              {bills.map(bill => (
                <li key={bill.number}>
                  <BillChoice
                    bill={bill}
                    yours={yoursFor(bill.number)}
                    onChoose={onChoose}
                  />
                </li>
              ))}
            </ChoiceList>
          )}
          {total > bills.length && (
            <p className="note">
              <Button
                variant="link"
                className="p-0"
                onClick={onMore}
                disabled={loading}
              >
                {t("group.more", { count: total - bills.length })}
              </Button>
            </p>
          )}
        </>
      )}
    </section>
  )
}

/**
 * The bills the person's own representative and senator filed or signed on
 * to: those heard on the issue chosen, if there is one, or else those on the
 * topic chosen, if there is one; those a legislator of theirs filed first,
 * then the most co-sponsored. Shown on the guided sign-up's bill step once
 * the tour knows where the person lives.
 *
 * An issue is the bills its committees heard, as the tour's list of its
 * hearings has them. A topic is broader: MAPLE files a bill under several,
 * so a topic such as "Housing, Transit & Community" takes in hundreds of a
 * legislator's bills, many of them about something else.
 */
export function LegislatorBills({
  seats,
  issue = null,
  topic,
  onChoose
}: {
  seats: Seats
  issue?: IssueKey | null
  topic: TopicKey | null
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation("getStarted")
  const { t: tHome } = useTranslation("homepage")
  const [shown, setShown] = useState(FIRST)
  const {
    seatBills,
    yoursFor,
    loading: listsLoading,
    failed: listsFailed
  } = useYours(currentGeneralCourt, seats)
  const topics = useMemo(() => (topic ? topicIndexValues(topic) : []), [topic])
  const ranked = useAsync(async () => {
    if (!seatBills) return null
    if (!issue) return rankSeatBills(currentGeneralCourt, seatBills, topics)
    const { own, also } = await listIssueHearings(
      issueOf(issue),
      currentGeneralCourt
    )
    const heard = new Set(billIdsOf([...own, ...also]))
    return rankSeatBills(currentGeneralCourt, seatBills, [], heard)
  }, [seatBills, topics, issue])
  const ids = useMemo(
    () => ranked.result?.slice(0, shown) ?? [],
    [ranked.result, shown]
  )
  const page = useAsync(
    async () => {
      if (ids.length === 0) return []
      const { bills } = await listBills(currentGeneralCourt, ids)
      // In the ranked order: the search answers in its own.
      const at = new Map(ids.map((id, i) => [id, i]))
      return bills.sort(
        (a, b) => (at.get(a.number) ?? 0) - (at.get(b.number) ?? 0)
      )
    },
    [ids],
    keepShowing
  )

  const total = ranked.result?.length ?? 0
  const issueName = issue ? t(`issues.${issue}`) : null
  const topicName = topic ? tHome(`topics.${topic}`) : null
  const failed =
    listsFailed || ranked.error || page.error ? t("close.yours.failed") : null
  return (
    <Group
      heading={t("close.yours.heading")}
      lead={
        <p>
          {total === 0
            ? issueName
              ? t("close.yours.noneIssue", { issue: issueName })
              : topicName
              ? t("close.yours.noneTopic", { topic: topicName })
              : t("close.yours.none")
            : issueName
            ? t("close.yours.leadIssue", { count: total, issue: issueName })
            : topicName
            ? t("close.yours.leadTopic", { count: total, topic: topicName })
            : t("close.yours.lead", { count: total })}
        </p>
      }
      bills={page.result ?? []}
      total={total}
      loading={listsLoading || ranked.loading || page.loading}
      failed={failed}
      loadingLabel={t("close.yours.loading")}
      yoursFor={yoursFor}
      onMore={() => setShown(shown + MORE)}
      onChoose={onChoose}
    />
  )
}

/**
 * The bills about the person's city or town alone: many of them home rule
 * petitions, a town's own request for a law that applies only to it. Shown
 * on the guided sign-up's bill step once the tour knows where the person
 * lives.
 */
export function TownBills({
  municipality,
  seats,
  onChoose
}: {
  /** The city or town, as MassGIS writes it ("NEWTON"). */
  municipality: string
  seats?: Seats | null
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation("getStarted")
  const [shown, setShown] = useState(FIRST)
  const { yoursFor } = useYours(currentGeneralCourt, seats)
  const bills = useAsync(
    () => listTownBills(currentGeneralCourt, municipality),
    [municipality]
  )
  const town = townName(municipality)
  const all = bills.result ?? []
  return (
    <Group
      heading={t("close.town.heading", { town })}
      lead={
        all.length === 0 ? (
          <p>{t("close.town.none", { town })}</p>
        ) : (
          <p>
            {t("close.town.lead", { count: all.length, town })}{" "}
            {t("close.town.homeRule")}
          </p>
        )
      }
      bills={all.slice(0, shown)}
      total={all.length}
      loading={bills.loading}
      failed={bills.error ? t("close.town.failed", { town }) : null}
      loadingLabel={t("close.town.loading", { town })}
      yoursFor={yoursFor}
      onMore={() => setShown(shown + MORE)}
      onChoose={onChoose}
    />
  )
}
