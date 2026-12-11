import "@testing-library/jest-dom"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useRouter } from "next/router"
import qs from "qs"
import { useState } from "react"
import { useAuth } from "components/auth/redux"
import { getBill } from "components/db/bills"
import { useProfile } from "components/db/profile"
import { useAppDispatch } from "components/hooks"
import type { TopicKey } from "components/homepage/TopicChips"
import { TOPIC_KEYS, topicBillsHref } from "components/homepage/topicSubtopics"
import {
  pathToSearchState,
  searchStateToUrl
} from "components/search/routingHelpers"
import { currentGeneralCourt } from "functions/src/shared"
import {
  billIdFrom,
  followIdsFrom,
  hearingFrom,
  meaningOf,
  plainAction,
  GuidedSignUp,
  GuidedSignUpView,
  GuidedSignUpViewProps,
  sessionEnd,
  Step,
  TourBill
} from "./GuidedSignUp"
import type { IssueKey } from "./issues"

// The view takes the sign-up and the pickers as props; the pieces that reach
// Firebase are not loaded here.
jest.mock("components/auth/redux", () => ({
  authStepChanged: jest.fn(),
  useAuth: jest.fn()
}))
jest.mock("components/hooks", () => ({ useAppDispatch: jest.fn() }))
jest.mock("components/EditProfilePage/YourLegislators", () => ({
  YourLegislators: () => null
}))
// The flags a test switches on, such as the address lookup.
let mockFlags: Record<string, boolean> = {}
jest.mock("components/featureFlags", () => ({
  useFlags: () => ({ hearingsAndTranscriptions: false, ...mockFlags })
}))
// What the address box finds, in the stand-in for it below: an address in
// Newton, its representative and its senator.
const mockFound = {
  address: "1000 COMMONWEALTH AVE, NEWTON, MA, 02459",
  municipality: "NEWTON",
  representative: {
    district: "12th Middlesex",
    member: { id: "REP1", district: "12th Middlesex", name: "Rep Example" }
  },
  senator: {
    district: "Middlesex and Suffolk",
    member: {
      id: "SEN1",
      district: "Middlesex and Suffolk",
      name: "Sen Example"
    }
  }
}
jest.mock("next/router", () => ({ useRouter: jest.fn() }))
jest.mock("components/db/bills", () => ({ getBill: jest.fn() }))
jest.mock("components/db/profile", () => ({ useProfile: jest.fn() }))
// What people have said about the bill is read from Firebase. On the page a
// stand-in shows what it was handed.
jest.mock("./BillVoices", () => ({
  __esModule: true,
  default: (props: object) => {
    const { createElement } = jest.requireActual("react")
    return createElement(
      "div",
      { "data-testid": "bill-voices" },
      JSON.stringify(props)
    )
  }
}))
// What to follow reaches Firebase too. On the page a stand-in shows what it
// was handed.
jest.mock("./FollowPicker", () => ({
  __esModule: true,
  default: (props: object) => {
    const { createElement } = jest.requireActual("react")
    return createElement(
      "div",
      { "data-testid": "follow-picker" },
      JSON.stringify(props)
    )
  }
}))
// The bill search, the issues, a hearing's bills and what was said at a
// hearing are their own chunks, with the search libraries. On the page a
// stand-in takes the place of each, told apart by the file it would load:
// the search chooses H100; the issues choose housing, hearing 5367 or the
// search; a hearing's bills choose H200 or go back; and each shows what else
// it was handed.
jest.mock("next/dynamic", () => (load: () => unknown) => {
  const { createElement } = jest.requireActual("react")
  const file = String(load)
  const handed = (testid: string, props: object) =>
    createElement("div", { "data-testid": testid }, JSON.stringify(props))
  const button = (name: string, onClick: () => void) =>
    createElement("button", { onClick }, name)
  if (file.includes("IssuePicker"))
    return ({ onIssue, onHearing, onSearch, ...props }: any) =>
      createElement(
        "div",
        null,
        handed("issue-picker", props),
        button("stub.issue", () => onIssue("housing")),
        button("stub.hearing", () => onHearing(5367)),
        button("stub.search", () => onSearch())
      )
  if (file.includes("HearingBills"))
    return ({ onChoose, onBack, ...props }: any) =>
      createElement(
        "div",
        null,
        handed("hearing-bills", props),
        button("stub.heard", () => onChoose("H200")),
        button("stub.groups", () => onBack())
      )
  if (file.includes("HearingVoices"))
    return (props: object) => handed("hearing-voices", props)
  if (file.includes("HomeLookup"))
    return ({ onFound, ...props }: any) =>
      createElement(
        "div",
        null,
        handed("home-lookup", props),
        button("stub.home", () => onFound(mockFound))
      )
  if (file.includes("LegislatorBills"))
    return ({ onChoose, ...props }: any) => handed("legislator-bills", props)
  if (file.includes("TownBills"))
    return ({ onChoose, ...props }: any) => handed("town-bills", props)
  return ({ onChoose }: { onChoose: (id: string) => void }) =>
    button("stub.pick", () => onChoose("H100"))
})

jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    // A key as itself; with values to fill in, "key(value,value)".
    t: (key: string, opts?: Record<string, unknown>) => {
      if (!opts) return key
      if (!opts.returnObjects) return `${key}(${Object.values(opts).join(",")})`
      // The lists the view reads: the welcome's seven lines (eight with the
      // step that asks where a person lives), the process's six stages, and
      // what a person can do at each stage.
      if (key === "welcome.items")
        return Array.from({ length: 7 }, (_, i) => `${key}.${i}`)
      if (key === "process.acts")
        return Array.from({ length: 6 }, (_, i) => `${key}.${i}`)
      return Array.from({ length: 6 }, (_, i) => ({
        title: `chapter.${i}.title`,
        lead: `chapter.${i}.lead`
      }))
    }
  })
}))

/** What the stand-ins for the bill search, the issues and a hearing's bills
 * are called: a button each. */
const PICK = "stub.pick"
const ISSUE = "stub.issue"
const HEARING = "stub.hearing"
const HEARD = "stub.heard"

/** A bill as the page hands it to the view once it has loaded. */
const BILL: TourBill = {
  id: "H100",
  court: 194,
  status: "found",
  title: "An Act relative to testing",
  summary: "It tests things.",
  committee: "Joint Committee on Tests",
  hearing: new Date("2040-03-05T15:00:00Z"),
  testimonyCount: 3,
  positions: { endorse: 2, oppose: 1, neutral: 0 },
  latest: {
    action: "Hearing scheduled for 03/05/2040",
    date: new Date("2026-02-10T12:00:00Z")
  },
  sponsor: "Pat Example",
  sponsorId: "PAT1",
  cosponsorIds: ["SAM2", "LEE3"]
}

/** A day in the middle of the bill's session, when nothing is ending. */
const MIDSESSION = new Date(2026, 1, 15)

/** The view with a stand-in for the page, which keeps the step, the topic,
 * the issue and its hearing, and the bill (the page keeps them in its
 * address, and loads the bill). `step`, `topic`, `issue`, `hearing` and
 * `bill` are where it opens. Its bill search is one button, which chooses
 * H100; its issues are two, which choose housing and hearing 5367; and a
 * hearing's bills are one, which chooses H200. */
