import "@testing-library/jest-dom"
import { render, screen, within } from "@testing-library/react"
import { referenceProfile } from "functions/src/districtProfiles/referenceDistrict.fixture"
import { DistrictProfilePanel } from "./DistrictProfilePanel"

jest.mock("next-i18next", () => ({
  useTranslation: () => {
    const legislators = require("../../../public/locales/en/legislators.json")
    return {
      t: (key: string, values: Record<string, unknown> = {}) => {
        const text = key
          .split(".")
          .reduce((node: any, part: string) => node?.[part], legislators)
        return typeof text === "string"
          ? text.replace(/{{(\w+)}}/g, (_, name) => String(values[name]))
          : key
      }
    }
  }
}))

// The Senate district "Norfolk, Worcester and Middlesex", with the figures the
// Census Bureau and MAPC DataCommon published for it and its eleven towns.
const profile = referenceProfile()

/** The block for one comparison: its label and the two bars under it. */
const comparison = (label: string) =>
  within(screen.getByText(label).parentElement as HTMLElement)

describe("DistrictProfilePanel", () => {
  beforeEach(() => {
    render(<DistrictProfilePanel profile={profile} />)
  })

  it("shows the district's key figures with their margins of error", () => {
    expect(screen.getByText("About This District")).toBeInTheDocument()
    expect(screen.getByText("179,680")).toBeInTheDocument()
    expect(
      screen.getByText("Estimate for 2020–24, give or take 87.")
    ).toBeInTheDocument()
    expect(screen.getByText("64,962")).toBeInTheDocument()
    expect(
      screen.getByText("79.2% own their home and 20.8% rent.")
    ).toBeInTheDocument()
    expect(screen.getByText("$145,297")).toBeInTheDocument()
    expect(
      screen.getByText("Give or take $2,992. Massachusetts: $103,960.")
    ).toBeInTheDocument()
    expect(screen.getByText("11")).toBeInTheDocument()
  })

  it.each([
    ["Under 18", "23.0%", "19.4%"],
    ["65 and over", "17.4%", "17.9%"],
    ["Households that rent", "20.8%", "37.5%"],
    ["Households in single-family homes", "78.2%", "57.1%"],
    ["Households paying 30% or more of income for housing", "29.2%", "35.7%"],
    ["Drive alone", "83.0%", "75.2%"],
    ["Commute of an hour or more", "16.6%", "11.6%"]
  ])("compares %s in the district with the state", (label, district, state) => {
    const row = comparison(label)

    expect(row.getByText(district)).toBeInTheDocument()
    expect(row.getByText("in this district")).toBeInTheDocument()
    expect(row.getByText(`${state} statewide`)).toBeInTheDocument()
  })

  it("lists the towns largest first, with each one's share of the district", () => {
    const rows = screen.getAllByRole("row").slice(1)

    expect(rows).toHaveLength(11)
    expect(within(rows[0]).getByText("Franklin")).toBeInTheDocument()
    expect(within(rows[0]).getByText("33,154")).toBeInTheDocument()
    expect(within(rows[0]).getByText("18.5%")).toBeInTheDocument()
    expect(within(rows[0]).getByText("$145,773")).toBeInTheDocument()
    expect(within(rows[0]).getByText("21.8%")).toBeInTheDocument()
    expect(within(rows[0]).getByText("19.2%")).toBeInTheDocument()
    expect(within(rows[10]).getByText("Sherborn")).toBeInTheDocument()
    expect(within(rows[10]).getByText("$250,000+")).toBeInTheDocument()
    expect(screen.queryByText("In District")).not.toBeInTheDocument()
    expect(screen.queryByText(/includes only part of/)).not.toBeInTheDocument()
  })

  it("presents town budgets as the towns' figures, not the district's", () => {
    const row = comparison("State aid")

    expect(row.getByText("13.8%")).toBeInTheDocument()
    expect(row.getByText("in its cities and towns")).toBeInTheDocument()
    expect(row.getByText("19.4% statewide")).toBeInTheDocument()
    expect(
      screen.getByText(
        /fiscal year 2026, which totals \$1\.16 billion\..*State aid ranges from 3\.1% of revenue in Dover to 32\.7% in Milford.*regional school districts is not included/
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/counted in full/)).not.toBeInTheDocument()
  })

  it("credits and links both sources", () => {
    expect(
      screen.getByRole("link", { name: "U.S. Census Bureau" })
    ).toHaveAttribute("href", "https://data.census.gov")
    expect(
      screen.getByRole("link", { name: "MAPC DataCommon" })
    ).toHaveAttribute("href", "https://datacommon.mapc.org")
    expect(
      screen.getByText(/Budget totals calculated by MAPLE\./)
    ).toBeInTheDocument()
  })
})

