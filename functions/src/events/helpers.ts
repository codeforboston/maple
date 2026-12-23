import { isAfter, subDays } from "date-fns"

const VIDEO_FORMAT_ALLOWLIST = ["mp4"]

export const withinCutoff = (date: Date) => {
  const now = new Date()
  const cutoff = subDays(now, 8)

  return isAfter(date, cutoff) && !isAfter(date, now)
}

// This isn't perfect because it relies on the file extension,
// but it's a reasonable heuristic for now and should differentiate
// the livestreams we don't want from the archived video we do want.
export const isValidVideoUrl = (url: string | null | undefined) => {
  if (!url) return false

  const fileFormat = url.split(".").pop()?.toLowerCase()
  if (!fileFormat) {
    console.log(`Could not find file format for video URL: {url}`)
    return false
  } else if (!VIDEO_FORMAT_ALLOWLIST.includes(fileFormat)) {
    console.log(
      `Url ${url} has unsupported video format: ${fileFormat}. Supported formats: ${VIDEO_FORMAT_ALLOWLIST.join(
        ", "
      )}`
    )
    return false
  }

  return true
}

export function removeCommonWords(strings: string[]) {
  if (!strings.length) return []

  // Normalize whitespace and split into words
  const wordLists = strings.map(s => s.trim().replace(/\s+/g, " ").split(" "))

  let prefixLen = 0
  while (
    wordLists.every(
      words =>
        prefixLen < words.length &&
        words[prefixLen].toLowerCase() === wordLists[0][prefixLen].toLowerCase()
    )
  ) {
    prefixLen++
  }

  let suffixLen = 0
  while (
    wordLists.every(
      words =>
        suffixLen < words.length - prefixLen &&
        words[words.length - 1 - suffixLen].toLowerCase() ===
          wordLists[0][wordLists[0].length - 1 - suffixLen].toLowerCase()
    )
  ) {
    suffixLen++
  }

  return wordLists.map(words =>
    words.slice(prefixLen, words.length - suffixLen).join(" ")
  )
}

/**
 * Conference committee hearings come from the API with an empty agenda. The
 * bills they reconcile are named only in the description, in several formats:
 * "... to Resolve Differences Between S.3141 and H.5630", "H.4206/S.2749
 * CONFERENCE COMMITTEE OPENING MEETING", "Energy Committee of Conference
 * Meeting -- H5175 and S3166". Returns the bill ids ("S3141") named in a
 * conference hearing's description, or none for any other hearing.
 */
export function conferenceBillIds(description: string): string[] {
  if (!/\bconference\b/i.test(description)) return []
  const ids = Array.from(
    description.matchAll(/\b([HS])\.?\s?(\d+)(?!\d)/g),
    ([, chamber, number]) => `${chamber}${number}`
  )
  return [...new Set(ids)]
}
