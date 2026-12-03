/** One row of a DataCommon table, as its query API returns it. */
export type DataCommonRow = Record<string, string | number | null | undefined>

/**
 * American Community Survey figures for one area: a legislative district, or
 * the state. Only counts are stored, apart from the median, so every
 * percentage shown is worked out from the counts.
 */
export type CensusMetrics = {
  residents: number
  /** 90% margin of error; null where the Census Bureau gives none. */
  residentsMoe: number | null
  age: {
    under18: number
    age18to34: number
    age35to64: number
    age65plus: number
  }
  housing: {
    households: number
    ownerHouseholds: number
    renterHouseholds: number
    singleFamilyHouseholds: number
    /** Households whose housing costs could be compared with their income. */
    costBurdenUniverse: number
    costBurdened: number
    renterCostBurdenUniverse: number
    renterCostBurdened: number
  }
  commute: {
    /** Workers 16 and over who do not work from home. */
    commuters: number
    driveAlone: number
    carpool: number
    transit: number
    walk: number
    hourOrMore: number
  }
  medianHouseholdIncome: number | null
  /** 90% margin of error; null where the Census Bureau gives none. */
  medianHouseholdIncomeMoe: number | null
  /** True when the Census Bureau reports the median only as "$250,000+". */
  medianIncomeTopCoded: boolean
}

/** Municipal government revenue by source, in dollars. */
export type MunicipalRevenue = {
  total: number
  propertyTax: number
  stateAid: number
  localReceipts: number
}

export type DistrictProfileMunicipality = {
  name: string
  /**
   * True when only some of the municipality's wards or precincts are in the
   * district. Its figures here are still for the whole municipality.
   */
  partial: boolean
  residents: number
  households: number
  renterHouseholds: number
  medianHouseholdIncome: number | null
  medianIncomeTopCoded: boolean
  revenueTotal: number
  stateAid: number
}

export type DistrictProfileVintages = {
  /** ACS five-year period of the district figures, e.g. "2020-24". */
  acs: string
  /** ACS five-year period of the town figures. Normally the same. */
  municipalAcs: string
  fiscalYear: number
}

/**
 * What the District tab shows about a district and its cities and towns.
 * Stored at /generalCourts/{court}/districtProfiles/{districtId}.
 *
 * `census` and `statewideCensus` are the Census Bureau's own figures for the
 * district and the state. `municipalities`, `revenue` and `statewideRevenue`
 * are by municipality, from MAPC DataCommon: a city or town that is only
 * partly in the district is included in full.
 */
export type DistrictProfileContent = {
  id: string
  branch: "House" | "Senate"
  district: string
  census: CensusMetrics
  statewideCensus: CensusMetrics
  /** Combined revenue of the district's municipal governments. */
  revenue: MunicipalRevenue
  /** Combined revenue of all 351 municipal governments. */
  statewideRevenue: MunicipalRevenue
  /** Largest first. */
  municipalities: DistrictProfileMunicipality[]
  vintages: DistrictProfileVintages
}

/** The fields of a district that a profile is built from. */
export type DistrictForProfile = {
  id: string
  branch: "House" | "Senate"
  district: string
  municipalities: { name: string; subdivisions: string[] }[]
}

/** DataCommon rows for one year, keyed by normalized municipality name. */
export type MunicipalTable = Map<string, DataCommonRow>

/** Town-level data from MAPC DataCommon. */
export type MunicipalData = {
  population: MunicipalTable
  tenure: MunicipalTable
  income: MunicipalTable
  finance: MunicipalTable
  /** ACS five-year period of the population, tenure and income tables. */
  acs: string
  fiscalYear: number
}

/** District-level data from the Census Bureau. */
export type CensusData = {
  /** ACS five-year period, e.g. "2020-24". */
  acs: string
  /** Keyed by MAPLE district id, e.g. "senate-norfolk-worcester-middlesex". */
  districts: Map<string, CensusMetrics>
  statewide: CensusMetrics
}