describe("DistrictProfilePanel for a district that splits a municipality", () => {
  // A district with only some precincts of two of its towns. The Census
  // Bureau's figures are for the district itself, so they are far smaller
  // than the towns added up.
  const split = {
    ...profile,
    census: { ...profile.census, residents: 150000, residentsMoe: 2100 },
    municipalities: profile.municipalities.map(m => ({
      ...m,
      partial: m.name === "Milford" || m.name === "Franklin"
    }))
  }

  beforeEach(() => {
    render(<DistrictProfilePanel profile={split} />)
  })

  it("still shows the district's own figures", () => {
    expect(screen.getByText("About This District")).toBeInTheDocument()
    expect(screen.getByText("150,000")).toBeInTheDocument()
    expect(
      screen.getByText("Estimate for 2020–24, give or take 2,100.")
    ).toBeInTheDocument()
    expect(screen.getAllByText("in this district").length).toBeGreaterThan(0)
  })

  it("says which towns are only partly in the district", () => {
    const rows = screen.getAllByRole("row").slice(1)

    expect(
      screen.getByText(
        "This district includes only part of Franklin and Milford. Each city and town below is shown as a whole."
      )
    ).toBeInTheDocument()
    expect(screen.getByText("9 in whole and 2 in part.")).toBeInTheDocument()
    expect(screen.getByText("In District")).toBeInTheDocument()
    expect(within(rows[0]).getByText("Franklin")).toBeInTheDocument()
    expect(within(rows[0]).getByText("Part")).toBeInTheDocument()
    expect(within(rows[1]).getByText("Needham")).toBeInTheDocument()
    expect(within(rows[1]).getByText("Whole")).toBeInTheDocument()
  })

  it("does not show a town's share of a district it is only partly in", () => {
    expect(screen.queryByText("Share of District")).not.toBeInTheDocument()
    expect(screen.queryByText("18.5%")).not.toBeInTheDocument()
  })

  it("says the town budgets count each town in full", () => {
    expect(
      screen.getByText(
        /A city or town that is only partly in the district is counted in full\./
      )
    ).toBeInTheDocument()
  })
})

describe("DistrictProfilePanel edge cases", () => {
  it("shows a top-coded district median without a margin of error", () => {
    render(
      <DistrictProfilePanel
        profile={{
          ...profile,
          census: {
            ...profile.census,
            medianHouseholdIncome: 250001,
            medianHouseholdIncomeMoe: null,
            medianIncomeTopCoded: true
          }
        }}
      />
    )

    expect(screen.getAllByText("$250,000+").length).toBe(3)
    expect(screen.getByText("Massachusetts: $103,960.")).toBeInTheDocument()
  })

  it("shows no range of state aid for a single-town district", () => {
    const [town] = profile.municipalities.filter(m => m.name === "Milford")
    render(
      <DistrictProfilePanel profile={{ ...profile, municipalities: [town] }} />
    )

    expect(screen.queryByText(/State aid ranges/)).not.toBeInTheDocument()
  })
})
