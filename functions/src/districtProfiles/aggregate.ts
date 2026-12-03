import { TOP_CODED_MEDIAN_INCOME } from "./census"
import type {
  CensusData,
  DataCommonRow,
  DistrictForProfile,
  DistrictProfileContent,
  DistrictProfileMunicipality,
  MunicipalData,
  MunicipalRevenue,
  MunicipalTable
} from "./types"

export const DATACOMMON_SOURCE_URL = "https://datacommon.mapc.org"

/** Massachusetts has 351 cities and towns; DataCommon numbers them 1 to 351. */
export const MUNICIPALITY_COUNT = 351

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
 * to a sum would count a town twice.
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

/** The most recent period in a list such as ["2019-23", "2020-24"]. */
export function latestAcsPeriod(periods: string[]) {
  const dated = periods
    .map(period => ({
      period,
      start: Number(/^(\d{4})-\d{2}$/.exec(period.trim())?.[1])
    }))
    .filter(p => Number.isFinite(p.start))
    .sort((a, b) => b.start - a.start)
  if (dated.length === 0) throw Error("No ACS periods found")
  return dated[0].period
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

function row(table: MunicipalTable, key: string, name: string) {
  const found = table.get(key)
  if (!found) throw Error(`No DataCommon row for ${name}`)
  return found
}

/**
 * Adds up the revenue of a set of municipal governments. Shares are worked
 * out from these sums when they are shown, never averaged across towns.
 */
export function sumRevenue(
  data: MunicipalData,
  names: string[]
): MunicipalRevenue {
  const totals = { total: 0, propertyTax: 0, stateAid: 0, localReceipts: 0 }
  names.forEach(name => {
    const finance = row(data.finance, municipalityKey(name), name)
    totals.total += count(finance, "src_totrc", name)
    totals.propertyTax += count(finance, "src_taxlvy", name)
    totals.stateAid += count(finance, "src_state", name)
    totals.localReceipts += count(finance, "src_locrpt", name)
  })
  return totals
}

/** Combined revenue of all 351 municipal governments. */
export function statewideRevenue(data: MunicipalData) {
  return sumRevenue(
    data,
    Array.from(data.finance.values()).map(r => String(r.municipal))
  )
}

/**
 * True when a district takes only some wards or precincts of this
 * municipality. Town figures are by municipality, so it is shown whole.
 */
export function isPartialMunicipality(municipality: {
  subdivisions: string[]
}) {
  return municipality.subdivisions.length > 0
}

/** True when a profile's district follows town lines. */
export function followsTownLines(profile: {
  municipalities: { partial: boolean }[]
}) {
  return profile.municipalities.every(m => !m.partial)
}

/** The district's municipalities that DataCommon has no row for. */
export function unmatchedMunicipalities(
  district: DistrictForProfile,
  data: MunicipalData
) {
  return district.municipalities
    .map(m => m.name)
    .filter(name => !data.finance.has(municipalityKey(name)))
}

function municipalityProfile(
  municipality: DistrictForProfile["municipalities"][number],
  data: MunicipalData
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

/**
 * Builds one district's profile: the Census Bureau's figures for the
 * district itself, and DataCommon's figures for each city and town in it.
 */
export function buildDistrictProfile(
  district: DistrictForProfile,
  municipal: MunicipalData,
  census: CensusData,
  statewide: MunicipalRevenue = statewideRevenue(municipal)
): DistrictProfileContent {
  if (district.municipalities.length === 0) {
    throw Error(`${district.id} lists no municipalities`)
  }
  const districtCensus = census.districts.get(district.id)
  if (!districtCensus) {
    throw Error(`${district.id}: the Census Bureau has no such district`)
  }
  const missing = unmatchedMunicipalities(district, municipal)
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
    census: districtCensus,
    statewideCensus: census.statewide,
    revenue: sumRevenue(municipal, names),
    statewideRevenue: statewide,
    municipalities: district.municipalities
      .map(municipality => municipalityProfile(municipality, municipal))
      .sort(
        (a, b) => b.residents - a.residents || a.name.localeCompare(b.name)
      ),
    vintages: {
      acs: census.acs,
      municipalAcs: municipal.acs,
      fiscalYear: municipal.fiscalYear
    }
  }
}

export type DistrictProfileBuild = {
  profiles: DistrictProfileContent[]
  /** Districts that list no municipalities, so have no profile. */
  skipped: DistrictForProfile[]
  /** Districts with a municipality name DataCommon doesn't have. */
  unmatched: { district: DistrictForProfile; names: string[] }[]
  /** Districts the Census Bureau has no figures for under that name. */
  withoutCensus: DistrictForProfile[]
  /** Census districts that match none of MAPLE's. */
  unusedCensus: string[]
}

export function buildDistrictProfiles(
  districts: DistrictForProfile[],
  municipal: MunicipalData,
  census: CensusData
): DistrictProfileBuild {
  const statewide = statewideRevenue(municipal)
  const ids = new Set(districts.map(d => d.id))
  const build: DistrictProfileBuild = {
    profiles: [],
    skipped: [],
    unmatched: [],
    withoutCensus: [],
    unusedCensus: Array.from(census.districts.keys()).filter(id => !ids.has(id))
  }

  districts.forEach(district => {
    if (district.municipalities.length === 0) {
      build.skipped.push(district)
      return
    }
    if (!census.districts.has(district.id)) {
      build.withoutCensus.push(district)
      return
    }
    const names = unmatchedMunicipalities(district, municipal)
    if (names.length > 0) {
      build.unmatched.push({ district, names })
      return
    }
    build.profiles.push(
      buildDistrictProfile(district, municipal, census, statewide)
    )
  })

  return build
}

/** A part as a fraction of a whole, or null when the whole is zero. */
export function share(part: number, whole: number) {
  return whole > 0 ? part / whole : null
}
