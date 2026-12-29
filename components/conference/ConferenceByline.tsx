import { faCircleInfo } from "@fortawesome/free-solid-svg-icons"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { Trans, useTranslation } from "next-i18next"
import styled from "styled-components"
import { formatBillId } from "../formatting"
import { maple } from "../links"
import { formatDate } from "./AboutThisAnalysis"
import { DottedInternal, Notice } from "./styles"
import { ConferenceSummary } from "./types"

/** The mockup's spacing: 24px under the byline before the tabs. */
const Wrap = styled.div`
  padding-bottom: 24px;
`

/** The byline in Nunito at 20px, in the site's muted blue-grey: a
 * description under the title rather than a second one. Straight under the
 * title band, whose own 12px is the gap. */
const Line = styled.p`
  margin: 0;
  /* A readable measure, about 76 characters, rather than the column's whole
     width. */
  max-width: 76ch;
  font-family: var(--maple-font-body);
  font-size: 1.25rem;
  font-weight: 400;
  line-height: 1.4;
  color: var(--maple-text-muted);
`

/** The trial note in the site's soft blue rather than the orange note's
 * (Notice): a status of this conference rather than a warning. An info icon
 * leads it, the words wrapping clear of it. Its type is the analysis
 * disclosure's (Box in AboutThisAnalysis.tsx): the body face, 13px, 400. */
const BlueNotice = styled(Notice)`
  && {
    display: flex;
    align-items: baseline;
    gap: 0.625rem;
    background: var(--maple-color-blue-subtle-bg);
    border-color: var(--maple-color-blue-subtle-border);
    color: var(--maple-color-blue-subtle-text);
    font-family: var(--maple-font-body);
    font-size: 0.8125rem;
    font-weight: 400;
  }
`

/** The byline's sentence by status: negotiating while the committee sits,
 * negotiated once it has reported, and only appointed where it produced no
 * law. */
const BYLINES = {
  appointed: "byline",
  reportFiled: "byline_agreed",
  enacted: "byline_agreed",
  dissolved: "byline_closed"
} as const

/**
 * Where a conference that no longer sits stands, in a sentence: the report
 * and how far it has got, with the dates and the act where the conference
 * carries them (milestones), or that it produced no law. Null while the
 * committee sits, and where a report status has no report bill to name.
 */
function statusLine({
  status,
  reportBillId,
  milestones
}: ConferenceSummary): { key: string; date?: string } | null {
  const passed = formatDate(milestones.passedOn)
  const signed = formatDate(milestones.signedOn)
  if (status === "appointed") return null
  if (status === "dissolved")
    return { key: reportBillId ? "notice.ended_report" : "notice.ended" }
  if (!reportBillId) return null
  if (status === "enacted")
    return signed
      ? { key: "notice.signed", date: signed }
      : { key: "notice.law" }
  return passed
    ? { key: "notice.passed", date: passed }
    : { key: "notice.filed" }
}

/**
 * Who the committee is and what it is doing: how many members each chamber
 * appointed, the two texts they are reconciling, and the act. While it sits,
 * what happens to its report; once it no longer sits, what it did, the
 * status beside the title saying the rest (StatusChip in
 * ConferenceDetails.tsx). Each number goes to its own bill page. Under it,
 * where the conference stands (statusLine), and a notice where we haven't
 * covered it.
 */
export function ConferenceByline({
  conference
}: {
  conference: ConferenceSummary
}) {
  const { t } = useTranslation("conferences")
  // Spelled out ("three"), digits past ten.
  const number = (n: number) => t(`number.${n}`, { defaultValue: `${n}` })
  const { senate, house } = conference.confereeCounts
  const senators = t("byline_senators", {
    count: senate,
    number: number(senate)
  })
  const bill = (id: string) => (
    <DottedInternal href={maple.bill({ court: conference.court, id })} />
  )
  const line = statusLine(conference)
  const { chapter, endedNote } = conference.milestones
  return (
    <Wrap>
      <Line>
        <Trans
          t={t}
          i18nKey={BYLINES[conference.status]}
          values={{
            // The sentence starts with it.
            senators: senators.charAt(0).toUpperCase() + senators.slice(1),
            representatives: t("byline_representatives", {
              count: house,
              number: number(house)
            }),
            title: conference.title.trim(),
            senate: formatBillId(conference.senateBillId),
            house: formatBillId(conference.houseBillId)
          }}
          components={{
            1: <em />,
            3: bill(conference.senateBillId),
            5: bill(conference.houseBillId)
          }}
        />
      </Line>
      {line && (
        <Notice>
          {conference.reportBillId ? (
            <Trans
              t={t}
              i18nKey={line.key}
              values={{
                report: formatBillId(conference.reportBillId),
                date: line.date
              }}
              components={{ 1: bill(conference.reportBillId) }}
            />
          ) : (
            t(line.key)
          )}
          {conference.status === "enacted" &&
            chapter &&
            ` ${t("notice.chapter", { chapter })}`}
          {conference.status === "dissolved" && endedNote && ` ${endedNote}`}
        </Notice>
      )}
      {!conference.covered && (
        <BlueNotice>
          <FontAwesomeIcon icon={faCircleInfo} aria-hidden />
          <span>{t("notice.not_covered")}</span>
        </BlueNotice>
      )}
    </Wrap>
  )
}
