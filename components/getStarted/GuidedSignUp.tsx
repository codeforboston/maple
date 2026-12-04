import { useRouter } from "next/router"
import { useTranslation } from "next-i18next"
import { ReactNode, useEffect, useId, useRef, useState } from "react"
import styled from "styled-components"
import { authStepChanged, useAuth } from "components/auth/redux"
import { Button, Form } from "components/bootstrap"
import { YourLegislators } from "components/EditProfilePage/YourLegislators"
import { useFlags } from "components/featureFlags"
import { useAppDispatch } from "components/hooks"
import { TOPIC_KEYS, topicBillsHref } from "components/homepage/topicSubtopics"
import type { TopicKey } from "components/homepage/TopicChips"
import { CheckIcon } from "components/learn/icons"
import LearnHeader from "components/learn/LearnHeader"
import LearnLayout from "components/learn/LearnLayout"
import { Internal, maple } from "components/links"
import { currentGeneralCourt } from "functions/src/shared"

/** The steps in order. The welcome opens the tour and "done" closes it;
 * neither is counted in the progress line. */
export const STEPS = [
  "welcome",
  "topic",
  "process",
  "practice",
  "account",
  "legislators",
  "done"
] as const
export type Step = (typeof STEPS)[number]

/** The numbered steps, as the welcome lists them. */
const NUMBERED: readonly Step[] = STEPS.slice(1, -1)

export const isStep = (value: unknown): value is Step =>
  STEPS.includes(value as Step)

export const isTopic = (value: unknown): value is TopicKey =>
  TOPIC_KEYS.includes(value as TopicKey)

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

const TopicGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  gap: 0.75rem;

  @media (min-width: 48rem) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
