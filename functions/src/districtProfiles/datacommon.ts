import {
  baselineAcsPeriod,
  indexMunicipalRows,
  latestAcsPeriod,
  municipalRows
} from "./aggregate"
import type { DataCommonRow, DistrictProfileData } from "./types"

/**
 * MAPC DataCommon's public query API, documented at
 * https://datacommon.mapc.org/developers. The token is the public one that
 * page gives to every caller; it is not a secret.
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
    columns: ["pop", "pop_u18", "pop1834", "pop3564", "pop65ov"]
  },
  tenure: {
    table: "b25032_hu_tenure_by_units_acs_m",
    yearColumn: "acs_year",
    columns: ["hh", "o_hh", "r_hh", "sf"]
  },
  costBurden: {
    table: "b25091_b25070_costburden_acs_m",
    yearColumn: "acs_year",
    columns: ["occv2", "cb", "r_occv2", "r_cb"]
  },
  commute: {
    table: "b08134_means_by_traveltime_to_work_acs_m",
    yearColumn: "acs_year",
    columns: ["wrk16ovr", "c1", "cp", "pub", "walk", "m60o"]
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
 * Fetches everything a district profile needs: the latest American Community
 * Survey period that all five tables share, the period ten years before it
 * for population change, and the latest complete fiscal year.
 */
export async function loadDistrictProfileData(
  fetchRows: FetchRows
): Promise<DistrictProfileData> {
  const names = Object.keys(acsTables) as (keyof typeof acsTables)[]
  const periods = await Promise.all(
    names.map(name => yearsOf(fetchRows, acsTables[name]))
  )
  const shared = periods[0].filter(period =>
    periods.every(list => list.includes(period))
  )
  const acs = latestAcsPeriod(shared)
  const baseline = baselineAcsPeriod(acs)
  const hasBaseline = periods[names.indexOf("population")].includes(baseline)

  const load = async (name: keyof typeof acsTables, period: string) =>
    indexMunicipalRows(
      await yearOf(fetchRows, acsTables[name], period),
      acsTables[name].table
    )

  const [population, tenure, costBurden, commute, income, finance] =
    await Promise.all([
      load("population", acs),
      load("tenure", acs),
      load("costBurden", acs),
      load("commute", acs),
      load("income", acs),
      latestCompleteFinanceYear(fetchRows)
    ])

  return {
    population,
    populationBaseline: hasBaseline ? await load("population", baseline) : null,
    tenure,
    costBurden,
    commute,
    income,
    finance: finance.table,
    vintages: {
      acs,
      acsBaseline: hasBaseline ? baseline : null,
      fiscalYear: finance.fiscalYear
    }
  }
}
