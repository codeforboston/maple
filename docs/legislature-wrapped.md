# Legislature Wrapped

A recap of the laws a session of the Legislature made, at `/wrapped/<court>` (for now, `/wrapped/194`). It counts the session's acts by type, month and place, lists every act with a link to its official text, and lets readers narrow the list with filters, a search box, or by selecting a bar on any chart. The filters are kept in the page's address, so a filtered view can be shared (`/wrapped/194?type=local&place=Boston`).

The page is behind the `legislatureWrapped` feature flag: on in development and test, off in production. The flag is checked on the server, so where it is off the page returns "not found", and the `?flag=enabled` address override that some features use does not open it.

## Where the data comes from

| Data                     | Where it lives                                                             | Source                                                                                                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The session's laws       | `components/wrapped/data/194.json` (`laws`)                                | The Legislature's session law lists for the [Acts of 2025](https://malegislature.gov/Laws/SessionLaws/Acts/2025) and [Acts of 2026](https://malegislature.gov/Laws/SessionLaws/Acts/2026), read on the date in `readOn` |
| Annual budgets' sections | `components/wrapped/data/194.json` (`budgets`)                             | The first and last outside section numbers on the state budget site for each enacted annual budget (`sectionsUrl`)                                                                                                      |
| Conference committees    | Firestore, through `loadLandingAndRail` in `components/conference/load.ts` | The same data as the conference pages. If it can't be loaded within 8 seconds, the page leaves out its conference section.                                                                                              |

Each law in the data has:

- `year` and `chapter`: chapter `chapter` of the Acts of `year`. The page links each to `https://malegislature.gov/Laws/SessionLaws/Acts/<year>/Chapter<chapter>`.
- `approved`: the approval date the Legislature lists. For laws approved by voters, the election date.
- `type`: one of `local`, `employee`, `statewide`, `budget`, `commemorative`, `borrowing`, `ballot` (defined in `public/locales/en/wrapped.json` under `typeDefinitions`).
- `places`: for a local law, the cities, towns or districts it names.
- `summary`: a short description written for MAPLE. It is **not** the act's official title.

## What has not been checked

The type, places and summary of each law were read from its official title with an AI tool and have not been checked act by act. Known points:

- **Cross-check.** At the 220 laws signed by July 2, 2026, the counts for each type match Progressive Massachusetts' tally (166 local, 23 sick leave banks, 12 budgets, 4 awareness days, 3 bonding, 12 others).
- **Ballot questions.** Chapters 282 to 284 of 2026 open with "Be it enacted by the People", the wording for laws approved by voters. Chapter 285's page could not be read; it is typed `ballot` because it shares their date.
- **Places.** A few places are villages or districts rather than towns (for example Hyannis, Buzzards Bay, Cotuit Fire District). Chapter 70 of 2026 names no place.
- **Coverage.** The data stops at the last chapter listed when it was read. Laws approved after that are not included.

Before the page is public, someone should check each law's type and place against its official title, and ideally replace each `summary` with the official title.

## Updating it

- **More laws this session:** add them to `laws` in order, with the next chapter numbers, and update `readOn`. `components/wrapped/data/data.test.ts` checks that every year's chapters run from 1 with no gaps and that every law has a valid date, type and summary.
- **A new session:** add `components/wrapped/data/<court>.json` and register it in `components/wrapped/data/index.ts`.
- **Counting rules:** the counts are worked out in `components/wrapped/stats.ts`, tested in `components/wrapped/stats.test.ts`. The data file holds no totals.