`

/** A topic to choose. Chosen, it is filled and carries a check, so it reads
 * as chosen without colour alone. Hovering only tints it, and only where
 * there is a pointer to hover with: on a phone a tap leaves "hover" behind,
 * which a filled hover would show as a second choice. */
const TopicButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  min-height: 3.5rem;
  padding: 0.625rem 0.75rem;
  border: 2px solid var(--maple-brand-primary);
  border-radius: var(--maple-radius-lg);
  background: var(--maple-surface-base);
  color: var(--maple-brand-primary);
  font-weight: 700;
  line-height: 1.25;
  text-align: center;

  &[aria-pressed="true"] {
    background: var(--maple-brand-primary);
    color: var(--maple-text-inverse);
  }
  @media (hover: hover) {
    &[aria-pressed="false"]:hover {
      background: var(--maple-color-blue-subtle-bg);
    }
  }
  &:focus-visible {
    outline: 2px solid var(--maple-brand-primary);
    outline-offset: 2px;
  }
  svg {
    flex: none;
    font-size: 1.125rem;
  }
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
  /** Asks for another step, another topic, or both. */
  onChange: (to: { step?: Step; topic?: TopicKey | null }) => void
  authenticated: boolean
  /** False when the signed-in person has not yet confirmed their email. */
  emailVerified?: boolean
  onSignUp: () => void
  onSignIn: () => void
  onOrgSignUp: () => void
  /** The pickers for a representative and a senator, shown once signed in. */
  legislatorPicker: ReactNode
  /** Whether the hearings page is on, to link to it at the end. */
  showHearings?: boolean
}

/**
 * The guided sign-up, a step at a time: a topic, how a bill becomes law,
 * practice testimony, then the account and the legislators. Its stages of the
 * process come from the Learn page's text (learn.json), its topics from the
 * homepage's and its privacy lines from the sign-up's (auth.json), so there
 * is one copy of each. Creating the account opens the site's own sign-up;
 * this view only asks for it.
 */
export function GuidedSignUpView({
  step,
  topic,
  onChange,
  authenticated,
  emailVerified,
  onSignUp,
  onSignIn,
  onOrgSignUp,
  legislatorPicker,
  showHearings = false
}: GuidedSignUpViewProps) {
  const { t } = useTranslation("getStarted")
  const { t: tLearn } = useTranslation("learn")
  const { t: tHome } = useTranslation("homepage")
  const { t: tAuth } = useTranslation("auth")
  // What is typed in the practice step lives here and nowhere else: it is
  // kept while the tour is open and is never stored or sent.
  const [position, setPosition] = useState<Position | null>(null)
  const [parts, setParts] = useState(NO_PARTS)
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null)
  const fieldId = useId()
  const topRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const letterRef = useRef<HTMLDivElement>(null)
  const firstStep = useRef(true)

  const index = STEPS.indexOf(step)
  const numbered = NUMBERED.indexOf(step)
  const go = (to: Step) => onChange({ step: to })
  const next = () => go(STEPS[Math.min(index + 1, STEPS.length - 1)])
  const back = () => go(STEPS[Math.max(index - 1, 0)])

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

  const welcomeItems = t("welcome.items", { returnObjects: true }) as string[]
  const chapters = tLearn("process.chapters", {
    returnObjects: true
  }) as Chapter[]
  const topicName = topic ? tHome(`topics.${topic}`) : null
  // Where the tour sends a person to find a bill: the chosen topic's bills,
  // or all of them.
  const billsHref = topic
    ? topicBillsHref(topic, currentGeneralCourt)
    : maple.billSearch()
  const billsLabel = topicName
    ? t("done.topicBills", { topic: topicName })
    : t("done.allBills")

  // The practice letter: where the person stands, why, what they want done,
  // then who they are, as a letter is signed.
  const letter = [
    t(`practice.letter.${position ?? "neutral"}`, {
      about: parts.about.trim() || t("practice.letter.thisBill")
    }),
    parts.why.trim(),
    parts.ask.trim(),
    parts.who.trim()
  ].filter(Boolean)
  const hasLetter =
    position !== null || PARTS.some(part => parts[part].trim() !== "")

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

  const startOver = () => {
    setPosition(null)
    setParts(NO_PARTS)
    setCopied(null)
    onChange({ step: "welcome", topic: null })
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
                  total: NUMBERED.length
                })}
              </p>
              <div className="track" aria-hidden="true">
                <div
                  className="bar"
                  style={{
                    width: `${((numbered + 1) / NUMBERED.length) * 100}%`
                  }}
                />
              </div>
            </Progress>
          )}

          {step === "welcome" && (
            <>
              {heading(t("welcome.heading"))}
              <p className="lead-text">{t("welcome.what")}</p>
              <PlainList>
                {welcomeItems.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </PlainList>
              <p className="note">{t("welcome.note")}</p>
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
              <p className="lead-text">{t("topic.lead")}</p>
              <TopicGrid role="group" aria-labelledby={`${fieldId}-heading`}>
                {TOPIC_KEYS.map(key => (
                  <TopicButton
                    key={key}
                    type="button"
                    aria-pressed={topic === key}
                    onClick={() =>
                      onChange({ topic: topic === key ? null : key })
                    }
                  >
                    {topic === key && <CheckIcon aria-hidden="true" />}
                    {tHome(`topics.${key}`)}
                  </TopicButton>
                ))}
              </TopicGrid>
              {nav}
            </>
          )}

          {step === "process" && (
            <>
              {heading(t("process.heading"))}
              <p className="lead-text">{tLearn("process.subhead")}</p>
              <StageList>
                {chapters.map((chapter, i) => (
                  <li key={i} data-hearing={i === HEARING_STAGE}>
                    <span className="num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <h3>{chapter.title}</h3>
                      <p>{chapter.lead}</p>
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
              {heading(t("practice.heading"))}
              <p className="lead-text">
                {topicName
                  ? t("practice.leadTopic", { topic: topicName })
                  : t("practice.lead")}{" "}
                {t("practice.notSaved")}
              </p>
              <Form onSubmit={e => e.preventDefault()}>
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
                {(["who", "why", "ask"] as const).map(part => (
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
              {hasLetter && (
                <section aria-labelledby={`${fieldId}-letter`}>
                  <h3 className="subheading" id={`${fieldId}-letter`}>
                    {t("practice.letter.heading")}
                  </h3>
                  <Letter ref={letterRef}>
                    {letter.map((paragraph, i) => (
                      <p key={i}>{paragraph}</p>
                    ))}
                  </Letter>
                  <Actions className="mt-2">
                    <Button
                      variant="outline-secondary"
                      size="sm"
                      onClick={copyLetter}
                    >
                      {t("practice.letter.copy")}
                    </Button>
                    <span role="status">
                      {copied ? t(`practice.letter.${copied}`) : ""}
                    </span>
                  </Actions>
                </section>
              )}
              <p className="note">
                {t("practice.after")}{" "}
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
                  <p className="lead-text">{t("legislators.lead")}</p>
                  {legislatorPicker}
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

          {step === "done" && (
            <>
              {heading(
                authenticated ? t("done.heading") : t("done.headingNoAccount")
              )}
              {/* One thing to do next: for a person with an account, find a
                  bill; for one without, make the account. */}
              {authenticated ? (
                <>
                  {emailVerified === false && (
                    <p className="lead-text">{t("done.verify")}</p>
                  )}
                  <p className="lead-text">{t("done.findBill")}</p>
                  <Actions className="mt-0">
                    <Internal href={billsHref} className="btn btn-primary">
                      {billsLabel}
                    </Internal>
                  </Actions>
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
                {!authenticated && (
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
                    <Internal href="/edit-profile">
                      {t("done.profile")}
                    </Internal>
                  </li>
                )}
                <li>
                  <Internal href="/learn">{t("done.learn")}</Internal>
                </li>
              </LinkList>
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

/** The guided sign-up with the site's own sign-up and legislator pickers. */
export function GuidedSignUp() {
  const dispatch = useAppDispatch()
  const { authenticated, user } = useAuth()
  const { hearingsAndTranscriptions } = useFlags()
  const router = useRouter()
  const { step: stepNamed, topic: topicNamed, ...others } = router.query
  const step = isStep(stepNamed) ? stepNamed : "welcome"
  const topic = isTopic(topicNamed) ? topicNamed : null

  // The step and the topic are kept in the address. A new step is a new entry
  // in the browser's history, so Back and Forward move a step at a time
  // rather than out of the tour; a reload stays where it is; and the link in
  // the verification email, which leads back to the address it was sent
  // from, returns to the account step. Whatever else the address carries
  // (such as ?guidedSignUp=enabled) is kept.
  const change: GuidedSignUpViewProps["onChange"] = to => {
    const toStep = to.step ?? step
    const toTopic = to.topic === undefined ? topic : to.topic
    const url = {
      pathname: router.pathname,
      query: {
        ...others,
        ...(toStep !== "welcome" && { step: toStep }),
        ...(toTopic && { topic: toTopic })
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
      onChange={change}
      authenticated={authenticated}
      emailVerified={user?.emailVerified}
      onSignUp={() => dispatch(authStepChanged("userSignUp"))}
      onSignIn={() => dispatch(authStepChanged("signIn"))}
      onOrgSignUp={() => dispatch(authStepChanged("orgSignUp"))}
      legislatorPicker={authenticated ? <YourLegislators /> : null}
      showHearings={hearingsAndTranscriptions}
    />
  )
}
