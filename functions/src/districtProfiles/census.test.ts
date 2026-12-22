import {
  acsPeriod,
  censusDistrictName,
  censusMetrics,
  censusParams,
  censusUrl,
  censusVariableGroups,
  latestCensusYear,
  loadCensusData,
  parseCensusRows
} from "./census"
import type { CensusQuery, FetchCensus } from "./census"
import { districtId } from "../districts/normalize"

/** A row with every variable set to 1, then the given values. */
function censusRow(name: string, values: Record<string, number> = {}) {
  const row: Record<string, string> = { NAME: name }
  censusVariableGroups.flat().forEach(v => (row[v] = "1"))
  Object.entries(values).forEach(([k, v]) => (row[k] = String(v)))
  return row
}

/** The API's shape for one variable group: a header row, then the areas. */
function apiRows(query: CensusQuery, rows: Record<string, string>[]) {
  const header = ["NAME", ...query.variables]
  return [header, ...rows.map(row => header.map(column => row[column]))]
}

describe("census queries", () => {
  it("asks for Senate districts as the upper chamber", () => {
    const query: CensusQuery = {
      year: 2024,
      variables: ["B01003_001E"],
      geography: "Senate"
    }

    expect(censusUrl(query)).toBe("https://api.census.gov/data/2024/acs/acs5")
    expect(censusParams(query, "example-key")).toEqual({
      get: "NAME,B01003_001E",
      for: "state legislative district (upper chamber):*",
      in: "state:25",
      key: "example-key"
    })
  })

  it("asks for House districts as the lower chamber and for the state", () => {
    expect(
      censusParams({ year: 2024, variables: ["X"], geography: "House" }, "k")
        .for
    ).toBe("state legislative district (lower chamber):*")
    expect(
      censusParams({ year: 2024, variables: ["X"], geography: "state" }, "k")
    ).toEqual({ get: "NAME,X", for: "state:25", key: "k" })
  })

  it("stays within the API's limit of 50 variables a request", () => {
    censusVariableGroups.forEach(group => {
      expect(group.length + 1).toBeLessThanOrEqual(50)
      expect(new Set(group).size).toBe(group.length)
    })
  })

  it("names the five-year period", () => {
    expect(acsPeriod(2024)).toBe("2020-24")
    expect(acsPeriod(2009)).toBe("2005-09")
  })
})

describe("censusDistrictName", () => {
  // Names as the Census Bureau writes them, and the MAPLE ids they must give.
  it.each([
    [
      "Senate",
      "Norfolk-Worcester-Middlesex District (2024); Massachusetts",
      "Norfolk, Worcester and Middlesex"
    ],
    [
      "Senate",
      "Berkshire-Hampden-Franklin-Hampshire District (2024); Massachusetts",
      "Berkshire, Hampden, Franklin and Hampshire"
    ],
    [
      "Senate",
      "Hampden and Hampshire District (2024), Massachusetts",
      "Hampden and Hampshire"
    ],
    [
      "House",
      "1st Barnstable District (2024); Massachusetts",
      "1st Barnstable"
    ],
    [
      "House",
      "14th Norfolk District (2024); Massachusetts",
      "Fourteenth Norfolk"
    ]
  ] as const)("matches %s %s to MAPLE's district", (branch, census, maple) => {
    expect(districtId(branch, censusDistrictName(census))).toBe(
      districtId(branch, maple)
    )
  })
})