const Tour = ({
  step = "welcome",
  topic = null,
  issue = null,
  hearing = null,
  bill = null,
  ...props
}: Partial<GuidedSignUpViewProps>) => {
  const [at, setAt] = useState<{
    step: Step
    topic: TopicKey | null
    issue: IssueKey | null
    hearing: number | "all" | null
    bill: TourBill | null
  }>({ step, topic, issue, hearing, bill })
  const onChange: GuidedSignUpViewProps["onChange"] = to =>
    setAt(was => ({
      step: to.step ?? was.step,
      topic: to.topic === undefined ? was.topic : to.topic,
      issue: to.issue === undefined ? was.issue : to.issue,
      hearing: to.hearing === undefined ? was.hearing : to.hearing,
      bill:
        to.bill === undefined
          ? was.bill
          : to.bill === null
          ? null
          : { ...BILL, id: to.bill }
    }))
  return (
    <GuidedSignUpView
      authenticated={false}
      onSignUp={jest.fn()}
      onSignIn={jest.fn()}
      onOrgSignUp={jest.fn()}
      legislatorPicker={<div data-testid="pickers" />}
      followPicker={<div data-testid="follow" />}
      billVoices={<div data-testid="voices" />}
      today={MIDSESSION}
      {...props}
      step={at.step}
      topic={at.topic}
      issue={at.issue}
      hearing={at.hearing}
      bill={at.bill}
      onChange={onChange}
      issuePicker={
        <>
          <button onClick={() => onChange({ issue: "housing" })}>
            {ISSUE}
          </button>
          <button
            onClick={() =>
              onChange({ step: "bill", hearing: 5367, bill: null })
            }
          >
            {HEARING}
          </button>
        </>
      }
      hearingBills={
        <button onClick={() => onChange({ bill: "H200" })}>{HEARD}</button>
      }
      billPicker={
        <button onClick={() => onChange({ bill: "H100" })}>{PICK}</button>
      }
    />
  )
}

const view = (props: Partial<GuidedSignUpViewProps> = {}) => <Tour {...props} />

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }))

const stepHeading = (name: string) =>
  screen.getByRole("heading", { level: 2, name })

