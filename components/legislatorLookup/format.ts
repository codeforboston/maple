/** Words the geocoder writes in capitals that stay that way. */
const KEEP_UPPER = new Set([
  "MA",
  "PO",
  "US",
  "N",
  "S",
  "E",
  "W",
  "NE",
  "NW",
  "SE",
  "SW"
])

const titleWord = (word: string) =>
  KEEP_UPPER.has(word)
    ? word
    : // "1ST" → "1st", "O'NEIL" → "O'Neil", "LEE-SMITH" → "Lee-Smith"
      word
        .toLowerCase()
        .replace(
          /(^|[\s'(#-])([a-z])/g,
          (_, before, letter) => before + letter.toUpperCase()
        )

/**
 * An address as the geocoder writes it, for reading: "24 BEACON ST, BOSTON,
 * MA, 02108" becomes "24 Beacon St, Boston, MA 02108". Anything that doesn't
 * end in a state and ZIP code is title-cased as it stands.
 */
export function tidyAddress(text: string): string {
  const parts = text
    .split(",")
    .map(part => part.trim())
    .filter(Boolean)
  const zip = /^\d{5}(-\d{4})?$/.test(parts.at(-1) ?? "") ? parts.pop() : null
  const words = (part: string) => part.split(/\s+/).map(titleWord).join(" ")
  const tidied = parts.map(words)
  if (zip && tidied.length) tidied[tidied.length - 1] += ` ${zip}`
  return tidied.join(", ")
}
