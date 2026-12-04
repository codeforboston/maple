import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import { topicBillsHref } from "components/homepage/topicSubtopics"
import { currentGeneralCourt } from "functions/src/shared"
import { GuidedSignUpView, GuidedSignUpViewProps } from "./GuidedSignUp"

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
    t: (key: string, opts?: Record<string, unknown>) => {
      if (!opts?.returnObjects) return key
      // The lists the view reads: the welcome's five lines, the process's six
      // stages and a letter's five parts.
      if (key === "welcome.items")
        return Array.from({ length: 5 }, (_, i) => `${key}.${i}`)
      if (key === "process.chapters")
        return Array.from({ length: 6 }, (_, i) => ({
          title: `chapter.${i}.title`,
          lead: `chapter.${i}.lead`
        }))
      return Array.from({ length: 5 }, (_, i) => ({
        title: `part.${i}.title`,
        body: `part.${i}.body`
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

describe("GuidedSignUpView", () => {
  it("opens on what the tour covers, under the page's one h1", () => {
    render(view())
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    expect(
      screen.getByRole("heading", { name: "welcome.heading" })
    ).toBeInTheDocument()
    expect(screen.getAllByRole("listitem")).toHaveLength(5)
  })

  it("moves a step at a time, forward and back", () => {
    render(view())
    click("welcome.start")
    expect(
      screen.getByRole("heading", { name: "topic.heading" })
    ).toBeInTheDocument()
    click("continue")
    expect(
      screen.getByRole("heading", { name: "process.heading" })
    ).toBeInTheDocument()
    click("back")
    expect(
      screen.getByRole("heading", { name: "topic.heading" })
    ).toBeInTheDocument()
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

  it("asks for a position and three parts of a letter to practice on", () => {
    render(view({ initialStep: "practice" }))
    expect(screen.getAllByRole("radio")).toHaveLength(3)
    expect(screen.getAllByRole("textbox")).toHaveLength(3)
    expect(screen.getByLabelText("part.2.title")).toBeInTheDocument()
    expect(screen.queryByText("part.0.title")).not.toBeInTheDocument()
  })

  it("hands sign-up to the site's own, and shows no pickers signed out", () => {
    const onSignUp = jest.fn()
    const onSignIn = jest.fn()
    render(view({ initialStep: "account", onSignUp, onSignIn }))
    click("account.create")
    expect(onSignUp).toHaveBeenCalledTimes(1)
    click("account.signIn")
    expect(onSignIn).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId("pickers")).not.toBeInTheDocument()
  })

  it("moves on to the legislators once the person has signed in", () => {
    const { rerender } = render(view({ initialStep: "account" }))
    rerender(view({ initialStep: "account", authenticated: true }))
    expect(
      screen.getByRole("heading", { name: "legislators.heading" })
    ).toBeInTheDocument()
    expect(screen.getByTestId("pickers")).toBeInTheDocument()
  })

  it("sends a signed-out person back to the account step for the pickers", () => {
    render(view({ initialStep: "legislators" }))
    expect(screen.queryByTestId("pickers")).not.toBeInTheDocument()
    click("legislators.toAccount")
    expect(
      screen.getByRole("heading", { name: "account.heading" })
    ).toBeInTheDocument()
  })

  it("ends with the chosen topic's bills, or all bills with none chosen", () => {
    const { unmount } = render(view({ initialStep: "topic" }))
    click("topics.housing")
    expect(
      screen.getByRole("button", { name: "topics.housing" })
    ).toHaveAttribute("aria-pressed", "true")
    // Process, practice, then the account step, skipped.
    click("continue")
    click("continue")
    click("continue")
    click("account.skip")
    expect(
      screen.getByRole("link", { name: "done.topicBills" })
    ).toHaveAttribute("href", topicBillsHref("housing", currentGeneralCourt))
    unmount()

    render(view({ initialStep: "done" }))
    expect(screen.getByRole("link", { name: "done.allBills" })).toHaveAttribute(
      "href",
      "/bills"
    )
  })

  it("reminds a signed-in person to verify their email", () => {
    render(
      view({ initialStep: "done", authenticated: true, emailVerified: false })
    )
    expect(screen.getByText("done.verify")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "done.profile" })).toHaveAttribute(
      "href",
      "/edit-profile"
    )
  })
})
