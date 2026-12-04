import "@testing-library/jest-dom"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useRouter } from "next/router"
import qs from "qs"
import { useState } from "react"
import { useAuth } from "components/auth/redux"
import { useAppDispatch } from "components/hooks"
import type { TopicKey } from "components/homepage/TopicChips"
import { TOPIC_KEYS, topicBillsHref } from "components/homepage/topicSubtopics"
import {
  pathToSearchState,
  searchStateToUrl
} from "components/search/routingHelpers"
import { currentGeneralCourt } from "functions/src/shared"
import {
  GuidedSignUp,
  GuidedSignUpView,
  GuidedSignUpViewProps,
  Step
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

jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    // A key as itself; with values to fill in, "key(value,value)".
    t: (key: string, opts?: Record<string, unknown>) => {
      if (!opts) return key
      if (!opts.returnObjects) return `${key}(${Object.values(opts).join(",")})`
      // The lists the view reads: the welcome's five lines and the process's
      // six stages.
      if (key === "welcome.items")
        return Array.from({ length: 5 }, (_, i) => `${key}.${i}`)
      return Array.from({ length: 6 }, (_, i) => ({
        title: `chapter.${i}.title`,
        lead: `chapter.${i}.lead`
      }))
    }
  })
}))

/** The view with a stand-in for the page, which keeps the step and the topic
 * (the page keeps them in its address). `step` and `topic` are where it
 * opens. */
const Tour = ({
  step = "welcome",
  topic = null,
  ...props
}: Partial<GuidedSignUpViewProps>) => {
  const [at, setAt] = useState<{ step: Step; topic: TopicKey | null }>({
    step,
    topic
  })
  return (
    <GuidedSignUpView
      authenticated={false}
      onSignUp={jest.fn()}
      onSignIn={jest.fn()}
      onOrgSignUp={jest.fn()}
      legislatorPicker={<div data-testid="pickers" />}
      {...props}
      step={at.step}
      topic={at.topic}
      onChange={to => setAt(was => ({ ...was, ...to }))}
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
    expect(screen.getAllByRole("listitem")).toHaveLength(5)
    // The welcome is not a numbered step.
    expect(screen.queryByText(/^progress/)).not.toBeInTheDocument()
  })

  it("numbers the steps as the welcome lists them, one to five", () => {
    render(view())
    click("welcome.start")
    expect(screen.getByText("progress(1,5)")).toBeInTheDocument()
    click("continue")
    click("continue")
    click("continue")
    expect(stepHeading("account.heading")).toBeInTheDocument()
    expect(screen.getByText("progress(4,5)")).toBeInTheDocument()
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

  it("ties the practice to the topic chosen, when there is one", () => {
    render(view({ step: "topic" }))
    click("topics.housing")
    click("continue")
    click("continue")
    expect(
      screen.getByText(/practice\.leadTopic\(topics\.housing\)/)
    ).toBeInTheDocument()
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
    // Process, practice, then the account step, skipped.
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

  it("starts over with nothing chosen and nothing typed", () => {
    render(view({ step: "practice", topic: "housing" }))
    fireEvent.change(screen.getByLabelText("practice.parts.why.label"), {
      target: { value: "I work Sundays." }
    })
    click("continue")
    click("account.skip")
    click("done.startOver")
    expect(stepHeading("welcome.heading")).toBeInTheDocument()
    click("welcome.start")
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0)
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

  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue({ authenticated: false } as any)
    jest.mocked(useAppDispatch).mockReturnValue(jest.fn())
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

  it("carries the topic from step to step, and drops it on starting over", () => {
    const { push } = address({ step: "done", topic: "housing" })
    render(<GuidedSignUp />)
    click("back")
    expect(push).toHaveBeenLastCalledWith(
      {
        pathname: "/get-started",
        query: { step: "legislators", topic: "housing" }
      },
      undefined,
      quietly
    )
    click("done.startOver")
    expect(push).toHaveBeenLastCalledWith(
      { pathname: "/get-started", query: {} },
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
