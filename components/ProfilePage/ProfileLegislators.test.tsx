import "@testing-library/jest-dom"
import { render, screen } from "@testing-library/react"
import { ProfileLegislators } from "./ProfileLegislators"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

// Whether MAPLE's own legislator pages are public.
let mockLegislators = false
jest.mock("components/featureFlags", () => ({
  flags: () => ({ legislators: mockLegislators })
}))

const rep = { id: "A_B1", name: "Alex Brook", district: "1st Example" }
const senator = { id: "C_D1", name: "Casey Dale", district: "2nd Example" }

const hrefs = () => screen.getAllByRole("link").map(a => a.getAttribute("href"))

describe("ProfileLegislators", () => {
  afterEach(() => {
    mockLegislators = false
  })

  it("links to the legislature's pages until MAPLE's legislator pages are public", () => {
    render(<ProfileLegislators rep={rep} senator={senator} />)
    expect(hrefs()).toEqual([
      "https://malegislature.gov/Legislators/Profile/A_B1",
      "https://malegislature.gov/Legislators/Profile/C_D1"
    ])
  })

  it("links to MAPLE's legislator pages once they are public", () => {
    mockLegislators = true
    render(<ProfileLegislators rep={rep} senator={senator} />)
    expect(hrefs().every(href => href?.startsWith("/legislators/"))).toBe(true)
    expect(hrefs()).toHaveLength(2)
  })

  it("links nowhere for a legislator the profile does not name", () => {
    render(<ProfileLegislators rep={rep} />)
    expect(hrefs()).toEqual([
      "https://malegislature.gov/Legislators/Profile/A_B1"
    ])
  })
})
