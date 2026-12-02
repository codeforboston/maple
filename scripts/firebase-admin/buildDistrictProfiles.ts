import axios from "axios"
import { Timestamp } from "../../functions/src/firebase"
import {
  buildDistrictProfiles,
  DATACOMMON_API_URL,
  followsTownLines,
  loadDistrictProfileData,
  queryParams
} from "../../functions/src/districtProfiles"
import type {
  DataCommonRow,
  DistrictForProfile,
  FetchRows
} from "../../functions/src/districtProfiles"
import { currentGeneralCourt } from "../../functions/src/shared"
import type { Script, ScriptContext } from "./types"

/**
 * Builds the "About This District" profiles shown on the legislator profile's
 * District tab, from MAPC DataCommon data. Every district gets one, covering
 * each city and town it includes in whole or in part.
 *
 *   yarn firebase-admin run-script buildDistrictProfiles --env dev --dry-run
 *   yarn firebase-admin run-script buildDistrictProfiles --env dev
 *
 * Run it after scrapeLegislativeDistricts, which fills the districts it reads.
 * See docs/district-profiles.md.
 */

function isDryRun(args: ScriptContext["args"]) {
  return args["dry-run"] === true || args.argv.includes("--dry-run")
}

const fetchRows: FetchRows = async query => {
  const response = await axios.get<{ rows?: DataCommonRow[] }>(
    DATACOMMON_API_URL,
    {
      params: queryParams(query),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; MAPLE district profiles; +https://mapletestimony.org)"
      },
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

  const data = await loadDistrictProfileData(fetchRows)
  const { profiles, skipped, unmatched } = buildDistrictProfiles(
    districts,
    data
  )

  console.log(
    `DataCommon data: ACS ${data.vintages.acs}` +
      (data.vintages.acsBaseline
        ? ` (change since ${data.vintages.acsBaseline})`
        : " (no ten-year baseline)") +
      `, fiscal year ${data.vintages.fiscalYear}`
  )
  const exact = profiles.filter(followsTownLines)
  const approximate = profiles.filter(profile => !followsTownLines(profile))
  console.log(
    `Districts that follow town lines (figures are the district's own): ${countByBranch(
      exact
    )}`
  )
  console.log(
    `Districts that include part of a municipality (figures cover its communities in full): ${countByBranch(
      approximate
    )}`
  )
  if (skipped.length > 0) {
    console.warn(
      `Districts with no municipalities, skipped: ${skipped
        .map(d => d.id)
        .join(", ")}`
    )
  }

  if (unmatched.length > 0) {
    unmatched.forEach(({ district, names }) =>
      console.error(`${district.id}: no DataCommon row for ${names.join(", ")}`)
    )
    throw Error(
      `${unmatched.length} district(s) name a municipality DataCommon doesn't have. Nothing was written.`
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
