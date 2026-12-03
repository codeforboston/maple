import { buildDistrictProfile, municipalityKey } from "./aggregate"
import type {
  CensusData,
  CensusMetrics,
  DataCommonRow,
  DistrictForProfile,
  MunicipalData,
  MunicipalRevenue,
  MunicipalTable
} from "./types"

/**
 * Test data: the Senate district "Norfolk, Worcester and Middlesex" and its
 * eleven towns, with the figures published on 2 and 3 December 2026 by the
 * Census Bureau (American Community Survey 2020-24) and MAPC DataCommon
 * (the same survey by town, and fiscal year 2026 municipal revenue). These
 * are public statistics, kept exact so tests can check against known values.
 *
 * The district follows town lines, so the Census Bureau's district figures
 * equal the sums of the town rows below. That was the check that the two
 * sources agree.
 */
export const referenceRows: (DataCommonRow & {
  municipal: string
  popBaseline: number
})[] = [
  {
    municipal: "Bellingham",
    pop: 17410,
    pop_u18: 3854,
    pop1834: 3704,
    pop3564: 7251,
    pop65ov: 2601,
    popBaseline: 16564,
    hh: 6346,
    o_hh: 5006,
    r_hh: 1340,
    sf: 5191,
    occv2: 6266,
    cb: 1802,
    r_occv2: 1260,
    r_cb: 791,
    wrk16ovr: 7364,
    c1: 6501,
    cp: 412,
    pub: 52,
    walk: 52,
    m60o: 1325,
    mhi: 125307,
    src_taxlvy: 60559915,
    src_state: 13441813,
    src_locrpt: 6098577.37,
    src_totrc: 94924630.13
  },
  {
    municipal: "Dover",
    pop: 5930,
    pop_u18: 1540,
    pop1834: 739,
    pop3564: 2660,
    pop65ov: 991,
    popBaseline: 5727,
    hh: 1917,
    o_hh: 1877,
    r_hh: 40,
    sf: 1880,
    occv2: 1907,
    cb: 475,
    r_occv2: 30,
    r_cb: 6,
    wrk16ovr: 1853,
    c1: 1293,
    cp: 289,
    pub: 185,
    walk: 63,
    m60o: 394,
    mhi: 250001,
    src_taxlvy: 41356930.02,
    src_state: 1524381,
    src_locrpt: 2906300,
    src_totrc: 49709310.57
  },
  {
    municipal: "Franklin",
    pop: 33154,
    pop_u18: 7000,
    pop1834: 7085,
    pop3564: 14197,
    pop65ov: 4872,
    popBaseline: 32393,
    hh: 12370,
    o_hh: 9671,
    r_hh: 2699,
    sf: 9296,
    occv2: 12159,
    cb: 3273,
    r_occv2: 2514,
    r_cb: 1206,
    wrk16ovr: 13986,
    c1: 12152,
    cp: 703,
    pub: 543,
    walk: 306,
    m60o: 2283,
    mhi: 145773,
    src_taxlvy: 101865581.3,
    src_state: 34851982,
    src_locrpt: 15238941,
    src_totrc: 181825814.7
  },
  {
    municipal: "Medfield",
    pop: 13068,
    pop_u18: 3681,
    pop1834: 1522,
    pop3564: 5855,
    pop65ov: 2010,
    popBaseline: 12236,
    hh: 4680,
    o_hh: 4028,
    r_hh: 652,
    sf: 4018,
    occv2: 4630,
    cb: 1197,
    r_occv2: 618,
    r_cb: 390,
    wrk16ovr: 4137,
    c1: 3102,
    cp: 380,
    pub: 459,
    walk: 97,
    m60o: 790,
    mhi: 235800,
    src_taxlvy: 57849340.6,
    src_state: 9232882,
    src_locrpt: 5276461,
    src_totrc: 87293195.59
  },
  {
    municipal: "Milford",
    pop: 30431,
    pop_u18: 6313,
    pop1834: 7064,
    pop3564: 11324,
    pop65ov: 5730,
    popBaseline: 28203,
    hh: 11234,
    o_hh: 7328,
    r_hh: 3906,
    sf: 7399,
    occv2: 11115,
    cb: 4067,
    r_occv2: 3836,
    r_cb: 2178,
    wrk16ovr: 13835,
    c1: 10661,
    cp: 1071,
    pub: 111,
    walk: 161,
    m60o: 3238,
    mhi: 96365,
    src_taxlvy: 87777806.18,
    src_state: 59883636,
    src_locrpt: 11365854,
    src_totrc: 182976110.2
  },
  {
    municipal: "Millis",
    pop: 8888,
    pop_u18: 1637,
    pop1834: 1494,
    pop3564: 3672,
    pop65ov: 2085,
    popBaseline: 8007,
    hh: 3309,
    o_hh: 2754,
    r_hh: 555,
    sf: 2668,
    occv2: 3244,
    cb: 808,
    r_occv2: 517,
    r_cb: 292,
    wrk16ovr: 3927,
    c1: 3604,
    cp: 237,
    pub: 62,
    walk: 6,
    m60o: 435,
    mhi: 155996,
    src_taxlvy: 35741773.9,
    src_state: 6990618,
    src_locrpt: 2826112.23,
    src_totrc: 55258178.59
  },
  {
    municipal: "Needham",
    pop: 32459,
    pop_u18: 8919,
    pop1834: 3715,
    pop3564: 14092,
    pop65ov: 5733,
    popBaseline: 29540,
    hh: 11586,
    o_hh: 9632,
    r_hh: 1954,
    sf: 9303,
    occv2: 11349,
    cb: 3415,
    r_occv2: 1793,
    r_cb: 1002,
    wrk16ovr: 10631,
    c1: 8290,
    cp: 687,
    pub: 1188,
    walk: 351,
    m60o: 710,
    mhi: 214308,
    src_taxlvy: 201685385.8,
    src_state: 17035071,
    src_locrpt: 16780000,
    src_totrc: 285743241.8
  },
  {
    municipal: "Norfolk",
    pop: 11673,
    pop_u18: 2852,
    pop1834: 1659,
    pop3564: 5546,
    pop65ov: 1616,
    popBaseline: 11529,
    hh: 3453,
    o_hh: 3277,
    r_hh: 176,
    sf: 3325,
    occv2: 3409,
    cb: 800,
    r_occv2: 140,
    r_cb: 80,
    wrk16ovr: 3454,
    c1: 3100,
    cp: 141,
    pub: 154,
    walk: 8,
    m60o: 702,
    mhi: 200720,
    src_taxlvy: 44904362.77,
    src_state: 5668945,
    src_locrpt: 3870000,
    src_totrc: 60646188.85
  },
  {
    municipal: "Plainville",
    pop: 9943,
    pop_u18: 1818,
    pop1834: 1972,
    pop3564: 3942,
    pop65ov: 2211,
    popBaseline: 8581,
    hh: 4196,
    o_hh: 2955,
    r_hh: 1241,
    sf: 2623,
    occv2: 4182,
    cb: 1461,
    r_occv2: 1227,
    r_cb: 660,
    wrk16ovr: 4106,
    c1: 3768,
    cp: 210,
    pub: 21,
    walk: 0,
    m60o: 450,
    mhi: 104106,
    src_taxlvy: 33263453.18,
    src_state: 4388808,
    src_locrpt: 4411189,
    src_totrc: 55271759.18
  },
  {
    municipal: "Sherborn",
    pop: 4427,
    pop_u18: 1294,
    pop1834: 409,
    pop3564: 2004,
    pop65ov: 720,
    popBaseline: 4200,
    hh: 1532,
    o_hh: 1366,
    r_hh: 166,
    sf: 1434,
    occv2: 1518,
    cb: 389,
    r_occv2: 152,
    r_cb: 73,
    wrk16ovr: 1098,
    c1: 817,
    cp: 102,
    pub: 153,
    walk: 26,
    m60o: 288,
    mhi: 250001,
    src_taxlvy: 32100662.98,
    src_state: 1271484,
    src_locrpt: 2045362.19,
    src_totrc: 36648749
  },
  {
    municipal: "Wrentham",
    pop: 12297,
    pop_u18: 2433,
    pop1834: 1943,
    pop3564: 5255,
    pop65ov: 2666,
    popBaseline: 11169,
    hh: 4339,
    o_hh: 3559,
    r_hh: 780,
    sf: 3671,
    occv2: 4251,
    cb: 1039,
    r_occv2: 692,
    r_cb: 281,
    wrk16ovr: 4667,
    c1: 4035,
    cp: 299,
    pub: 196,
    walk: 27,
    m60o: 874,
    mhi: 151676,
    src_taxlvy: 45394432.02,
    src_state: 5666765,
    src_locrpt: 3810352,
    src_totrc: 67900592.02
  }
]

