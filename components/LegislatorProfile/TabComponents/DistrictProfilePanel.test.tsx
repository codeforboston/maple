import "@testing-library/jest-dom"
import { render, screen, within } from "@testing-library/react"
import { buildDistrictProfile } from "functions/src/districtProfiles/aggregate"
import {
  referenceData,
  referenceDistrict,
  referenceStatewide
} from "functions/src/districtProfiles/referenceDistrict.fixture"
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

// The Senate district "Norfolk, Worcester and Middlesex", with the figures
// MAPC DataCommon published for its eleven towns.
const profile = buildDistrictProfile(
  referenceDistrict,
  referenceData(),
  referenceStatewide
)

/** The block for one comparison: its label and the two bars under it. */
const comparison = (label: string) =>
  within(screen.getByText(label).parentElement as HTMLElement)

describe("DistrictProfilePanel", () => {
  beforeEach(() => {
    render(<DistrictProfilePanel profile={profile} />)
  })

  it("presents a district that follows town lines as the district's own figures", () => {
    expect(screen.getByText("About This District")).toBeInTheDocument()
    expect(
      screen.queryByText("Residents of These Communities")
    ).not.toBeInTheDocument()
    expect(screen.getByText("This district")).toBeInTheDocument()
    expect(
      screen.queryByText(/This district includes part of/)
    ).not.toBeInTheDocument()
    expect(screen.queryByText("In District")).not.toBeInTheDocument()
  })

  it("shows the key figures", () => {
    expect(screen.getByText("179,680")).toBeInTheDocument()
    expect(
      screen.getByText("+6.9% since 2010–14. Massachusetts: +5.8%.")
    ).toBeInTheDocument()
    expect(screen.getByText("64,962")).toBeInTheDocument()
    expect(
      screen.getByText("79.2% own their home and 20.8% rent.")
    ).toBeInTheDocument()
    expect(screen.getByText("11")).toBeInTheDocument()
    expect(screen.getByText("$96,365 to $250,000+")).toBeInTheDocument()
  })

  it("lists the towns largest first", () => {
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
  })

  it.each([
    ["Under 18", "23.0%", "19.4%"],
    ["65 and over", "17.4%", "17.9%"],
    ["Households that rent", "20.8%", "37.5%"],
    ["Households paying 30% or more of income for housing", "29.2%", "35.7%"],
    ["Drive alone", "83.0%", "75.2%"],
    ["Commute of an hour or more", "16.6%", "11.6%"],
    ["State aid", "13.8%", "19.4%"]
  ])("compares %s with the state", (label, district, statewide) => {
    const row = comparison(label)

    expect(row.getByText(district)).toBeInTheDocument()
    expect(row.getByText("in this district")).toBeInTheDocument()
    expect(row.getByText(`${statewide} statewide`)).toBeInTheDocument()
  })

  it("explains the town budget figures", () => {
    expect(
      screen.getByText(
        /fiscal year 2026, which totals \$1\.16 billion for this district.*State aid ranges from 3\.1% of revenue in Dover to 32\.7% in Milford.*regional school districts is not included/
      )
    ).toBeInTheDocument()
  })

  it("credits and links the source", () => {
    expect(
      screen.getByRole("link", { name: "MAPC DataCommon" })
    ).toHaveAttribute("href", "https://datacommon.mapc.org")
    expect(screen.getByText(/Totals calculated by MAPLE\./)).toBeInTheDocument()
  })
})

describe("DistrictProfilePanel for a single-town district", () => {
  it("shows one median and no range of state aid", () => {
    const [town] = profile.municipalities.filter(m => m.name === "Milford")
    render(
      <DistrictProfilePanel profile={{ ...profile, municipalities: [town] }} />
    )

    expect(screen.getAllByText("$96,365")).toHaveLength(2)
    expect(screen.getByText("The median for Milford.")).toBeInTheDocument()
    expect(screen.queryByText(/State aid ranges/)).not.toBeInTheDocument()
  })
})

describe("DistrictProfilePanel for a district that splits a municipality", () => {
  // The same towns, but with only some precincts of two of them in the
  // district. The data is by municipality, so the totals do not change.
  const split = {
    ...profile,
    municipalities: profile.municipalities.map(m => ({
      ...m,
      partial: m.name === "Milford" || m.name === "Franklin"
    }))
  }

  beforeEach(() => {
    render(<DistrictProfilePanel profile={split} />)
  })

  it("says the figures are for the communities, not the district", () => {
    expect(
      screen.getByText("The Communities in This District")
    ).toBeInTheDocument()
    expect(screen.queryByText("About This District")).not.toBeInTheDocument()
    expect(
      screen.getByText(
        "This district includes part of Franklin and Milford. The figures below cover each city and town as a whole, not only the part inside the district."
      )
    ).toBeInTheDocument()
    expect(
      screen.getByText("Residents of These Communities")
    ).toBeInTheDocument()
    expect(screen.getByText("179,680")).toBeInTheDocument()
    expect(screen.getByText("These communities")).toBeInTheDocument()
    expect(screen.queryByText("in this district")).not.toBeInTheDocument()
    expect(screen.getAllByText("in these communities").length).toBeGreaterThan(
      0
    )
    expect(
      screen.getByText(/totals \$1\.16 billion for these communities/)
    ).toBeInTheDocument()
    expect(screen.getByText(/not the district alone\./)).toBeInTheDocument()
  })

  it("marks each town as in the district in whole or in part", () => {
    const rows = screen.getAllByRole("row").slice(1)

    expect(screen.getByText("In District")).toBeInTheDocument()
    expect(screen.getByText("9 in whole and 2 in part.")).toBeInTheDocument()
    expect(within(rows[0]).getByText("Franklin")).toBeInTheDocument()
    expect(within(rows[0]).getByText("Part")).toBeInTheDocument()
    expect(within(rows[1]).getByText("Needham")).toBeInTheDocument()
    expect(within(rows[1]).getByText("Whole")).toBeInTheDocument()
  })
})
