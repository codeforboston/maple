import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import type { ConferenceTestimony } from "components/db"
import { InputContext } from "./context"
import { Kebab } from "./Kebab"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

// The menu's other actions reach for the store and the report API.
jest.mock("components/api/report", () => ({
  useReportTestimony: () => ({ isError: false, isSuccess: false })
}))
jest.mock("components/TestimonyCard/ReportModal", () => ({}))
jest.mock("components/TestimonyCard/ReportToast", () => () => null)
jest.mock("components/hooks", () => ({ useAppDispatch: () => jest.fn() }))

// The profiles the reader may open; View user opens one with the router.
const mockVisible = new Set<string>()
const mockPush = jest.fn()
jest.mock("components/db", () => ({
  usePublicProfile: (uid?: string) => ({
    result: uid && mockVisible.has(uid) ? { uid } : undefined
  })
}))
jest.mock("next/router", () => ({
  useRouter: () => ({ push: mockPush })
}))
afterEach(() => {
  mockVisible.clear()
  mockPush.mockClear()
})

const mine = {
  id: "t1",
  authorUid: "me",
  fullName: "Me"
} as unknown as ConferenceTestimony

const mount = (
  onEdit?: () => void,
  cosignLink?: (t: ConferenceTestimony) => string,
  testimony: ConferenceTestimony = mine,
  {
    post,
    onCosign
  }: { post?: boolean; onCosign?: (t: ConferenceTestimony) => void } = {}
) =>
  render(
    <InputContext.Provider
      value={{
        uid: "me",
        subject: "Data Privacy",
        followed: new Set(),
        onEdit,
        onCosign,
        signedIn: true,
        cosignLink,
        byId: new Map()
      }}
    >
      <Kebab testimony={testimony} post={post} />
    </InputContext.Provider>
  )

// Popper places the menu after it opens, so wait for it.
const menu = async (onEdit?: () => void) => {
  mount(onEdit)
  fireEvent.click(screen.getByRole("button"))
  await screen.findByRole("menu")
}

