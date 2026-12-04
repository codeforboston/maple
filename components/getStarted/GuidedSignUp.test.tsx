import "@testing-library/jest-dom"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { topicBillsHref } from "components/homepage/topicSubtopics"
import { currentGeneralCourt } from "functions/src/shared"
import {
  GuidedSignUpView,
  GuidedSignUpViewProps,
  STORAGE_KEY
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

const view = (props: Partial<GuidedSignUpViewProps> = {}) => (
  <GuidedSignUpView
    authenticated={false}
    onSignUp={jest.fn()}
    onSignIn={jest.fn()}
    onOrgSignUp={jest.fn()}
    legislatorPicker={<div data-testid="pickers" />}
    {...props}
  />
)

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }))

const stepHeading = (name: string) =>
  screen.getByRole("heading", { level: 2, name })

/** A stand-in for the tab's session storage. */
const fakeStorage = (saved?: object) => {
  const items = new Map<string, string>()
  if (saved) items.set(STORAGE_KEY, JSON.stringify(saved))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value)
  }
}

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
    render(view({ initialStep: "topic" }))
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
    render(view({ initialStep: "process" }))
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
    render(view({ initialStep: "practice" }))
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
    render(view({ initialStep: "practice" }))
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

  it("ties the practice to the topic chosen, when there is one", () => {
    render(view({ initialStep: "topic" }))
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
    render(view({ initialStep: "account", onSignUp, onSignIn }))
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
    const { rerender } = render(view({ initialStep: "account" }))
    rerender(view({ initialStep: "account", authenticated: true }))
    expect(stepHeading("legislators.heading")).toBeInTheDocument()
    expect(screen.getByTestId("pickers")).toBeInTheDocument()
    // Back at the account step, a signed-in person is told so and goes on.
    click("back")
    expect(screen.getByText("account.signedIn")).toBeInTheDocument()
    expect(screen.queryByText("infoStored")).not.toBeInTheDocument()
  })

  it("sends a signed-out person back to the account step for the pickers", () => {
    render(view({ initialStep: "legislators" }))
    expect(screen.queryByTestId("pickers")).not.toBeInTheDocument()
    click("legislators.toAccount")
    expect(stepHeading("account.heading")).toBeInTheDocument()
  })

  it("does not tell a person without an account that they are set up", () => {
    render(view({ initialStep: "account" }))
    click("account.skip")
    expect(stepHeading("done.headingNoAccount")).toBeInTheDocument()
    expect(screen.getByText("done.noAccount")).toBeInTheDocument()
    click("account.create")
    expect(stepHeading("account.heading")).toBeInTheDocument()
  })

  it("ends with the chosen topic's bills, or all bills with none chosen", () => {
    const { unmount } = render(view({ initialStep: "topic" }))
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

    render(view({ initialStep: "done" }))
    expect(screen.getByRole("link", { name: "done.allBills" })).toHaveAttribute(
      "href",
      "/bills"
    )
  })

  it("links to the hearings only where the hearings page is on", () => {
    const { unmount } = render(view({ initialStep: "done" }))
    expect(
      screen.queryByRole("link", { name: "done.hearings" })
    ).not.toBeInTheDocument()
    unmount()
    render(view({ initialStep: "done", showHearings: true }))
    expect(screen.getByRole("link", { name: "done.hearings" })).toHaveAttribute(
      "href",
      "/hearings"
    )
  })

  it("reminds a signed-in person to verify their email", () => {
    render(
      view({ initialStep: "done", authenticated: true, emailVerified: false })
    )
    expect(stepHeading("done.heading")).toBeInTheDocument()
    expect(screen.getByText("done.verify")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "done.profile" })).toHaveAttribute(
      "href",
      "/edit-profile"
    )
  })

  it("returns to the step and the topic the tab left off at", () => {
    const storage = fakeStorage({ step: "practice", topic: "housing" })
    render(view({ storage }))
    expect(stepHeading("practice.heading")).toBeInTheDocument()
    expect(
      screen.getByText(/practice\.leadTopic\(topics\.housing\)/)
    ).toBeInTheDocument()
    click("continue")
    expect(JSON.parse(storage.items.get(STORAGE_KEY)!)).toEqual({
      step: "account",
      topic: "housing"
    })
  })

  it("opens on the step the address names, over one kept in the tab", () => {
    const storage = fakeStorage({ step: "practice", topic: "housing" })
    render(view({ storage, initialStep: "account" }))
    expect(stepHeading("account.heading")).toBeInTheDocument()
  })

  it("starts from the top when what the tab kept cannot be read", () => {
    const storage = fakeStorage()
    storage.items.set(STORAGE_KEY, "not json")
    render(view({ storage }))
    expect(stepHeading("welcome.heading")).toBeInTheDocument()
  })

  it("starts over with nothing chosen", () => {
    const storage = fakeStorage({ step: "done", topic: "housing" })
    render(view({ storage }))
    click("done.startOver")
    expect(stepHeading("welcome.heading")).toBeInTheDocument()
    expect(JSON.parse(storage.items.get(STORAGE_KEY)!)).toEqual({
      step: "welcome",
      topic: null
    })
  })
})

describe("topicBillsHref", () => {
  it("selects the subtopics in the entry the bills page reads at any width", () => {
    const params = new URLSearchParams(
      topicBillsHref("housing", 194).split("?")[1]
    )
    expect(params.getAll("bills[refinementList][court][]")).toEqual(["194"])
    expect(params.getAll("bills[refinementList][topics.lvl1][]")).toContain(
      "Housing and Community Development > Landlord and tenant"
    )
    // The Topics filter's own entry is read only while its panel is on the
    // page, which on a phone it is not.
    expect(
      params.getAll("bills[multiselectHierarchicalMenu][topics.lvl1][]")
    ).toEqual([])
  })
})
