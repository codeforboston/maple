import type {
  DataCommonRow,
  DistrictForProfile,
  DistrictMetrics,
  DistrictProfileContent,
  DistrictProfileData,
  DistrictProfileMunicipality,
  MunicipalTable
} from "./types"

export const SOURCE_NAME = "MAPC DataCommon"
export const SOURCE_URL = "https://datacommon.mapc.org"

/** Massachusetts has 351 cities and towns; DataCommon numbers them 1 to 351. */
export const MUNICIPALITY_COUNT = 351

/** The Census Bureau reports a median above $250,000 as this value. */
export const TOP_CODED_MEDIAN_INCOME = 250001

/** A municipality name with case, spacing and punctuation removed. */
export function municipalityKey(name: string) {
  return name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "")
}

/**
 * Keeps a table's city and town rows. DataCommon tables also carry rows for
 * counties, planning regions and the state, numbered above 351; adding those
 * to a sum would count people twice.
 */
export function municipalRows(rows: DataCommonRow[]) {
  return rows.filter(row => {
    const id = Number(row.muni_id)
    return Number.isInteger(id) && id >= 1 && id <= MUNICIPALITY_COUNT
  })
}

/** Indexes one year of a table by municipality. Expects all 351. */
export function indexMunicipalRows(
  rows: DataCommonRow[],
  table: string
): MunicipalTable {
  const index: MunicipalTable = new Map()
  municipalRows(rows).forEach(row => {
    const key = municipalityKey(String(row.municipal ?? ""))
    if (!key) throw Error(`${table}: a row has no municipality name`)
    if (index.has(key)) {
      throw Error(`${table}: more than one row for ${row.municipal}`)
    }
    index.set(key, row)
  })
  if (index.size !== MUNICIPALITY_COUNT) {
    throw Error(
      `${table}: expected ${MUNICIPALITY_COUNT} municipalities, found ${index.size}`
    )
  }
  return index
}

function acsStartYear(period: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(period.trim())
  return match ? Number(match[1]) : undefined
}

/** The most recent period in a list such as ["2019-23", "2020-24"]. */
export function latestAcsPeriod(periods: string[]) {
  const dated = periods
    .map(period => ({ period, start: acsStartYear(period) }))
    .filter((p): p is { period: string; start: number } => p.start != null)
    .sort((a, b) => b.start - a.start)
  if (dated.length === 0) throw Error("No ACS periods found")
  return dated[0].period
}

/**
 * The period ten years before the given one: "2020-24" gives "2010-14". Five-
 * year estimates should only be compared when their periods do not overlap.
 */
export function baselineAcsPeriod(period: string) {
  const start = acsStartYear(period)
  if (start == null) throw Error(`Not an ACS period: ${period}`)
  const baselineStart = start - 10
  const baselineEnd = String((baselineStart + 4) % 100).padStart(2, "0")
  return `${baselineStart}-${baselineEnd}`
}

/** A count from a row. DataCommon leaves no counts blank; a blank is an error. */
function count(row: DataCommonRow, column: string, where: string) {
  const value = row[column]
  const number = typeof value === "number" ? value : Number(value)
  if (value == null || value === "" || !Number.isFinite(number)) {
    throw Error(`Missing ${column} for ${where}`)
  }
  return number
}

function emptyMetrics(hasBaseline: boolean): DistrictMetrics {
  return {
    residents: 0,
    residentsBaseline: hasBaseline ? 0 : null,
    age: { under18: 0, age18to34: 0, age35to64: 0, age65plus: 0 },
    housing: {
      households: 0,
      ownerHouseholds: 0,
      renterHouseholds: 0,
      singleFamilyHouseholds: 0,
      costBurdenUniverse: 0,
      costBurdened: 0,
      renterCostBurdenUniverse: 0,
      renterCostBurdened: 0
    },
    commute: {
      commuters: 0,
      driveAlone: 0,
      carpool: 0,
      transit: 0,
      walk: 0,
      hourOrMore: 0
    },
    revenue: { total: 0, propertyTax: 0, stateAid: 0, localReceipts: 0 }
  }
}

function row(table: MunicipalTable, key: string, name: string) {
  const found = table.get(key)
  if (!found) throw Error(`No DataCommon row for ${name}`)
  return found
}

/**
 * Adds up the counts for a set of municipalities. Percentages are worked out
 * from these sums when they are shown, never averaged across towns.
 */
export function sumMetrics(
  data: DistrictProfileData,
  names: string[]
): DistrictMetrics {
  const totals = emptyMetrics(data.populationBaseline != null)

  names.forEach(name => {
    const key = municipalityKey(name)
    const population = row(data.population, key, name)
    const tenure = row(data.tenure, key, name)
    const costBurden = row(data.costBurden, key, name)
    const commute = row(data.commute, key, name)
    const finance = row(data.finance, key, name)

    totals.residents += count(population, "pop", name)
    if (data.populationBaseline && totals.residentsBaseline != null) {
      totals.residentsBaseline += count(
        row(data.populationBaseline, key, name),
        "pop",
        name
      )
    }
    totals.age.under18 += count(population, "pop_u18", name)
    totals.age.age18to34 += count(population, "pop1834", name)
    totals.age.age35to64 += count(population, "pop3564", name)
    totals.age.age65plus += count(population, "pop65ov", name)

    totals.housing.households += count(tenure, "hh", name)
    totals.housing.ownerHouseholds += count(tenure, "o_hh", name)
    totals.housing.renterHouseholds += count(tenure, "r_hh", name)
    totals.housing.singleFamilyHouseholds += count(tenure, "sf", name)
    totals.housing.costBurdenUniverse += count(costBurden, "occv2", name)
    totals.housing.costBurdened += count(costBurden, "cb", name)
    totals.housing.renterCostBurdenUniverse += count(
      costBurden,
      "r_occv2",
      name
    )
    totals.housing.renterCostBurdened += count(costBurden, "r_cb", name)

    totals.commute.commuters += count(commute, "wrk16ovr", name)
    totals.commute.driveAlone += count(commute, "c1", name)
    totals.commute.carpool += count(commute, "cp", name)
    totals.commute.transit += count(commute, "pub", name)
    totals.commute.walk += count(commute, "walk", name)
    totals.commute.hourOrMore += count(commute, "m60o", name)

    totals.revenue.total += count(finance, "src_totrc", name)
    totals.revenue.propertyTax += count(finance, "src_taxlvy", name)
    totals.revenue.stateAid += count(finance, "src_state", name)
    totals.revenue.localReceipts += count(finance, "src_locrpt", name)
  })

  return totals
}

