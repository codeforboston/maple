import "@testing-library/jest-dom"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { MemberSearchIndex } from "../db"
import { AddressLookup } from "./AddressLookup"
import {
  GEOCODER_URL,
  HOUSE_DISTRICTS_URL,
  SENATE_DISTRICTS_URL,
  SUGGEST_URL
} from "./massgis"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => i18nKey
}))

const index: MemberSearchIndex = {
  representatives: [
    {
      MemberCode: "R1",
      Name: "Pat Example",
      District: "8th Suffolk",
      EmailAddress: "pat@example.org",
      Party: "Democrat",
      Branch: "House"
    }
  ],
  senators: [
    {
      MemberCode: "S1",
      Name: "Lee Placeholder",
      District: "Third Suffolk",
      EmailAddress: "lee@example.org",
      Party: "Democrat",
      Branch: "Senate"
    }
  ]
}

let geocoderCandidates: unknown[] = []
let geocoderDown = false
let suggestions: unknown[] = []
let suggestDown = false
/** Every request made, to check what was sent. */
let requests: URL[] = []

beforeEach(() => {
  geocoderDown = false
  suggestions = []
  suggestDown = false
  requests = []
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input))
    requests.push(url)
    const base = `${url.origin}${url.pathname}`
    const json = (body: unknown) =>
      ({ ok: true, status: 200, json: async () => body } as Response)
    if (base === SUGGEST_URL) {
      if (suggestDown) throw new TypeError("Failed to fetch")
      return json({ suggestions })
    }
    if (base === GEOCODER_URL) {
      if (geocoderDown) throw new TypeError("Failed to fetch")
      return json({ candidates: geocoderCandidates })
    }
    if (base === HOUSE_DISTRICTS_URL)
      return json({ features: [{ attributes: { REP_DIST: "8th Suffolk" } }] })
    if (base === SENATE_DISTRICTS_URL)
      return json({ features: [{ attributes: { SEN_DIST: "Third Suffolk" } }] })
    throw new Error(`unexpected request ${url}`)
  }) as typeof fetch
})

const match = (address: string, score: number) => ({
  address,
  score,
  location: { x: -71.06, y: 42.36 },
  attributes: { Addr_type: "PointAddress" }
})

const box = () => screen.getByRole("combobox")
const geocoderRequests = () =>
  requests.filter(url => `${url.origin}${url.pathname}` === GEOCODER_URL)
const suggestRequests = () =>
  requests.filter(url => `${url.origin}${url.pathname}` === SUGGEST_URL)

async function search(text: string) {
  await userEvent.type(box(), text)
  await userEvent.click(
    screen.getByRole("button", { name: "legislator.lookup.find" })
  )
}

it("fills in both legislators for a clear match", async () => {
  geocoderCandidates = [match("10 EXAMPLE ST, BOSTON, MA, 02108", 100)]
  const onFound = jest.fn()
  render(<AddressLookup index={index} onFound={onFound} />)

  await search("10 Example St, Boston")

  await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1))
  expect(onFound.mock.calls[0][0]).toMatchObject({
    address: "10 EXAMPLE ST, BOSTON, MA, 02108",
    representative: { member: { id: "R1", name: "Pat Example" } },
    senator: { member: { id: "S1", name: "Lee Placeholder" } }
  })
  expect(screen.getByText("legislator.lookup.found")).toBeInTheDocument()
})

it("lets the user pick when the address is ambiguous", async () => {
  geocoderCandidates = [
    match("1 SAMPLE ST, BOSTON, MA, 02108", 100),
    match("1 SAMPLE ST, BROOKLINE, MA, 02446", 100)
  ]
  const onFound = jest.fn()
  render(<AddressLookup index={index} onFound={onFound} />)

  await search("1 Sample St")
  await userEvent.click(
    await screen.findByRole("button", {
      name: "1 Sample St, Brookline, MA 02446"
    })
  )

  await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1))
  expect(onFound.mock.calls[0][0].address).toBe(
    "1 SAMPLE ST, BROOKLINE, MA, 02446"
  )
})

it("points to the legislature's tool when MassGIS is down", async () => {
  geocoderDown = true
  const onFound = jest.fn()
  render(<AddressLookup index={index} onFound={onFound} />)

  await search("10 Example St, Boston")

  expect(
    await screen.findByText("legislator.lookup.unavailable")
  ).toBeInTheDocument()
  expect(onFound).not.toHaveBeenCalled()
})

