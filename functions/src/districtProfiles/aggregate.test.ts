import {
  buildDistrictProfile,
  buildDistrictProfiles,
  followsTownLines,
  indexMunicipalRows,
  latestAcsPeriod,
  municipalityKey,
  municipalRows,
  MUNICIPALITY_COUNT,
  share,
  statewideRevenue,
  sumRevenue
} from "./aggregate"
import {
  referenceCensus,
  referenceCensusData,
  referenceDistrict,
  referenceMunicipalData,
  referenceStatewideCensus,
  referenceStatewideRevenue
} from "./referenceDistrict.fixture"
import type {
  CensusData,
  DataCommonRow,
  DistrictForProfile,
  MunicipalData,
  MunicipalTable
} from "./types"

/** A percentage to one decimal place, as the page shows it. */
const percent = (part: number, whole: number) =>
  Math.round((part / whole) * 1000) / 10

function town(name: string, values: Partial<DataCommonRow> = {}) {
  return {
    municipal: name,
    pop: 100,
    hh: 40,
    r_hh: 10,
    mhi: 80000,
    src_taxlvy: 600,
    src_state: 200,
    src_locrpt: 100,
    src_totrc: 1000,
    ...values
  } as DataCommonRow
}

function municipalOf(rows: DataCommonRow[]): MunicipalData {
  const table: MunicipalTable = new Map(
    rows.map(r => [municipalityKey(String(r.municipal)), r])
  )
  return {
    population: table,
    tenure: table,
    income: table,
    finance: table,
    acs: "2020-24",
    fiscalYear: 2026
  }
}

function district(
  municipalities: DistrictForProfile["municipalities"],
  id = "house-1-example"
): DistrictForProfile {
  return { id, branch: "House", district: "1st Example", municipalities }
}

/** Census data with the same placeholder figures for each given district. */
function censusOf(...ids: string[]): CensusData {
  return {
    acs: "2020-24",
    districts: new Map(
      ids.map(id => [id, { ...referenceCensus, residents: 44000 }])
    ),
    statewide: referenceStatewideCensus
  }
}

describe("municipalRows", () => {
  it("drops county, region and state rows", () => {
    const rows: DataCommonRow[] = [
      { muni_id: 1, municipal: "Example Town 1" },
      { muni_id: 351, municipal: "Example Town 351" },
      { muni_id: 352, municipal: "Example Region" },
      { muni_id: 353, municipal: "Massachusetts" },
      { muni_id: 371, municipal: null }
    ]

    expect(municipalRows(rows).map(r => r.muni_id)).toEqual([1, 351])
  })
})

describe("indexMunicipalRows", () => {
  const rows = Array.from({ length: MUNICIPALITY_COUNT }, (_, i) => ({
    muni_id: i + 1,
    municipal: `Example Town ${i + 1}`
  }))

  it("indexes all 351 municipalities and ignores aggregate rows", () => {
    const index = indexMunicipalRows(
      [...rows, { muni_id: 353, municipal: "Massachusetts" }],
      "example_table"
    )

    expect(index.size).toBe(MUNICIPALITY_COUNT)
    expect(index.get("exampletown7")?.muni_id).toBe(7)
  })

  it("fails when a municipality is missing", () => {
    expect(() => indexMunicipalRows(rows.slice(1), "example_table")).toThrow(
      "expected 351 municipalities, found 350"
    )
  })
})

describe("latestAcsPeriod", () => {
  it("picks the latest period", () => {
    expect(latestAcsPeriod(["2010-14", "2020-24", "2019-23"])).toBe("2020-24")
  })
})

describe("sumRevenue", () => {
  it("adds revenue so shares come from the sums, not an average", () => {
    const data = municipalOf([
      town("Example Small", { src_totrc: 100, src_state: 50 }),
      town("Example Large", { src_totrc: 900, src_state: 90 })
    ])

    const revenue = sumRevenue(data, ["Example Small", "Example Large"])

    // 50% and 10% average to 30%, but 140 of 1,000 dollars is state aid: 14%.
    expect(revenue.total).toBe(1000)
    expect(revenue.stateAid).toBe(140)
    expect(share(revenue.stateAid, revenue.total)).toBe(0.14)
  })

  it("matches names whatever their case or punctuation", () => {
    const data = municipalOf([town("Example-by-the-Sea", { src_totrc: 7 })])

    expect(sumRevenue(data, ["example by the sea"]).total).toBe(7)
  })

  it("fails on a blank figure instead of treating it as zero", () => {
    const data = municipalOf([town("Example Town", { src_state: null })])

    expect(() => sumRevenue(data, ["Example Town"])).toThrow(
      "Missing src_state for Example Town"
    )
  })
})

