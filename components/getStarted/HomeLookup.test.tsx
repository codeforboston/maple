import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import { useMemberSearch } from "components/db"
import type { LegislatorLookupResult } from "components/legislatorLookup"
import HomeLookup from "./HomeLookup"

jest.mock("components/db", () => ({ useMemberSearch: jest.fn() }))
// The address box itself is tested with the lookup; here it is a button that
// finds what it is told to.
jest.mock("components/legislatorLookup", () => ({
  AddressLookup: ({ onFound, foundNote }: any) => {
    const { createElement } = jest.requireActual("react")
    return createElement(
      "button",
      {
        onClick: () => onFound(mockResult),
        "data-note": String(foundNote?.())
      },
      "stub.find"
    )
  }
}))
jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}(${Object.values(opts).join(",")})` : key
  })
}))

const mockResult: LegislatorLookupResult = {
  address: "1000 COMMONWEALTH AVE, NEWTON, MA, 02459",
  municipality: "NEWTON",
  representative: {
    district: "12th Middlesex",
    member: { id: "REP1", district: "12th Middlesex", name: "Rep Example" }
  },
  senator: { district: "Middlesex and Suffolk", member: null }
}

const INDEX = { representatives: [], senators: [] }

it("says who the address found, and the town, with nothing in the box's own place", () => {
  jest
    .mocked(useMemberSearch)
    .mockReturnValue({ index: INDEX, loading: false } as any)
  const onFound = jest.fn()
  const { rerender } = render(<HomeLookup found={null} onFound={onFound} />)
  // The box's own "filled in below" is left out: there is nothing below.
  expect(screen.getByRole("button", { name: "stub.find" })).toHaveAttribute(
    "data-note",
    "null"
  )
  fireEvent.click(screen.getByRole("button", { name: "stub.find" }))
  expect(onFound).toHaveBeenCalledWith(mockResult)
  rerender(<HomeLookup found={mockResult} onFound={onFound} />)
  expect(
    screen.getByText("home.found(1000 Commonwealth Ave, Newton, MA 02459)")
  ).toBeInTheDocument()
  expect(
    screen.getByText("home.representative(Rep Example,12th Middlesex)")
  ).toBeInTheDocument()
  // A seat with no sitting member.
  expect(
    screen.getByText("home.vacant.senator(Middlesex and Suffolk)")
  ).toBeInTheDocument()
  expect(screen.getByText("home.town(Newton)")).toBeInTheDocument()
})

it("lets the person go on when the list of legislators does not load", () => {
  jest
    .mocked(useMemberSearch)
    .mockReturnValue({ index: undefined, loading: false } as any)
  render(<HomeLookup found={null} onFound={jest.fn()} />)
  expect(screen.getByRole("alert")).toHaveTextContent("home.failed")
})