describe("Kebab", () => {
  it("offers the author an edit while the conference takes input", async () => {
    await menu(jest.fn())
    expect(
      screen.getByRole("menuitem", { name: "input.edit" })
    ).toBeInTheDocument()
  })

  it("offers no edit once the conference stops taking it, but keeps reporting", async () => {
    await menu()
    expect(
      screen.queryByRole("menuitem", { name: "input.edit" })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("menuitem", { name: "input.report" })
    ).toBeInTheDocument()
  })

  it("is worked from the keyboard: arrows move through it, Escape hands focus back", async () => {
    mount(jest.fn())
    const toggle = screen.getByRole("button")
    toggle.focus()
    fireEvent.keyDown(toggle, { key: "ArrowDown" })
    const [edit, report] = await screen.findAllByRole("menuitem")
    expect(edit).toHaveFocus()
    fireEvent.keyDown(edit, { key: "ArrowDown" })
    expect(report).toHaveFocus()
    fireEvent.keyDown(report, { key: "Escape" })
    expect(toggle).toHaveFocus()
    expect(toggle).toHaveAttribute("aria-expanded", "false")
  })

  describe("Copy cosign link", () => {
    const link = (t: ConferenceTestimony) =>
      `https://maple.test/c?cosign=${t.id}`
    // null for a closed conference, which offers no link.
    const open = async (
      testimony: ConferenceTestimony,
      cosignLink: typeof link | null = link
    ) => {
      mount(undefined, cosignLink ?? undefined, testimony)
      fireEvent.click(screen.getByRole("button"))
      await screen.findByRole("menu")
    }
    const item = () =>
      screen.queryByRole("menuitem", { name: "input.copy_cosign_link" })

    it("copies the link from the author's own card", async () => {
      const writeText = jest.fn(async () => {})
      Object.assign(navigator, { clipboard: { writeText } })
      await open({ ...mine, authorRole: "organization" } as ConferenceTestimony)
      fireEvent.click(item()!)
      expect(
        await screen.findByText("input.cosign_link_copied")
      ).toBeInTheDocument()
      expect(writeText).toHaveBeenCalledWith("https://maple.test/c?cosign=t1")
    })

    it("shows the link where there is no clipboard", async () => {
      Object.assign(navigator, { clipboard: undefined })
      await open({ ...mine, authorRole: "organization" } as ConferenceTestimony)
      fireEvent.click(item()!)
      expect(
        await screen.findByText("input.cosign_link_not_copied")
      ).toBeInTheDocument()
    })

    it("is not offered on a cosign", async () => {
      // With words, so the menu has something in it (Report) and shows.
      await open({
        ...mine,
        cosignOfId: "t0",
        content: "Agreed."
      } as ConferenceTestimony)
      expect(item()).not.toBeInTheDocument()
    })

    it("shows no menu where it would be empty: your own cosign without words", () => {
      mount(undefined, link, {
        ...mine,
        cosignOfId: "t0"
      } as ConferenceTestimony)
      expect(screen.queryByRole("button")).not.toBeInTheDocument()
    })

    it("is not offered on a legislator's input", async () => {
      await open({ ...mine, authorRole: "legislator" } as ConferenceTestimony)
      expect(item()).not.toBeInTheDocument()
    })

    it("is not offered once the conference has closed", async () => {
      await open(
        { ...mine, authorRole: "organization" } as ConferenceTestimony,
        null
      )
      expect(item()).not.toBeInTheDocument()
    })
  })

  describe("View user", () => {
    // Someone else's input, with words, so Report keeps the menu showing.
    const theirs = {
      ...mine,
      id: "t2",
      authorUid: "them",
      content: "Please pass it."
    } as ConferenceTestimony
    const open = async (testimony: ConferenceTestimony, post = false) => {
      mount(undefined, undefined, testimony, { post })
      fireEvent.click(screen.getByRole("button"))
      await screen.findByRole("menu")
    }
    const item = () =>
      screen.queryByRole("menuitem", { name: "input.view_user" })

    it("opens the author's profile where the reader may see it", async () => {
      mockVisible.add("them")
      await open(theirs)
      fireEvent.click(item()!)
      expect(mockPush).toHaveBeenCalledWith("/profile?id=them")
    })

    it("is greyed out, saying why, where the profile is private", async () => {
      await open(theirs)
      expect(item()).toHaveAttribute("aria-disabled", "true")
      expect(item()).toHaveAccessibleDescription("input.profile_private")
      fireEvent.click(item()!)
      expect(mockPush).not.toHaveBeenCalled()
    })

    it("is not offered on the reader's own, where Edit stands in", async () => {
      mockVisible.add("me")
      await menu(jest.fn())
      expect(item()).not.toBeInTheDocument()
    })

    it("is offered on the popup's post too, as its Actions card has it", async () => {
      mockVisible.add("them")
      await open(theirs, true)
      expect(item()).toBeInTheDocument()
    })
  })

  describe("Cosign", () => {
    const theirs = {
      ...mine,
      id: "t2",
      authorUid: "them",
      content: "Please pass it."
    } as ConferenceTestimony
    const open = async (post: boolean, onCosign = jest.fn()) => {
      mount(undefined, undefined, theirs, { post, onCosign })
      fireEvent.click(screen.getByRole("button"))
      await screen.findByRole("menu")
      return onCosign
    }

    it("comes first on the popup's post and cosigns it", async () => {
      const onCosign = await open(true)
      const items = screen.getAllByRole("menuitem")
      expect(items[0]).toHaveTextContent("input.cosign")
      fireEvent.click(items[0])
      expect(onCosign).toHaveBeenCalledWith(theirs)
    })

    it("is not offered outside the popup", async () => {
      await open(false)
      expect(
        screen.queryByRole("menuitem", { name: "input.cosign" })
      ).not.toBeInTheDocument()
    })

    it("says the reader cosigned it once they have, and does nothing", async () => {
      const yours = {
        id: "c1",
        authorUid: "me",
        cosignOfId: "t2"
      } as unknown as ConferenceTestimony
      render(
        <InputContext.Provider
          value={{
            uid: "me",
            subject: "Data Privacy",
            followed: new Set(),
            signedIn: true,
            byId: new Map([
              [theirs.id, theirs],
              [yours.id, yours]
            ])
          }}
        >
          <Kebab testimony={theirs} post />
        </InputContext.Provider>
      )
      fireEvent.click(screen.getByRole("button"))
      await screen.findByRole("menu")
      expect(
        screen.getByRole("menuitem", { name: "input.you_cosigned_this" })
      ).toHaveAttribute("aria-disabled", "true")
      expect(
        screen.queryByRole("menuitem", { name: "input.cosign" })
      ).not.toBeInTheDocument()
    })
  })
})
