/** One row of a DataCommon table, as its query API returns it. */
export type DataCommonRow = Record<string, string | number | null | undefined>

/**
 * Counts for one area: the cities and towns of a district, or the whole
 * state. Only counts are stored, so every percentage shown is worked out from
 * sums and never averaged.
 */
export type DistrictMetrics = {
  residents: number
  /** Residents ten years before `residents`; null if that year is missing. */
  residentsBaseline: number | null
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
  /** Municipal government revenue by source, in dollars. */
  revenue: {
    total: number
    propertyTax: number
    stateAid: number
    localReceipts: number
  }
}

export type DistrictProfileMunicipality = {
  name: string
  /**
   * True when only some of the municipality's wards or precincts are in the
   * district. Its figures are still for the whole municipality.
   */
  partial: boolean
  residents: number
  households: number
  renterHouseholds: number
  /** A median is never combined across towns, so it stays per town. */
  medianHouseholdIncome: number | null
  /** True when the Census Bureau reports the median only as "$250,000+". */
  medianIncomeTopCoded: boolean
  revenueTotal: number
  stateAid: number
}

export type DistrictProfileVintages = {
  /** American Community Survey five-year period, e.g. "2020-24". */
  acs: string
  /** The period ten years earlier, e.g. "2010-14"; null if unavailable. */
  acsBaseline: string | null
  fiscalYear: number
}

/**
 * What the District tab shows about the cities and towns in a district.
 * Stored at /generalCourts/{court}/districtProfiles/{districtId}.
 *
 * `totals` covers every municipality the district includes in whole or in
 * part, each counted in full. When any is `partial`, the totals describe
 * those communities and not the district alone.
 */
export type DistrictProfileContent = {
  id: string
  branch: "House" | "Senate"
  district: string
  totals: DistrictMetrics
  statewide: DistrictMetrics
  /** Largest first. */
  municipalities: DistrictProfileMunicipality[]
  vintages: DistrictProfileVintages
  sourceName: string
  sourceUrl: string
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

export type DistrictProfileData = {
  population: MunicipalTable
  populationBaseline: MunicipalTable | null
  tenure: MunicipalTable
  costBurden: MunicipalTable
  commute: MunicipalTable
  income: MunicipalTable
  finance: MunicipalTable
  vintages: DistrictProfileVintages
}