describe("buildDistrictProfile", () => {
  it("takes the district's figures from the Census Bureau, not from its towns", () => {
    const municipal = municipalOf([
      town("Example Town", { pop: 100 }),
      town("Example City", { pop: 900 })
    ])

    const profile = buildDistrictProfile(
      district([
        { name: "Example Town", subdivisions: [] },
        { name: "Example City", subdivisions: ["Ward 1", "Ward 2"] }
      ]),
      municipal,
      censusOf("house-1-example")
    )

    // The towns have 1,000 residents between them, but only part of the
    // city is in the district. The Census Bureau's district figure stands.
    expect(profile.census.residents).toBe(44000)
    expect(profile.statewideCensus).toBe(referenceStatewideCensus)
  })

  it("shows a partly included municipality in full and marks it", () => {
    const profile = buildDistrictProfile(
      district([
        { name: "Example Town", subdivisions: [] },
        { name: "Example City", subdivisions: ["Ward 1", "Ward 2"] }
      ]),
      municipalOf([
        town("Example Town", { pop: 100, src_totrc: 1000 }),
        town("Example City", { pop: 900, src_totrc: 9000 })
      ]),
      censusOf("house-1-example")
    )

    expect(
      profile.municipalities.map(m => [m.name, m.partial, m.residents])
    ).toEqual([
      ["Example City", true, 900],
      ["Example Town", false, 100]
    ])
    expect(profile.revenue.total).toBe(10000)
    expect(followsTownLines(profile)).toBe(false)
  })

  it("knows when a district follows town lines", () => {
    const profile = buildDistrictProfile(
      district([{ name: "Example Town", subdivisions: [] }]),
      municipalOf([town("Example Town")]),
      censusOf("house-1-example")
    )

    expect(followsTownLines(profile)).toBe(true)
  })

  it("keeps each town's median and marks the Census top-code", () => {
    const profile = buildDistrictProfile(
      district([
        { name: "Example Tiny", subdivisions: [] },
        { name: "Example High", subdivisions: [] },
        { name: "Example Low", subdivisions: [] }
      ]),
      municipalOf([
        town("Example Low", { pop: 300, mhi: 60000 }),
        town("Example High", { pop: 200, mhi: 250001 }),
        town("Example Tiny", { pop: 100, mhi: null })
      ]),
      censusOf("house-1-example")
    )

    expect(
      profile.municipalities.map(m => [
        m.name,
        m.medianHouseholdIncome,
        m.medianIncomeTopCoded
      ])
    ).toEqual([
      ["Example Low", 60000, false],
      ["Example High", 250001, true],
      ["Example Tiny", null, false]
    ])
  })

  it("refuses a district the Census Bureau has no figures for", () => {
    expect(() =>
      buildDistrictProfile(
        district([{ name: "Example Town", subdivisions: [] }]),
        municipalOf([town("Example Town")]),
        censusOf("house-2-example")
      )
    ).toThrow("the Census Bureau has no such district")
  })

  it("refuses a district with no municipalities", () => {
    expect(() =>
      buildDistrictProfile(
        district([]),
        municipalOf([town("Example Town")]),
        censusOf("house-1-example")
      )
    ).toThrow("lists no municipalities")
  })
})

