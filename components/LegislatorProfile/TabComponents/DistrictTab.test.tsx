import "@testing-library/jest-dom"
import { render, screen } from "@testing-library/react"
import { DistrictTab } from "./DistrictTab"
import type { District } from "components/db"
import { buildDistrictProfile } from "functions/src/districtProfiles/aggregate"
import {
  referenceData,
  referenceDistrict,
  referenceStatewide
} from "functions/src/districtProfiles/referenceDistrict.fixture"

jest.mock("next-i18next", () => ({
  useTranslation: () => {
    const legislators = require("../../../public/locales/en/legislators.json")
    return {
      t: (key: string) =>
        key
          .split(".")
          .reduce((node: any, part: string) => node?.[part], legislators) ?? key
    }
  }
}))

const baseDistrict: District = {
  id: "house-9-hampden",
  branch: "House",
  district: "9th Hampden",
  sourceDistrict: "Ninth Hampden",
  sourceUrl: "https://example.test/districts",
  fetchedAt: {} as any,
  municipalities: []
}

describe("DistrictTab", () => {
  it("renders full-town-only districts without subdivision chips", () => {
    render(
      <DistrictTab
        district={{
          ...baseDistrict,
          municipalities: [
            { name: "West Springfield", subdivisions: [] },
            { name: "Springfield", subdivisions: [] }
          ]
        }}
      />
    )

    expect(screen.getAllByText("9th Hampden District")).toHaveLength(2)
    expect(
      screen.getByText("West Springfield & Springfield")
    ).toBeInTheDocument()
    expect(screen.queryByText(/Ward/)).not.toBeInTheDocument()
    expect(
      screen.getByText("Source: MA Secretary of the Commonwealth district data")
    ).toBeInTheDocument()
  })

  it("renders subdivision chips and prefixes them when multiple municipalities are split", () => {
    render(
      <DistrictTab
        district={{
          ...baseDistrict,
          municipalities: [
            {
              name: "West Springfield",
              subdivisions: ["Ward 1 Precinct C1"]
            },
            {
              name: "Springfield",
              subdivisions: ["Ward 8 Precinct A", "Ward 8 Precinct B"]
            }
          ]
        }}
      />
    )

    expect(
      screen.getByText("West Springfield: Ward 1 Precinct C1")
    ).toBeInTheDocument()
    expect(
      screen.getByText("Springfield: Ward 8 Precinct A")
    ).toBeInTheDocument()
    expect(
      screen.getByText("Springfield: Ward 8 Precinct B")
    ).toBeInTheDocument()
  })

  it("shows no district data panel when the district has no profile", () => {
    render(
      <DistrictTab
        district={{
          ...baseDistrict,
          municipalities: [
            { name: "Springfield", subdivisions: ["Ward 8 Precinct A"] }
          ]
        }}
      />
    )

    expect(screen.queryByText("About This District")).not.toBeInTheDocument()
    expect(screen.queryByText("MAPC DataCommon")).not.toBeInTheDocument()
  })

  it("shows the district data panel when the district has a profile", () => {
    render(
      <DistrictTab
        district={{
          ...baseDistrict,
          municipalities: [{ name: "West Springfield", subdivisions: [] }]
        }}
        profile={buildDistrictProfile(
          referenceDistrict,
          referenceData(),
          referenceStatewide
        )}
      />
    )

    expect(
      screen.getByText("Source: MA Secretary of the Commonwealth district data")
    ).toBeInTheDocument()
    expect(screen.getByText("About This District")).toBeInTheDocument()
    expect(screen.getByText("MAPC DataCommon")).toBeInTheDocument()
  })

  it("renders a fallback when district data is missing", () => {
    render(<DistrictTab />)

    expect(
      screen.getByText("District details are not available yet.")
    ).toBeInTheDocument()
  })
})