describe("GuidedSignUpView", () => {
  it("opens on what the tour covers, under the page's one h1", () => {
    render(view())
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    expect(stepHeading("welcome.heading")).toBeInTheDocument()
    expect(screen.getByText("welcome.what")).toBeInTheDocument()
    expect(screen.getAllByRole("listitem")).toHaveLength(7)
    // The welcome is not a numbered step.
    expect(screen.queryByText(/^progress/)).not.toBeInTheDocument()
  })

  it("says what a link was set to look at, for the person it was sent to", () => {
    const { unmount } = render(view({ topic: "housing" }))
    expect(
      screen.getByText("welcome.setTopic(topics.housing)")
    ).toBeInTheDocument()
    unmount()
    render(view({ topic: "housing", bill: BILL }))
    expect(
      screen.getByText("welcome.setBill(H.100, An Act relative to testing)")
    ).toBeInTheDocument()
    expect(screen.queryByText(/^welcome\.setTopic/)).not.toBeInTheDocument()
  })

  it("numbers the steps as the welcome lists them, one to seven", () => {
    render(view())
    click("welcome.start")
    expect(screen.getByText("progress(1,7)")).toBeInTheDocument()
    // The process, a bill, the draft, then the account.
    click("continue")
    click("continue")
    click("continue")
    click("continue")
    expect(stepHeading("account.heading")).toBeInTheDocument()
    expect(screen.getByText("progress(5,7)")).toBeInTheDocument()
  })

  it("moves a step at a time, forward and back", () => {
    render(view())
    click("welcome.start")
    expect(stepHeading("topic.heading")).toBeInTheDocument()
    click("continue")
    // What is happening comes before how it is decided.
    expect(stepHeading("bill.heading")).toBeInTheDocument()
    click("continue")
    expect(stepHeading("process.heading")).toBeInTheDocument()
    click("back")
    click("back")
    expect(stepHeading("topic.heading")).toBeInTheDocument()
  })

  it("starts each new step at its top, with focus on its heading", () => {
    const scrollIntoView = jest.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    render(view())
    expect(scrollIntoView).not.toHaveBeenCalled()
    click("welcome.start")
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    // A jump, not the site's smooth scroll.
    expect(scrollIntoView).toHaveBeenCalledWith({
      block: "start",
      behavior: "instant"
    })
    expect(stepHeading("topic.heading")).toHaveFocus()
    click("continue")
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
    expect(stepHeading("bill.heading")).toHaveFocus()
  })

  it("lets a person who knows the basics skip to the account", () => {
    render(view())
    click("welcome.skip")
    expect(stepHeading("account.heading")).toBeInTheDocument()
  })

  it("offers the issues, and leaves a chosen one to introduce its parts", () => {
    render(view({ step: "topic" }))
    expect(screen.getByText("topic.lead")).toBeInTheDocument()
    click(ISSUE)
    expect(screen.queryByText("topic.lead")).not.toBeInTheDocument()
    expect(screen.getByText(ISSUE)).toBeInTheDocument()
  })

  it("goes from a part of an issue to its bills, in place of the search", () => {
    render(view({ step: "topic", issue: "housing" }))
    click(HEARING)
    expect(stepHeading("bill.heading")).toBeInTheDocument()
    // The part introduces its own bills.
    expect(screen.queryByText("bill.lead")).not.toBeInTheDocument()
    expect(screen.queryByText(PICK)).not.toBeInTheDocument()
    click(HEARD)
    expect(
      screen.getByRole("heading", { level: 3, name: /^H\.200/ })
    ).toBeInTheDocument()
    // Another bill is chosen from the same part.
    click("bill.change")
    expect(screen.getByText(HEARD)).toBeInTheDocument()
  })

  it("lists the six stages from the Learn pages and marks the hearing", () => {
    render(view({ step: "process" }))
    expect(screen.getByText("process.lead")).toBeInTheDocument()
    expect(screen.getAllByRole("listitem")).toHaveLength(6)
    expect(screen.getAllByText("process.yourMoment")).toHaveLength(1)
    expect(screen.getByText("chapter.2.title").closest("li")).toHaveTextContent(
      "process.yourMoment"
    )
    // With no bill chosen there is none to place on the path.
    expect(screen.queryByText(/^process\.billNow/)).not.toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "process.fullGuide" })
    ).toHaveAttribute("href", "/learn/legislative-process")
  })

  it("says at every stage what a person can do there", () => {
    render(view({ step: "process" }))
    screen.getAllByRole("listitem").forEach((stage, i) => {
      expect(stage).toHaveTextContent(`chapter.${i}.title`)
      expect(stage).toHaveTextContent(`process.youCan process.acts.${i}`)
    })
  })

  it("says where the chosen bill is on the path, in the Legislature's words", () => {
    render(view({ step: "process", bill: BILL }))
    const now = screen
      .getByRole("heading", { level: 3, name: "process.billNow(H.100)" })
      .closest("div")
    expect(now).toHaveTextContent(
      /^process\.billNow\(H\.100\)bill\.latestOn\(Hearing scheduled for 03\/05\/2040,date\(/
    )
  })

  it("puts what is typed together as a letter, and keeps it across steps", () => {
    render(view({ step: "practice" }))
    // Nothing typed, no letter.
    expect(
      screen.queryByRole("heading", { name: "practice.letter.heading" })
    ).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText("practice.parts.about.label"), {
      target: { value: "bus service on weekends" }
    })
    expect(
      screen.getByText("practice.letter.neutral(bus service on weekends)")
    ).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText("practice.endorse"))
    expect(
      screen.getByText("practice.letter.endorse(bus service on weekends)")
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText("practice.parts.why.label"), {
      target: { value: "I work Sundays." }
    })
    expect(screen.getAllByText("I work Sundays.")).toHaveLength(2)

    click("continue")
    expect(stepHeading("account.heading")).toBeInTheDocument()
    click("back")
    expect(screen.getByLabelText("practice.parts.about.label")).toHaveValue(
      "bus service on weekends"
    )
    expect(screen.getByLabelText("practice.endorse")).toBeChecked()
  })

  it("copies the letter, and says so", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(view({ step: "practice" }))
    fireEvent.change(screen.getByLabelText("practice.parts.ask.label"), {
      target: { value: "Please pass it." }
    })
    await act(async () => click("practice.letter.copy"))
    expect(writeText).toHaveBeenCalledWith(
      "practice.letter.neutral(practice.letter.thisBill)\n\nPlease pass it."
    )
    expect(screen.getByRole("status")).toHaveTextContent(
      "practice.letter.copied"
    )
  })

  it("selects the letter and says so where it cannot be copied", async () => {
    const writeText = jest.fn().mockRejectedValue(new Error("not allowed"))
    Object.assign(navigator, { clipboard: { writeText } })
    render(view({ step: "practice" }))
    fireEvent.change(screen.getByLabelText("practice.parts.ask.label"), {
      target: { value: "Please pass it." }
    })
    await act(async () => click("practice.letter.copy"))
    expect(screen.getByRole("status")).toHaveTextContent(
      "practice.letter.failed"
    )
    expect(window.getSelection()?.toString()).toContain("Please pass it.")
    // Typing again clears the message with the letter it was about.
    fireEvent.change(screen.getByLabelText("practice.parts.ask.label"), {
      target: { value: "Please pass it this session." }
    })
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("ties the practice to the issue or the topic chosen, when no bill is", () => {
    const { unmount } = render(view({ step: "practice", topic: "housing" }))
    expect(
      screen.getByText(/practice\.leadTopic\(topics\.housing\)/)
    ).toBeInTheDocument()
    unmount()
    render(view({ step: "practice", topic: "housing", issue: "taxes" }))
    expect(
      screen.getByText(/practice\.leadTopic\(issues\.taxes\)/)
    ).toBeInTheDocument()
  })

  it("leads the search with the topic chosen", () => {
    render(view({ step: "bill", topic: "housing" }))
    expect(
      screen.getByText("bill.leadTopic(topics.housing)")
    ).toBeInTheDocument()
  })

  it("offers the bill search until a bill is chosen, then shows the bill", () => {
    render(view({ step: "bill" }))
    expect(screen.getByText("bill.lead")).toBeInTheDocument()
    expect(screen.getByText("bill.optional")).toBeInTheDocument()
    click("stub.pick")
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "H.100: An Act relative to testing"
      })
    ).toBeInTheDocument()
    expect(screen.getByText("bill.leadChosen")).toBeInTheDocument()
    // The summary is the AI's, and says so.
    expect(screen.getByText("It tests things.")).toBeInTheDocument()
    expect(screen.getByText("bill.aiSummary")).toBeInTheDocument()
    expect(
      screen.getByText("bill.committee: Joint Committee on Tests")
    ).toBeInTheDocument()
    expect(
      screen.getByText(/^bill\.hearing_scheduled_for\(/)
    ).toBeInTheDocument()
    // In a new tab, so a draft typed in this one is still here afterwards.
    const page = screen.getByRole("link", { name: "bill.page" })
    expect(page).toHaveAttribute("href", "/bills/194/H100")
    expect(page).toHaveAttribute("target", "_blank")
    expect(screen.queryByText("stub.pick")).not.toBeInTheDocument()
    click("bill.change")
    expect(screen.getByText("stub.pick")).toBeInTheDocument()
  })

  it("briefs a person on the bill: what, where, who, and what people say", () => {
    render(view({ step: "bill", bill: BILL }))
    const sections = screen
      .getAllByRole("heading", { level: 4 })
      .map(heading => heading.textContent)
    expect(sections).toEqual([
      "bill.what",
      "bill.where",
      "bill.who",
      "bill.saying"
    ])
    // Where it stands: the newest entry in its history, with its date.
    expect(
      screen.getByText(
        /^bill\.latestOn\(Hearing scheduled for 03\/05\/2040,date\(/
      )
    ).toBeInTheDocument()
    // Who is behind it: the lead sponsor, and how many others signed on.
    expect(
      screen.getByText("bill.sponsor(Pat Example) bill.signedOn(2)")
    ).toBeInTheDocument()
    // What people are saying: how many, on which sides, then their words.
    expect(
      screen.getByText("bill.voices(3) bill.positions(2,1,0)")
    ).toBeInTheDocument()
    expect(screen.getByTestId("voices")).toBeInTheDocument()
    expect(screen.getByText(/bill\.pageHas/)).toBeInTheDocument()
    // Mid-session, nothing is said about the session ending.
    expect(screen.queryByText(/^bill\.session/)).not.toBeInTheDocument()
  })

  it("puts what was said at the bill's hearing ahead of what is on MAPLE", () => {
    const { unmount } = render(
      view({
        step: "bill",
        bill: BILL,
        hearingVoices: <div data-testid="hearing" />
      })
    )
    const headings = screen
      .getAllByRole("heading", { level: 4 })
      .map(heading => heading.textContent)
    expect(headings.indexOf("hearing.heading")).toBe(
      headings.indexOf("bill.saying") - 1
    )
    expect(screen.getByTestId("hearing")).toBeInTheDocument()
    unmount()
    // A bill that has had no hearing has no such part.
    render(view({ step: "bill", bill: BILL }))
    expect(screen.queryByText("hearing.heading")).not.toBeInTheDocument()
  })

  it("says in plain words what a study order, a new draft or a law means", () => {
    const { unmount } = render(
      view({
        step: "bill",
        bill: {
          ...BILL,
          latest: {
            action: "Accompanied a study order, see H5647 (under House Rule 27)"
          }
        }
      })
    )
    expect(screen.getByText("bill.meaning.study")).toBeInTheDocument()
    unmount()
    // A new draft takes the bill's place: the tour offers to look at it.
    render(
      view({
        step: "process",
        bill: {
          ...BILL,
          latest: { action: "Accompanied a new draft, see H4746" }
        }
      })
    )
    expect(
      screen.getByText(/^bill\.meaning\.newDraft\(H\.4746\)/)
    ).toBeInTheDocument()
    click("bill.meaning.look(H.4746)")
    expect(
      screen.getByRole("heading", { level: 3, name: "process.billNow(H.4746)" })
    ).toBeInTheDocument()
  })

  it("adds nothing to an action that says what it means", () => {
    render(view({ step: "bill", bill: BILL }))
    expect(screen.queryByText(/^bill\.meaning/)).not.toBeInTheDocument()
  })

  it("says what issue a link was set to look at", () => {
    render(view({ issue: "technology", hearing: 5349 }))
    expect(
      screen.getByText("welcome.setTopic(issues.technology)")
    ).toBeInTheDocument()
  })

  it("says so when no one has weighed in, or no one else has signed on", () => {
    render(
      view({
        step: "bill",
        bill: {
          ...BILL,
          testimonyCount: 0,
          positions: { endorse: 0, oppose: 0, neutral: 0 },
          cosponsorIds: []
        }
      })
    )
    expect(screen.getByText("bill.noVoices")).toBeInTheDocument()
    expect(screen.queryByTestId("voices")).not.toBeInTheDocument()
    expect(screen.getByText("bill.sponsor(Pat Example)")).toBeInTheDocument()
  })

  it("says when the bill's session is about to end, and when it has", () => {
    // The 194th session's last day is January 5, 2027.
    const { unmount } = render(
      view({ step: "bill", bill: BILL, today: new Date(2027, 0, 5, 12) })
    )
    expect(screen.getByText(/^bill\.sessionEnds\(date\(/)).toBeInTheDocument()
    unmount()
    render(view({ step: "bill", bill: BILL, today: new Date(2027, 0, 6, 9) }))
    expect(screen.getByText(/^bill\.sessionEnded\(date\(/)).toBeInTheDocument()
  })

  it("knows a session's last day: the day before the next one convenes", () => {
    // The first Wednesday of January 2027 is the 6th; of 2025, the 1st.
    expect(sessionEnd(194)).toEqual(new Date(2027, 0, 5))
    expect(sessionEnd(193)).toEqual(new Date(2024, 11, 31))
    expect(sessionEnd(999)).toBeNull()
  })

  it("says so when the bill named cannot be loaded, and offers the search", () => {
    render(
      view({
        step: "bill",
        bill: { id: "H999", court: 194, status: "missing" }
      })
    )
    expect(screen.getByRole("alert")).toHaveTextContent("bill.missing(H.999)")
    expect(screen.getByText("stub.pick")).toBeInTheDocument()
  })

  it("names a bill by its number until its title has loaded", () => {
    render(
      view({ step: "bill", bill: { id: "S20", court: 194, status: "loading" } })
    )
    expect(
      screen.getByRole("heading", { level: 3, name: "S.20" })
    ).toBeInTheDocument()
    expect(screen.getByText("bill.loading")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "bill.page" })).toBeNull()
  })

  it("asks first for the part only this person can write, and names the act", () => {
    render(view({ step: "practice", bill: BILL }))
    // "Testimony" is introduced as the word for what they are doing.
    expect(screen.getByText(/practice\.term$/)).toBeInTheDocument()
    const labels = screen
      .getAllByRole("textbox")
      .map(box => (box as HTMLTextAreaElement).labels?.[0].textContent)
    expect(labels).toEqual([
      "practice.parts.why.label",
      "practice.parts.ask.label",
      "practice.parts.who.label"
    ])
  })

  it("drafts the testimony on the chosen bill", () => {
    render(view({ step: "practice", bill: BILL }))
    expect(stepHeading("practice.headingBill(H.100)")).toBeInTheDocument()
    // The bill is what it is about: there is nothing to type for that.
    expect(
      screen.queryByLabelText("practice.parts.about.label")
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText("practice.oppose"))
    expect(
      screen.getByText(
        "practice.letter.oppose(H.100, An Act relative to testing)"
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "practice.letter.headingBill" })
    ).toBeInTheDocument()
  })

  it("ends by taking the draft to the bill's page", () => {
    render(view({ step: "practice", bill: BILL, authenticated: true }))
    fireEvent.change(screen.getByLabelText("practice.parts.why.label"), {
      target: { value: "I work Sundays." }
    })
    // The account step, already signed in; the legislators; what to follow;
    // the end.
    click("continue")
    click("continue")
    click("continue")
    click("continue")
    expect(stepHeading("done.heading")).toBeInTheDocument()
    expect(screen.getByText("done.addToBill(H.100)")).toBeInTheDocument()
    // The draft again, to copy on the way.
    expect(screen.getByText("I work Sundays.")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "practice.letter.copy" })
    ).toBeInTheDocument()
    const toBill = screen.getByRole("link", { name: "done.toBill(H.100)" })
    expect(toBill).toHaveClass("btn-primary")
    expect(toBill).toHaveAttribute("href", "/bills/194/H100")
    expect(toBill).toHaveAttribute("target", "_blank")
    expect(screen.getByText("done.newTab")).toBeInTheDocument()
    // The topic's bills move down to the list.
    expect(screen.getByRole("link", { name: "done.allBills" })).not.toHaveClass(
      "btn-primary"
    )
  })

  it("lists the bill's page for a person who has no account yet", () => {
    render(view({ step: "done", bill: BILL }))
    expect(stepHeading("done.headingNoAccount")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "done.billPage(H.100)" })
    ).toHaveAttribute("href", "/bills/194/H100")
  })

  it("says what MAPLE keeps and shows before asking for an account", () => {
    const onSignUp = jest.fn()
    const onSignIn = jest.fn()
    render(view({ step: "account", onSignUp, onSignIn }))
    // The sign-up's own privacy lines (auth.json), not a second copy.
    expect(screen.getByText("infoStored")).toBeInTheDocument()
    expect(screen.getByText("infoShared")).toBeInTheDocument()
    expect(screen.getByText("noSale")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "account.privacyLink" })
    ).toHaveAttribute("href", "/policies/privacy")
    click("account.create")
    expect(onSignUp).toHaveBeenCalledTimes(1)
    click("account.signIn")
    expect(onSignIn).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId("pickers")).not.toBeInTheDocument()
  })

  it("explains the address box on the legislators step when it is on", () => {
    render(
      view({ step: "legislators", authenticated: true, addressLookup: true })
    )
    expect(screen.getByText("legislators.leadWithLookup")).toBeInTheDocument()
    expect(screen.queryByText("legislators.lead")).not.toBeInTheDocument()
  })

  it("points to the legislature's tool when the address box is off", () => {
    render(view({ step: "legislators", authenticated: true }))
    expect(screen.getByText("legislators.lead")).toBeInTheDocument()
  })

  it("moves on to the legislators once the person has signed in", () => {
    const { rerender } = render(view({ step: "account" }))
    rerender(view({ step: "account", authenticated: true }))
    expect(stepHeading("legislators.heading")).toBeInTheDocument()
    expect(screen.getByTestId("pickers")).toBeInTheDocument()
    // Back at the account step, a signed-in person is told so and goes on.
    click("back")
    expect(screen.getByText("account.signedIn")).toBeInTheDocument()
    expect(screen.queryByText("infoStored")).not.toBeInTheDocument()
  })

  it("sends a signed-out person back to the account step for the pickers", () => {
    render(view({ step: "legislators" }))
    expect(screen.queryByTestId("pickers")).not.toBeInTheDocument()
    click("legislators.toAccount")
    expect(stepHeading("account.heading")).toBeInTheDocument()
  })

  it("says where a person's own legislators stand on the bill's sponsor list", () => {
    render(
      view({
        step: "legislators",
        authenticated: true,
        bill: BILL,
        legislators: [
          { role: "representative", name: "Pat Example", stance: "sponsor" },
          { role: "senator", name: "Robin Sample", stance: "none" }
        ]
      })
    )
    expect(
      screen.getByRole("heading", { name: "legislators.onBill(H.100)" })
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        "legislators.sponsor(Pat Example,legislators.representative,H.100)"
      )
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        "legislators.none(Robin Sample,legislators.senator,H.100)"
      )
    ).toBeInTheDocument()
    // Not being listed is not opposing: the step says so.
    expect(screen.getByText("legislators.stanceNote")).toBeInTheDocument()
  })

  it("asks for the legislators first, and says nothing of a bill with none chosen", () => {
    const { unmount } = render(
      view({ step: "legislators", authenticated: true, bill: BILL })
    )
    expect(screen.getByText("legislators.pickFirst(H.100)")).toBeInTheDocument()
    unmount()
    render(
      view({
        step: "legislators",
        authenticated: true,
        legislators: [{ role: "senator", name: "Robin Sample", stance: null }]
      })
    )
    expect(screen.queryByText(/^legislators\.onBill/)).not.toBeInTheDocument()
  })

  it("goes from the legislators to what to follow, the last numbered step", () => {
    render(view({ step: "legislators", authenticated: true }))
    click("continue")
    expect(stepHeading("follow.heading")).toBeInTheDocument()
    expect(screen.getByTestId("follow")).toBeInTheDocument()
    expect(screen.getByText("progress(7,7)")).toBeInTheDocument()
    // Where updates go, and that following is optional.
    expect(screen.getByText("follow.where")).toBeInTheDocument()
    expect(screen.getByText("follow.anyTime")).toBeInTheDocument()
    click("continue")
    expect(stepHeading("done.heading")).toBeInTheDocument()
  })

  describe("with the address lookup on", () => {
    const on = { addressLookup: true, homeLookup: <div data-testid="home" /> }

    it("asks where a person lives between the issue and the bills", () => {
      render(view(on))
      // Eight lines now, and the account at step six.
      expect(screen.getAllByRole("listitem")).toHaveLength(8)
      expect(screen.getByText("welcome.homeItem")).toBeInTheDocument()
      expect(screen.getByText("welcome.note(6)")).toBeInTheDocument()
      click("welcome.start")
      expect(screen.getByText("progress(1,8)")).toBeInTheDocument()
      click("continue")
      expect(stepHeading("home.heading")).toBeInTheDocument()
      expect(screen.getByText("progress(2,8)")).toBeInTheDocument()
      expect(screen.getByTestId("home")).toBeInTheDocument()
      // It is optional, and says what is kept.
      expect(screen.getByText("home.optional")).toBeInTheDocument()
      expect(screen.getByText("home.kept")).toBeInTheDocument()
      click("continue")
      expect(stepHeading("bill.heading")).toBeInTheDocument()
      click("back")
      click("back")
      expect(stepHeading("topic.heading")).toBeInTheDocument()
    })

    it("numbers the account as step six", () => {
      render(view({ ...on, step: "account" }))
      expect(screen.getByText("progress(6,8)")).toBeInTheDocument()
    })

    it("puts the person's legislators' bills first and their town's last", () => {
      render(
        view({
          ...on,
          step: "bill",
          legislatorBills: <div data-testid="theirs" />,
          townBills: <div data-testid="town" />
        })
      )
      const order = ["theirs", PICK, "town"].map(name =>
        name === PICK ? screen.getByText(PICK) : screen.getByTestId(name)
      )
      for (let i = 1; i < order.length; i++)
        expect(
          order[i - 1].compareDocumentPosition(order[i]) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy()
      // The search gets a heading of its own under the person's lists.
      expect(
        screen.getByRole("heading", { level: 3, name: "close.search" })
      ).toBeInTheDocument()
    })

    it("leaves the lists out once a bill is chosen", () => {
      render(
        view({
          ...on,
          step: "bill",
          bill: BILL,
          legislatorBills: <div data-testid="theirs" />,
          townBills: <div data-testid="town" />
        })
      )
      expect(screen.queryByTestId("theirs")).not.toBeInTheDocument()
      expect(screen.queryByTestId("town")).not.toBeInTheDocument()
    })

    it("says where the person's legislators stand on the chosen bill, before any account", () => {
      render(
        view({
          ...on,
          step: "bill",
          bill: BILL,
          legislators: [
            { role: "representative", name: "Rep Example", stance: "none" },
            { role: "senator", name: "Sen Example", stance: "cosponsor" }
          ]
        })
      )
      expect(
        screen.getByRole("heading", { name: "bill.yourLegislators" })
      ).toBeInTheDocument()
      expect(
        screen.getByText(
          "legislators.cosponsor(Sen Example,legislators.senator,H.100)"
        )
      ).toBeInTheDocument()
      expect(screen.getByText("legislators.stanceNote")).toBeInTheDocument()
    })

    it("says when it saved the legislators from the address to the profile", () => {
      render(
        view({
          ...on,
          step: "legislators",
          authenticated: true,
          homeSaved: true
        })
      )
      expect(screen.getByText("legislators.savedFromHome")).toBeInTheDocument()
      expect(
        screen.queryByText("legislators.leadWithLookup")
      ).not.toBeInTheDocument()
    })

    it("offers to replace legislators the profile already had", () => {
      const onUseHome = jest.fn()
      render(
        view({
          ...on,
          step: "legislators",
          authenticated: true,
          onUseHome,
          homeNames: ["Rep Example", "Sen Example"]
        })
      )
      expect(
        screen.getByText("legislators.homeDiffers(Rep Example and Sen Example)")
      ).toBeInTheDocument()
      click("legislators.useHome")
      expect(onUseHome).toHaveBeenCalledTimes(1)
    })
  })

  it("has no such step with the address lookup off", () => {
    render(view({ step: "topic" }))
    click("continue")
    expect(stepHeading("bill.heading")).toBeInTheDocument()
  })

  it("sends a signed-out person back to the account step to follow", () => {
    render(view({ step: "follow" }))
    expect(screen.queryByTestId("follow")).not.toBeInTheDocument()
    expect(screen.getByText("follow.needAccount")).toBeInTheDocument()
    click("legislators.toAccount")
    expect(stepHeading("account.heading")).toBeInTheDocument()
  })

  it("points a signed-in person to their Newsfeed at the end", () => {
    const { unmount } = render(view({ step: "done", authenticated: true }))
    expect(screen.getByRole("link", { name: "done.newsfeed" })).toHaveAttribute(
      "href",
      "/newsfeed"
    )
    unmount()
    render(view({ step: "done" }))
    expect(
      screen.queryByRole("link", { name: "done.newsfeed" })
    ).not.toBeInTheDocument()
  })

  it("does not tell a person without an account that they are set up", () => {
    render(view({ step: "account" }))
    click("account.skip")
    expect(stepHeading("done.headingNoAccount")).toBeInTheDocument()
    expect(screen.getByText("done.noAccount")).toBeInTheDocument()
    click("account.create")
    expect(stepHeading("account.heading")).toBeInTheDocument()
  })

  it("ends with the chosen topic's bills, or all bills with none chosen", () => {
    const { unmount } = render(view({ step: "done", topic: "housing" }))
    expect(
      screen.getByRole("link", { name: "done.topicBills(topics.housing)" })
    ).toHaveAttribute("href", topicBillsHref("housing", currentGeneralCourt))
    unmount()

    render(view({ step: "done" }))
    expect(screen.getByRole("link", { name: "done.allBills" })).toHaveAttribute(
      "href",
      "/bills"
    )
  })

  it("gives a person with an account one thing to do next: find a bill", () => {
    render(view({ step: "done", topic: "housing", authenticated: true }))
    expect(stepHeading("done.heading")).toBeInTheDocument()
    expect(screen.getByText("done.findBill")).toBeInTheDocument()
    // Once, as the page's button, and not again in the list beneath.
    const bills = screen.getAllByRole("link", {
      name: "done.topicBills(topics.housing)"
    })
    expect(bills).toHaveLength(1)
    expect(bills[0]).toHaveClass("btn-primary")
    expect(bills[0]).toHaveAttribute(
      "href",
      topicBillsHref("housing", currentGeneralCourt)
    )
  })

  it("links to the hearings only where the hearings page is on", () => {
    const { unmount } = render(view({ step: "done" }))
    expect(
      screen.queryByRole("link", { name: "done.hearings" })
    ).not.toBeInTheDocument()
    unmount()
    render(view({ step: "done", showHearings: true }))
    expect(screen.getByRole("link", { name: "done.hearings" })).toHaveAttribute(
      "href",
      "/hearings"
    )
  })

  it("reminds a signed-in person to verify their email", () => {
    render(view({ step: "done", authenticated: true, emailVerified: false }))
    expect(stepHeading("done.heading")).toBeInTheDocument()
    expect(screen.getByText("done.verify")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "done.profile" })).toHaveAttribute(
      "href",
      "/edit-profile"
    )
  })

  describe("sharing the tour", () => {
    beforeEach(() => {
      window.history.pushState(
        {},
        "",
        "/get-started?guidedSignUp=enabled&step=done&topic=housing&bill=H100"
      )
    })
    afterEach(() => {
      delete (navigator as any).share
      window.history.pushState({}, "", "/")
    })
    // The tour as it stands, from its first screen: the step is left out.
    const link =
      "http://localhost/get-started?guidedSignUp=enabled&topic=housing&bill=H100"

    it("hands the tour's link to the phone's share sheet", async () => {
      const share = jest.fn().mockResolvedValue(undefined)
      Object.assign(navigator, { share })
      render(view({ step: "done", topic: "housing", bill: BILL }))
      await act(async () => click("done.share.button"))
      expect(share).toHaveBeenCalledWith({
        title: "title",
        text: "done.share.textBill(H.100, An Act relative to testing)",
        url: link
      })
      expect(screen.getByText("done.share.shared")).toBeInTheDocument()
    })

    it("copies the link where there is no share sheet", async () => {
      const writeText = jest.fn().mockResolvedValue(undefined)
      Object.assign(navigator, { clipboard: { writeText } })
      render(view({ step: "done", topic: "housing" }))
      await act(async () => click("done.share.button"))
      expect(writeText).toHaveBeenCalledWith(
        `done.share.textTopic(topics.housing) ${link}`
      )
      expect(screen.getByText("done.share.copied")).toBeInTheDocument()
    })

    it("shows the link to copy by hand where neither works", async () => {
      const writeText = jest.fn().mockRejectedValue(new Error("not allowed"))
      Object.assign(navigator, { clipboard: { writeText } })
      render(view({ step: "done" }))
      await act(async () => click("done.share.button"))
      expect(screen.getByText("done.share.failed")).toBeInTheDocument()
      expect(screen.getByText(link)).toBeInTheDocument()
    })

    it("says nothing when the share sheet is closed without sharing", async () => {
      const share = jest
        .fn()
        .mockRejectedValue(Object.assign(new Error(), { name: "AbortError" }))
      Object.assign(navigator, { share })
      render(view({ step: "done" }))
      await act(async () => click("done.share.button"))
      expect(screen.queryByText(/^done\.share\.(shared|failed)/)).toBeNull()
    })
  })

  it("starts over with nothing typed, and the topic and the bill as they were", () => {
    render(view({ step: "practice", topic: "housing", bill: BILL }))
    fireEvent.change(screen.getByLabelText("practice.parts.why.label"), {
      target: { value: "I work Sundays." }
    })
    click("continue")
    click("account.skip")
    click("done.startOver")
    expect(stepHeading("welcome.heading")).toBeInTheDocument()
    // In a session the topic and the bill may be the facilitator's.
    click("welcome.start")
    expect(stepHeading("topic.heading")).toBeInTheDocument()
    click("continue")
    expect(
      screen.getByRole("heading", { level: 3, name: /^H\.100/ })
    ).toBeInTheDocument()
    click("continue")
    click("continue")
    expect(screen.getByLabelText("practice.parts.why.label")).toHaveValue("")
  })
})

