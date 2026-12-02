# District profiles ("About This District")

The District tab of a legislator's profile shows who lives in the district and how it compares with Massachusetts: residents, households, age, housing, commuting and town budgets. The figures come from [MAPC DataCommon](https://datacommon.mapc.org), which republishes U.S. Census Bureau and Massachusetts Division of Local Services data for each of the state's 351 cities and towns.

The legislator profile page is behind the `legislators` feature flag.

## Which districts have a profile

Only districts made up of whole municipalities. Adding up town figures gives exact district figures when the district follows town lines. A district that takes some wards or precincts of a city or town would need smaller-area data and a crosswalk, which is not built yet. Those districts have no profile, and their District tab is unchanged.

When this was written, 18 of the 40 Senate districts and 17 of the 160 House districts followed town lines.

## Data model

One document per eligible district at `/generalCourts/{court}/districtProfiles/{districtId}`, keyed by the same id as `/generalCourts/{court}/districts/{districtId}`. The type is `DistrictProfileContent` in [functions/src/districtProfiles/types.ts](../functions/src/districtProfiles/types.ts).

- `totals` and `statewide` hold **counts**, never percentages. The page works out each percentage from the counts, so a percentage is always a sum divided by a sum and never an average of town percentages.
- `statewide` is the sum of all 351 municipalities.
- `municipalities` lists each city or town with its residents, households, renter households, median household income, total revenue and state aid.
- `vintages` records which American Community Survey period and fiscal year the figures are from.

The collection is public and read-only, under the existing `/generalCourts/{document=**}` rule.

## Rules the numbers follow

- **Sum, then divide.** Counts are added across the district's municipalities and percentages are worked out from the sums.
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
3. prints how many House and Senate districts get a profile and how many are skipped because they split a municipality;
4. stops without writing anything if a district names a municipality DataCommon does not have. When this was written, all 351 names matched exactly.

Running it against production is a maintainer's step, like any other production data change.

## Credit and terms

The page credits the source in text: "Source: MAPC DataCommon, from U.S. Census Bureau and Massachusetts Division of Local Services data. District totals calculated by MAPLE." DataCommon publishes no terms of use or data license, so check with MAPC before changing how its data is used or credited. Do not add MAPC's logo without written permission, and do not commit a logo file to this repository.
