import { last } from "lodash"
import dynamic from "next/dynamic"
import { useRouter } from "next/router"
import { useTranslation } from "next-i18next"
import { ReactNode, useEffect, useId, useRef, useState } from "react"
import styled from "styled-components"
import { authStepChanged, useAuth } from "components/auth/redux"
import { Button, Form } from "components/bootstrap"
import { Bill, getBill } from "components/db/bills"
import { ProfileMember, useProfile } from "components/db/profile"
import { YourLegislators } from "components/EditProfilePage/YourLegislators"
import { useFlags } from "components/featureFlags"
import { formatBillId } from "components/formatting"
import { useAppDispatch } from "components/hooks"
import { TOPIC_KEYS, topicBillsHref } from "components/homepage/topicSubtopics"
import type { TopicKey } from "components/homepage/TopicChips"
import BillVoices from "./BillVoices"
import type { Seats } from "./closeToHome"
import FollowPicker from "./FollowPicker"
import { isIssue, IssueKey, issueOf } from "./issues"
import type { LegislatorLookupResult } from "components/legislatorLookup"
import LearnHeader from "components/learn/LearnHeader"
import LearnLayout from "components/learn/LearnLayout"
import { Internal, maple } from "components/links"
import { currentGeneralCourt, generalCourts } from "functions/src/shared"

/** The steps in order. The welcome opens the tour and "done" closes it;
 * neither is counted in the progress line. "home", where a person can say
 * where they live, is there only while the address lookup is on. */
export const STEPS = [
  "welcome",
  "topic",
  "home",
  "bill",
  "process",
  "practice",
  "account",
  "legislators",
  "follow",
  "done"
] as const
export type Step = (typeof STEPS)[number]

/** The steps the tour has: all of them with the address lookup on, and
 * without the step that uses it otherwise. */
export const stepsOf = (addressLookup: boolean): readonly Step[] =>
  addressLookup ? STEPS : STEPS.filter(step => step !== "home")

export const isStep = (value: unknown): value is Step =>
  STEPS.includes(value as Step)

export const isTopic = (value: unknown): value is TopicKey =>
  TOPIC_KEYS.includes(value as TopicKey)

/** A bill's id as MAPLE writes it, "H1234" or "SD56", from one typed into a
 * link in either case; or nothing, for anything else. */
export const billIdFrom = (value: unknown) =>
  typeof value === "string" && /^[a-z]{1,3}\d{1,6}$/i.test(value)
    ? value.toUpperCase()
    : null

/** The part of an issue named in the address: a hearing, by the
 * Legislature's number for it, or "all" for every bill heard on the issue. */
export const hearingFrom = (value: unknown): number | "all" | null =>
  value === "all"
    ? "all"
    : typeof value === "string" && /^[1-9]\d{0,8}$/.test(value)
    ? Number(value)
    : null

/** How many people or organizations a link can suggest following. */
const SUGGESTED = 3

/**
 * The profiles a facilitator's link suggests following, as in
 * ?follow=id,id: MAPLE's ids, which are letters, digits, "-" and "_". Up to
 * three, each once; anything else is left out.
 */
export const followIdsFrom = (value: unknown): string[] => {
  const named = Array.isArray(value)
    ? value.join(",")
    : typeof value === "string"
    ? value
    : ""
  const ids = named
    .split(",")
    .map(id => id.trim())
    .filter(id => /^[A-Za-z0-9_-]{6,128}$/.test(id))
  return Array.from(new Set(ids)).slice(0, SUGGESTED)
}

/** The bill a person chose, or the session's, named in the link. Its title
 * and the rest arrive once it has loaded. */
export type TourBill = {
  id: string
  court: number
  /** "missing" is a bill MAPLE does not have in this session. */
  status: "loading" | "found" | "missing"
  title?: string
  /** The plain-language description written by AI, where a bill has one. */
  summary?: string
  committee?: string
  /** The next hearing, when it is still to come. */
  hearing?: Date
  testimonyCount?: number
  /** How many pieces of its testimony take each position. */
  positions?: { endorse: number; oppose: number; neutral: number }
  /** The newest entry in its history, in the Legislature's own words. */
  latest?: { action: string; date?: Date }
  /** Its lead sponsor, by name and by member code, and the member codes of
   * the legislators who have signed on to it besides. */
  sponsor?: string
  sponsorId?: string
  cosponsorIds?: string[]
  /** The hearings it has been on the agenda of, by the Legislature's number
   * for each, in the order MAPLE learned of them. */
  hearingIds?: number[]
}

/** One of a person's own legislators, and where the chosen bill's list of
 * sponsors has them: null with no bill to look at. */
export type TourLegislator = {
  role: "representative" | "senator"
  name: string
  stance: "sponsor" | "cosponsor" | "none" | null
}

/**
 * The last day of a two-year session: the day before the next one convenes,
 * on the first Wednesday of the January after its second year. Nothing for a
 * session MAPLE does not know.
 */
export const sessionEnd = (court: number) => {
  const second = generalCourts[court]?.SecondYear
  if (!second) return null
  // Days from January 1 to that first Wednesday (day 3 of the week).
  const toWednesday = (3 - new Date(second + 1, 0, 1).getDay() + 7) % 7
  return new Date(second + 1, 0, toWednesday)
}

/** How long before a session ends the tour starts to say so. */
/**
 * What a bill's latest action means for a person deciding whether to weigh
 * in, where the Legislature's words do not say it plainly: sent to a study,
 * which usually ends a bill for the session; rewritten as a new bill, or
 * taken up together with another, which is the one that moves on; or law.
 * Anything else the action says well enough itself.
 */
export type Meaning =
  | { kind: "study" }
  | { kind: "newDraft"; bill: string }
  | { kind: "joined"; bill: string }
  | { kind: "law" }

export const meaningOf = (action: string): Meaning | null => {
  if (/accompanied a study order/i.test(action)) return { kind: "study" }
  const draft = /accompanied a new draft,?\s*see\s+([HS])\.?\s*(\d+)/i.exec(
    action
  )
  if (draft)
    return { kind: "newDraft", bill: `${draft[1].toUpperCase()}${draft[2]}` }
  const joined = /^\s*accompanied\s+([HS])\.?\s*(\d+)(?!\d)/i.exec(action)
  if (joined)
    return { kind: "joined", bill: `${joined[1].toUpperCase()}${joined[2]}` }
  if (/signed by the governor|chapter \d+ of the acts/i.test(action))
    return { kind: "law" }
  return null
}

/** An action as plain text: some arrive with markup in them. */
export const plainAction = (action: string) =>
  action
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()

const ENDING_SOON_DAYS = 120
const DAY = 24 * 60 * 60 * 1000

/** The stage of the legislative process (learn.json's process.chapters) where
 * the public testifies: the public hearing. */
const HEARING_STAGE = 2

const POSITIONS = ["endorse", "neutral", "oppose"] as const
type Position = (typeof POSITIONS)[number]

/** The parts of a practice letter a person writes, each with a label and a
 * line of help. */
const PARTS = ["about", "who", "why", "ask"] as const
type Part = (typeof PARTS)[number]
const NO_PARTS: Record<Part, string> = { about: "", who: "", why: "", ask: "" }

