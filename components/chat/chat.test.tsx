import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import messages from "../../public/locales/en/chat.json"
import {
  ALLOWED_ELEMENTS,
  AnswerMarkdown,
  BillLinkOnly,
  CappedList,
  plainText
} from "./AnswerMarkdown"
import { chamberOf, formatBillNumber } from "./ChamberChip"
import { billSearchUrl } from "./links"
import { TestimonySplit } from "./TestimonySplit"
import { ConversationRail } from "./ConversationRail"

// Real chat.json strings with {{var}} interpolation, so tests read what users see.
jest.mock("next-i18next", () => {
  const msgs = jest.requireActual("../../public/locales/en/chat.json")
  return {
    useTranslation: () => ({
      t: (key: string, vars: Record<string, unknown> = {}) => {
        const s = key.split(".").reduce((o: any, k) => o?.[k], msgs)
        return typeof s === "string"
          ? s.replace(/{{(\w+)}}/g, (_, v) => String(vars[v]))
          : key
      }
    })
  }
})

// Whether MAPLE's own legislator pages are public.
let mockLegislators = false
jest.mock("components/featureFlags", () => ({
  flags: () => ({ legislators: mockLegislators })
}))

const markdownProps = jest.fn()
jest.mock("react-markdown", () => ({
  __esModule: true,
  default: (props: any) => {
    markdownProps(props)
    return <div>{props.children}</div>
  }
}))

describe("AnswerMarkdown", () => {
  test("only paragraphs, bold, links and lists render as elements; the rest unwrap to text", () => {
    render(<AnswerMarkdown text="## Heading" />)
    const props = markdownProps.mock.calls.at(-1)[0]
    expect(props.unwrapDisallowed).toBe(true)
    expect(props.allowedElements).toEqual(ALLOWED_ELEMENTS)
    for (const tag of [
      "h1",
      "h2",
      "h3",
      "table",
      "td",
      "pre",
      "code",
      "img",
      "hr",
      "blockquote"
    ])
      expect(ALLOWED_ELEMENTS).not.toContain(tag)
  })

  test("bullet lists stop at five items", () => {
    const items = ["1", "2", "3", "4", "5", "6"].flatMap(n => [
      "\n",
      <li key={n}>{n}</li>
    ])
    render(<CappedList>{items}</CappedList>)
    expect(screen.getAllByRole("listitem").map(li => li.textContent)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5"
    ])
  })

  test("a partial answer is marked incomplete", () => {
    render(<AnswerMarkdown text="Partial" incomplete />)
    expect(screen.getByText(messages.answer.incomplete)).toBeTruthy()
  })
})

describe("TestimonySplit", () => {
  test("exposes a text equivalent of the bar", () => {
    render(
      <TestimonySplit counts={{ support: 287, oppose: 98, neutral: 27 }} />
    )
    expect(
      screen.getByRole("img", {
        name: "Testimony: 287 support, 98 oppose, 27 neutral"
      })
    ).toBeTruthy()
  })

  test("no bar when nobody has testified", () => {
    render(<TestimonySplit counts={{ support: 0, oppose: 0, neutral: 0 }} />)
    expect(screen.queryByRole("img")).toBeNull()
    expect(screen.getByText(messages.split.none)).toBeTruthy()
  })
})

test("bill ids format the way MAPLE shows them", () => {
  expect(formatBillNumber("H1440")).toBe("H.1440")
  expect(formatBillNumber("S886")).toBe("S.886")
  expect(chamberOf("S886")).toBe("senate")
  expect(chamberOf("H1440")).toBe("house")
})

test("search-all link carries the question into MAPLE's bill search", () => {
  expect(billSearchUrl("bike lanes & rent")).toBe(
    "/bills?bills%5Bquery%5D=bike%20lanes%20%26%20rent"
  )
})

