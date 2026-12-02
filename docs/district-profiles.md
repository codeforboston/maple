# District profiles ("About This District")

The District tab of a legislator's profile shows who lives in the district's cities and towns and how they compare with Massachusetts: residents, households, age, housing, commuting and town budgets. The figures come from [MAPC DataCommon](https://datacommon.mapc.org), which republishes U.S. Census Bureau and Massachusetts Division of Local Services data for each of the state's 351 cities and towns.

The legislator profile page is behind the `legislators` feature flag.

## Every district has a profile, but not every profile is exact

The data is by municipality, so a profile adds up the figures for every city and town the district includes, **in whole or in part**, each counted in full.

- **A district that follows town lines** gets figures that are the district's own. The panel is headed "About This District". When this was written, 18 of the 40 Senate districts and 17 of the 160 House districts followed town lines.
- **A district that takes only some wards or precincts of a city or town** gets figures for those communities as a whole. This can be far from the district itself: a House district of about 44,000 people inside a large city shows the whole city's figures. So the panel never calls these the district's numbers. It is headed "The Communities in This District", opens with a note naming the municipalities that are only partly in the district, labels its figures "in these communities", and marks each town "Whole" or "Part".

Do not relabel the second kind as district figures. Real district figures for split districts would need tract- or precinct-level data and a crosswalk, which is not built.

## Data model

One document per eligible district at `/generalCourts/{court}/districtProfiles/{districtId}`, keyed by the same id as `/generalCourts/{court}/districts/{districtId}`. The type is `DistrictProfileContent` in [functions/src/districtProfiles/types.ts](../functions/src/districtProfiles/types.ts).

- `totals` and `statewide` hold **counts**, never percentages. The page works out each percentage from the counts, so a percentage is always a sum divided by a sum and never an average of town percentages.
- `statewide` is the sum of all 351 municipalities.
- `municipalities` lists each city or town with its residents, households, renter households, median household income, total revenue and state aid, and `partial`: true when only some of its wards or precincts are in the district.
- `totals` is the sum over those municipalities, each counted in full, whether or not it is `partial`.
- `vintages` records which American Community Survey period and fiscal year the figures are from.

The collection is public and read-only, under the existing `/generalCourts/{document=**}` rule.

## Rules the numbers follow

- **Sum, then divide.** Counts are added across the district's municipalities and percentages are worked out from the sums.
- **A partly included municipality is counted in full,** and the page says so.
- **Medians are not combined.** A median household income cannot be added or averaged, so the page shows the lowest and highest town medians. The Census Bureau reports a median above $250,000 as `250001`; the page shows it as "$250,000+".
- **Only municipal rows are summed.** DataCommon tables also contain rows for counties, planning regions and the state, with `muni_id` above 351. Including them would count people twice.
- **Population change** compares the latest five-year period with the one ten years earlier, because overlapping five-year estimates should not be compared.
- **Blank counts are errors.** A missing count stops the build; it is not treated as zero.
- **State aid is town budgets only.** Aid the state pays directly to regional school districts is not in a town's revenue, and the page says so.

## Source tables

All from the DataCommon query API, documented at <https://datacommon.mapc.org/developers>. The token `datacommon` is the public one that page gives to every caller.

| Figures                         | Table                                      | Columns                                              |
| ------------------------------- | ------------------------------------------ | ---------------------------------------------------- |
| Residents, age groups           | `b01001_population_by_age_gender_acs_m`    | `pop`, `pop_u18`, `pop1834`, `pop3564`, `pop65ov`    |
| Owners, renters, single-family  | `b25032_hu_tenure_by_units_acs_m`          | `hh`, `o_hh`, `r_hh`, `sf`                           |
| Housing cost burden             | `b25091_b25070_costburden_acs_m`           | `occv2`, `cb`, `r_occv2`, `r_cb`                     |
| Commuting                       | `b08134_means_by_traveltime_to_work_acs_m` | `wrk16ovr`, `c1`, `cp`, `pub`, `walk`, `m60o`        |
| Median household income by town | `b25119_mhi_tenure_acs_m`                  | `mhi`                                                |
| Municipal revenue by source     | `muni_finance_m`                           | `src_taxlvy`, `src_state`, `src_locrpt`, `src_totrc` |

Before adding another DataCommon table, check its listed source. Some DataCommon tables come from commercial data vendors; use only tables from public sources.

## Updating the profiles

The source data changes about once a year, so profiles are built by an admin script, not a scheduled function. Run it after `scrapeLegislativeDistricts`, which fills the districts it reads.

```bash
# Report what would be built, without writing anything
yarn firebase-admin run-script buildDistrictProfiles --env dev --dry-run

# Build and write the profiles
yarn firebase-admin run-script buildDistrictProfiles --env dev
```

The script:

1. reads the districts for the current general court;
2. picks the latest American Community Survey period that all five tables have, the period ten years earlier, and the latest fiscal year in which every municipality reports revenue;
3. prints how many House and Senate districts follow town lines and how many include part of a municipality;
4. stops without writing anything if a district names a municipality DataCommon does not have. When this was written, all 351 names matched exactly.

Running it against production is a maintainer's step, like any other production data change.

## Credit and terms

The page credits the source in text: "Source: MAPC DataCommon, from U.S. Census Bureau and Massachusetts Division of Local Services data. Totals calculated by MAPLE." DataCommon publishes no terms of use or data license, so check with MAPC before changing how its data is used or credited. Do not add MAPC's logo without written permission, and do not commit a logo file to this repository.