type Chapter = { title: string; lead: string }

/** The top of the tour, where each new step is scrolled to: clear of the
 * navbar where it sticks (48rem and up, as on the Learn pages). */
const Top = styled.div`
  scroll-margin-top: 1rem;

  @media (min-width: 48rem) {
    scroll-margin-top: calc(var(--maple-navbar-sticky-offset, 6rem) + 1rem);
  }
`

/** The page's title once the tour is under way: small, so a phone's screen
 * goes to the step. */
const SmallTitle = styled.h1`
  margin: 0 0 0.75rem;
  font-family: var(--maple-font-heading);
  font-size: 1rem;
  font-weight: 700;
  color: var(--bs-blue);
`

const Card = styled.section`
  background: var(--maple-surface-base);
  border: 1px solid var(--maple-surface-border);
  border-radius: var(--maple-radius-xl);
  padding: 1.5rem;

  @media (max-width: 36rem) {
    padding: 1.25rem 1rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-family: var(--maple-font-heading);
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1.25;
    color: var(--maple-text-strong);
  }
  /* Focus moves to the heading when the step changes, for a screen reader.
     It is not a control, so it shows no ring. */
  h2:focus {
    outline: none;
  }
  .lead-text {
    margin: 0 0 1.25rem;
    color: var(--maple-text-body);
  }
  .note {
    margin: 1.25rem 0 0;
    font-size: 0.9375rem;
    color: var(--maple-text-body);
  }
  .subheading {
    margin: 1.5rem 0 0.5rem;
    font-size: 1rem;
    font-weight: 700;
    color: var(--maple-text-strong);
  }
`

const Progress = styled.div`
  margin: 0 0 1rem;

  p {
    margin: 0 0 0.375rem;
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--maple-text-muted);
  }
  .track {
    height: 0.375rem;
    border-radius: var(--maple-radius-pill);
    background: var(--maple-surface-muted);
    overflow: hidden;
  }
  .bar {
    height: 100%;
    border-radius: var(--maple-radius-pill);
    background: var(--maple-brand-primary);
  }
`

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1.5rem;
`

const PlainList = styled.ol`
  margin: 0;
  padding-left: 1.25rem;
  display: grid;
  row-gap: 0.5rem;
  color: var(--maple-text-strong);
`

const BulletList = styled.ul`
  margin: 0;
  padding-left: 1.25rem;
  display: grid;
  row-gap: 0.5rem;
  font-size: 0.9375rem;
  color: var(--maple-text-body);
`

const StageList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  row-gap: 0.75rem;

  li {
    display: grid;
    grid-template-columns: 2rem minmax(0, 1fr);
    column-gap: 0.75rem;
    padding: 0.75rem;
    border: 1px solid var(--maple-surface-border);
    border-radius: var(--maple-radius-lg);
  }
  li[data-hearing="true"] {
    background: var(--maple-color-blue-subtle-bg);
    border-color: var(--maple-color-blue-subtle-border);
  }
  .num {
    font-family: var(--maple-font-heading);
    font-weight: 700;
    color: var(--maple-text-muted);
  }
  h3 {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--maple-text-strong);
  }
  p {
    margin: 0.25rem 0 0;
    font-size: 0.9375rem;
    color: var(--maple-text-body);
  }
  .act strong {
    color: var(--maple-text-strong);
  }
  .badge-text {
    display: inline-block;
    margin-top: 0.5rem;
    padding: 0.125rem 0.625rem;
    border-radius: var(--maple-radius-pill);
    background: var(--maple-surface-base);
    border: 1px solid var(--maple-color-blue-subtle-border);
    color: var(--maple-color-blue-subtle-text);
    font-size: 0.8125rem;
    font-weight: 700;
  }
`

/** The practice letter put together, as it would read. */
const Letter = styled.div`
  padding: 1rem;
  border: 1px solid var(--maple-surface-border);
  border-radius: var(--maple-radius-lg);
  background: var(--maple-surface-muted);
  color: var(--maple-text-strong);

  p {
    margin: 0 0 0.75rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  p:last-of-type {
    margin-bottom: 0;
  }
`

/** The chosen bill, set apart from the step's own text. */
const BillCard = styled.div`
  padding: 0.75rem;
  border: 1px solid var(--maple-color-blue-subtle-border);
  border-radius: var(--maple-radius-lg);
  background: var(--maple-color-blue-subtle-bg);

  h3 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--maple-text-strong);
  }
  p,
  ul {
    margin: 0 0 0.5rem;
    font-size: 0.9375rem;
    color: var(--maple-text-body);
  }
  ul {
    padding-left: 1.25rem;
  }
  h4 {
    margin: 0.875rem 0 0.25rem;
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--maple-text-muted);
  }
  .fine {
    font-size: 0.8125rem;
    color: var(--maple-text-muted);
  }
  /* What an action means, set apart from the Legislature's own words. */
  .meaning {
    padding-left: 0.625rem;
    border-left: 3px solid var(--maple-brand-primary);
    color: var(--maple-text-strong);
  }
  > :last-child {
    margin-bottom: 0;
  }
`

/** As much of a bill's summary as its card shows; its page has the rest. */
const SUMMARY_LENGTH = 360

const LinkList = styled.ul`
  margin: 0;
  padding-left: 1.25rem;
  display: grid;
  row-gap: 0.5rem;
`

export type GuidedSignUpViewProps = {
  /** The step showing and the topic chosen, if one is. The page keeps both
   * in its address. */
  step: Step
  topic: TopicKey | null
  /** The issue chosen and the part of it: a hearing, by its number, or
   * "all" of the issue's. Both are kept in the address too. */
  issue?: IssueKey | null
  hearing?: number | "all" | null
  /** The bill chosen, or the session's from the link, if there is one. It is
   * kept in the address too, by its id. */
  bill: TourBill | null
  /** Asks for another step, topic, issue, hearing or bill (by id), or any of
   * them at once. */
  onChange: (to: {
    step?: Step
    topic?: TopicKey | null
    issue?: IssueKey | null
    hearing?: number | "all" | null
    bill?: string | null
  }) => void
  /** The issues and their parts to choose from. */
  issuePicker?: ReactNode
  /** The bills of the chosen part of an issue, shown while no bill is. */
  hearingBills?: ReactNode
  /** The bill search, shown while neither a part nor a bill is chosen. */
  billPicker: ReactNode
  /** What was said about the chosen bill at its committee hearing. */
  hearingVoices?: ReactNode
  /** What people have said about the chosen bill on MAPLE, in their own
   * words. */
  billVoices?: ReactNode
  authenticated: boolean
  /** False when the signed-in person has not yet confirmed their email. */
  emailVerified?: boolean
  onSignUp: () => void
  onSignIn: () => void
  onOrgSignUp: () => void
  /** The pickers for a representative and a senator, shown once signed in. */
  legislatorPicker: ReactNode
  /** The address box of the step that asks where a person lives. */
  homeLookup?: ReactNode
  /** Bills the person's own legislators filed or signed on to, and bills
   * about their city or town, once the tour knows where they live: on the
   * bill step while no bill is chosen. */
  legislatorBills?: ReactNode
  townBills?: ReactNode
  /** Whether the tour saved the legislators it found from the address to the
   * profile, once there was an account. */
  homeSaved?: boolean
  /** Saves the legislators found from the address in place of others the
   * profile already lists; offered only then, with their names. */
  onUseHome?: () => void
  homeNames?: string[]
  /** What to follow: the bill, the people or organizations the link suggests,
   * and the organizations that testified on the bill. Shown once signed in. */
  followPicker: ReactNode
  /** The person's own legislators, once known (from the address, or saved to
   * the profile), and where the chosen bill's sponsor list has each. */
  legislators?: TourLegislator[]
  /** Whether the hearings page is on, to link to it at the end. */
  showHearings?: boolean
  /** Whether the address lookup is on: the tour then asks where a person
   * lives before showing bills, and the pickers have the lookup above them. */
  addressLookup?: boolean
  /** The day it is, for saying that a session is ending or has ended. */
  today?: Date
}

