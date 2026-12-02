import {
  baselineAcsPeriod,
  buildDistrictProfile,
  buildDistrictProfiles,
  followsTownLines,
  indexMunicipalRows,
  latestAcsPeriod,
  municipalityKey,
  municipalRows,
  MUNICIPALITY_COUNT,
  share,
  statewideMetrics,
  sumMetrics
} from "./aggregate"
import {
  referenceData,
  referenceDistrict,
  referenceStatewide
} from "./referenceDistrict.fixture"
import type {
  DataCommonRow,
  DistrictForProfile,
  DistrictProfileData,
  MunicipalTable
} from "./types"

/** A percentage to one decimal place, as the page shows it. */
const percent = (part: number, whole: number) =>
  Math.round((part / whole) * 1000) / 10

function town(name: string, values: Partial<DataCommonRow> = {}) {
  return {
    municipal: name,
    pop: 100,
    pop_u18: 20,
    pop1834: 30,
    pop3564: 40,
    pop65ov: 10,
    hh: 40,
    o_hh: 30,
    r_hh: 10,
    sf: 25,
    occv2: 40,
    cb: 10,
    r_occv2: 10,
    r_cb: 5,
    wrk16ovr: 50,
    c1: 40,
    cp: 4,
    pub: 3,
    walk: 2,
    m60o: 5,
    mhi: 80000,
    src_taxlvy: 600,
    src_state: 200,
    src_locrpt: 100,
    src_totrc: 1000,
    ...values
  } as DataCommonRow
}

function dataOf(
  rows: DataCommonRow[],
  baseline?: DataCommonRow[]
): DistrictProfileData {
  const table = (list: DataCommonRow[]): MunicipalTable =>
    new Map(list.map(r => [municipalityKey(String(r.municipal)), r]))
  const current = table(rows)
  return {
    population: current,
    populationBaseline: baseline ? table(baseline) : null,
    tenure: current,
    costBurden: current,
    commute: current,
    income: current,
    finance: current,
    vintages: {
      acs: "2020-24",
      acsBaseline: baseline ? "2010-14" : null,
      fiscalYear: 2026
    }
  }
}

