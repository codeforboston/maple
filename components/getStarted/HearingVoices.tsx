import { useTranslation } from "next-i18next"
import { useMemo } from "react"
import { useAsync } from "react-async-hook"
import { Spinner } from "components/bootstrap"
import { formatBillId } from "components/formatting"
import { Internal } from "components/links"
import { Quotes } from "./BillVoices"
import {
  clockTime,
  findMentions,
  getHearing,
  hasTranscript,
  hearingHref,
  loadTranscripts,
  Mention,
  spreadOut
} from "./hearings"

/** How many moments of a hearing to quote. */
const QUOTES = 3

/** A new tab, so the tour and what is typed in it stay where they are. */
const newTab = { target: "_blank", rel: "noreferrer" }

/** Moments of a hearing, each quoted with a link to it in the video. */
export function MomentList({
  hearingId,
  moments
}: {
  hearingId: number
  moments: Mention[]
}) {
  const { t } = useTranslation("getStarted")
  return (
    <Quotes>
      {moments.map(moment => (
        <li key={`${moment.video}-${moment.start}`}>
          <blockquote>{moment.excerpt}</blockquote>
          <span className="by">
            <Internal href={hearingHref(hearingId, moment)} {...newTab}>
              {t("hearing.watchFrom", { time: clockTime(moment.start) })}
            </Internal>
          </span>
        </li>
      ))}
    </Quotes>
  )
}

/**
 * What was said about the chosen bill at its committee hearing: when it was
 * heard, by whom and with how many other bills, and a few of the moments it
 * was named, quoted from the transcript of the hearing's video with a link
 * to each.
 *
 * Nearly every hearing has a video and a transcript, where few bills have
 * testimony on MAPLE, so this is what most bills have to show for "who is
 * speaking up". The transcript is made by software from the video, and the
 * tour says so beside the quotes. Bills are found in it by their numbers
 * (./hearings.ts); a speaker who names a bill only by its title is not
 * found, and the tour says that too.
 */
export default function HearingVoices({
  billId,
  hearingId
}: {
  /** The bill's id, as MAPLE writes it ("H1234"). */
  billId: string
  /** The Legislature's number for the hearing. */
  hearingId: number
}) {
  const { t } = useTranslation("getStarted")
  const { t: tCommon } = useTranslation("common")
  const hearing = useAsync(getHearing, [hearingId])
  const transcripts = useAsync(loadTranscripts, [hearingId])
  const mentions = useMemo(
    () => findMentions(transcripts.result ?? [], billId),
    [transcripts.result, billId]
  )
  const bill = formatBillId(billId)

  // Without the hearing there is nothing to say; the rest of the bill's
  // brief stands without it.
  if (hearing.loading)
    return (
      <Spinner animation="border" size="sm" role="status">
        <span className="visually-hidden">{t("hearing.loading")}</span>
      </Spinner>
    )
  if (!hearing.result) return null

  const { id, startsAt, committee, billIds, hasVideo } = hearing.result
  const facts = {
    date: tCommon("date", { date: new Date(startsAt) }),
    committee: committee ?? t("group.committee"),
    // The other bills on the agenda.
    count: Math.max(billIds.length - 1, 0)
  }
  if (startsAt > Date.now()) return <p>{t("hearing.upcoming", facts)}</p>

  return (
    <>
      <p>
        {t(facts.count > 0 ? "hearing.heard" : "hearing.heardAlone", facts)}
      </p>
      {/* A transcript that does not load leaves the hearing's facts and the
          link to its page. */}
      {transcripts.error ? null : transcripts.loading ? (
        <Spinner animation="border" size="sm" role="status">
          <span className="visually-hidden">{t("group.reading")}</span>
        </Spinner>
      ) : !hasTranscript(transcripts.result ?? []) ? (
        <p>{t(hasVideo ? "hearing.noTranscript" : "hearing.noVideo")}</p>
      ) : mentions.length === 0 ? (
        <p>{t("hearing.notNamed", { bill })}</p>
      ) : (
        <>
          <p>{t("hearing.named", { bill, count: mentions.length })}</p>
          <MomentList hearingId={id} moments={spreadOut(mentions, QUOTES)} />
          <p className="fine">{t("hearing.automatic")}</p>
        </>
      )}
      {hasVideo && (
        <p>
          <Internal href={hearingHref(id)} {...newTab}>
            {t("group.watch")}
          </Internal>
          {". "}
          {t("group.watchOpens")}
        </p>
      )}
    </>
  )
}
