# District profiles ("About This District")

The District tab of a legislator's profile shows who lives in the district and how it compares with Massachusetts: residents, households, median income, age, housing and commuting. It also lists the district's cities and towns and shows how their budgets are funded.

The legislator profile page is behind the `legislators` feature flag.

## Two sources, for two kinds of figure

| What                                                                          | Source                                                                                                                    | Geography                       |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| The district's own figures: residents, age, housing, commuting, median income | [U.S. Census Bureau](https://data.census.gov), American Community Survey (ACS) five-year estimates                        | The legislative district itself |
| The cities and towns table, and Town Budgets                                  | [MAPC DataCommon](https://datacommon.mapc.org), which republishes Census Bureau and state Division of Local Services data | Each city or town, whole        |

The Census Bureau publishes ACS five-year estimates for every state legislative district, so district figures are the Bureau's own. They are **not** added up from towns. That matters because most districts take only some wards or precincts of a city or town: a House district of about 44,000 people inside Boston is nothing like Boston as a whole.

Town budgets exist only by municipality, so that part stays town-level for every district. When a city or town is only partly in the district it is still shown, and its budget counted, in full. The panel says so and marks each town "Whole" or "Part". When this was written, 18 of the 40 Senate districts and 17 of the 160 House districts followed town lines.

## Data model

One document per district at `/generalCourts/{court}/districtProfiles/{districtId}`, keyed by the same id as `/generalCourts/{court}/districts/{districtId}`. The type is `DistrictProfileContent` in [functions/src/districtProfiles/types.ts](../functions/src/districtProfiles/types.ts).

- `census` and `statewideCensus` hold the Census Bureau's figures for the district and for Massachusetts. They are **counts**, plus the median household income and the margins of error for residents and median income. The page works out each percentage from the counts.
- `revenue` and `statewideRevenue` hold municipal government revenue by source: the district's cities and towns added together, and all 351.
- `municipalities` lists each city or town with its residents, households, renter households, median household income, total revenue and state aid, and `partial`: true when only some of its wards or precincts are in the district.
- `vintages` records the ACS period of the district figures, the ACS period of the town figures and the fiscal year.

The collection is public and read-only, under the existing `/generalCourts/{document=**}` rule.

## Rules the numbers follow

- **District figures come from the district's own Census row.** Never rebuild them from towns.
- **Percentages are a count divided by a count.** Town budget shares are worked out from summed dollars, never averaged across towns.
- **Medians are never combined.** The district median is the Bureau's. Each town's median stays with the town.
- **Top-coded medians.** The Bureau reports a median above $250,000 as `250001`; the page shows "$250,000+" and no margin of error.
- **Margins of error.** ACS figures are survey estimates. The page shows the Bureau's 90% margin of error for residents and median income, and says the other figures have one too.
- **Missing counts are errors.** A missing count stops the build; it is not treated as zero.
- **Only municipal rows are summed.** DataCommon tables also contain rows for counties, planning regions and the state, with `muni_id` above 351.
- **State aid is town budgets only.** Aid the state pays directly to regional school districts is not in a town's revenue, and the page says so.
- **No change over time.** The districts were redrawn in 2022, so there is no earlier figure for the same district to compare with.

## Matching districts

Census district names look like `Norfolk-Worcester-Middlesex District (2024); Massachusetts` and `1st Barnstable District (2024); Massachusetts`. `censusDistrictName` strips the suffixes, and MAPLE's own `districtId` turns the rest into the same id MAPLE uses. When this was written, all 200 Census districts matched MAPLE's 200 districts that way. The script stops without writing anything if any district is left unmatched on either side.

## Source tables

Census Bureau ACS five-year detailed tables, from `https://api.census.gov/data/{year}/acs/acs5`, for `state legislative district (upper chamber)`, `state legislative district (lower chamber)` and the state:

| Figures                         | Table             | Lines used                                                                               |
| ------------------------------- | ----------------- | ---------------------------------------------------------------------------------------- |
| Residents                       | B01003            | 1, with its margin of error                                                              |
| Age groups                      | B01001            | 3–25 and 27–49, grouped                                                                  |
| Owners and renters              | B25003            | 1, 2, 3                                                                                  |
| Single-family homes             | B25032            | 3, 4, 14, 15                                                                             |
| Housing costs of 30%+ of income | B25091 and B25070 | Owners: 8–11, 19–22 of all but 12, 23. Renters: 7–10 of all but 11                       |
| Commuting                       | B08301 and B08303 | Drive alone 3, carpool 4, transit 10, walk 19, work from home 21; an hour or more 12, 13 |
| Median household income         | B19013            | 1, with its margin of error                                                              |

MAPC DataCommon, from the query API documented at <https://datacommon.mapc.org/developers>. The token `datacommon` is the public one that page gives to every caller.

| Figures                         | Table                                   | Columns                                              |
| ------------------------------- | --------------------------------------- | ---------------------------------------------------- |
| Residents by town               | `b01001_population_by_age_gender_acs_m` | `pop`                                                |
| Households and renters by town  | `b25032_hu_tenure_by_units_acs_m`       | `hh`, `r_hh`                                         |
| Median household income by town | `b25119_mhi_tenure_acs_m`               | `mhi`                                                |
| Municipal revenue by source     | `muni_finance_m`                        | `src_taxlvy`, `src_state`, `src_locrpt`, `src_totrc` |

Before adding another DataCommon table, check its listed source. Some DataCommon tables come from commercial data vendors; use only tables from public sources.

## Updating the profiles

The source data changes about once a year, so profiles are built by an admin script, not a scheduled function.

You need a Census API key. They are free: <https://api.census.gov/data/key_signup.html>. Put it in the `CENSUS_API_KEY` environment variable for the command. Do not commit it.

Run the script after `scrapeLegislativeDistricts`, which fills the districts it reads.

```bash
# Report what would be built, without writing anything
CENSUS_API_KEY=your-key yarn firebase-admin run-script buildDistrictProfiles --env dev --dry-run

# Build and write the profiles
CENSUS_API_KEY=your-key yarn firebase-admin run-script buildDistrictProfiles --env dev
```

The script:

1. reads the districts for the current general court;
2. finds the latest ACS five-year release (or uses `--acs-year 2024` for 2020–24), and loads the district and statewide figures from the Census Bureau;
3. loads the town figures from DataCommon for the same ACS period, and the latest fiscal year in which every municipality reports revenue;
4. prints the periods it used and how many House and Senate districts got a profile;
5. stops without writing anything if a district has no Census match, or names a municipality DataCommon does not have. When this was written, all 351 municipality names matched exactly.

Running it against production is a maintainer's step, like any other production data change.

## Credit and terms

The page credits both sources in text: "Sources: U.S. Census Bureau (district figures) and MAPC DataCommon (cities and towns and town budgets, from Census Bureau and Massachusetts Division of Local Services data). Budget totals calculated by MAPLE."

Census Bureau data is in the public domain. DataCommon publishes no terms of use or data license, so check with MAPC before changing how its data is used or credited. Do not add MAPC's logo without written permission, and do not commit a logo file to this repository.