export const referenceDistrict: DistrictForProfile = {
  id: "senate-norfolk-worcester-middlesex",
  branch: "Senate",
  district: "Norfolk, Worcester and Middlesex",
  municipalities: referenceRows.map(row => ({
    name: row.municipal,
    subdivisions: []
  }))
}

/** The Census Bureau's figures for the district itself. */
export const referenceCensus: CensusMetrics = {
  residents: 179680,
  residentsMoe: 87,
  age: {
    under18: 41341,
    age18to34: 31306,
    age35to64: 75798,
    age65plus: 31235
  },
  housing: {
    households: 64962,
    ownerHouseholds: 51453,
    renterHouseholds: 13509,
    singleFamilyHouseholds: 50808,
    costBurdenUniverse: 64030,
    costBurdened: 18726,
    renterCostBurdenUniverse: 12779,
    renterCostBurdened: 6959
  },
  commute: {
    commuters: 69058,
    driveAlone: 57323,
    carpool: 4531,
    transit: 3124,
    walk: 1097,
    hourOrMore: 11489
  },
  medianHouseholdIncome: 145297,
  medianHouseholdIncomeMoe: 2992,
  medianIncomeTopCoded: false
}

/** The Census Bureau's figures for Massachusetts. */
export const referenceStatewideCensus: CensusMetrics = {
  residents: 7044056,
  residentsMoe: null,
  age: {
    under18: 1364181,
    age18to34: 1682019,
    age35to64: 2739583,
    age65plus: 1258273
  },
  housing: {
    households: 2785042,
    ownerHouseholds: 1741158,
    renterHouseholds: 1043884,
    singleFamilyHouseholds: 1590210,
    costBurdenUniverse: 2717161,
    costBurdened: 969298,
    renterCostBurdenUniverse: 986190,
    renterCostBurdened: 510471
  },
  commute: {
    commuters: 2952691,
    driveAlone: 2220613,
    carpool: 252702,
    transit: 236091,
    walk: 149600,
    hourOrMore: 341951
  },
  medianHouseholdIncome: 103960,
  medianHouseholdIncomeMoe: 527,
  medianIncomeTopCoded: false
}

/** Combined fiscal year 2026 revenue of all 351 municipal governments. */
export const referenceStatewideRevenue: MunicipalRevenue = {
  total: 41904919377.86,
  propertyTax: 24027060816.16,
  stateAid: 8140192299,
  localReceipts: 3815087860.52
}

export function referenceCensusData(): CensusData {
  return {
    acs: "2020-24",
    districts: new Map([[referenceDistrict.id, referenceCensus]]),
    statewide: referenceStatewideCensus
  }
}

function tableOf(rows: DataCommonRow[]): MunicipalTable {
  return new Map(rows.map(row => [municipalityKey(String(row.municipal)), row]))
}

/** The town rows arranged as loaded DataCommon data. */
export function referenceMunicipalData(): MunicipalData {
  const table = tableOf(referenceRows)
  return {
    population: table,
    tenure: table,
    income: table,
    finance: table,
    acs: "2020-24",
    fiscalYear: 2026
  }
}

/** The reference district's profile, as the script would build it. */
export function referenceProfile() {
  return buildDistrictProfile(
    referenceDistrict,
    referenceMunicipalData(),
    referenceCensusData(),
    referenceStatewideRevenue
  )
}
