import { tidyAddress } from "./format"

describe("tidyAddress", () => {
  it.each([
    ["24 BEACON ST, BOSTON, MA, 02108", "24 Beacon St, Boston, MA 02108"],
    [
      "24 BEACON AVENUE (#51), LAWRENCE, MA, 01843",
      "24 Beacon Avenue (#51), Lawrence, MA 01843"
    ],
    ["100 1ST ST, SAMPLETON, MA, 01999", "100 1st St, Sampleton, MA 01999"],
    [
      "7 O'NEIL-SMITH WAY, N EXAMPLE, MA, 01864",
      "7 O'Neil-Smith Way, N Example, MA 01864"
    ],
    ["BEACON ST, BOSTON", "Beacon St, Boston"]
  ])("%s", (raw, tidy) => {
    expect(tidyAddress(raw)).toBe(tidy)
  })
})
