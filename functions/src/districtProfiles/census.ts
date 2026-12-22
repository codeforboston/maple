import { districtId } from "../districts/normalize"
import type { CensusData, CensusMetrics } from "./types"

/**
 * The Census Bureau publishes American Community Survey five-year estimates
 * for every state legislative district, so district figures come straight
 * from the Bureau and are not added up from towns. API documentation:
 * https://www.census.gov/data/developers/data-sets/acs-5year.html
 */
export const CENSUS_API_URL = "https://api.census.gov/data"
export const CENSUS_SOURCE_URL = "https://data.census.gov"
const MASSACHUSETTS = "25"

/** The Census Bureau reports a median above $250,000 as this value. */
export const TOP_CODED_MEDIAN_INCOME = 250001

export type CensusGeography = "Senate" | "House" | "state"

export type CensusQuery = {
  /** Last year of the five-year period: 2024 for 2020-24. */
  year: number
  variables: string[]
  geography: CensusGeography
}

/**
 * Runs one query and returns the API's rows, header row first. Returns null
 * when the Bureau has not published that year. The script supplies the HTTP
 * call and the API key.
 */
export type FetchCensus = (query: CensusQuery) => Promise<string[][] | null>

export function censusUrl(query: CensusQuery) {
  return `${CENSUS_API_URL}/${query.year}/acs/acs5`
}

export function censusParams(query: CensusQuery, key: string) {
  const get = ["NAME", ...query.variables].join(",")
  if (query.geography === "state") {
    return { get, for: `state:${MASSACHUSETTS}`, key }
  }
  const chamber = query.geography === "Senate" ? "upper" : "lower"
  return {
    get,
    for: `state legislative district (${chamber} chamber):*`,
    in: `state:${MASSACHUSETTS}`,
    key
  }
}

/** "2020-24" for 2024. */
export function acsPeriod(year: number) {
  return `${year - 4}-${String(year % 100).padStart(2, "0")}`
}

const variable = (table: string, line: number, suffix = "E") =>
  `${table}_${String(line).padStart(3, "0")}${suffix}`

const lines = (table: string, numbers: number[]) =>
  numbers.map(line => variable(table, line))

/** Lines of table B01001 (sex by age): males, then the same ages for females. */
const ageLines = {
  under18: [3, 4, 5, 6, 27, 28, 29, 30],
  age18to34: [7, 8, 9, 10, 11, 12, 31, 32, 33, 34, 35, 36],
  age35to64: [13, 14, 15, 16, 17, 18, 19, 37, 38, 39, 40, 41, 42, 43],
  age65plus: [20, 21, 22, 23, 24, 25, 44, 45, 46, 47, 48, 49]
}

/** Lines of B25091 and B25070: housing costs of 30% or more of income. */
const ownerBurdenedLines = [8, 9, 10, 11, 19, 20, 21, 22]
const ownerNotComputedLines = [12, 23]
const renterBurdenedLines = [7, 8, 9, 10]

/**
 * The variables are split in two because the API takes at most 50 a request.
 */
export const censusVariableGroups: string[][] = [
  [
    variable("B01003", 1),
    variable("B01003", 1, "M"),
    ...Object.values(ageLines).flatMap(numbers => lines("B01001", numbers))
  ],
  [
    ...lines("B25003", [1, 2, 3]),
    ...lines("B25032", [3, 4, 14, 15]),
    ...lines("B25091", [1, ...ownerBurdenedLines, ...ownerNotComputedLines]),
    ...lines("B25070", [1, ...renterBurdenedLines, 11]),
    ...lines("B08301", [1, 3, 4, 10, 19, 21]),
    ...lines("B08303", [1, 12, 13]),
    variable("B19013", 1),
    variable("B19013", 1, "M")
  ]
]

type CensusRow = Record<string, string>

/** Turns the API's rows, header first, into one object per area. */
export function parseCensusRows(rows: string[][]): CensusRow[] {
  const [header, ...body] = rows
  if (!header) return []
  return body.map(row =>
    Object.fromEntries(header.map((column, index) => [column, row[index]]))
  )
}

/**
 * The district's name as MAPLE writes it, from a Census name such as
 * "Norfolk-Worcester-Middlesex District (2024); Massachusetts" or
 * "1st Barnstable District (2024), Massachusetts".
 */
export function censusDistrictName(name: string) {
  return name
    .replace(/[;,]\s*Massachusetts\s*$/i, "")
    .replace(/\(\d{4}\)/g, "")
    .replace(/^State (Senate|House) District\s+/i, "")
    .replace(/\s+District\s*$/i, "")
    .trim()
}

/** Census rows for land or water in no district. */
function isUndefinedDistrict(name: string) {
  return /not defined/i.test(name)
}