/** Every municipality in the data, by its DataCommon name. */
export function allMunicipalityNames(data: DistrictProfileData) {
  return Array.from(data.population.values()).map(r => String(r.municipal))
}

/** Counts for all 351 cities and towns, for the statewide comparison. */
export function statewideMetrics(data: DistrictProfileData) {
  return sumMetrics(data, allMunicipalityNames(data))
}

/**
 * True when a district takes only some wards or precincts of this
 * municipality. The data is by municipality, so a split one is counted whole.
 */
export function isPartialMunicipality(municipality: {
  subdivisions: string[]
}) {
  return municipality.subdivisions.length > 0
}

/**
 * True when a profile's district follows town lines, so its totals are the
 * district's own. Otherwise they describe the communities it touches.
 */
export function followsTownLines(profile: {
  municipalities: { partial: boolean }[]
}) {
  return profile.municipalities.every(m => !m.partial)
}

/** The district's municipalities that DataCommon has no row for. */
export function unmatchedMunicipalities(
  district: DistrictForProfile,
  data: DistrictProfileData
) {
  return district.municipalities
    .map(m => m.name)
    .filter(name => !data.population.has(municipalityKey(name)))
}

function municipalityProfile(
  municipality: DistrictForProfile["municipalities"][number],
  data: DistrictProfileData
): DistrictProfileMunicipality {
  const { name } = municipality
  const key = municipalityKey(name)
  const tenure = row(data.tenure, key, name)
  const finance = row(data.finance, key, name)
  const median = row(data.income, key, name).mhi
  const medianNumber = median == null || median === "" ? null : Number(median)
  const hasMedian = medianNumber != null && Number.isFinite(medianNumber)

  return {
    name,
    partial: isPartialMunicipality(municipality),
    residents: count(row(data.population, key, name), "pop", name),
    households: count(tenure, "hh", name),
    renterHouseholds: count(tenure, "r_hh", name),
    medianHouseholdIncome: hasMedian ? medianNumber : null,
    medianIncomeTopCoded: hasMedian && medianNumber >= TOP_CODED_MEDIAN_INCOME,
    revenueTotal: count(finance, "src_totrc", name),
    stateAid: count(finance, "src_state", name)
  }
}

export function buildDistrictProfile(
  district: DistrictForProfile,
  data: DistrictProfileData,
  statewide: DistrictMetrics = statewideMetrics(data)
): DistrictProfileContent {
  if (district.municipalities.length === 0) {
    throw Error(`${district.id} lists no municipalities`)
  }
  const missing = unmatchedMunicipalities(district, data)
  if (missing.length > 0) {
    throw Error(`${district.id}: no DataCommon row for ${missing.join(", ")}`)
  }

  const names = district.municipalities.map(m => m.name)
  if (new Set(names.map(municipalityKey)).size !== names.length) {
    throw Error(`${district.id} lists a municipality more than once`)
  }

  return {
    id: district.id,
    branch: district.branch,
    district: district.district,
    totals: sumMetrics(data, names),
    statewide,
    municipalities: district.municipalities
      .map(municipality => municipalityProfile(municipality, data))
      .sort(
        (a, b) => b.residents - a.residents || a.name.localeCompare(b.name)
      ),
    vintages: data.vintages,
    sourceName: SOURCE_NAME,
    sourceUrl: SOURCE_URL
  }
}

export type DistrictProfileBuild = {
  profiles: DistrictProfileContent[]
  /** Districts that list no municipalities, so have no profile. */
  skipped: DistrictForProfile[]
  /** Districts with a municipality name DataCommon doesn't have. */
  unmatched: { district: DistrictForProfile; names: string[] }[]
}

export function buildDistrictProfiles(
  districts: DistrictForProfile[],
  data: DistrictProfileData
): DistrictProfileBuild {
  const statewide = statewideMetrics(data)
  const build: DistrictProfileBuild = {
    profiles: [],
    skipped: [],
    unmatched: []
  }

  districts.forEach(district => {
    if (district.municipalities.length === 0) {
      build.skipped.push(district)
      return
    }
    const names = unmatchedMunicipalities(district, data)
    if (names.length > 0) {
      build.unmatched.push({ district, names })
      return
    }
    build.profiles.push(buildDistrictProfile(district, data, statewide))
  })

  return build
}

/** A part as a fraction of a whole, or null when the whole is zero. */
export function share(part: number, whole: number) {
  return whole > 0 ? part / whole : null
}