describe("censusMetrics", () => {
  it("adds up the right lines of each table", () => {
    const metrics = censusMetrics(
      censusRow("Example District", {
        B01003_001E: 1000,
        B01003_001M: 25,
        B25003_001E: 400,
        B25003_002E: 300,
        B25003_003E: 100,
        B25091_001E: 300,
        B25070_001E: 100,
        B08301_001E: 500,
        B08301_021E: 100,
        B08301_003E: 320,
        B19013_001E: 90000,
        B19013_001M: 4000
      }),
      "Example District"
    )

    expect(metrics.residents).toBe(1000)
    expect(metrics.residentsMoe).toBe(25)
    // Sex by age: 8 lines are under 18, 12 are 18 to 34, 14 are 35 to 64,
    // 12 are 65 and over, each set to 1 here.
    expect(metrics.age).toEqual({
      under18: 8,
      age18to34: 12,
      age35to64: 14,
      age65plus: 12
    })
    expect(metrics.housing.households).toBe(400)
    expect(metrics.housing.renterHouseholds).toBe(100)
    expect(metrics.housing.singleFamilyHouseholds).toBe(4)
    // Owners: 300 less 2 "not computed" lines. Renters: 100 less 1.
    expect(metrics.housing.costBurdenUniverse).toBe(298 + 99)
    expect(metrics.housing.costBurdened).toBe(8 + 4)
    expect(metrics.housing.renterCostBurdenUniverse).toBe(99)
    expect(metrics.housing.renterCostBurdened).toBe(4)
    // Commuters are workers less those who work from home.
    expect(metrics.commute.commuters).toBe(400)
    expect(metrics.commute.driveAlone).toBe(320)
    expect(metrics.commute.hourOrMore).toBe(2)
    expect(metrics.medianHouseholdIncome).toBe(90000)
    expect(metrics.medianHouseholdIncomeMoe).toBe(4000)
    expect(metrics.medianIncomeTopCoded).toBe(false)
  })

  it("treats the Bureau's top-coded median as $250,000 or more", () => {
    const metrics = censusMetrics(
      censusRow("Example District", {
        B19013_001E: 250001,
        B19013_001M: -333333333
      }),
      "Example District"
    )

    expect(metrics.medianHouseholdIncome).toBe(250001)
    expect(metrics.medianIncomeTopCoded).toBe(true)
    expect(metrics.medianHouseholdIncomeMoe).toBeNull()
  })

  it("has no margin of error where the Bureau gives none", () => {
    const metrics = censusMetrics(
      censusRow("Massachusetts", { B01003_001M: -555555555 }),
      "Massachusetts"
    )

    expect(metrics.residentsMoe).toBeNull()
  })

  it("has no median where the Bureau could not estimate one", () => {
    const metrics = censusMetrics(
      censusRow("Example District", { B19013_001E: -666666666 }),
      "Example District"
    )

    expect(metrics.medianHouseholdIncome).toBeNull()
  })

  it("fails on a missing count instead of treating it as zero", () => {
    expect(() =>
      censusMetrics(
        censusRow("Example District", { B25003_003E: -666666666 }),
        "Example District"
      )
    ).toThrow("No estimate of B25003_003E for Example District")
  })
})

describe("parseCensusRows", () => {
  it("reads the header row as column names", () => {
    expect(
      parseCensusRows([
        ["NAME", "B01003_001E", "state"],
        ["Example District", "1000", "25"]
      ])
    ).toEqual([{ NAME: "Example District", B01003_001E: "1000", state: "25" }])
  })
})

describe("loading from the API", () => {
  const areas = {
    Senate: [
      censusRow("Example-Sample District (2024); Massachusetts", {
        B01003_001E: 170000
      })
    ],
    House: [
      censusRow("1st Example District (2024); Massachusetts", {
        B01003_001E: 44000
      }),
      censusRow("State House Districts not defined (2024); Massachusetts", {
        B01003_001E: 0
      })
    ],
    state: [censusRow("Massachusetts", { B01003_001E: 7000000 })]
  }
  const fetchCensus: FetchCensus = async query =>
    query.year === 2024 ? apiRows(query, areas[query.geography]) : null

  it("finds the latest year the Bureau has published", async () => {
    expect(await latestCensusYear(fetchCensus, 2026)).toBe(2024)
  })

  it("keys districts by MAPLE's district id and skips undefined areas", async () => {
    const data = await loadCensusData(fetchCensus, 2024)

    expect(data.acs).toBe("2020-24")
    expect(Array.from(data.districts.keys())).toEqual([
      "senate-example-sample",
      "house-1-example"
    ])
    expect(data.districts.get("house-1-example")?.residents).toBe(44000)
    // Both variable groups were joined for each area.
    expect(data.districts.get("house-1-example")?.housing.households).toBe(1)
    expect(data.statewide.residents).toBe(7000000)
  })

  it("fails when the year has not been published", async () => {
    await expect(loadCensusData(fetchCensus, 2025)).rejects.toThrow(
      "The Census Bureau has no 2025 data"
    )
  })
})
