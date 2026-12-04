import { useTranslation } from "next-i18next"
import { ReactNode, useEffect, useId, useState } from "react"
import styled from "styled-components"
import { authStepChanged, useAuth } from "components/auth/redux"
import { Button, Form } from "components/bootstrap"
import { YourLegislators } from "components/EditProfilePage/YourLegislators"
import { useAppDispatch } from "components/hooks"
import { TOPIC_KEYS, topicBillsHref } from "components/homepage/topicSubtopics"
import type { TopicKey } from "components/homepage/TopicChips"
import LearnHeader from "components/learn/LearnHeader"
import LearnLayout from "components/learn/LearnLayout"
import { Internal, maple } from "components/links"
import { currentGeneralCourt } from "functions/src/shared"

/** The steps in order. "done" closes the tour and is not counted in the
 * progress line. */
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

/** The stage of the legislative process (learn.json's process.chapters) where
 * the public testifies: the public hearing. */
const HEARING_STAGE = 2

/** The parts of a letter the practice step asks for, from the five in
 * learn.json's writingTips.include.items: who you are, why you care and what
 * you want done. The bill and the position are the first two. */
const PRACTICE_PARTS = [2, 3, 4]

const POSITIONS = ["endorse", "neutral", "oppose"] as const

type Chapter = { title: string; lead: string }
type LetterPart = { title: string; body: string }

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
  .lead-text {
    margin: 0 0 1.25rem;
    color: var(--maple-text-body);
  }
  .note {
    margin: 1.25rem 0 0;
    font-size: 0.9375rem;
    color: var(--maple-text-body);
  }
`

const Progress = styled.p`
  margin: 0 0 0.75rem;
  font-size: 0.8125rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--maple-text-muted);
`

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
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

const TopicGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;

  @media (min-width: 48rem) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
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

const LinkList = styled.ul`
  margin: 0;
  padding-left: 1.25rem;
  display: grid;
  row-gap: 0.5rem;
