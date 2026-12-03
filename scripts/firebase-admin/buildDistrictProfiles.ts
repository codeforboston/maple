import axios from "axios"
import { Timestamp } from "../../functions/src/firebase"
import {
  buildDistrictProfiles,
  censusParams,
  censusUrl,
  DATACOMMON_API_URL,
  followsTownLines,
  latestCensusYear,
  loadCensusData,
  loadMunicipalData,
  queryParams
} from "../../functions/src/districtProfiles"
import type {
  DataCommonRow,
  DistrictForProfile,
  FetchCensus,
  FetchRows
} from "../../functions/src/districtProfiles"
import { currentGeneralCourt } from "../../functions/src/shared"
import type { Script, ScriptContext } from "./types"

/**
 * Builds the "About This District" profiles shown on the legislator profile's
 * District tab. District figures come from the Census Bureau's American
 * Community Survey tables for state legislative districts; town figures and
 * town budgets come from MAPC DataCommon.
 *
 *   yarn firebase-admin run-script buildDistrictProfiles --env dev --dry-run
 *   yarn firebase-admin run-script buildDistrictProfiles --env dev
 *
 * Needs a free Census API key in the CENSUS_API_KEY environment variable
 * (https://api.census.gov/data/key_signup.html). Run it after
 * scrapeLegislativeDistricts, which fills the districts it reads. To use a
 * particular survey year, add e.g. `--acs-year 2024` for 2020-24.
 * See docs/district-profiles.md.
 */

const userAgent =
  "Mozilla/5.0 (compatible; MAPLE district profiles; +https://mapletestimony.org)"

function isDryRun(args: ScriptContext["args"]) {
  return args["dry-run"] === true || args.argv.includes("--dry-run")
}

function acsYearArg(args: ScriptContext["args"]) {
  const year = Number(args["acs-year"])
  return Number.isInteger(year) && year > 2000 ? year : undefined
}

function censusFetcher(key: string): FetchCensus {
  return async query => {
    const response = await axios.get<string[][]>(censusUrl(query), {
      params: censusParams(query, key),
      headers: { "User-Agent": userAgent },
      timeout: 60_000,
      // The API answers 404 for a year it has not published, and 204 for a
      // geography with no data.
      validateStatus: status =>
        status === 200 || status === 204 || status === 404
    })
    if (response.status !== 200) return null
    if (!Array.isArray(response.data)) {
      // An HTML page here means the key was missing or rejected.
      throw Error(
        "The Census API did not return data. Check that CENSUS_API_KEY is a valid key."
      )
    }
    return response.data
  }
}

const fetchRows: FetchRows = async query => {
  const response = await axios.get<{ rows?: DataCommonRow[] }>(
    DATACOMMON_API_URL,
    {
      params: queryParams(query),
      headers: { "User-Agent": userAgent },
      timeout: 60_000
    }
  )
  const rows = response.data?.rows
  if (!Array.isArray(rows)) {
    throw Error(`DataCommon returned no rows for ${query.table}`)
  }
  return rows
}

function countByBranch(districts: { branch: string }[]) {
  const house = districts.filter(d => d.branch === "House").length
  return `${house} House, ${districts.length - house} Senate`
}

export const script: Script = async ({ db, args }) => {
  const key = process.env.CENSUS_API_KEY
  if (!key) {
    throw Error(
      "Set CENSUS_API_KEY to a Census API key. They are free: https://api.census.gov/data/key_signup.html"
    )
  }
  const fetchCensus = censusFetcher(key)

  const court = currentGeneralCourt
  const snapshot = await db
    .collection(`/generalCourts/${court}/districts`)
    .get()
  const districts = snapshot.docs.map(doc => doc.data() as DistrictForProfile)
  if (districts.length === 0) {
    throw Error(
      `No districts for general court ${court}. Run scrapeLegislativeDistricts first.`
    )
  }

  const year =
    acsYearArg(args) ??
    (await latestCensusYear(fetchCensus, new Date().getFullYear()))
  const census = await loadCensusData(fetchCensus, year)
  const municipal = await loadMunicipalData(fetchRows, census.acs)
  const build = buildDistrictProfiles(districts, municipal, census)
  const { profiles } = build

  console.log(
    `District figures: Census Bureau ACS ${census.acs}. ` +
      `Town figures: DataCommon ACS ${municipal.acs}, fiscal year ${municipal.fiscalYear}.`
  )
  if (census.acs !== municipal.acs) {
    console.warn(
      "The district and town figures are from different survey periods."
    )
  }
  console.log(`Districts with a profile: ${countByBranch(profiles)}`)
  console.log(
    `Of those, districts that include part of a city or town: ${countByBranch(
      profiles.filter(profile => !followsTownLines(profile))
    )}`
  )

  const problems: string[] = []
  build.skipped.forEach(d => problems.push(`${d.id}: lists no municipalities`))
  build.withoutCensus.forEach(d =>
    problems.push(`${d.id}: the Census Bureau has no district by that name`)
  )
  build.unmatched.forEach(({ district, names }) =>
    problems.push(`${district.id}: no DataCommon row for ${names.join(", ")}`)
  )
  build.unusedCensus.forEach(id =>
    problems.push(`${id}: a Census district that matches none of MAPLE's`)
  )
  if (problems.length > 0) {
    problems.forEach(problem => console.error(problem))
    throw Error(
      `${problems.length} district(s) could not be matched. Nothing was written.`
    )
  }

  if (isDryRun(args)) {
    console.log("Dry run: nothing was written.")
    return
  }

  const writer = db.bulkWriter()
  const fetchedAt = Timestamp.now()
  profiles.forEach(profile => {
    writer.set(
      db.doc(`/generalCourts/${court}/districtProfiles/${profile.id}`),
      { ...profile, fetchedAt }
    )
  })
  await writer.close()

  console.log(
    `Wrote ${profiles.length} district profiles for general court ${court}`
  )
}
