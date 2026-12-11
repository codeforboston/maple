import "@testing-library/jest-dom"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useRouter } from "next/router"
import qs from "qs"
import { useState } from "react"
import { useAuth } from "components/auth/redux"
import { getBill } from "components/db/bills"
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
  GuidedSignUp,
  GuidedSignUpView,
  GuidedSignUpViewProps,
  Step,
  TourBill
} from "./GuidedSignUp"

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
jest.mock("components/featureFlags", () => ({
  useFlags: () => ({ hearingsAndTranscriptions: false })
}))
jest.mock("next/router", () => ({ useRouter: jest.fn() }))
jest.mock("components/db/bills", () => ({ getBill: jest.fn() }))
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
// The bill search is its own chunk, with the search libraries. On the page a
// stand-in that chooses H100 takes its place.
jest.mock("next/dynamic", () => () => {
  const { createElement } = jest.requireActual("react")
  return ({ onChoose }: { onChoose: (id: string) => void }) =>
    createElement("button", { onClick: () => onChoose("H100") }, "stub.pick")
})

jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    // A key as itself; with values to fill in, "key(value,value)".
    t: (key: string, opts?: Record<string, unknown>) => {
      if (!opts) return key
      if (!opts.returnObjects) return `${key}(${Object.values(opts).join(",")})`
      // The lists the view reads: the welcome's seven lines and the
      // process's six stages.
      if (key === "welcome.items")
        return Array.from({ length: 7 }, (_, i) => `${key}.${i}`)
      return Array.from({ length: 6 }, (_, i) => ({
        title: `chapter.${i}.title`,
        lead: `chapter.${i}.lead`
      }))
    }
  })
}))

/** What the stand-in for the bill search is called: one button. */
const PICK = "stub.pick"

/** A bill as the page hands it to the view once it has loaded. */
const BILL: TourBill = {
  id: "H100",
  court: 194,
  status: "found",
  title: "An Act relative to testing",
  summary: "It tests things.",
  committee: "Joint Committee on Tests",
  hearing: new Date("2040-03-05T15:00:00Z"),
  testimonyCount: 3
}

/** The view with a stand-in for the page, which keeps the step, the topic
 * and the bill (the page keeps them in its address, and loads the bill).
 * `step`, `topic` and `bill` are where it opens. Its bill search is one
 * button, which chooses H100. */
const Tour = ({
  step = "welcome",
  topic = null,
  bill = null,
  ...props
}: Partial<GuidedSignUpViewProps>) => {
  const [at, setAt] = useState<{
    step: Step
    topic: TopicKey | null
    bill: TourBill | null
  }>({ step, topic, bill })
  const onChange: GuidedSignUpViewProps["onChange"] = to =>
    setAt(was => ({
      step: to.step ?? was.step,
      topic: to.topic === undefined ? was.topic : to.topic,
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
      {...props}
      step={at.step}
      topic={at.topic}
      bill={at.bill}
      onChange={onChange}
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
    expect(stepHeading("process.heading")).toBeInTheDocument()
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
    expect(stepHeading("process.heading")).toHaveFocus()
  })

  it("lets a person who knows the basics skip to the account", () => {
    render(view())
    click("welcome.skip")
    expect(stepHeading("account.heading")).toBeInTheDocument()
  })

  it("marks one topic as chosen, and none when it is pressed again", () => {
    render(view({ step: "topic" }))
    const pressed = () =>
      screen
        .getAllByRole("button", { pressed: true })
        .map(button => button.textContent)
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0)
    click("topics.housing")
    expect(pressed()).toEqual(["topics.housing"])
    click("topics.health")
    expect(pressed()).toEqual(["topics.health"])
    click("topics.health")
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0)
  })

  it("lists the six stages from the Learn pages and marks the hearing", () => {
    render(view({ step: "process" }))
    expect(screen.getAllByRole("listitem")).toHaveLength(6)
    expect(screen.getAllByText("process.yourMoment")).toHaveLength(1)
    expect(screen.getByText("chapter.2.title").closest("li")).toHaveTextContent(
      "process.yourMoment"
    )
    expect(
      screen.getByRole("link", { name: "process.fullGuide" })
    ).toHaveAttribute("href", "/learn/legislative-process")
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

  it("ties the practice to the topic chosen, when no bill is", () => {
    render(view({ step: "topic" }))
    click("topics.housing")
    click("continue")
    click("continue")
    click("continue")
    expect(
      screen.getByText(/practice\.leadTopic\(topics\.housing\)/)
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
    expect(screen.getByText("bill.testimony(3)")).toBeInTheDocument()
    // In a new tab, so a draft typed in this one is still here afterwards.
    const page = screen.getByRole("link", { name: "bill.page" })
    expect(page).toHaveAttribute("href", "/bills/194/H100")
    expect(page).toHaveAttribute("target", "_blank")
    expect(screen.queryByText("stub.pick")).not.toBeInTheDocument()
    click("bill.change")
    expect(screen.getByText("stub.pick")).toBeInTheDocument()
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
    const { unmount } = render(view({ step: "topic" }))
    click("topics.housing")
    // The process, a bill, the draft, then the account step, skipped.
    click("continue")
    click("continue")
    click("continue")
    click("continue")
    click("account.skip")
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
    expect(screen.getByRole("button", { pressed: true })).toHaveTextContent(
      "topics.housing"
    )
    click("continue")
    click("continue")
    expect(
      screen.getByRole("heading", { level: 3, name: /^H\.100/ })
    ).toBeInTheDocument()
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
    content: { Title: "An Act relative to testing" },
    summary: "It tests things.",
    currentCommittee: { name: "Joint Committee on Tests" },
    nextHearingAt: { toDate: () => new Date("2040-03-05T15:00:00Z") },
    testimonyCount: 3
  }

  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue({ authenticated: false } as any)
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
        query: { guidedSignUp: "enabled", step: "process" }
      },
      undefined,
      quietly
    )
    expect(replace).not.toHaveBeenCalled()
  })

  it("changes the topic in place, without a new entry", () => {
    const { push, replace } = address({ step: "topic" })
    render(<GuidedSignUp />)
    click("topics.housing")
    expect(replace).toHaveBeenCalledWith(
      { pathname: "/get-started", query: { step: "topic", topic: "housing" } },
      undefined,
      quietly
    )
    expect(push).not.toHaveBeenCalled()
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