/**
 * The guided sign-up, a step at a time. It starts from what a person cares
 * about, not from the process: an issue, and the part of it they mean, which
 * is a group of bills a committee heard together; a bill from the group,
 * with where it stands, what was said about it at the hearing and who is
 * weighing in on MAPLE; how a bill is decided and what a person can do along
 * the way; their own testimony on the bill; then the account, their
 * legislators and where those stand on the bill, and what to follow. Its
 * stages of the process come from the Learn page's text (learn.json), the
 * topics its issues are listed under from the homepage's, and its privacy
 * lines from the sign-up's (auth.json), so there is one copy of each.
 * Creating the account opens the site's own sign-up, and the testimony is
 * added on the bill's own page; this view only leads to them.
 */
export function GuidedSignUpView({
  step,
  topic,
  issue = null,
  hearing = null,
  bill,
  onChange,
  issuePicker,
  hearingBills,
  billPicker,
  hearingVoices,
  billVoices,
  authenticated,
  emailVerified,
  onSignUp,
  onSignIn,
  onOrgSignUp,
  legislatorPicker,
  homeLookup,
  legislatorBills,
  townBills,
  homeSaved = false,
  onUseHome,
  homeNames = [],
  followPicker,
  legislators = [],
  showHearings = false,
  addressLookup = false,
  today
}: GuidedSignUpViewProps) {
  const { t, i18n } = useTranslation("getStarted")
  const { t: tLearn } = useTranslation("learn")
  const { t: tHome } = useTranslation("homepage")
  const { t: tAuth } = useTranslation("auth")
  const { t: tCommon } = useTranslation("common")
  // What is typed in the practice step lives here and nowhere else: it is
  // kept while the tour is open and is never stored or sent.
  const [position, setPosition] = useState<Position | null>(null)
  const [parts, setParts] = useState(NO_PARTS)
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null)
  // Whether the tour was just shared with someone, and how.
  const [shared, setShared] = useState<{
    how: "shared" | "copied" | "failed"
    link: string
  } | null>(null)
  const fieldId = useId()
  const topRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const letterRef = useRef<HTMLDivElement>(null)
  const firstStep = useRef(true)

  const steps = stepsOf(addressLookup)
  // The numbered steps, as the welcome lists them.
  const numberedSteps = steps.slice(1, -1)
  const index = steps.indexOf(step)
  const numbered = numberedSteps.indexOf(step)
  const go = (to: Step) => onChange({ step: to })
  const next = () => go(steps[Math.min(index + 1, steps.length - 1)])
  const back = () => go(steps[Math.max(index - 1, 0)])

  // A new step starts at its top, with its heading announced. Without this a
  // person who scrolled down to Continue lands partway down the next step,
  // or past its end. The page jumps there, as it does for a new page; left to
  // the site's smooth scrolling, the new step would slide past first.
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false
      return
    }
    topRef.current?.scrollIntoView?.({ block: "start", behavior: "instant" })
    headingRef.current?.focus({ preventScroll: true })
  }, [step])

  // That holds for a step reached with the browser's Back or Forward too.
  // Left to itself the browser puts the page back where it was scrolled to
  // when the step was left, which is usually its last lines.
  useEffect(() => {
    if (!("scrollRestoration" in window.history)) return
    const previous = window.history.scrollRestoration
    window.history.scrollRestoration = "manual"
    return () => {
      window.history.scrollRestoration = previous
    }
  }, [])

  // Signing up or in from the account step moves on to the legislators.
  useEffect(() => {
    if (authenticated && step === "account") go("legislators")
    // Only when the person signs in, not each time they return to the step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated])

  // The welcome's list, with the step that asks where a person lives where
  // the tour has it.
  const welcomeItems = [
    ...(t("welcome.items", { returnObjects: true }) as string[])
  ]
  if (addressLookup) welcomeItems.splice(1, 0, t("welcome.homeItem"))
  const chapters = tLearn("process.chapters", {
    returnObjects: true
  }) as Chapter[]
  // What a person can do at each stage, one line a stage, in the stages'
  // order.
  const acts = t("process.acts", { returnObjects: true }) as string[]
  const topicName = topic ? tHome(`topics.${topic}`) : null
  const issueName = issue ? t(`issues.${issue}`) : null
  // Where the tour sends a person to find a bill: the chosen topic's bills,
  // or all of them.
  const billsHref = topic
    ? topicBillsHref(topic, currentGeneralCourt)
    : maple.billSearch()
  const billsLabel = topicName
    ? t("done.topicBills", { topic: topicName })
    : t("done.allBills")

  // The chosen bill as the tour names it: "H.1234", and in a letter its title
  // too once it has loaded. A bill MAPLE could not load is as good as none.
  const onBill = bill !== null && bill.status !== "missing"
  const billNumber = bill ? formatBillId(bill.id) : null
  const billName =
    onBill && bill.title ? `${billNumber}, ${bill.title}` : billNumber
  // The bill's own page, where testimony is added. The tour's links to it
  // open a new tab: a draft is kept only while this page is open, and leaving
  // for the bill's page in the same tab would lose it.
  const billHref =
    bill?.status === "found"
      ? maple.bill({ court: bill.court, id: bill.id })
      : null
  const newTab = { target: "_blank", rel: "noreferrer" }

  // A bill lasts as long as its two-year session. Near the session's end, and
  // after it, the tour says so: testimony on a bill that is about to lapse,
  // or has, is practice.
  const sessionNote = (() => {
    if (bill?.status !== "found") return null
    const ends = sessionEnd(bill.court)
    if (!ends) return null
    const left = ends.getTime() + DAY - (today ?? new Date()).getTime()
    if (left > ENDING_SOON_DAYS * DAY) return null
    return t(left <= 0 ? "bill.sessionEnded" : "bill.sessionEnds", {
      date: tCommon("date", { date: ends })
    })
  })()

  // What the latest action means, where it does not say so plainly, and the
  // bill to look at instead where another one has taken this one's place.
  const meaning =
    bill?.status === "found" && bill.latest
      ? meaningOf(bill.latest.action)
      : null
  const meaningNote = meaning && (
    <p className="meaning">
      {meaning.kind === "newDraft" || meaning.kind === "joined" ? (
        <>
          {t(`bill.meaning.${meaning.kind}`, {
            bill: formatBillId(meaning.bill)
          })}{" "}
          <Button
            variant="link"
            className="p-0 align-baseline"
            onClick={() => onChange({ bill: meaning.bill })}
          >
            {t("bill.meaning.look", { bill: formatBillId(meaning.bill) })}
          </Button>
        </>
      ) : (
        t(`bill.meaning.${meaning.kind}`)
      )}
    </p>
  )

  // Sends the tour on to someone else, as it stands: the topic, the bill and
  // whatever else its address carries, from the first screen. A phone's own
  // share sheet where there is one; elsewhere the link is copied.
  const shareTour = async () => {
    const address = new URL(window.location.href)
    address.searchParams.delete("step")
    const link = address.toString()
    const text = onBill
      ? t("done.share.textBill", { bill: billName })
      : issueName ?? topicName
      ? t("done.share.textTopic", { topic: issueName ?? topicName })
      : t("done.share.text")
    try {
      if (navigator.share) {
        await navigator.share({ title: t("title"), text, url: link })
        setShared({ how: "shared", link })
      } else {
        await navigator.clipboard.writeText(`${text} ${link}`)
        setShared({ how: "copied", link })
      }
    } catch (error) {
      // Closing the share sheet without choosing is not a failure.
      if ((error as Error)?.name === "AbortError") return
      setShared({ how: "failed", link })
    }
  }

  // The letter: where the person stands, why, what they want done, then who
  // they are, as a letter is signed. With a bill chosen it is about that
  // bill; with none, about whatever the person typed.
  const letter = [
    t(`practice.letter.${position ?? "neutral"}`, {
      about: onBill
        ? billName
        : parts.about.trim() || t("practice.letter.thisBill")
    }),
    parts.why.trim(),
    parts.ask.trim(),
    parts.who.trim()
  ].filter(Boolean)
  const hasLetter =
    position !== null ||
    PARTS.some(
      part => !(onBill && part === "about") && parts[part].trim() !== ""
    )

  const write = (part: Part, value: string) => {
    setParts({ ...parts, [part]: value })
    setCopied(null)
  }

  const copyLetter = async () => {
    try {
      await navigator.clipboard.writeText(letter.join("\n\n"))
      setCopied("copied")
    } catch {
      // No clipboard here (an older browser, or permission refused). Select
      // the letter, so it is a step from copied by hand, and say so: a button
      // that does nothing gets pressed again.
      if (letterRef.current)
        window.getSelection()?.selectAllChildren(letterRef.current)
      setCopied("failed")
    }
  }

  // Starting over clears what was typed. The topic and the bill stay: in a
  // session they may be the facilitator's, from the link, and each can be
  // changed at its own step.
  const startOver = () => {
    setPosition(null)
    setParts(NO_PARTS)
    setCopied(null)
    go("welcome")
  }

  const heading = (text: string) => (
    <h2 id={`${fieldId}-heading`} ref={headingRef} tabIndex={-1}>
      {text}
    </h2>
  )

  const nav = (
    <Actions>
      <Button variant="outline-secondary" onClick={back}>
        {t("back")}
      </Button>
      <Button onClick={next}>{t("continue")}</Button>
    </Actions>
  )

  // The letter as it reads, with a button to copy it: under the form where
  // it is written, and again at the end, on the way to the bill's page.
  const letterBlock = hasLetter && (
    <section aria-labelledby={`${fieldId}-letter`}>
      <h3 className="subheading" id={`${fieldId}-letter`}>
        {t(onBill ? "practice.letter.headingBill" : "practice.letter.heading")}
      </h3>
      <Letter ref={letterRef}>
        {letter.map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </Letter>
      <Actions className="mt-2">
        <Button variant="outline-secondary" size="sm" onClick={copyLetter}>
          {t("practice.letter.copy")}
        </Button>
        <span role="status">
          {copied ? t(`practice.letter.${copied}`) : ""}
        </span>
      </Actions>
    </section>
  )

  return (
    <LearnLayout width="narrow" enlarge={false}>
      <Top ref={topRef}>
        {step === "welcome" ? (
          <LearnHeader title={t("title")} subhead={t("subhead")} />
        ) : (
          <SmallTitle>{t("title")}</SmallTitle>
        )}
        <Card aria-labelledby={`${fieldId}-heading`}>
          {numbered >= 0 && (
            <Progress>
              <p>
                {t("progress", {
                  current: numbered + 1,
                  total: numberedSteps.length
                })}
              </p>
              <div className="track" aria-hidden="true">
                <div
                  className="bar"
                  style={{
                    width: `${((numbered + 1) / numberedSteps.length) * 100}%`
                  }}
                />
              </div>
            </Progress>
          )}

          {step === "welcome" && (
            <>
              {heading(t("welcome.heading"))}
              <p className="lead-text">{t("welcome.what")}</p>
              {/* A link from a session, or one a friend sent on, names a
                  topic or a bill: say so, so the person knows what they
                  were handed. */}
              {(onBill || issueName || topicName) && (
                <p className="lead-text">
                  {onBill
                    ? t("welcome.setBill", { bill: billName })
                    : t("welcome.setTopic", { topic: issueName ?? topicName })}
                </p>
              )}
              <PlainList>
                {welcomeItems.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </PlainList>
              <p className="note">
                {t("welcome.note", {
                  step: numberedSteps.indexOf("account") + 1
                })}
              </p>
              <Actions>
                <Button onClick={next}>{t("welcome.start")}</Button>
                <Button variant="link" onClick={() => go("account")}>
                  {t("welcome.skip")}
                </Button>
              </Actions>
            </>
          )}

          {step === "topic" && (
            <>
              {heading(t("topic.heading"))}
              {/* A chosen issue introduces its own parts. */}
              {!issue && <p className="lead-text">{t("topic.lead")}</p>}
              {issuePicker}
              {nav}
            </>
          )}

          {step === "home" && (
            <>
              {heading(t("home.heading"))}
              <p className="lead-text">{t("home.lead")}</p>
              {homeLookup}
              <p className="note">{t("home.kept")}</p>
              <p className="note">{t("home.optional")}</p>
              {nav}
            </>
          )}

          {step === "bill" && (
            <>
              {heading(t("bill.heading"))}
              {/* A part of an issue introduces its own bills. */}
              {(onBill || !hearing) && (
                <p className="lead-text">
                  {onBill
                    ? t("bill.leadChosen")
                    : topicName
                    ? t("bill.leadTopic", { topic: topicName })
                    : t("bill.lead")}
                </p>
              )}
              {onBill ? (
                <>
                  <BillCard>
                    <h3>
                      {billNumber}
                      {bill.title && `: ${bill.title}`}
                    </h3>
                    {bill.status === "loading" && <p>{t("bill.loading")}</p>}
                    {bill.summary && (
                      <>
                        <h4>{t("bill.what")}</h4>
                        <p>
                          {bill.summary.length > SUMMARY_LENGTH
                            ? `${bill.summary
                                .slice(0, SUMMARY_LENGTH)
                                .trimEnd()}…`
                            : bill.summary}
                        </p>
                        <p className="fine">{t("bill.aiSummary")}</p>
                      </>
                    )}
                    {bill.status === "found" && (
                      <>
                        <h4>{t("bill.where")}</h4>
                        <ul>
                          {bill.latest && (
                            <li>
                              {bill.latest.date
                                ? t("bill.latestOn", {
                                    action: bill.latest.action,
                                    date: tCommon("date", {
                                      date: bill.latest.date
                                    })
                                  })
                                : t("bill.latest", {
                                    action: bill.latest.action
                                  })}
                            </li>
                          )}
                          {bill.committee && (
                            <li>
                              {tCommon("bill.committee")}: {bill.committee}
                            </li>
                          )}
                          {bill.hearing && (
                            <li>
                              {tCommon("bill.hearing_scheduled_for", {
                                date: bill.hearing
                              })}
                            </li>
                          )}
                        </ul>
                        {meaningNote}
                        {sessionNote && <p>{sessionNote}</p>}
                        {bill.sponsor && (
                          <>
                            <h4>{t("bill.who")}</h4>
                            <p>
                              {t("bill.sponsor", { name: bill.sponsor })}
                              {(bill.cosponsorIds?.length ?? 0) > 0 &&
                                ` ${t("bill.signedOn", {
                                  count: bill.cosponsorIds?.length
                                })}`}
                            </p>
                          </>
                        )}
                        {/* The person's own legislators on the bill, once the
                            tour knows them: what the record says, and no
                            more. */}
                        {legislators.some(legislator => legislator.stance) && (
                          <>
                            <h4>{t("bill.yourLegislators")}</h4>
                            <ul>
                              {legislators.map(
                                legislator =>
                                  legislator.stance && (
                                    <li key={legislator.role}>
                                      {t(`legislators.${legislator.stance}`, {
                                        name: legislator.name,
                                        role: t(
                                          `legislators.${legislator.role}`
                                        ),
                                        bill: billNumber
                                      })}
                                    </li>
                                  )
                              )}
                            </ul>
                            <p className="fine">
                              {t("legislators.stanceNote")}
                            </p>
                          </>
                        )}
                        {hearingVoices && (
                          <>
                            <h4>{t("hearing.heading")}</h4>
                            {hearingVoices}
                          </>
                        )}
                        <h4>{t("bill.saying")}</h4>
                        {(bill.testimonyCount ?? 0) > 0 ? (
                          <>
                            <p>
                              {t("bill.voices", {
                                count: bill.testimonyCount
                              })}{" "}
                              {t("bill.positions", {
                                endorse: bill.positions?.endorse ?? 0,
                                oppose: bill.positions?.oppose ?? 0,
                                neutral: bill.positions?.neutral ?? 0
                              })}
                            </p>
                            {billVoices}
                          </>
                        ) : (
                          <p>{t("bill.noVoices")}</p>
                        )}
                      </>
                    )}
                    {billHref && (
                      <p>
                        <Internal href={billHref} {...newTab}>
                          {t("bill.page")}
                        </Internal>
                        {". "}
                        {t("bill.pageHas")}
                      </p>
                    )}
                  </BillCard>
                  <p className="note">
                    <Button
                      variant="link"
                      className="p-0"
                      onClick={() => onChange({ bill: null })}
                    >
                      {t("bill.change")}
                    </Button>
                  </p>
                </>
              ) : (
                <>
                  {bill && (
                    <p className="lead-text" role="alert">
                      {t("bill.missing", { bill: billNumber })}
                    </p>
                  )}
                  {legislatorBills}
                  {/* The person's own choice, the part of an issue or the
                      search, with a heading of its own when lists about
                      them come first. */}
                  {legislatorBills && !hearing && (
                    <h3 className="subheading">{t("close.search")}</h3>
                  )}
                  {hearing ? hearingBills : billPicker}
                  {townBills && <div className="mt-4">{townBills}</div>}
                  <p className="note">{t("bill.optional")}</p>
                </>
              )}
              {nav}
            </>
          )}

          {step === "process" && (
            <>
              {heading(t("process.heading"))}
              <p className="lead-text">{t("process.lead")}</p>
              {/* The path is the same for every bill. With one chosen, the
                  step first says where that bill is on it, in the
                  Legislature's own words. */}
              {bill?.status === "found" && bill.latest && (
                <BillCard className="mb-3">
                  <h3>{t("process.billNow", { bill: billNumber })}</h3>
                  <p>
                    {bill.latest.date
                      ? t("bill.latestOn", {
                          action: bill.latest.action,
                          date: tCommon("date", { date: bill.latest.date })
                        })
                      : t("bill.latest", { action: bill.latest.action })}
                  </p>
                  {meaningNote}
                  {sessionNote && <p>{sessionNote}</p>}
                </BillCard>
              )}
              <StageList>
                {chapters.map((chapter, i) => (
                  <li key={i} data-hearing={i === HEARING_STAGE}>
                    <span className="num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <h3>{chapter.title}</h3>
                      <p>{chapter.lead}</p>
                      {acts[i] && (
                        <p className="act">
                          <strong>{t("process.youCan")}</strong> {acts[i]}
                        </p>
                      )}
                      {i === HEARING_STAGE && (
                        <span className="badge-text">
                          {t("process.yourMoment")}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </StageList>
              <p className="note">
                <Internal href="/learn/legislative-process">
                  {t("process.fullGuide")}
                </Internal>
              </p>
              {nav}
            </>
          )}

          {step === "practice" && (
            <>
              {heading(
                onBill
                  ? t("practice.headingBill", { bill: billNumber })
                  : t("practice.heading")
              )}
              <p className="lead-text">
                {onBill
                  ? t("practice.leadBill", { bill: billNumber })
                  : issueName ?? topicName
                  ? t("practice.leadTopic", { topic: issueName ?? topicName })
                  : t("practice.lead")}{" "}
                {t("practice.term")}
              </p>
              <p className="lead-text">
                {t(onBill ? "practice.notSavedBill" : "practice.notSaved")}
              </p>
              <Form onSubmit={e => e.preventDefault()}>
                {/* With a bill chosen, the bill is what it is about. */}
                {!onBill && (
                  <Form.Group className="mb-3" controlId={`${fieldId}-about`}>
                    <Form.Label className="h6">
                      {t("practice.parts.about.label")}
                    </Form.Label>
                    <Form.Text as="p" className="mt-0 mb-2">
                      {t("practice.parts.about.help")}
                    </Form.Text>
                    <Form.Control
                      type="text"
                      value={parts.about}
                      onChange={e => write("about", e.target.value)}
                    />
                  </Form.Group>
                )}
                <Form.Group as="fieldset" className="mb-3">
                  <Form.Label as="legend" className="h6">
                    {t("practice.position")}
                  </Form.Label>
                  {POSITIONS.map(p => (
                    <Form.Check
                      key={p}
                      inline
                      type="radio"
                      name={`${fieldId}-position`}
                      id={`${fieldId}-position-${p}`}
                      label={t(`practice.${p}`)}
                      checked={position === p}
                      onChange={() => {
                        setPosition(p)
                        setCopied(null)
                      }}
                    />
                  ))}
                </Form.Group>
                {/* Why first: it is the part only this person can write,
                    and a sentence of it is enough. */}
                {(["why", "ask", "who"] as const).map(part => (
                  <Form.Group
                    key={part}
                    className="mb-3"
                    controlId={`${fieldId}-${part}`}
                  >
                    <Form.Label className="h6">
                      {t(`practice.parts.${part}.label`)}
                    </Form.Label>
                    <Form.Text as="p" className="mt-0 mb-2">
                      {t(`practice.parts.${part}.help`)}
                    </Form.Text>
                    <Form.Control
                      as="textarea"
                      rows={part === "who" ? 2 : 3}
                      value={parts[part]}
                      onChange={e => write(part, e.target.value)}
                    />
                  </Form.Group>
                ))}
              </Form>
              {letterBlock}
              <p className="note">
                {t(onBill ? "practice.afterBill" : "practice.after")}{" "}
                <Internal href="/learn/testimony">
                  {t("practice.tipsLink")}
                </Internal>
              </p>
              {nav}
            </>
          )}

          {step === "account" && (
            <>
              {heading(t("account.heading"))}
              {authenticated ? (
                <>
                  <p className="lead-text">{t("account.signedIn")}</p>
                  {nav}
                </>
              ) : (
                <>
                  <p className="lead-text">{t("account.lead")}</p>
                  <Actions>
                    <Button onClick={onSignUp}>{t("account.create")}</Button>
                    <Button variant="outline-secondary" onClick={onSignIn}>
                      {t("account.signIn")}
                    </Button>
                  </Actions>
                  <p className="note">
                    <Button
                      variant="link"
                      className="p-0"
                      onClick={onOrgSignUp}
                    >
                      {t("account.org")}
                    </Button>
                  </p>
                  <h3 className="subheading">{t("account.privacyHeading")}</h3>
                  <BulletList>
                    <li>{tAuth("infoStored")}</li>
                    <li>{tAuth("infoShared")}</li>
                    <li>{t("account.privateProfile")}</li>
                    <li>{tAuth("noSale")}</li>
                    <li>{t("account.verify")}</li>
                  </BulletList>
                  <p className="note">
                    <Internal href="/policies/privacy">
                      {t("account.privacyLink")}
                    </Internal>
                  </p>
                  <Actions>
                    <Button variant="outline-secondary" onClick={back}>
                      {t("back")}
                    </Button>
                    <Button variant="link" onClick={() => go("done")}>
                      {t("account.skip")}
                    </Button>
                  </Actions>
                </>
              )}
            </>
          )}

          {step === "legislators" && (
            <>
              {heading(t("legislators.heading"))}
              {authenticated ? (
                <>
                  <p className="lead-text">
                    {t(
                      // Saved, unless a seat the profile had is left as it
                      // was: the note below says which.
                      homeSaved && !onUseHome
                        ? "legislators.savedFromHome"
                        : addressLookup
                        ? "legislators.leadWithLookup"
                        : "legislators.lead"
                    )}
                  </p>
                  {onUseHome && (
                    <div className="mb-3">
                      <p className="mb-2">
                        {t("legislators.homeDiffers", {
                          names: new Intl.ListFormat(i18n?.language ?? "en", {
                            type: "conjunction"
                          }).format(homeNames)
                        })}
                      </p>
                      <Button
                        variant="outline-secondary"
                        size="sm"
                        onClick={onUseHome}
                      >
                        {t("legislators.useHome")}
                      </Button>
                    </div>
                  )}
                  {legislatorPicker}
                  {/* With a bill chosen, whether each of the person's own
                      legislators is on its list of sponsors: what the record
                      says, and no more. */}
                  {bill?.status === "found" && (
                    <>
                      <h3 className="subheading">
                        {t("legislators.onBill", { bill: billNumber })}
                      </h3>
                      {legislators.length > 0 ? (
                        <>
                          <BulletList>
                            {legislators.map(
                              legislator =>
                                legislator.stance && (
                                  <li key={legislator.role}>
                                    {t(`legislators.${legislator.stance}`, {
                                      name: legislator.name,
                                      role: t(`legislators.${legislator.role}`),
                                      bill: billNumber
                                    })}
                                  </li>
                                )
                            )}
                          </BulletList>
                          <p className="note">{t("legislators.stanceNote")}</p>
                        </>
                      ) : (
                        <p className="note mt-0">
                          {t("legislators.pickFirst", { bill: billNumber })}
                        </p>
                      )}
                    </>
                  )}
                  {nav}
                </>
              ) : (
                <>
                  <p className="lead-text">{t("legislators.needAccount")}</p>
                  <Actions>
                    <Button onClick={() => go("account")}>
                      {t("legislators.toAccount")}
                    </Button>
                  </Actions>
                </>
              )}
            </>
          )}

          {step === "follow" && (
            <>
              {heading(t("follow.heading"))}
              {authenticated ? (
                <>
                  <p className="lead-text">{t("follow.lead")}</p>
                  {followPicker}
                  <p className="note">{t("follow.where")}</p>
                  <p className="note">{t("follow.anyTime")}</p>
                  {nav}
                </>
              ) : (
                <>
                  <p className="lead-text">{t("follow.needAccount")}</p>
                  <Actions>
                    <Button onClick={() => go("account")}>
                      {t("legislators.toAccount")}
                    </Button>
                  </Actions>
                </>
              )}
            </>
          )}

          {step === "done" && (
            <>
              {heading(
                authenticated ? t("done.heading") : t("done.headingNoAccount")
              )}
              {/* One thing to do next. For a person with an account it is to
                  take the testimony to the bill's page, or with no bill
                  chosen, to find one; for a person without an account, to
                  make the account. */}
              {authenticated ? (
                <>
                  {emailVerified === false && (
                    <p className="lead-text">{t("done.verify")}</p>
                  )}
                  {billHref ? (
                    <>
                      <p className="lead-text">
                        {t("done.addToBill", { bill: billNumber })}
                      </p>
                      {letterBlock}
                      <Actions>
                        <Internal
                          href={billHref}
                          className="btn btn-primary"
                          {...newTab}
                        >
                          {t("done.toBill", { bill: billNumber })}
                        </Internal>
                      </Actions>
                      <p className="note">{t("done.newTab")}</p>
                    </>
                  ) : (
                    <>
                      <p className="lead-text">{t("done.findBill")}</p>
                      <Actions className="mt-0">
                        <Internal href={billsHref} className="btn btn-primary">
                          {billsLabel}
                        </Internal>
                      </Actions>
                    </>
                  )}
                </>
              ) : (
                <>
                  <p className="lead-text">{t("done.noAccount")}</p>
                  <Actions className="mt-0">
                    <Button onClick={() => go("account")}>
                      {t("account.create")}
                    </Button>
                  </Actions>
                </>
              )}
              <h3 className="subheading">{t("done.next")}</h3>
              <LinkList>
                {/* Whichever of the bill's page and the topic's bills is not
                    already the page's button. */}
                {!authenticated && billHref && (
                  <li>
                    <Internal href={billHref} {...newTab}>
                      {t("done.billPage", { bill: billNumber })}
                    </Internal>
                  </li>
                )}
                {(!authenticated || billHref) && (
                  <li>
                    <Internal href={billsHref}>{billsLabel}</Internal>
                  </li>
                )}
                {showHearings && (
                  <li>
                    <Internal href="/hearings">{t("done.hearings")}</Internal>
                  </li>
                )}
                <li>
                  <Internal href="/testimony">{t("done.testimony")}</Internal>
                </li>
                {authenticated && (
                  <li>
                    <Internal href="/newsfeed">{t("done.newsfeed")}</Internal>
                  </li>
                )}
                {authenticated && (
                  <li>
                    <Internal href="/edit-profile">
                      {t("done.profile")}
                    </Internal>
                  </li>
                )}
                <li>
                  <Internal href="/learn">{t("done.learn")}</Internal>
                </li>
              </LinkList>
              <h3 className="subheading">{t("done.share.heading")}</h3>
              <p className="mb-2">{t("done.share.lead")}</p>
              <Actions className="mt-0">
                <Button variant="outline-secondary" onClick={shareTour}>
                  {t("done.share.button")}
                </Button>
                <span role="status">
                  {shared ? t(`done.share.${shared.how}`) : ""}
                </span>
              </Actions>
              {shared?.how === "failed" && (
                <p className="note mt-2" style={{ overflowWrap: "anywhere" }}>
                  {shared.link}
                </p>
              )}
              <Actions>
                <Button variant="outline-secondary" onClick={back}>
                  {t("back")}
                </Button>
                <Button variant="link" onClick={startOver}>
                  {t("done.startOver")}
                </Button>
              </Actions>
            </>
          )}
        </Card>
      </Top>
    </LearnLayout>
  )
}

/**
 * The chosen bill, loaded from the record its own page reads. Until it
 * arrives the bill is known by its id alone; one that is not there, or does
 * not load, is "missing".
 */
function useTourBill(id: string | null): TourBill | null {
  const [loaded, setLoaded] = useState<{ id: string; bill?: Bill }>()
  useEffect(() => {
    if (!id) return
    let wanted = true
    getBill(currentGeneralCourt, id).then(
      bill => wanted && setLoaded({ id, bill }),
      () => wanted && setLoaded({ id })
    )
    return () => {
      wanted = false
    }
  }, [id])

  if (!id) return null
  const base = { id, court: currentGeneralCourt }
  if (loaded?.id !== id) return { ...base, status: "loading" }
  if (!loaded.bill) return { ...base, status: "missing" }
  const hearing = loaded.bill.nextHearingAt?.toDate()
  // The newest entry in the bill's history is its last, as on its own page.
  const latest = last(loaded.bill.history)
  const primary = loaded.bill.content.PrimarySponsor
  return {
    ...base,
    status: "found",
    title: loaded.bill.content.Title,
    summary: loaded.bill.summary,
    committee: loaded.bill.currentCommittee?.name,
    // A hearing still to come; one already held is the bill's history.
    hearing: hearing && hearing.getTime() >= Date.now() ? hearing : undefined,
    testimonyCount: loaded.bill.testimonyCount,
    positions: {
      endorse: loaded.bill.endorseCount ?? 0,
      oppose: loaded.bill.opposeCount ?? 0,
      neutral: loaded.bill.neutralCount ?? 0
    },
    latest: latest?.Action
      ? {
          action: plainAction(latest.Action),
          date: latest.Date ? new Date(latest.Date) : undefined
        }
      : undefined,
    sponsor: primary?.Name,
    sponsorId: primary?.Id,
    // The bill lists its lead sponsor among those signed on; here they are
    // the others.
    cosponsorIds: (loaded.bill.content.Cosponsors ?? [])
      .map(member => member.Id)
      .filter(id => id !== primary?.Id),
    // The bill keeps its hearings as the events' ids, "hearing-5349".
    hearingIds: (loaded.bill.hearingIds ?? [])
      .map(id => Number(id.replace(/^hearing-/, "")))
      .filter(id => Number.isInteger(id) && id > 0)
  }
}

/** Where the bill's list of sponsors has a legislator, by member code. */
const stanceOn = (bill: TourBill, memberId: string) =>
  memberId === bill.sponsorId
    ? ("sponsor" as const)
    : bill.cosponsorIds?.includes(memberId)
    ? ("cosponsor" as const)
    : ("none" as const)

/** The bill search: its own chunk, loaded when the tour reaches the step. */
const BillPicker = dynamic(() => import("./BillPicker"), { ssr: false })
/** The issues, a hearing's bills and what was said at a hearing: their own
 * chunks too, since each asks the search server or reads a transcript. */
const IssuePicker = dynamic(() => import("./IssuePicker"), { ssr: false })
const HearingBills = dynamic(() => import("./HearingBills"), { ssr: false })
const HearingVoices = dynamic(() => import("./HearingVoices"), { ssr: false })
/** The address box, and the bills from a person's legislators and about
 * their town: their own chunks too, with the list of legislators and the
 * search. */
const HomeLookup = dynamic(() => import("./HomeLookup"), { ssr: false })
const LegislatorBills = dynamic(
  () => import("./LocalBills").then(m => m.LegislatorBills),
  { ssr: false }
)
const TownBills = dynamic(() => import("./LocalBills").then(m => m.TownBills), {
  ssr: false
})

/** Two seats as the profile keeps them, or null where neither is known. */
const seatsOf = (
  representative?: ProfileMember | null,
  senator?: ProfileMember | null
): Seats | null =>
  representative || senator
    ? { representative: representative ?? null, senator: senator ?? null }
    : null

const sameSeats = (a: Seats | null, b: Seats | null) =>
  (a?.representative?.id ?? null) === (b?.representative?.id ?? null) &&
  (a?.senator?.id ?? null) === (b?.senator?.id ?? null)

/** The guided sign-up with the site's own sign-up, bill search and legislator
 * pickers. */
export function GuidedSignUp() {
  const dispatch = useAppDispatch()
  const { authenticated, user } = useAuth()
  const { hearingsAndTranscriptions, legislatorAddressLookup } = useFlags()
  const router = useRouter()
  const {
    step: stepNamed,
    topic: topicNamed,
    issue: issueNamed,
    hearing: hearingNamed,
    bill: billNamed,
    ...others
  } = router.query
  // The step that asks where a person lives is there only with the lookup on.
  const step =
    isStep(stepNamed) && stepsOf(legislatorAddressLookup).includes(stepNamed)
      ? stepNamed
      : "welcome"
  const topic = isTopic(topicNamed) ? topicNamed : null
  const issue = isIssue(issueNamed) ? issueNamed : null
  const hearing = hearingFrom(hearingNamed)
  const billId = billIdFrom(billNamed)
  const bill = useTourBill(billId)
  // The hearing to quote for the chosen bill: the one the person came
  // through if the bill was on it, and otherwise the last one the bill lists.
  // A bill that lists none, such as a committee's new draft, has none.
  const billHearing =
    bill?.status !== "found"
      ? null
      : typeof hearing === "number" && bill.hearingIds?.includes(hearing)
      ? hearing
      : last(bill.hearingIds) ?? null
  // People or organizations a facilitator's link suggests following
  // (?follow=id,id). Left in the address with the rest, so they stay there
  // from step to step.
  const suggested = followIdsFrom(router.query.follow)

  // What the address a person typed found: their legislators and their city
  // or town. It is kept here while the tour is open, and not in the page's
  // address or anywhere else: a reload forgets it. Only the two legislators
  // are ever saved, to the profile, once there is an account.
  const [home, setHome] = useState<LegislatorLookupResult | null>(null)
  // Whether the person has been to that step: a part of an issue leads there
  // first, and straight to its bills after.
  const [homeVisited, setHomeVisited] = useState(false)
  useEffect(() => {
    if (step === "home") setHomeVisited(true)
  }, [step])
  const afterTopic: Step =
    legislatorAddressLookup && !homeVisited ? "home" : "bill"

  const profileHook = useProfile()
  const { profile } = profileHook
  const saved = authenticated
    ? seatsOf(profile?.representative, profile?.senator)
    : null
  const found = home
    ? seatsOf(home.representative.member, home.senator.member)
    : null
  // The legislators the bill step's lists are about: the address just typed,
  // or else those saved to the profile.
  const seats = found ?? saved

  // Once there is an account, the legislators found from the address fill
  // the profile's empty seats, once for each address. Seats the profile
  // already has are left alone; the legislators step offers to replace them.
  const [homeSaved, setHomeSaved] = useState(false)
  const savedFor = useRef<LegislatorLookupResult | null>(null)
  useEffect(() => {
    // The profile counts as loading until its record exists, which for a new
    // account is a moment after signing up.
    if (!authenticated || !home || profileHook.loading) return
    if (savedFor.current === home) return
    savedFor.current = home
    const saves = [
      home.representative.member && !profile?.representative
        ? profileHook.updateRep?.(home.representative.member)
        : null,
      home.senator.member && !profile?.senator
        ? profileHook.updateSenator?.(home.senator.member)
        : null
    ].filter(Boolean)
    if (saves.length > 0)
      Promise.all(saves).then(
        () => setHomeSaved(true),
        () => setHomeSaved(false)
      )
    // Only when the account, the address or the profile's record arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, home, profileHook.loading])
  const replaceWithHome =
    authenticated &&
    !profileHook.loading &&
    found &&
    saved &&
    !sameSeats(found, saved)
      ? () => {
          void Promise.all([
            profileHook.updateRep?.(found.representative),
            profileHook.updateSenator?.(found.senator)
          ]).then(() => setHomeSaved(true))
        }
      : undefined
  const homeNames = found
    ? [found.representative, found.senator].flatMap(member =>
        member ? [member.name] : []
      )
    : undefined

  // The person's own legislators and whether each is on the chosen bill's
  // list of sponsors: those saved to the profile once there is an account
  // with them, and before that those the address found.
  const legislators: TourLegislator[] = (
    ["representative", "senator"] as const
  ).flatMap(role => {
    const member = (saved ?? found)?.[role]
    return member
      ? [
          {
            role,
            name: member.name,
            stance: bill?.status === "found" ? stanceOn(bill, member.id) : null
          }
        ]
      : []
  })

  // The step, the topic, the issue and its part, and the bill are kept in the
  // address. A new step is a new entry in the browser's history, so Back and
  // Forward move a step at a time rather than out of the tour; a reload stays
  // where it is; and the link in the verification email, which leads back to
  // the address it was sent from, returns to the account step. A facilitator
  // can share a link that names the session's issue, hearing and bill
  // (?issue=housing&hearing=5367&bill=H1234). Whatever else the address
  // carries (such as ?guidedSignUp=enabled, or the profiles to suggest
  // following, ?follow=…) is kept.
  const change: GuidedSignUpViewProps["onChange"] = to => {
    const toStep = to.step ?? step
    const toTopic = to.topic === undefined ? topic : to.topic
    const toIssue = to.issue === undefined ? issue : to.issue
    const toHearing = to.hearing === undefined ? hearing : to.hearing
    const toBill = to.bill === undefined ? billId : to.bill
    const url = {
      pathname: router.pathname,
      query: {
        ...others,
        ...(toStep !== "welcome" && { step: toStep }),
        ...(toTopic && { topic: toTopic }),
        ...(toIssue && { issue: toIssue }),
        ...(toHearing && { hearing: String(toHearing) }),
        ...(toBill && { bill: toBill })
      }
    }
    // Shallow, so the page is not fetched again; and without the router's
    // scroll to the top of the page, since the tour scrolls to its own top.
    const options = { shallow: true, scroll: false }
    if (toStep === step) router.replace(url, undefined, options)
    else router.push(url, undefined, options)
  }

  return (
    <GuidedSignUpView
      step={step}
      topic={topic}
      issue={issue}
      hearing={hearing}
      bill={bill}
      onChange={change}
      issuePicker={
        <IssuePicker
          topic={topic}
          issue={issue}
          // Another issue, or another part of one, is a fresh start on its
          // bills.
          onIssue={key => change({ issue: key, hearing: null, bill: null })}
          onHearing={id =>
            change({ step: afterTopic, hearing: id, bill: null })
          }
          onSearch={() =>
            change({ step: afterTopic, hearing: null, bill: null })
          }
        />
      }
      hearingBills={
        hearing ? (
          <HearingBills
            issue={issue}
            hearing={hearing}
            seats={seats}
            onChoose={id => change({ bill: id })}
            onBack={() => change({ step: "topic", hearing: null })}
          />
        ) : null
      }
      billPicker={
        <BillPicker
          topic={topic}
          seats={seats}
          onChoose={id => change({ bill: id })}
        />
      }
      hearingVoices={
        bill && billHearing ? (
          <HearingVoices billId={bill.id} hearingId={billHearing} />
        ) : null
      }
      billVoices={
        bill?.status === "found" ? (
          <BillVoices bill={{ id: bill.id, court: bill.court }} />
        ) : null
      }
      legislators={legislators}
      authenticated={authenticated}
      emailVerified={user?.emailVerified}
      onSignUp={() => dispatch(authStepChanged("userSignUp"))}
      onSignIn={() => dispatch(authStepChanged("signIn"))}
      onOrgSignUp={() => dispatch(authStepChanged("orgSignUp"))}
      legislatorPicker={authenticated ? <YourLegislators /> : null}
      homeLookup={
        legislatorAddressLookup ? (
          <HomeLookup found={home} onFound={setHome} />
        ) : null
      }
      legislatorBills={
        seats ? (
          <LegislatorBills
            seats={seats}
            issue={issue}
            // The topic the chosen issue is listed under, or the one chosen.
            topic={issue ? issueOf(issue).topic : topic}
            onChoose={id => change({ bill: id })}
          />
        ) : null
      }
      townBills={
        home?.municipality ? (
          <TownBills
            municipality={home.municipality}
            seats={seats}
            onChoose={id => change({ bill: id })}
          />
        ) : null
      }
      homeSaved={homeSaved}
      onUseHome={replaceWithHome}
      homeNames={homeNames}
      followPicker={
        authenticated ? (
          <FollowPicker
            bill={
              bill?.status === "found"
                ? { id: bill.id, court: bill.court }
                : null
            }
            suggested={suggested}
          />
        ) : null
      }
      showHearings={hearingsAndTranscriptions}
      addressLookup={legislatorAddressLookup}
    />
  )
}