`

export type GuidedSignUpViewProps = {
  authenticated: boolean
  /** False when the signed-in person has not yet confirmed their email. */
  emailVerified?: boolean
  onSignUp: () => void
  onSignIn: () => void
  onOrgSignUp: () => void
  /** The pickers for a representative and a senator, shown once signed in. */
  legislatorPicker: ReactNode
  initialStep?: Step
}

/**
 * The guided sign-up, a step at a time: a topic, how a bill becomes law,
 * practice testimony, then the account and the legislators. Its civics come
 * from the Learn pages' text (learn.json) and its topics from the homepage's,
 * so there is one copy of each. Creating the account opens the site's own
 * sign-up; this view only asks for it.
 */
export function GuidedSignUpView({
  authenticated,
  emailVerified,
  onSignUp,
  onSignIn,
  onOrgSignUp,
  legislatorPicker,
  initialStep = "welcome"
}: GuidedSignUpViewProps) {
  const { t } = useTranslation("getStarted")
  const { t: tLearn } = useTranslation("learn")
  const { t: tHome } = useTranslation("homepage")
  const [step, setStep] = useState<Step>(initialStep)
  const [topic, setTopic] = useState<TopicKey | null>(null)
  const [position, setPosition] = useState<string | null>(null)
  const fieldId = useId()

  const index = STEPS.indexOf(step)
  const go = (to: Step) => setStep(to)
  const next = () => go(STEPS[Math.min(index + 1, STEPS.length - 1)])
  const back = () => go(STEPS[Math.max(index - 1, 0)])

  // Signing up or in from the account step moves on to the legislators.
  useEffect(() => {
    if (authenticated && step === "account") setStep("legislators")
    // Only when the person signs in, not each time they return to the step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated])

  const welcomeItems = t("welcome.items", { returnObjects: true }) as string[]
  const chapters = tLearn("process.chapters", {
    returnObjects: true
  }) as Chapter[]
  const letterParts = tLearn("writingTips.include.items", {
    returnObjects: true
  }) as LetterPart[]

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
      <LearnHeader title={t("title")} subhead={t("subhead")} />
      <Card aria-labelledby={`${fieldId}-heading`}>
        {step !== "done" && (
          <Progress>
            {t("progress", { current: index + 1, total: STEPS.length - 1 })}
          </Progress>
        )}

        {step === "welcome" && (
          <>
            <h2 id={`${fieldId}-heading`}>{t("welcome.heading")}</h2>
            <PlainList>
              {welcomeItems.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </PlainList>
            <p className="note">{t("welcome.note")}</p>
            <Actions>
              <Button onClick={next}>{t("welcome.start")}</Button>
            </Actions>
          </>
        )}

        {step === "topic" && (
          <>
            <h2 id={`${fieldId}-heading`}>{t("topic.heading")}</h2>
            <p className="lead-text">{t("topic.lead")}</p>
            <TopicGrid role="group" aria-labelledby={`${fieldId}-heading`}>
              {TOPIC_KEYS.map(key => (
                <Button
                  key={key}
                  variant={topic === key ? "primary" : "outline-secondary"}
                  aria-pressed={topic === key}
                  onClick={() => setTopic(topic === key ? null : key)}
                >
                  {tHome(`topics.${key}`)}
                </Button>
              ))}
            </TopicGrid>
            {nav}
          </>
        )}

        {step === "process" && (
          <>
            <h2 id={`${fieldId}-heading`}>{t("process.heading")}</h2>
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
            <h2 id={`${fieldId}-heading`}>{t("practice.heading")}</h2>
            <p className="lead-text">{t("practice.lead")}</p>
            <Form onSubmit={e => e.preventDefault()}>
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
                    onChange={() => setPosition(p)}
                  />
                ))}
              </Form.Group>
              {PRACTICE_PARTS.map(i => {
                const part = letterParts[i]
                if (!part) return null
                return (
                  <Form.Group
                    key={i}
                    className="mb-3"
                    controlId={`${fieldId}-part-${i}`}
                  >
                    <Form.Label className="h6">{part.title}</Form.Label>
                    <Form.Text as="p" className="mt-0 mb-2">
                      {part.body}
                    </Form.Text>
                    <Form.Control as="textarea" rows={3} />
                  </Form.Group>
                )
              })}
            </Form>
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
            <h2 id={`${fieldId}-heading`}>{t("account.heading")}</h2>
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
                  <Button variant="link" className="p-0" onClick={onOrgSignUp}>
                    {t("account.org")}
                  </Button>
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
            <h2 id={`${fieldId}-heading`}>{t("legislators.heading")}</h2>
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
            <h2 id={`${fieldId}-heading`}>{t("done.heading")}</h2>
            {authenticated && emailVerified === false && (
              <p className="lead-text">{t("done.verify")}</p>
            )}
            <h3 className="h6">{t("done.next")}</h3>
            <LinkList>
              <li>
                {topic ? (
                  <Internal href={topicBillsHref(topic, currentGeneralCourt)}>
                    {t("done.topicBills", {
                      topic: tHome(`topics.${topic}`)
                    })}
                  </Internal>
                ) : (
                  <Internal href={maple.billSearch()}>
                    {t("done.allBills")}
                  </Internal>
                )}
              </li>
              {authenticated && (
                <li>
                  <Internal href="/edit-profile">{t("done.profile")}</Internal>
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
            </Actions>
          </>
        )}
      </Card>
    </LearnLayout>
  )
}

/** The guided sign-up with the site's own sign-up and legislator pickers. */
export function GuidedSignUp() {
  const dispatch = useAppDispatch()
  const { authenticated, user } = useAuth()
  return (
    <GuidedSignUpView
      authenticated={authenticated}
      emailVerified={user?.emailVerified}
      onSignUp={() => dispatch(authStepChanged("userSignUp"))}
      onSignIn={() => dispatch(authStepChanged("signIn"))}
      onOrgSignUp={() => dispatch(authStepChanged("orgSignUp"))}
      legislatorPicker={authenticated ? <YourLegislators /> : null}
    />
  )
}
