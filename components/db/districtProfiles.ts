import { useMemo } from "react"
import { useAsync } from "react-async-hook"
import { districtId } from "functions/src/districts/normalize"
import type { DistrictProfileContent } from "functions/src/districtProfiles/types"
import { loadDoc } from "./common"

export type DistrictProfile = DistrictProfileContent

/**
 * The "About This District" figures for a district. Only districts made up of
 * whole municipalities have one, so `undefined` is an ordinary result.
 */
async function getDistrictProfile(
  court: number,
  branch?: string | null,
  district?: string | null
): Promise<DistrictProfile | undefined> {
  if (branch !== "House" && branch !== "Senate") return undefined
  if (!district) return undefined

  return loadDoc(
    `/generalCourts/${court}/districtProfiles/${districtId(branch, district)}`
  ) as Promise<DistrictProfile | undefined>
}

export function useDistrictProfile(
  court: number,
  branch?: string | null,
  district?: string | null
) {
  const { loading, result } = useAsync(getDistrictProfile, [
    court,
    branch,
    district
  ])

  return useMemo(
    () => ({
      districtProfile: result,
      loading
    }),
    [loading, result]
  )
}
