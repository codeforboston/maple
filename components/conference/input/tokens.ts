/** The mockup's theme.css values, for the colours the site has no token for.
 * The page's own surfaces and brand come from the --maple tokens, as in
 * ../styles.ts. */
export const ink = {
  strong: "#141414",
  midheavy: "#404040",
  mid: "#727272",
  muted: "#939393",
  faint: "#b4b4b4"
}

export const line = {
  default: "rgba(0, 0, 0, 0.16)",
  strong: "rgba(0, 0, 0, 0.26)"
}

export const wash = {
  default: "rgba(0, 0, 0, 0.05)",
  strong: "rgba(0, 0, 0, 0.09)"
}

/** The mockup's recessed grey (--color-sunken): the well a bill's text sits
 * in (../ConferenceText.tsx), and the land and empty seats of the district
 * maps (../DistrictMap.tsx). */
export const sunken = "#e2e2e2"

/** The input panel's recessed grey: its previews' wells and the cosign's
 * letter. The grey of a field turned off (wash.default over the panel's
 * #f7f7f7), made solid so what is drawn to match it on top, such as the ring
 * around a photo, does. */
export const recess = "#ebebeb"

/** The mockup's page grey (--color-ground), the edge between the district
 * maps' seats. */
export const ground = "#f7f7f7"

export const brand = {
  fill: "#1f3b61",
  fillDisabled: "rgba(31, 59, 97, 0.35)",
  hover: "#152842",
  soft: "#eaeff5",
  edge: "#c4cfde",
  ink: "#284e80"
}

/** The mockup's reds: a link's hover, and a refused field. */
export const red = {
  hover: "#c71e32",
  refused: "#b53333"
}

export const shadow = {
  raised: "0 1px 2px rgba(20, 20, 19, 0.05)",
  popover: "0 8px 24px rgba(20, 20, 19, 0.1), 0 1px 3px rgba(20, 20, 19, 0.06)"
}

/** The chamber inks, matched in luminance: the Senate blue darkened to the
 * House amber. */
export const chamberInk = {
  Senate: "#2562b9",
  House: "#8a5a00"
}

/** The resolved-conference mockup's outcome inks: a fill for the bar and the
 * chip's words, and a tint behind the chip. Senate and House are the chamber
 * inks. */
export const outcomeInk = {
  senate: { fill: chamberInk.Senate, tint: "#eaf1fb" },
  house: { fill: chamberInk.House, tint: "#fbf3e3" },
  combined: { fill: "#6b3fa0", tint: "#f2ecf9" },
  modified: { fill: "#a8324a", tint: "#fbecef" },
  new: { fill: "#0b6e69", tint: "#e2f3f1" },
  dropped: { fill: "#6b6a64", tint: "#ececea" }
}

/** The law's card, and what both chambers passed and the law kept. */
export const lawInk = { fill: "#0f2275", tint: "#eef0fa" }
export const keptTint = "#e7f2e8"

/** A conference that no longer sits, by how it stands: the banner under its
 * title and the label beside it. An agreement is the brand's blue, a law
 * the law's, and one that produced no law the dropped questions' grey. */
export const statusInk = {
  reportFiled: { fill: brand.fill, tint: brand.soft },
  enacted: lawInk,
  dissolved: outcomeInk.dropped
}

export const yea = "#2f6b46"
export const caution = "#ecb72e"
export const positive = "#2e7d32"
