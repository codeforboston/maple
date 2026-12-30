# Updating conference committees

Each committee of conference is one YAML file under `conferences/{court}/`,
synced to `generalCourts/{court}/conferences/{id}` in Firestore. The sync refuses a
file unless its folder is its `court` and its name is its `id`, the URL slug. See
`conferences/194/student-learning-and-mental-health.yaml` for a complete file.

## Adding a conference

```sh
yarn firebase-admin run-script findConferences --env dev --out conferences
```

This drafts each conference that doesn't have a file yet. Finish each draft by hand:

1. Resolve every `TODO` (conferee member codes, the partner bill).
2. Check `status` and `reportBillId`. The script reads the report bill's history for enactment, but only if that bill has been fetched (see Local data).
3. Add `hearingIds` (`hearing-{EventId}`) from the hearing list the script prints.
4. Write the `gist` (a short paragraph; markdown links and blank-line paragraph breaks work), then `differences` and `similarities`. A `source` is optional and isn't shown yet. Leave out a chamber's text when its bill doesn't touch the point.

## Updating a conference

Edit the YAML and sync. Deleting a file deletes its document on the next sync.

## When a conference stops sitting

Change `status` the day it happens. Nothing else has to be written first: the page closes input, stops the weekly update, and shows the questions as they were under "What was being negotiated".

| What happened                                              | `status`      | Also set                                                  | The page says      |
| ---------------------------------------------------------- | ------------- | --------------------------------------------------------- | ------------------ |
| The committee filed its report                             | `reportFiled` | `reportBillId`                                            | Agreement reached  |
| Both chambers enacted it and laid it before the governor   | `reportFiled` | `passedOn`                                                | Agreement reached  |
| The governor signed it, or it became law without signing   | `enacted`     | `signedOn` where it was signed, `chapter` once it has one | Became law         |
| It was vetoed, or the session ended before it could be law | `dissolved`   | `endedNote`, a sentence saying which                      | Did not become law |

Take the dates and the chapter from the report bill's history on malegislature.gov ("Enacted and laid before the Governor", "Signed by the Governor, Chapter 113 of the Acts of 2026"), not from memory.

## Syncing

```sh
yarn firebase-admin run-script syncConferences --env dev --dry-run
yarn firebase-admin run-script syncConferences --env dev
```

If any file is invalid, the sync writes nothing. Missing bills and members only produce warnings.

## Fields that bite

- `canonicalBillId`: the bill whose history has the appointment actions. Testimony is filed on it.
- `chair`: set it on the member named first for their chamber in the appointment.
- `covered`: `false` for a conference we haven't written up. Its page says so and takes no testimony.
- `analysisUpdatedAt`: the date the `gist`, `differences` and `similarities` were last checked against the bill texts, quoted (`"2026-11-18"`). The page shows it as "Last updated" at the end of the "About this analysis" panel. Change it whenever you edit those fields.
- `reportBillId`: the conference report's own bill (`Reported by H5350` in the history). Only once the report is filed.
- `passedOn` and `signedOn`: dates, quoted (`"2026-12-10"`). `passedOn` needs a `reportBillId`; `signedOn` and `chapter` go only on an `enacted` conference, and `endedNote` only on a `dissolved` one. `chapter` is the act as the session laws cite it (`Chapter 113 of the Acts of 2026`).
- `outcome` and `addressedBy` on each difference: optional once the report is filed, refused before. Set them on every question or on none: until every question has an outcome, the page keeps the questions as they were. `addressedBy` says which bills took the question up (`both`, `house`, `senate`, `neither`), even where a silent chamber's text says what it lacked. `new` goes with `neither` alone, and `edited` only with `senate`, `house` or `combined`. Add `resolution` (one line), `law` and optionally `why`: the page shows those under each question. It does not show `outcome`, `addressedBy` or `edited`; they stay in the file as a record.

Everything else is in the `Conference` runtype in `functions/src/conferences/types.ts`.

## Local data

Fetch the real bills into the emulator before syncing locally:

```sh
yarn firebase-admin run-script fetchBills --env local --court 194 --bills "S2581 H5366"
```