describe("GuidedSignUp", () => {
  /** The page at an address: /get-started with this query. */
  const address = (query: Record<string, string>) => {
    const push = jest.fn()
    const replace = jest.fn()
    jest.mocked(useRouter).mockReturnValue({
      pathname: "/get-started",
      query,
      push,
      replace
    } as any)
    return { push, replace }
  }
  const quietly = { shallow: true, scroll: false }

  /** A bill's record as its page reads it. */
  const record = {
    content: {
      Title: "An Act relative to testing",
      PrimarySponsor: { Id: "PAT1", Name: "Pat Example", Type: 1 },
      // The lead sponsor is on the list of those signed on, as in MAPLE's
      // records.
      Cosponsors: [
        { Id: "PAT1", Name: "Pat Example", Type: 1 },
        { Id: "SAM2", Name: "Sam Example", Type: 1 }
      ]
    },
    summary: "It tests things.",
    currentCommittee: { name: "Joint Committee on Tests" },
    nextHearingAt: { toDate: () => new Date("2040-03-05T15:00:00Z") },
    testimonyCount: 3,
    endorseCount: 2,
    opposeCount: 1,
    neutralCount: 0,
    history: [
      { Date: "2025-01-16T10:00:00", Branch: "House", Action: "Filed" },
      {
        Date: "2025-02-27T10:00:00",
        Branch: "House",
        Action: "Referred to the committee on Tests"
      }
    ]
  }

  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue({ authenticated: false } as any)
    jest.mocked(useProfile).mockReturnValue({ profile: undefined } as any)
    jest.mocked(useAppDispatch).mockReturnValue(jest.fn())
    jest
      .mocked(getBill)
      .mockReset()
      .mockResolvedValue(record as any)
  })

  it("takes the step and the topic from the address", () => {
    address({ step: "practice", topic: "housing" })
    render(<GuidedSignUp />)
    expect(stepHeading("practice.heading")).toBeInTheDocument()
    expect(
      screen.getByText(/practice\.leadTopic\(topics\.housing\)/)
    ).toBeInTheDocument()
  })

  it("opens on the welcome when the address names no step it knows", () => {
    address({ step: "nowhere", topic: "weather" })
    render(<GuidedSignUp />)
    expect(stepHeading("welcome.heading")).toBeInTheDocument()
  })

  it("makes each step an entry in the browser's history, so Back goes back a step", () => {
    // What else the address carries, such as the flag's switch, is kept.
    const { push, replace } = address({
      guidedSignUp: "enabled",
      step: "topic"
    })
    render(<GuidedSignUp />)
    click("continue")
    expect(push).toHaveBeenCalledWith(
      {
        pathname: "/get-started",
        query: { guidedSignUp: "enabled", step: "bill" }
      },
      undefined,
      quietly
    )
    expect(replace).not.toHaveBeenCalled()
  })

  it("chooses an issue in place, without a new entry", () => {
    const { push, replace } = address({ step: "topic", topic: "housing" })
    render(<GuidedSignUp />)
    // The issues are handed the topic a link names, to list its own first.
    expect(screen.getByTestId("issue-picker")).toHaveTextContent(
      JSON.stringify({ topic: "housing", issue: null })
    )
    click(ISSUE)
    expect(replace).toHaveBeenCalledWith(
      {
        pathname: "/get-started",
        query: { step: "topic", topic: "housing", issue: "housing" }
      },
      undefined,
      quietly
    )
    expect(push).not.toHaveBeenCalled()
  })

  it("goes to a hearing's bills as a new step, and starts fresh on them", () => {
    const { push } = address({ step: "topic", issue: "taxes", bill: "H100" })
    render(<GuidedSignUp />)
    click(HEARING)
    // The bill chosen before belonged to another part.
    expect(push).toHaveBeenCalledWith(
      {
        pathname: "/get-started",
        query: { step: "bill", issue: "taxes", hearing: "5367" }
      },
      undefined,
      quietly
    )
  })

  it("leaves the issues for the search, without a hearing", () => {
    const { push } = address({ step: "topic", issue: "taxes", hearing: "5367" })
    render(<GuidedSignUp />)
    click("stub.search")
    expect(push).toHaveBeenCalledWith(
      { pathname: "/get-started", query: { step: "bill", issue: "taxes" } },
      undefined,
      quietly
    )
  })

  it("shows the bills of the hearing the address names, or of all the issue's", () => {
    address({ step: "bill", issue: "housing", hearing: "5367" })
    const { unmount } = render(<GuidedSignUp />)
    expect(screen.getByTestId("hearing-bills")).toHaveTextContent(
      JSON.stringify({ issue: "housing", hearing: 5367, seats: null })
    )
    expect(screen.queryByText(PICK)).not.toBeInTheDocument()
    unmount()
    address({ step: "bill", issue: "housing", hearing: "all" })
    render(<GuidedSignUp />)
    expect(screen.getByTestId("hearing-bills")).toHaveTextContent(
      JSON.stringify({ issue: "housing", hearing: "all", seats: null })
    )
  })

  it("chooses a bill from a hearing in place, and goes back to the issue's parts", () => {
    const { push, replace } = address({
      step: "bill",
      issue: "housing",
      hearing: "5367"
    })
    render(<GuidedSignUp />)
    click(HEARD)
    expect(replace).toHaveBeenCalledWith(
      {
        pathname: "/get-started",
        query: { step: "bill", issue: "housing", hearing: "5367", bill: "H200" }
      },
      undefined,
      quietly
    )
    click("stub.groups")
    expect(push).toHaveBeenCalledWith(
      { pathname: "/get-started", query: { step: "topic", issue: "housing" } },
      undefined,
      quietly
    )
  })

  it("quotes the hearing a person came through, or the last the bill was on", async () => {
    jest.mocked(getBill).mockResolvedValue({
      ...record,
      hearingIds: ["hearing-5100", "hearing-5367", "hearing-5400"]
    } as any)
    address({ step: "bill", hearing: "5367", bill: "H100" })
    const { unmount } = render(<GuidedSignUp />)
    expect(await screen.findByTestId("hearing-voices")).toHaveTextContent(
      JSON.stringify({ billId: "H100", hearingId: 5367 })
    )
    unmount()
    // Reached by the search or a link, the bill says which hearings it had.
    address({ step: "bill", bill: "H100" })
    render(<GuidedSignUp />)
    expect(await screen.findByTestId("hearing-voices")).toHaveTextContent(
      JSON.stringify({ billId: "H100", hearingId: 5400 })
    )
  })

  it("quotes only a hearing the bill was on", async () => {
    jest.mocked(getBill).mockResolvedValue({
      ...record,
      hearingIds: ["hearing-5100"]
    } as any)
    address({ step: "bill", hearing: "5367", bill: "H100" })
    const { unmount } = render(<GuidedSignUp />)
    expect(await screen.findByTestId("hearing-voices")).toHaveTextContent(
      JSON.stringify({ billId: "H100", hearingId: 5100 })
    )
    unmount()
    // A new draft lists no hearing of its own: none is quoted for it.
    jest.mocked(getBill).mockResolvedValue({ ...record, hearingIds: [] } as any)
    address({ step: "bill", hearing: "5367", bill: "H100" })
    render(<GuidedSignUp />)
    await screen.findByRole("heading", { level: 3, name: /^H\.100/ })
    expect(screen.queryByTestId("hearing-voices")).not.toBeInTheDocument()
  })

  it("reads the latest action as plain text", async () => {
    jest.mocked(getBill).mockResolvedValue({
      ...record,
      history: [
        {
          Date: "2025-08-28T12:50:34",
          Branch: "Joint",
          Action:
            'Hearing rescheduled to 09/11/2025 in A-2     and Virtual<br> <span style="color: blue">Hearing updated</span>'
        }
      ]
    } as any)
    address({ step: "process", bill: "H100" })
    render(<GuidedSignUp />)
    expect(
      await screen.findByText(
        /Hearing rescheduled to 09\/11\/2025 in A-2 and Virtual Hearing updated,/
      )
    ).toBeInTheDocument()
  })

  it("quotes no hearing for a bill that has had none", async () => {
    address({ step: "bill", bill: "H100" })
    render(<GuidedSignUp />)
    await screen.findByRole("heading", { level: 3, name: /^H\.100/ })
    expect(screen.queryByTestId("hearing-voices")).not.toBeInTheDocument()
    expect(screen.queryByText("hearing.heading")).not.toBeInTheDocument()
  })

  it('takes a hearing\'s number or "all" for a part of an issue, and nothing else', () => {
    expect(hearingFrom("5367")).toBe(5367)
    expect(hearingFrom("all")).toBe("all")
    expect(hearingFrom("0")).toBeNull()
    expect(hearingFrom("53.6")).toBeNull()
    expect(hearingFrom("hearing-5367")).toBeNull()
    expect(hearingFrom(["5367"])).toBeNull()
    expect(hearingFrom(undefined)).toBeNull()
  })

  it("loads the bill the address names, as a facilitator's link would", async () => {
    // Typed in either case.
    address({ step: "bill", bill: "h100" })
    render(<GuidedSignUp />)
    expect(
      await screen.findByRole("heading", {
        level: 3,
        name: "H.100: An Act relative to testing"
      })
    ).toBeInTheDocument()
    expect(getBill).toHaveBeenCalledWith(currentGeneralCourt, "H100")
    expect(
      screen.getByText("bill.committee: Joint Committee on Tests")
    ).toBeInTheDocument()
  })

  it("reads the bill's latest action, sponsors and positions from its record", async () => {
    address({ step: "bill", bill: "H100" })
    render(<GuidedSignUp />)
    // The newest entry in its history is the last.
    expect(
      await screen.findByText(
        /^bill\.latestOn\(Referred to the committee on Tests,date\(/
      )
    ).toBeInTheDocument()
    // The lead sponsor is not counted among the others signed on.
    expect(
      screen.getByText("bill.sponsor(Pat Example) bill.signedOn(1)")
    ).toBeInTheDocument()
    expect(
      screen.getByText("bill.voices(3) bill.positions(2,1,0)")
    ).toBeInTheDocument()
    // Its testimony is read for the bill by its id and session.
    expect(screen.getByTestId("bill-voices")).toHaveTextContent(
      `{"bill":{"id":"H100","court":${currentGeneralCourt}}}`
    )
  })

  it("finds the person's saved legislators on the bill's list of sponsors", async () => {
    jest.mocked(useAuth).mockReturnValue({ authenticated: true } as any)
    jest.mocked(useProfile).mockReturnValue({
      profile: {
        representative: { id: "SAM2", name: "Sam Example", district: "1st" },
        senator: { id: "ROB9", name: "Robin Sample", district: "2nd" }
      }
    } as any)
    address({ step: "legislators", bill: "H100" })
    render(<GuidedSignUp />)
    expect(
      await screen.findByText(
        "legislators.cosponsor(Sam Example,legislators.representative,H.100)"
      )
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        "legislators.none(Robin Sample,legislators.senator,H.100)"
      )
    ).toBeInTheDocument()
  })

  it("offers the search again for a bill MAPLE does not have", async () => {
    jest.mocked(getBill).mockResolvedValue(undefined)
    address({ step: "bill", bill: "H999" })
    render(<GuidedSignUp />)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "bill.missing(H.999)"
    )
    expect(screen.getByText("stub.pick")).toBeInTheDocument()
  })

  it("takes nothing that is not a bill's id for one", () => {
    expect(billIdFrom("H1234")).toBe("H1234")
    expect(billIdFrom("sd56")).toBe("SD56")
    expect(billIdFrom("H1234; drop")).toBeNull()
    expect(billIdFrom(["H1", "H2"])).toBeNull()
    expect(billIdFrom(undefined)).toBeNull()
  })

  it("keeps a chosen bill in the address, in place", () => {
    const { push, replace } = address({ step: "bill", topic: "housing" })
    render(<GuidedSignUp />)
    click("stub.pick")
    expect(replace).toHaveBeenCalledWith(
      {
        pathname: "/get-started",
        query: { step: "bill", topic: "housing", bill: "H100" }
      },
      undefined,
      quietly
    )
    expect(push).not.toHaveBeenCalled()
  })

  it("hands the follow step the bill and the profiles the link suggests", async () => {
    jest.mocked(useAuth).mockReturnValue({ authenticated: true } as any)
    address({ step: "follow", bill: "H100", follow: "orgAAA111,orgBBB222" })
    render(<GuidedSignUp />)
    // Until the bill has loaded there is none to follow.
    expect(screen.getByTestId("follow-picker")).toHaveTextContent('"bill":null')
    expect(
      await screen.findByText(
        `{"bill":{"id":"H100","court":${currentGeneralCourt}},"suggested":["orgAAA111","orgBBB222"]}`
      )
    ).toBeInTheDocument()
  })

  it("keeps the profiles to suggest in the address from step to step", () => {
    jest.mocked(useAuth).mockReturnValue({ authenticated: true } as any)
    const { push } = address({ step: "legislators", follow: "orgAAA111" })
    render(<GuidedSignUp />)
    click("continue")
    expect(push).toHaveBeenCalledWith(
      {
        pathname: "/get-started",
        query: { follow: "orgAAA111", step: "follow" }
      },
      undefined,
      quietly
    )
  })

  it("takes up to three profile ids to suggest, each once", () => {
    expect(followIdsFrom("orgAAA111, orgBBB222")).toEqual([
      "orgAAA111",
      "orgBBB222"
    ])
    expect(followIdsFrom(["orgAAA111", "orgAAA111,orgCCC333"])).toEqual([
      "orgAAA111",
      "orgCCC333"
    ])
    expect(followIdsFrom("a1b2c3d4,e5f6g7h8,i9j0k1l2,m3n4o5p6")).toHaveLength(3)
    expect(followIdsFrom("orgAAA111;drop,../profiles,x")).toEqual([])
    expect(followIdsFrom(undefined)).toEqual([])
  })

  it("carries the topic and the bill from step to step, and through starting over", async () => {
    const { push } = address({ step: "done", topic: "housing", bill: "H100" })
    render(<GuidedSignUp />)
    await screen.findByRole("link", { name: "done.billPage(H.100)" })
    click("back")
    expect(push).toHaveBeenLastCalledWith(
      {
        pathname: "/get-started",
        query: { step: "follow", topic: "housing", bill: "H100" }
      },
      undefined,
      quietly
    )
    click("done.startOver")
    expect(push).toHaveBeenLastCalledWith(
      { pathname: "/get-started", query: { topic: "housing", bill: "H100" } },
      undefined,
      quietly
    )
  })

  describe("with the address lookup on", () => {
    beforeEach(() => {
      mockFlags = { legislatorAddressLookup: true }
    })
    afterEach(() => {
      mockFlags = {}
    })

    /** The page, then the same page at another address, keeping its state as
     * a shallow route change does. */
    const at = (query: Record<string, string>) => {
      const routes = address(query)
      const page = render(<GuidedSignUp />)
      return {
        ...routes,
        go: (next: Record<string, string>) => {
          const moved = address(next)
          page.rerender(<GuidedSignUp />)
          return moved
        }
      }
    }

    const seats = {
      representative: mockFound.representative.member,
      senator: mockFound.senator.member
    }

    it("goes from a part of an issue to where the person lives, then to its bills", () => {
      const { push, go } = at({ step: "topic", issue: "housing" })
      click("stub.hearing")
      expect(push).toHaveBeenCalledWith(
        {
          pathname: "/get-started",
          query: { step: "home", issue: "housing", hearing: "5367" }
        },
        undefined,
        quietly
      )
      // Once the person has been there, a part of an issue goes straight
      // to its bills.
      go({ step: "home", issue: "housing", hearing: "5367" })
      const back = go({ step: "topic", issue: "housing" })
      click("stub.hearing")
      expect(back.push).toHaveBeenCalledWith(
        {
          pathname: "/get-started",
          query: { step: "bill", issue: "housing", hearing: "5367" }
        },
        undefined,
        quietly
      )
    })

    it("takes the person's legislators and town to the bill step, and the address nowhere", () => {
      const { push, replace, go } = at({ step: "home", issue: "housing" })
      click("stub.home")
      expect(screen.getByTestId("home-lookup")).toHaveTextContent(
        JSON.stringify({ found: mockFound })
      )
      // Finding them changes nothing in the page's address.
      expect(push).not.toHaveBeenCalled()
      expect(replace).not.toHaveBeenCalled()
      go({ step: "bill", issue: "housing", hearing: "5367" })
      // The bills heard on the issue, or else on its topic.
      expect(screen.getByTestId("legislator-bills")).toHaveTextContent(
        JSON.stringify({ seats, issue: "housing", topic: "housing" })
      )
      expect(screen.getByTestId("town-bills")).toHaveTextContent(
        JSON.stringify({ municipality: "NEWTON", seats })
      )
      expect(screen.getByTestId("hearing-bills")).toHaveTextContent(
        JSON.stringify({ issue: "housing", hearing: 5367, seats })
      )
    })

    it("has no lists of a person's own before it knows where they live", () => {
      at({ step: "bill" })
      expect(screen.queryByTestId("legislator-bills")).not.toBeInTheDocument()
      expect(screen.queryByTestId("town-bills")).not.toBeInTheDocument()
    })

    it("uses the legislators saved to a signed-in person's profile", () => {
      jest.mocked(useAuth).mockReturnValue({ authenticated: true } as any)
      jest.mocked(useProfile).mockReturnValue({
        profile: { representative: seats.representative },
        loading: false
      } as any)
      at({ step: "bill", topic: "housing" })
      expect(screen.getByTestId("legislator-bills")).toHaveTextContent(
        JSON.stringify({
          seats: { representative: seats.representative, senator: null },
          issue: null,
          topic: "housing"
        })
      )
      // With no address typed, there is no town.
      expect(screen.queryByTestId("town-bills")).not.toBeInTheDocument()
    })

    it("fills the profile's empty seats once there is an account", async () => {
      const updateRep = jest.fn().mockResolvedValue(undefined)
      const updateSenator = jest.fn().mockResolvedValue(undefined)
      const { go } = at({ step: "home" })
      click("stub.home")
      expect(updateRep).not.toHaveBeenCalled()
      jest.mocked(useAuth).mockReturnValue({ authenticated: true } as any)
      jest.mocked(useProfile).mockReturnValue({
        profile: {},
        loading: false,
        updateRep,
        updateSenator
      } as any)
      go({ step: "legislators" })
      expect(updateRep).toHaveBeenCalledWith(seats.representative)
      expect(updateSenator).toHaveBeenCalledWith(seats.senator)
      expect(
        await screen.findByText("legislators.savedFromHome")
      ).toBeInTheDocument()
      // Once for each address.
      go({ step: "legislators", again: "yes" })
      expect(updateRep).toHaveBeenCalledTimes(1)
    })

    it("waits for a new account's profile before saving to it", () => {
      const updateRep = jest.fn().mockResolvedValue(undefined)
      const { go } = at({ step: "home" })
      click("stub.home")
      jest.mocked(useAuth).mockReturnValue({ authenticated: true } as any)
      jest.mocked(useProfile).mockReturnValue({
        profile: undefined,
        loading: true,
        updateRep
      } as any)
      go({ step: "legislators" })
      expect(updateRep).not.toHaveBeenCalled()
    })

    it("leaves a seat the profile has, and offers to replace it", async () => {
      const other = { id: "REP9", district: "1st Elsewhere", name: "Other Rep" }
      const updateRep = jest.fn().mockResolvedValue(undefined)
      const updateSenator = jest.fn().mockResolvedValue(undefined)
      const { go } = at({ step: "home" })
      click("stub.home")
      jest.mocked(useAuth).mockReturnValue({ authenticated: true } as any)
      jest.mocked(useProfile).mockReturnValue({
        profile: { representative: other },
        loading: false,
        updateRep,
        updateSenator
      } as any)
      go({ step: "legislators" })
      // The empty seat is filled; the other is left as it was.
      expect(updateSenator).toHaveBeenCalledWith(seats.senator)
      expect(updateRep).not.toHaveBeenCalled()
      expect(
        screen.getByText("legislators.homeDiffers(Rep Example and Sen Example)")
      ).toBeInTheDocument()
      // Until then the step does not say it saved them.
      expect(
        screen.queryByText("legislators.savedFromHome")
      ).not.toBeInTheDocument()
      click("legislators.useHome")
      expect(updateRep).toHaveBeenCalledWith(seats.representative)
      // The profile now lists them.
      jest.mocked(useProfile).mockReturnValue({
        profile: seats,
        loading: false,
        updateRep,
        updateSenator
      } as any)
      go({ step: "legislators", again: "yes" })
      expect(
        await screen.findByText("legislators.savedFromHome")
      ).toBeInTheDocument()
      expect(
        screen.queryByText(/^legislators\.homeDiffers/)
      ).not.toBeInTheDocument()
    })
  })

  it("opens on the welcome for the step that asks where a person lives, with the lookup off", () => {
    address({ step: "home" })
    render(<GuidedSignUp />)
    expect(stepHeading("welcome.heading")).toBeInTheDocument()
  })
})

