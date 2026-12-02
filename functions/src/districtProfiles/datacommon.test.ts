import { MUNICIPALITY_COUNT } from "./aggregate"
import {
  acsTables,
  financeTable,
  loadDistrictProfileData,
  queryParams
} from "./datacommon"
import type { FetchRows, TableQuery } from "./datacommon"
import type { DataCommonRow } from "./types"

function filterValue(query: TableQuery, column: string) {
  const filter = query.filters.find(f => f.startsWith(`${column}:`))
  return filter?.slice(column.length + 1)
}

/** A stand-in for the API: every table has the given years for 351 towns. */
function fakeApi(options: {
  acsPeriods: Record<string, string[]>
  fiscalYears: number[]
  incompleteFiscalYears?: number[]
}) {
  const queries: TableQuery[] = []
  const fetchRows: FetchRows = async query => {
    queries.push(query)
    const isFinance = query.table === financeTable.table
    const yearColumn = isFinance ? "fiscal_yr" : "acs_year"
    const years: (string | number)[] = isFinance
      ? options.fiscalYears
      : options.acsPeriods[query.table] ?? []

    if (filterValue(query, "muni_id") === "1") {
      return years.map(year => ({ [yearColumn]: year }))
    }

    const year = filterValue(query, yearColumn)
    const rows: DataCommonRow[] = Array.from(
      { length: MUNICIPALITY_COUNT },
      (_, i) => ({
        muni_id: i + 1,
        municipal: `Example Town ${i + 1}`,
        [yearColumn]: year,
        pop: year === "2010-14" ? 90 : 100,
        src_totrc:
          options.incompleteFiscalYears?.includes(Number(year)) && i === 0
            ? null
            : 1000
      })
    )
    // The real tables also carry aggregate rows, which must be ignored.
    return [...rows, { muni_id: 353, municipal: "Massachusetts", pop: 1 }]
  }
  return { fetchRows, queries }
}

const everyTable = (periods: string[]) =>
  Object.fromEntries(
    Object.values(acsTables).map(spec => [spec.table, periods])
  )

describe("queryParams", () => {
  it("builds the documented query string", () => {
    expect(
      queryParams({
        table: "example_table",
        columns: ["muni_id", "pop"],
        filters: ["acs_year:2020-24"]
      })
    ).toEqual({
      token: "datacommon",
      database: "ds",
      schema: "tabular",
      table: "example_table",
      columns: "muni_id,pop",
      filters: "acs_year:2020-24"
    })
  })
})

describe("loadDistrictProfileData", () => {
  it("uses the latest period, its ten-year baseline and the latest fiscal year", async () => {
    const { fetchRows } = fakeApi({
      acsPeriods: everyTable(["2010-14", "2019-23", "2020-24"]),
      fiscalYears: [2024, 2025, 2026]
    })

    const data = await loadDistrictProfileData(fetchRows)

    expect(data.vintages).toEqual({
      acs: "2020-24",
      acsBaseline: "2010-14",
      fiscalYear: 2026
    })
    expect(data.population.size).toBe(MUNICIPALITY_COUNT)
    expect(data.population.get("exampletown1")?.pop).toBe(100)
    expect(data.populationBaseline?.get("exampletown1")?.pop).toBe(90)
  })

  it("uses the latest period that every table has", async () => {
    const { fetchRows } = fakeApi({
      acsPeriods: {
        ...everyTable(["2019-23", "2020-24"]),
        [acsTables.commute.table]: ["2019-23"]
      },
      fiscalYears: [2026]
    })

    const data = await loadDistrictProfileData(fetchRows)

    expect(data.vintages.acs).toBe("2019-23")
    expect(data.vintages.acsBaseline).toBeNull()
    expect(data.populationBaseline).toBeNull()
  })

  it("falls back a year when a municipality has not reported revenue", async () => {
    const { fetchRows } = fakeApi({
      acsPeriods: everyTable(["2020-24"]),
      fiscalYears: [2025, 2026],
      incompleteFiscalYears: [2026]
    })

    const data = await loadDistrictProfileData(fetchRows)

    expect(data.vintages.fiscalYear).toBe(2025)
  })

  it("asks only for the columns it uses", async () => {
    const { fetchRows, queries } = fakeApi({
      acsPeriods: everyTable(["2020-24"]),
      fiscalYears: [2026]
    })

    await loadDistrictProfileData(fetchRows)

    const commute = queries.find(
      q => q.table === acsTables.commute.table && q.columns.length > 1
    )
    expect(commute).toEqual({
      table: acsTables.commute.table,
      columns: [
        "muni_id",
        "municipal",
        "acs_year",
        "wrk16ovr",
        "c1",
        "cp",
        "pub",
        "walk",
        "m60o"
      ],
      filters: ["acs_year:2020-24"]
    })
  })
})
