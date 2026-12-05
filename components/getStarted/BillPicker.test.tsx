import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import { BillChoice } from "./BillPicker"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    // A key as itself; with values to fill in, "key(value,value)".
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}(${Object.values(opts).join(",")})` : key
  })
}))

const day = 24 * 60 * 60 * 1000

/** A bill as the search returns it. */
const bill = {
  number: "H100",
  title: "An Act relative to testing",
  summary: "It tests things.",
  currentCommittee: "Joint Committee on Tests",
  nextHearingAt: Date.now() + 7 * day,
  testimonyCount: 3
}

describe("BillChoice", () => {
  it("is one button that chooses the bill by its id", () => {
    const onChoose = jest.fn()
    render(<BillChoice bill={bill} onChoose={onChoose} />)
    const choice = screen.getByRole("button")
    expect(choice).toHaveTextContent("H.100: An Act relative to testing")
    expect(choice).toHaveTextContent("It tests things.")
    expect(choice).toHaveTextContent("bill.committee: Joint Committee on Tests")
    expect(choice).toHaveTextContent("bill.hearing_scheduled_for(")
    fireEvent.click(choice)
    expect(onChoose).toHaveBeenCalledWith("H100")
  })

  it("says who is weighing in and who filed it, where the search knows", () => {
    render(
      <BillChoice
        bill={{
          ...bill,
          endorseCount: 2,
          opposeCount: 1,
          neutralCount: 0,
          primarySponsor: "Pat Example",
          cosponsorCount: 4
        }}
        onChoose={jest.fn()}
      />
    )
    const choice = screen.getByRole("button")
    expect(choice).toHaveTextContent(
      "bill.voicesShort(3) bill.positions(2,1,0)"
    )
    expect(choice).toHaveTextContent("sponsor: Pat Example bill.and_others(4)")
  })

  it("leaves out voices and sponsors where there are none", () => {
    render(
      <BillChoice bill={{ ...bill, testimonyCount: 0 }} onChoose={jest.fn()} />
    )
    const choice = screen.getByRole("button")
    expect(choice).not.toHaveTextContent("bill.voicesShort")
    expect(choice).not.toHaveTextContent("sponsor")
  })

  it("shortens a long summary and leaves out a hearing already held", () => {
    render(
      <BillChoice
        bill={{
          ...bill,
          summary: "word ".repeat(100),
          nextHearingAt: Date.now() - day
        }}
        onChoose={jest.fn()}
      />
    )
    const choice = screen.getByRole("button")
    expect(choice.querySelector(".summary")?.textContent).toMatch(/…$/)
    expect(choice.querySelector(".summary")?.textContent?.length).toBeLessThan(
      200
    )
    expect(choice).not.toHaveTextContent("bill.hearing_scheduled_for")
  })
})