describe("topicBillsHref", () => {
  it("selects the subtopics in the entry the bills page reads at any width", () => {
    const { bills } = qs.parse(topicBillsHref("housing", 194).split("?")[1], {
      arrayLimit: 500
    }) as any
    expect(bills.refinementList.court).toEqual(["194"])
    expect(bills.refinementList["topics.lvl1"]).toContain(
      "Housing and Community Development > Landlord and tenant"
    )
    // The Topics filter's own entry is read only while its panel is on the
    // page, which on a phone it is not.
    expect(bills.multiselectHierarchicalMenu).toBeUndefined()
  })

  it("spells the address as the bills page does, so the page does not rewrite it", () => {
    // Rewritten, the address becomes a second entry in the browser's history
    // and Back takes two presses to leave the bills page.
    for (const topic of TOPIC_KEYS) {
      const location = new URL(
        topicBillsHref(topic, 194),
        "https://example.org"
      ) as unknown as Location
      const routeState = pathToSearchState({ location, qsModule: qs })
      expect(searchStateToUrl({ location, qsModule: qs, routeState })).toBe(
        location.href
      )
    }
  })
})

describe("meaningOf", () => {
  it("reads the actions whose words do not say what they mean", () => {
    expect(
      meaningOf("Accompanied a study order, see H5647 (under House Rule 27)")
    ).toEqual({ kind: "study" })
    expect(meaningOf("Accompanied a new draft, see H.4746")).toEqual({
      kind: "newDraft",
      bill: "H4746"
    })
    expect(meaningOf("Accompanied H97")).toEqual({
      kind: "joined",
      bill: "H97"
    })
    expect(meaningOf("accompanied S.2608")).toEqual({
      kind: "joined",
      bill: "S2608"
    })
    expect(
      meaningOf("Signed by the Governor, Chapter 2 of the Acts of 2025")
    ).toEqual({ kind: "law" })
  })

  it("leaves the rest alone", () => {
    expect(meaningOf("Referred to the committee on Housing")).toBeNull()
    expect(
      meaningOf(
        "Bill reported favorably by committee and referred to the committee on Senate Ways and Means"
      )
    ).toBeNull()
    expect(meaningOf("Hearing scheduled for 03/05/2026")).toBeNull()
  })
})

describe("plainAction", () => {
  it("takes the markup out of an action and its extra spaces", () => {
    expect(
      plainAction("A  in A-2<br> <span>and&nbsp;Virtual</span> &amp; B")
    ).toBe("A in A-2 and Virtual & B")
  })
})
