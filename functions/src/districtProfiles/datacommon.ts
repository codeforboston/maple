import { indexMunicipalRows, latestAcsPeriod, municipalRows } from "./aggregate"
import type { DataCommonRow, MunicipalData } from "./types"

/**
 * MAPC DataCommon's public query API, documented at
 * https://datacommon.mapc.org/developers. The token is the public one that
 * page gives to every caller; it is not a secret. DataCommon supplies the
 * figures that exist only by municipality: each town's own numbers and
 * municipal revenue.
 */
export const DATACOMMON_API_URL = "https://datacommon.mapc.org/api"
export const DATACOMMON_PUBLIC_TOKEN = "datacommon"

export type TableQuery = {
  table: string
  columns: string[]
  /** `column:value` filters, as the API defines them. */
  filters: string[]
}

/** Runs one query and returns its rows. The script supplies the HTTP call. */
export type FetchRows = (query: TableQuery) => Promise<DataCommonRow[]>

export function queryParams(query: TableQuery) {
  return {
    token: DATACOMMON_PUBLIC_TOKEN,
    database: "ds",
    schema: "tabular",
    table: query.table,
    columns: query.columns.join(","),
    filters: query.filters.join(",")
  }
}

type TableSpec = { table: string; yearColumn: string; columns: string[] }

export const acsTables = {
  population: {
    table: "b01001_population_by_age_gender_acs_m",
    yearColumn: "acs_year",
    columns: ["pop"]
  },
  tenure: {
    table: "b25032_hu_tenure_by_units_acs_m",
    yearColumn: "acs_year",
    columns: ["hh", "r_hh"]
  },
  income: {
    table: "b25119_mhi_tenure_acs_m",
    yearColumn: "acs_year",
    columns: ["mhi"]
  }
} satisfies Record<string, TableSpec>

export const financeTable: TableSpec = {
  table: "muni_finance_m",
  yearColumn: "fiscal_yr",
  columns: ["src_taxlvy", "src_state", "src_locrpt", "src_totrc"]
}

/** The years a table covers, read from one municipality's rows. */
async function yearsOf(fetchRows: FetchRows, spec: TableSpec) {
  const rows = await fetchRows({
    table: spec.table,
    columns: [spec.yearColumn],
    filters: ["muni_id:1"]
  })
  return rows.map(row => String(row[spec.yearColumn]))
}

async function yearOf(
  fetchRows: FetchRows,
  spec: TableSpec,
  year: string | number
) {
  return fetchRows({
    table: spec.table,
    columns: ["muni_id", "municipal", spec.yearColumn, ...spec.columns],
    filters: [`${spec.yearColumn}:${year}`]
  })
}

/** The latest fiscal year in which every municipality reports revenue. */
async function latestCompleteFinanceYear(fetchRows: FetchRows) {
  const years = (await yearsOf(fetchRows, financeTable))
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => b - a)

  for (const fiscalYear of years.slice(0, 3)) {
    const rows = await yearOf(fetchRows, financeTable, fiscalYear)
    const complete = municipalRows(rows).every(row => Number(row.src_totrc) > 0)
    if (complete) {
      return { fiscalYear, table: indexMunicipalRows(rows, financeTable.table) }
    }
  }
  throw Error("No recent fiscal year has revenue for every municipality")
}

/**
 * Fetches the town-level data a district profile needs. The town tables use
 * `preferredAcs`, the period of the district figures, when DataCommon has
 * it, and otherwise the latest period all three tables share.
 */
export async function loadMunicipalData(
  fetchRows: FetchRows,
  preferredAcs?: string
): Promise<MunicipalData> {
  const names = Object.keys(acsTables) as (keyof typeof acsTables)[]
  const periods = await Promise.all(
    names.map(name => yearsOf(fetchRows, acsTables[name]))
  )
  const shared = periods[0].filter(period =>
    periods.every(list => list.includes(period))
  )
  const acs =
    preferredAcs && shared.includes(preferredAcs)
      ? preferredAcs
      : latestAcsPeriod(shared)

  const load = async (name: keyof typeof acsTables) =>
    indexMunicipalRows(
      await yearOf(fetchRows, acsTables[name], acs),
      acsTables[name].table
    )

  const [population, tenure, income, finance] = await Promise.all([
    load("population"),
    load("tenure"),
    load("income"),
    latestCompleteFinanceYear(fetchRows)
  ])

  return {
    population,
    tenure,
    income,
    finance: finance.table,
    acs,
    fiscalYear: finance.fiscalYear
  }
}