describe("buildDistrictProfiles", () => {
  it("builds every district and reports what it could not match", () => {
    const municipal = municipalOf([town("Example Town"), town("Example City")])
    const whole = district(
      [{ name: "Example Town", subdivisions: [] }],
      "house-1-example"
    )
    const split = district(
      [{ name: "Example City", subdivisions: ["Ward 1"] }],
      "house-2-example"
    )
    const unknownTown = district(
      [{ name: "Example Village", subdivisions: [] }],
      "house-3-example"
    )
    const empty = district([], "house-4-example")
    const noCensus = district(
      [{ name: "Example Town", subdivisions: [] }],
      "house-5-example"
    )

    const build = buildDistrictProfiles(
      [whole, split, unknownTown, empty, noCensus],
      municipal,
      censusOf(
        "house-1-example",
        "house-2-example",
        "house-3-example",
        "house-4-example",
        "house-6-example"
      )
    )

    expect(build.profiles.map(p => [p.id, followsTownLines(p)])).toEqual([
      ["house-1-example", true],
      ["house-2-example", false]
    ])
    expect(build.unmatched).toEqual([
      { district: unknownTown, names: ["Example Village"] }
    ])
    expect(build.skipped.map(d => d.id)).toEqual(["house-4-example"])
    expect(build.withoutCensus.map(d => d.id)).toEqual(["house-5-example"])
    expect(build.unusedCensus).toEqual(["house-6-example"])
  })

  it("compares every district with the same statewide revenue", () => {
    const municipal = municipalOf([
      town("Example Town", { src_totrc: 100 }),
      town("Example City", { src_totrc: 900 })
    ])

    const build = buildDistrictProfiles(
      [district([{ name: "Example Town", subdivisions: [] }])],
      municipal,
      censusOf("house-1-example")
    )

    expect(build.profiles[0].revenue.total).toBe(100)
    expect(build.profiles[0].statewideRevenue.total).toBe(1000)
    expect(statewideRevenue(municipal).total).toBe(1000)
  })
})

describe("the reference district, with the published figures", () => {
  const profile = buildDistrictProfile(
    referenceDistrict,
    referenceMunicipalData(),
    referenceCensusData(),
    referenceStatewideRevenue
  )
  const {
    census,
    statewideCensus,
    revenue,
    statewideRevenue: stateRevenue
  } = profile

  it("has the Census Bureau's district figures", () => {
    expect(census.residents).toBe(179680)
    expect(census.housing.households).toBe(64962)
    expect(census.medianHouseholdIncome).toBe(145297)
    expect(percent(census.age.under18, census.residents)).toBe(23.0)
    expect(percent(census.age.age65plus, census.residents)).toBe(17.4)
    expect(
      percent(census.housing.renterHouseholds, census.housing.households)
    ).toBe(20.8)
    expect(
      percent(census.housing.costBurdened, census.housing.costBurdenUniverse)
    ).toBe(29.2)
    expect(percent(census.commute.driveAlone, census.commute.commuters)).toBe(
      83.0
    )
    expect(percent(census.commute.hourOrMore, census.commute.commuters)).toBe(
      16.6
    )
  })

  it("has the statewide figures to compare with", () => {
    expect(statewideCensus.medianHouseholdIncome).toBe(103960)
    expect(
      percent(
        statewideCensus.housing.renterHouseholds,
        statewideCensus.housing.households
      )
    ).toBe(37.5)
    expect(
      percent(
        statewideCensus.commute.driveAlone,
        statewideCensus.commute.commuters
      )
    ).toBe(75.2)
  })

  it("agrees with the towns added up, because the district follows town lines", () => {
    const towns = profile.municipalities
    const sum = (pick: (t: (typeof towns)[number]) => number) =>
      towns.reduce((total, t) => total + pick(t), 0)

    expect(followsTownLines(profile)).toBe(true)
    expect(sum(t => t.residents)).toBe(census.residents)
    expect(sum(t => t.households)).toBe(census.housing.households)
    expect(sum(t => t.renterHouseholds)).toBe(census.housing.renterHouseholds)
  })

  it("works out the town budget shares", () => {
    expect(percent(revenue.stateAid, revenue.total)).toBe(13.8)
    expect(percent(revenue.propertyTax, revenue.total)).toBe(64.1)
    expect(percent(stateRevenue.stateAid, stateRevenue.total)).toBe(19.4)
  })

  it("lists towns largest first", () => {
    expect(profile.municipalities.map(m => m.name).slice(0, 3)).toEqual([
      "Franklin",
      "Needham",
      "Milford"
    ])
    expect(
      profile.municipalities
        .filter(m => m.medianIncomeTopCoded)
        .map(m => m.name)
    ).toEqual(["Dover", "Sherborn"])
  })
})
