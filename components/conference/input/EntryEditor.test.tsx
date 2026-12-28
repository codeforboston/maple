import "@testing-library/jest-dom"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { ConferenceTestimony, ConferenceWorkingDraft } from "components/db"
import { InputContext } from "./context"
import { EntryEditor } from "./EntryEditor"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>
}))
jest.mock("components/auth", () => ({
  useAuth: () => ({ claims: { role: "user" }, user: { uid: "me" } })
}))
jest.mock("components/db/legislatorMail", () => ({
  useLetterOnRecord: () => false
}))

// What the editor saves, and its publishing, as the panel's edit hook does
// them: a save lands as the draft, which publishing then reads.
const mockSaved = jest.fn()
const mockPublished = jest.fn()
jest.mock("components/db", () => {
  const { useState } = jest.requireActual("react")
  const same = (a: unknown, b: unknown) => (a || undefined) === (b || undefined)
  return {
    useProfile: () => ({
      profile: {
        representative: { id: "r1", name: "Rae Rep", district: "3rd" },
        senator: { id: "s1", name: "Sam Sen", district: "1st" }
      }
    }),
    useMember: () => ({ member: undefined }),
    hasDraftChanged: (
      draft: { position: string; content: string },
      published: { position: string; content: string }
    ) =>
      !same(draft.position, published.position) ||
      !same(draft.content, published.content),
    useEditConferenceTestimony: () => {
      const [draft, setDraft] = useState()
      return {
        loading: false,
        draftLoading: false,
        draft,
        saveDraft: {
          loading: false,
          execute: async (request: ConferenceWorkingDraft) => {
            mockSaved(request)
            setDraft(request)
          }
        },
        publishTestimony: { loading: false, execute: mockPublished }
      }
    }
  }
})

const input = {
  id: "t1",
  authorUid: "me",
  court: 194,
  billId: "H1",
  conferenceId: "H1-S1",
  position: "passSomething",
  content: "Pass it."
} as unknown as ConferenceTestimony

const cosign = {
  ...input,
  id: "c1",
  cosignOfId: "t9",
  cosignOfAuthorUid: "them",
  content: "Agreed."
} as unknown as ConferenceTestimony

const mount = (testimony: ConferenceTestimony, onDone = jest.fn()) => {
  render(
    <InputContext.Provider
      value={{
        uid: "me",
        subject: "Data Privacy",
        bills: "S.1 · H.1",
        followed: new Set(),
        signedIn: true,
        byId: new Map([[testimony.id, testimony]])
      }}
    >
      <EntryEditor testimony={testimony} onDone={onDone} />
    </InputContext.Provider>
  )
  return onDone
}

const save = () => screen.getByRole("button", { name: "input.save" })
const words = () =>
  screen.getAllByRole("textbox").find(f => f.getAttribute("rows") === "5")!
const reason = () => screen.getByPlaceholderText("publish.reasonPlaceholder")
const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } })

beforeEach(() => {
  mockSaved.mockReset()
  mockPublished.mockReset().mockResolvedValue(undefined)
})

describe("EntryEditor", () => {
  it("starts from what's posted, asking for a reason once something changes", () => {
    mount(input)
    expect(words()).toHaveValue("Pass it.")
    expect(reason()).not.toBeVisible()
    expect(save()).toBeDisabled()
    type(words(), "Pass it soon.")
    expect(reason()).toBeVisible()
  })

  it("saves only once something has changed and there's a reason", () => {
    mount(input)
    type(words(), "Pass it soon.")
    expect(save()).toBeDisabled()
    type(reason(), "Clearer.")
    expect(save()).toBeEnabled()
  })

  it("counts a new position, picked from the dropdown, as a change", () => {
    mount(input)
    fireEvent.keyDown(
      screen.getByRole("combobox", { name: "input.position_label" }),
      { key: "ArrowDown" }
    )
    fireEvent.click(screen.getByText("input.position.passNothing.long"))
    type(reason(), "Changed my mind.")
    expect(save()).toBeEnabled()
  })

  it("saves through the draft, then publishes, then goes back to the card", async () => {
    const onDone = mount(input)
    type(words(), "Pass it soon.")
    type(reason(), "Clearer.")
    fireEvent.click(save())
    await waitFor(() => expect(mockPublished).toHaveBeenCalled())
    expect(mockSaved).toHaveBeenCalledWith({
      position: "passSomething",
      content: "Pass it soon.",
      cosignOfId: undefined,
      cosignOfAuthorUid: undefined,
      editReason: "Clearer."
    })
    await waitFor(() => expect(onDone).toHaveBeenCalled())
  })

  it("won't save input without words, and says so", () => {
    mount(input)
    type(words(), "")
    type(reason(), "Starting over.")
    expect(save()).toBeDisabled()
    expect(screen.getByRole("alert")).toHaveTextContent("input.empty_hint")
  })

  it("lets a cosign go without words, saved as one", async () => {
    mount(cosign)
    // Its position is the input's, so there's none to pick.
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument()
    type(words(), "")
    type(reason(), "No words.")
    expect(save()).toBeEnabled()
    fireEvent.click(save())
    await waitFor(() => expect(mockPublished).toHaveBeenCalled())
    expect(mockSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        content: "",
        cosignOfId: "t9",
        cosignOfAuthorUid: "them"
      })
    )
  })

  it("cancels without saving", () => {
    const onDone = mount(input)
    type(words(), "Pass it soon.")
    fireEvent.click(screen.getByRole("button", { name: "input.cancel" }))
    expect(onDone).toHaveBeenCalled()
    expect(mockSaved).not.toHaveBeenCalled()
  })

  it("says where the update goes, worded as an update", () => {
    mount(input)
    expect(screen.getByText("review.goes_update")).toBeInTheDocument()
    expect(screen.getByText("review.public_update")).toBeInTheDocument()
    expect(screen.getByText("review.emailed_update")).toBeInTheDocument()
    expect(screen.getByText("review.weekly_update")).toBeInTheDocument()
  })

  it("shows where it goes only once the edit can be saved", () => {
    mount(input)
    const goes = screen.getByText("review.public_update")
    expect(goes).not.toBeVisible()
    type(words(), "Pass it soon.")
    expect(goes).not.toBeVisible()
    type(reason(), "Clearer.")
    expect(goes).toBeVisible()
  })

  describe("on a phone", () => {
    const { matchMedia } = window
    beforeEach(() => {
      window.matchMedia = jest.fn(() => ({
        matches: true,
        addEventListener: () => {},
        removeEventListener: () => {}
      })) as never
    })
    afterEach(() => {
      window.matchMedia = matchMedia
    })

    it("is a sheet of its own, titled, its X cancelling the edit", () => {
      const onDone = mount(input)
      expect(
        screen.getByRole("dialog", { name: "input.edit_title" })
      ).toBeInTheDocument()
      fireEvent.click(screen.getByRole("button", { name: "input.cancel_edit" }))
      expect(onDone).toHaveBeenCalled()
      expect(mockSaved).not.toHaveBeenCalled()
    })

    it("keeps where it goes as a note, without its heading", () => {
      mount(input)
      expect(screen.queryByText("review.goes_update")).not.toBeInTheDocument()
      expect(screen.getByText("review.public_update")).toBeInTheDocument()
    })
  })
})