function district(
  municipalities: DistrictForProfile["municipalities"]
): DistrictForProfile {
  return {
    id: "house-1-example",
    branch: "House",
    district: "1st Example",
    municipalities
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

describe("ACS periods", () => {
  it("picks the latest period", () => {
    expect(latestAcsPeriod(["2010-14", "2020-24", "2019-23"])).toBe("2020-24")
  })

  it("finds the period ten years earlier", () => {
    expect(baselineAcsPeriod("2020-24")).toBe("2010-14")
    expect(baselineAcsPeriod("2015-19")).toBe("2005-09")
  })
})

describe("sumMetrics", () => {
  it("adds counts so percentages come from the sums, not an average", () => {
    const data = dataOf([
      town("Example Small", { hh: 100, r_hh: 50 }),
      town("Example Large", { hh: 900, r_hh: 90 })
    ])

    const { housing } = sumMetrics(data, ["Example Small", "Example Large"])

    // 50% and 10% average to 30%, but 140 of 1,000 households rent: 14%.
    expect(housing.households).toBe(1000)
    expect(housing.renterHouseholds).toBe(140)
    expect(share(housing.renterHouseholds, housing.households)).toBe(0.14)
  })

  it("matches names whatever their case or punctuation", () => {
    const data = dataOf([town("Example-by-the-Sea", { pop: 7 })])

    expect(sumMetrics(data, ["example by the sea"]).residents).toBe(7)
  })

  it("fails on a blank count instead of treating it as zero", () => {
    const data = dataOf([town("Example Town", { cb: null })])

    expect(() => sumMetrics(data, ["Example Town"])).toThrow(
      "Missing cb for Example Town"
    )
  })

  it("leaves the baseline empty when the earlier period is unavailable", () => {
    const data = dataOf([town("Example Town")])

    expect(sumMetrics(data, ["Example Town"]).residentsBaseline).toBeNull()
  })
})

describe("buildDistrictProfile", () => {
  it("keeps each town's median and marks the Census top-code", () => {
    const data = dataOf([
      town("Example Low", { pop: 300, mhi: 60000 }),
      town("Example High", { pop: 200, mhi: 250001 }),
      town("Example Tiny", { pop: 100, mhi: null })
    ])

    const profile = buildDistrictProfile(
      district([
        { name: "Example Tiny", subdivisions: [] },
        { name: "Example High", subdivisions: [] },
        { name: "Example Low", subdivisions: [] }
      ]),
      data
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

  it("counts a partly included municipality in full and marks it", () => {
    const data = dataOf([
      town("Example Town", { pop: 100 }),
      town("Example City", { pop: 900 })
    ])

    const profile = buildDistrictProfile(
      district([
        { name: "Example Town", subdivisions: [] },
        { name: "Example City", subdivisions: ["Ward 1", "Ward 2"] }
      ]),
      data
    )

    // The data is by municipality, so the whole city is counted even though
    // only two of its wards are in the district.
    expect(profile.totals.residents).toBe(1000)
    expect(profile.municipalities.map(m => [m.name, m.partial])).toEqual([
      ["Example City", true],
      ["Example Town", false]
    ])
    expect(followsTownLines(profile)).toBe(false)
  })

  it("knows when a district follows town lines", () => {
    const profile = buildDistrictProfile(
      district([{ name: "Example Town", subdivisions: [] }]),
      dataOf([town("Example Town")])
    )

    expect(followsTownLines(profile)).toBe(true)
  })

  it("refuses a district with no municipalities", () => {
    expect(() =>
      buildDistrictProfile(district([]), dataOf([town("Example Town")]))
    ).toThrow("lists no municipalities")
  })
})

describe("buildDistrictProfiles", () => {
  it("builds every district, including split ones, and reports unknown names", () => {
    const data = dataOf([town("Example Town"), town("Example City")])
    const whole = {
      ...district([{ name: "Example Town", subdivisions: [] }]),
      id: "house-1-example"
    }
    const split = {
      ...district([{ name: "Example City", subdivisions: ["Ward 1"] }]),
      id: "house-2-example"
    }
    const unknown = {
      ...district([{ name: "Example Village", subdivisions: [] }]),
      id: "house-3-example"
    }
    const empty = { ...district([]), id: "house-4-example" }

    const build = buildDistrictProfiles([whole, split, unknown, empty], data)

    expect(build.profiles.map(p => [p.id, followsTownLines(p)])).toEqual([
      ["house-1-example", true],
      ["house-2-example", false]
    ])
    expect(build.skipped.map(d => d.id)).toEqual(["house-4-example"])
    expect(build.unmatched).toEqual([
      { district: unknown, names: ["Example Village"] }
    ])
  })

  it("compares every district with the same statewide totals", () => {
    const data = dataOf([
      town("Example Town", { pop: 100 }),
      town("Example City", { pop: 900 })
    ])

    const build = buildDistrictProfiles(
      [district([{ name: "Example Town", subdivisions: [] }])],
      data
    )

    expect(build.profiles[0].totals.residents).toBe(100)
    expect(build.profiles[0].statewide.residents).toBe(1000)
    expect(statewideMetrics(data).residents).toBe(1000)
  })
})

describe("the reference district, with DataCommon's published figures", () => {
  const profile = buildDistrictProfile(
    referenceDistrict,
    referenceData(),
    referenceStatewide
  )
  const { totals, statewide } = profile

  it("totals residents and households", () => {
    expect(totals.residents).toBe(179680)
    expect(totals.residentsBaseline).toBe(168149)
    expect(percent(totals.residents - 168149, 168149)).toBe(6.9)
    expect(totals.housing.households).toBe(64962)
  })

  it("works out the district's percentages", () => {
    expect(percent(totals.age.under18, totals.residents)).toBe(23.0)
    expect(percent(totals.age.age65plus, totals.residents)).toBe(17.4)
    expect(
      percent(totals.housing.renterHouseholds, totals.housing.households)
    ).toBe(20.8)
    expect(
      percent(totals.housing.costBurdened, totals.housing.costBurdenUniverse)
    ).toBe(29.2)
    expect(percent(totals.commute.driveAlone, totals.commute.commuters)).toBe(
      83.0
    )
    expect(percent(totals.commute.hourOrMore, totals.commute.commuters)).toBe(
      16.6
    )
    expect(percent(totals.revenue.stateAid, totals.revenue.total)).toBe(13.8)
  })

  it("works out the statewide percentages", () => {
    expect(
      percent(
        statewide.residents - (statewide.residentsBaseline ?? 0),
        statewide.residentsBaseline ?? 1
      )
    ).toBe(5.8)
    expect(percent(statewide.age.under18, statewide.residents)).toBe(19.4)
    expect(
      percent(statewide.housing.renterHouseholds, statewide.housing.households)
    ).toBe(37.5)
    expect(
      percent(
        statewide.housing.costBurdened,
        statewide.housing.costBurdenUniverse
      )
    ).toBe(35.7)
    expect(
      percent(statewide.commute.driveAlone, statewide.commute.commuters)
    ).toBe(75.2)
    expect(percent(statewide.revenue.stateAid, statewide.revenue.total)).toBe(
      19.4
    )
  })

  it("lists towns largest first, with the range of their medians", () => {
    expect(profile.municipalities.map(m => m.name).slice(0, 3)).toEqual([
      "Franklin",
      "Needham",
      "Milford"
    ])
    const medians = profile.municipalities.map(
      m => m.medianHouseholdIncome ?? 0
    )
    expect(Math.min(...medians)).toBe(96365)
    expect(
      profile.municipalities
        .filter(m => m.medianIncomeTopCoded)
        .map(m => m.name)
    ).toEqual(["Dover", "Sherborn"])
  })
})