test("answer links: MAPLE's pages and the legislature's stay links; any other URL becomes plain text", () => {
  mockLegislators = true
  const { container } = render(
    <>
      <BillLinkOnly href="/bills/192/H1440">H.1440</BillLinkOnly>
      <BillLinkOnly href="/conferences/194/phones">conference</BillLinkOnly>
      <BillLinkOnly href="/hearing/5220">hearing</BillLinkOnly>
      <BillLinkOnly href="/legislators/194/P_J1">legislator</BillLinkOnly>
      <BillLinkOnly href="/lobbying/bills/194/H4746">lobbying</BillLinkOnly>
      <BillLinkOnly href="/submit-testimony?billId=S22&court=194&step=position">
        testify
      </BillLinkOnly>
      <BillLinkOnly href="https://malegislature.gov/Search/FindMyLegislator">
        lookup
      </BillLinkOnly>
      <BillLinkOnly href="https://evil.example/bills/192/H1440">
        fake
      </BillLinkOnly>
      <BillLinkOnly href="https://malegislature.gov.evil.example/x">
        lookalike
      </BillLinkOnly>
      <BillLinkOnly href="/bills/192/H1440/../../login">sneaky</BillLinkOnly>
      <BillLinkOnly href="/submit-testimony?billId=S22&court=194&step=publish">
        skips ahead
      </BillLinkOnly>
      <BillLinkOnly href="javascript:alert(1)">js</BillLinkOnly>
    </>
  )
  const links = [...container.querySelectorAll("a")].map(a =>
    a.getAttribute("href")
  )
  expect(links).toEqual([
    "/bills/192/H1440",
    "/conferences/194/phones",
    "/hearing/5220",
    "/legislators/194/P_J1",
    "/lobbying/bills/194/H4746",
    "/submit-testimony?billId=S22&court=194&step=position",
    "https://malegislature.gov/Search/FindMyLegislator"
  ])
  expect(container.textContent).toContain("fake")
  mockLegislators = false
})

test("answer links: a legislator goes to the legislature's page until MAPLE's legislator pages are public", () => {
  const { container } = render(
    <>
      <BillLinkOnly href="/legislators/194/P_J1">legislator</BillLinkOnly>
      <BillLinkOnly href="/bills/192/H1440">H.1440</BillLinkOnly>
    </>
  )
  const links = [...container.querySelectorAll("a")].map(a =>
    a.getAttribute("href")
  )
  expect(links).toEqual([
    "https://malegislature.gov/Legislators/Profile/P_J1",
    "/bills/192/H1440"
  ])
})

test("the screen-reader announcement drops markdown syntax", () => {
  expect(
    plainText(
      "[H.742](/bills/194/H742) is in the **Joint Committee**.\n- one\n- two"
    )
  ).toBe("H.742 is in the Joint Committee.\none\ntwo")
})

describe("ConversationRail delete", () => {
  const threads = [
    { id: "t-1", title: "Rent control", updatedLabel: "Today" },
    { id: "t-2", title: "School funding", updatedLabel: "Dec 1" }
  ]

  async function openDelete(onDelete: (id: string) => Promise<void>) {
    render(
      <ConversationRail threads={threads} status="ready" onDelete={onDelete} />
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Options for “School funding”" })
    )
    await userEvent.click(screen.getByRole("button", { name: "Delete" }))
    // getByText throws if the dialog doesn't name the conversation.
    screen.getByText(
      "“School funding” and what Ask MAPLE remembers from it will be deleted. This can't be undone."
    )
  }

  const confirmDelete = () =>
    userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" })
    )

  test("asks first, then deletes the chosen conversation", async () => {
    const onDelete = jest.fn(async () => {})
    await openDelete(onDelete)
    expect(onDelete).not.toHaveBeenCalled()
    await confirmDelete()
    expect(onDelete).toHaveBeenCalledWith("t-2")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  test("Cancel deletes nothing", async () => {
    const onDelete = jest.fn(async () => {})
    await openDelete(onDelete)
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(onDelete).not.toHaveBeenCalled()
  })

  test("a failed delete says so and keeps the dialog open", async () => {
    await openDelete(async () => {
      throw new Error("502")
    })
    await confirmDelete()
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn't delete the conversation. Try again."
    )
    expect(screen.queryByRole("dialog")).not.toBeNull()
  })

  test("without onDelete, rows have no options", () => {
    render(<ConversationRail threads={threads} status="ready" />)
    expect(screen.queryByRole("button", { name: /Options/ })).toBeNull()
  })
})