/** An estimate. The Bureau marks a missing one with a large negative number. */
function estimate(row: CensusRow, name: string, where: string) {
  const value = Number(row[name])
  if (row[name] == null || row[name] === "" || !Number.isFinite(value)) {
    throw Error(`Missing ${name} for ${where}`)
  }
  if (value < 0) throw Error(`No estimate of ${name} for ${where}`)
  return value
}

/** A margin of error, or null where the Bureau publishes none. */
function margin(row: CensusRow, name: string) {
  const value = Number(row[name])
  return row[name] != null && Number.isFinite(value) && value >= 0
    ? value
    : null
}

export function censusMetrics(row: CensusRow, where: string): CensusMetrics {
  const sum = (table: string, numbers: number[]) =>
    numbers.reduce(
      (total, line) => total + estimate(row, variable(table, line), where),
      0
    )
  const one = (table: string, line: number) => sum(table, [line])

  const medianValue = Number(row[variable("B19013", 1)])
  const hasMedian = Number.isFinite(medianValue) && medianValue > 0
  const topCoded = hasMedian && medianValue >= TOP_CODED_MEDIAN_INCOME

  return {
    residents: one("B01003", 1),
    residentsMoe: margin(row, variable("B01003", 1, "M")),
    age: {
      under18: sum("B01001", ageLines.under18),
      age18to34: sum("B01001", ageLines.age18to34),
      age35to64: sum("B01001", ageLines.age35to64),
      age65plus: sum("B01001", ageLines.age65plus)
    },
    housing: {
      households: one("B25003", 1),
      ownerHouseholds: one("B25003", 2),
      renterHouseholds: one("B25003", 3),
      singleFamilyHouseholds: sum("B25032", [3, 4, 14, 15]),
      costBurdenUniverse:
        one("B25091", 1) -
        sum("B25091", ownerNotComputedLines) +
        one("B25070", 1) -
        one("B25070", 11),
      costBurdened:
        sum("B25091", ownerBurdenedLines) + sum("B25070", renterBurdenedLines),
      renterCostBurdenUniverse: one("B25070", 1) - one("B25070", 11),
      renterCostBurdened: sum("B25070", renterBurdenedLines)
    },
    commute: {
      commuters: one("B08301", 1) - one("B08301", 21),
      driveAlone: one("B08301", 3),
      carpool: one("B08301", 4),
      transit: one("B08301", 10),
      walk: one("B08301", 19),
      hourOrMore: sum("B08303", [12, 13])
    },
    medianHouseholdIncome: hasMedian ? medianValue : null,
    medianHouseholdIncomeMoe: topCoded
      ? null
      : margin(row, variable("B19013", 1, "M")),
    medianIncomeTopCoded: topCoded
  }
}

/** Fetches every variable group for a geography and joins them by area. */
async function fetchAreas(
  fetchCensus: FetchCensus,
  year: number,
  geography: CensusGeography
) {
  const areas = new Map<string, CensusRow>()
  for (const variables of censusVariableGroups) {
    const rows = await fetchCensus({ year, variables, geography })
    if (!rows) throw Error(`The Census Bureau has no ${year} data`)
    parseCensusRows(rows).forEach(row => {
      areas.set(row.NAME, { ...areas.get(row.NAME), ...row })
    })
  }
  return Array.from(areas.values())
}

/** The latest year, of the four before `before`, the Bureau has published. */
export async function latestCensusYear(
  fetchCensus: FetchCensus,
  before: number
) {
  for (let year = before - 1; year >= before - 4; year--) {
    const rows = await fetchCensus({
      year,
      variables: [variable("B01003", 1)],
      geography: "state"
    })
    if (rows) return year
  }
  throw Error(`No ACS five-year data found for the years before ${before}`)
}

/**
 * Loads the figures for all Massachusetts House and Senate districts and for
 * the state. Districts are keyed by MAPLE's district id, worked out from the
 * Census name with the same function MAPLE uses for its own district names.
 */
export async function loadCensusData(
  fetchCensus: FetchCensus,
  year: number
): Promise<CensusData> {
  const districts = new Map<string, CensusMetrics>()

  for (const branch of ["Senate", "House"] as const) {
    const areas = await fetchAreas(fetchCensus, year, branch)
    areas
      .filter(row => !isUndefinedDistrict(row.NAME))
      .forEach(row => {
        const id = districtId(branch, censusDistrictName(row.NAME))
        if (districts.has(id)) {
          throw Error(`The Census Bureau lists ${id} more than once`)
        }
        districts.set(id, censusMetrics(row, row.NAME))
      })
  }

  const [state] = await fetchAreas(fetchCensus, year, "state")
  if (!state) throw Error("The Census Bureau returned no row for the state")

  return {
    acs: acsPeriod(year),
    districts,
    statewide: censusMetrics(state, "Massachusetts")
  }
}