describe("suggestions as you type", () => {
  beforeEach(() => {
    suggestions = [
      { text: "10 EXAMPLE ST, BOSTON, MA, 02108", magicKey: "k1" },
      { text: "10 EXAMPLE ST, BROOKLINE, MA, 02446", magicKey: "k2" }
    ]
  })

  it("lists matching addresses, tidied, under the box", async () => {
    render(<AddressLookup index={index} onFound={jest.fn()} />)

    await userEvent.type(box(), "10 Exam")

    expect(await screen.findAllByRole("option")).toHaveLength(2)
    expect(
      screen.getByRole("option", { name: "10 Example St, Brookline, MA 02446" })
    ).toBeInTheDocument()
    expect(box()).toHaveAttribute("aria-expanded", "true")
    // One request for the finished text, not one per keystroke
    expect(suggestRequests().map(url => url.searchParams.get("text"))).toEqual([
      "10 Exam"
    ])
  })

  it("waits for a few characters", async () => {
    render(<AddressLookup index={index} onFound={jest.fn()} />)

    await userEvent.type(box(), "10")
    await new Promise(resolve => setTimeout(resolve, 400))

    expect(suggestRequests()).toHaveLength(0)
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })

  it("looks up a clicked suggestion exactly", async () => {
    geocoderCandidates = [match("10 EXAMPLE ST, BROOKLINE, MA, 02446", 100)]
    const onFound = jest.fn()
    render(<AddressLookup index={index} onFound={onFound} />)

    await userEvent.type(box(), "10 Exam")
    await userEvent.click(
      await screen.findByRole("option", {
        name: "10 Example St, Brookline, MA 02446"
      })
    )

    await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1))
    const [geocode] = geocoderRequests()
    expect(geocode.searchParams.get("magicKey")).toBe("k2")
    expect(geocode.searchParams.get("SingleLine")).toBe(
      "10 EXAMPLE ST, BROOKLINE, MA, 02446"
    )
    expect(box()).toHaveValue("10 Example St, Brookline, MA 02446")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })

  it("picks with the arrow keys and Enter", async () => {
    geocoderCandidates = [match("10 EXAMPLE ST, BROOKLINE, MA, 02446", 100)]
    const onFound = jest.fn()
    render(<AddressLookup index={index} onFound={onFound} />)

    await userEvent.type(box(), "10 Exam")
    await screen.findAllByRole("option")
    await userEvent.keyboard("{ArrowDown}{ArrowDown}")

    const active = screen.getByRole("option", { selected: true })
    expect(active).toHaveTextContent("10 Example St, Brookline, MA 02446")
    expect(box()).toHaveAttribute("aria-activedescendant", active.id)

    await userEvent.keyboard("{Enter}")

    await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1))
    expect(geocoderRequests()[0].searchParams.get("magicKey")).toBe("k2")
  })

  it("closes on Escape, and Enter then looks up the typed text", async () => {
    geocoderCandidates = [match("10 EXAMPLE ST, BOSTON, MA, 02108", 100)]
    const onFound = jest.fn()
    render(<AddressLookup index={index} onFound={onFound} />)

    await userEvent.type(box(), "10 Example St, Boston")
    await screen.findAllByRole("option")
    await userEvent.keyboard("{Escape}")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()

    await userEvent.keyboard("{Enter}")

    await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1))
    const [geocode] = geocoderRequests()
    expect(geocode.searchParams.get("SingleLine")).toBe("10 Example St, Boston")
    expect(geocode.searchParams.has("magicKey")).toBe(false)
  })

  it("still looks up typed text when suggestions fail", async () => {
    suggestDown = true
    geocoderCandidates = [match("10 EXAMPLE ST, BOSTON, MA, 02108", 100)]
    const onFound = jest.fn()
    render(<AddressLookup index={index} onFound={onFound} />)

    await search("10 Example St, Boston")

    await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })
})

it("offers to undo a lookup", async () => {
  geocoderCandidates = [match("10 EXAMPLE ST, BOSTON, MA, 02108", 100)]
  const onUndo = jest.fn()
  render(<AddressLookup index={index} onFound={jest.fn()} onUndo={onUndo} />)

  await search("10 Example St, Boston")
  await userEvent.click(
    await screen.findByRole("button", { name: "legislator.lookup.undo" })
  )

  expect(onUndo).toHaveBeenCalledTimes(1)
  expect(
    await screen.findByText("legislator.lookup.undone")
  ).toBeInTheDocument()
})

it("never submits a form it sits in", async () => {
  // On Edit Profile the box is inside the profile form, whose submit saves the
  // profile and leaves the page.
  geocoderCandidates = [match("10 EXAMPLE ST, BOSTON, MA, 02108", 100)]
  const outerSubmit = jest.fn((event: React.FormEvent) =>
    event.preventDefault()
  )
  const onFound = jest.fn()
  render(
    <form onSubmit={outerSubmit}>
      <AddressLookup index={index} onFound={onFound} />
    </form>
  )

  await userEvent.type(box(), "10 Example St, Boston{Enter}")
  await waitFor(() => expect(onFound).toHaveBeenCalledTimes(1))
  await userEvent.click(
    screen.getByRole("button", { name: "legislator.lookup.find" })
  )
  await waitFor(() => expect(onFound).toHaveBeenCalledTimes(2))

  expect(outerSubmit).not.toHaveBeenCalled()
})
