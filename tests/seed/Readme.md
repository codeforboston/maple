# Emulator data seeding

The integration tests run against the emulator suite, with some existing application data to facilitate testing (`yarn dev:up`). The seeded database is version controlled in `tests/integration/exportedTestData`. To regenerate the test data, run these steps from a clean emulator database (`yarn dev:up`):

1. Trigger each scraper and batch job once with `curl http://localhost:5001/demo-dtp/us-central1/triggerScheduledFunction?name=$functionName`, using the following values for `$functionName`:

- `startBillBatches`
- `startMemberBatches`
- `createMemberSearchIndex`
- `scrapeHearings`
- `scrapeSessions`
- `scrapeSpecialEvents`

3. The test accounts (`test@example.com`, `test2@`–`test4@example.com` as `Test User 1`–`Test User 4`, and `testadmin@example.com` as `Test Admin`, all with password `password`) live in `auth_export/accounts.json`; edit that file by hand. Their profiles, with matching full names, are in the Firestore export.
4. Run `yarn seed` once
5. Run `yarn export-test-data --force`, then restore auth, which the export skips and `--force` deletes: `git checkout -- tests/integration/exportedTestData/auth_export tests/integration/exportedTestData/firebase-export-metadata.json`
