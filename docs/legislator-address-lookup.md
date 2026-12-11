# Finding legislators by address

Above the Representative and Senator pickers (Edit Profile, and the "Select Your Legislators" step of submitting testimony), a user can type their home address and have both pickers filled in. The pickers stay available for choosing by hand. The code is in [components/legislatorLookup/](../components/legislatorLookup/) and is behind the `legislatorAddressLookup` feature flag.

## How it works

Everything runs in the browser. The address goes to MassGIS, the state's mapping office, and never to MAPLE's servers; nothing about it is saved.

**Suggestions as you type.** Once three characters are typed, and a quarter second after the last keystroke, the box asks the same geocoder's [`suggest`](https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/MassGISStatewideGeocodeService/GeocodeServer) operation for up to six real addresses that complete the text, and lists them under the box. An older request still in flight is cancelled. The list follows the WAI-ARIA [combobox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) (list autocomplete with manual selection): the arrow keys move through it, Enter or a click picks, Escape closes it, and a screen reader hears how many suggestions there are. Picking a suggestion sends its text and `magicKey` to `findAddressCandidates`, which returns that exact address, and the lookup continues from step 3 at once. The geocoder writes addresses in capitals; `tidyAddress` in `format.ts` makes them readable. The box turns the browser's own address autofill off, since its list would open on top of the suggestions. Suggestions are statewide and not ranked by distance, so they narrow quickly once a town is typed; a suggestion without a house number ends in the "add your street number" message. If the suggestions fail, the typed text can still be looked up with Enter or the button.

The steps for typed text:

1. **Geocode.** The address is sent to MassGIS's statewide geocoder ([`findAddressCandidates`](https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/MassGISStatewideGeocodeService/GeocodeServer)), which is built on the [statewide address points](https://www.mass.gov/info-details/massgis-data-master-address-data-statewide-address-points-for-geocoding).
2. **Pick a match** (`decideCandidate` in `lookup.ts`). Only matches precise enough to fall in one district count (`PointAddress`, `Subaddress`, `StreetAddress`). Then:
   - Candidates in the town, Boston neighborhood or ZIP code the user typed are preferred. This matters because the geocoder treats a town that shares its county's name (Worcester, Plymouth, Barnstable, Franklin, …) as matching every town in that county at the same score, and gives Boston addresses their neighborhood (Roxbury, Dorchester, …) as the city.
   - A single exact match (score 100) is taken. Without one, a match scoring 99 or more that is 2 points clear of the next is taken (a ZIP code that disagrees with the street costs about half a point).
   - Otherwise the user picks from up to five matches, or is asked for a house number or a town.
3. **Find the districts.** The matched point is looked up in MassGIS's [2021 House](https://www.mass.gov/info-details/massgis-data-massachusetts-house-legislative-districts-2021) and [Senate](https://www.mass.gov/info-details/massgis-data-massachusetts-senate-legislative-districts-2021) district layers (layer 1 of each feature service; layer 0 is outlines).
4. **Find the members.** The district names are matched to MAPLE's member search index with `districtId` from `functions/src/districts/normalize.ts`. The district layers also carry legislators' names, but those are updated by hand and lag behind, so they are not used. A district with no member in the index is reported as possibly vacant and its picker is cleared.

After a lookup fills in the pickers, an **Undo** button puts back the legislators the user had before.

## In the guided sign-up

The guided sign-up (`/get-started`, [components/getStarted/](../components/getStarted/)) uses the same box on a step of its own, "Where Do You Live?", between choosing an issue and choosing a bill, while this flag is on. It is optional, and it needs no account:

- What the address finds (the two legislators and the city or town, which is the geocoder's `MUNICIPALITY`) is kept in the page's memory while the tour is open. It is not put in the page's address or anywhere else, and a reload forgets it.
- The bill step then lists the bills those legislators filed or signed on to among the bills heard on the chosen issue (or, with only a topic chosen, on that topic), with those they filed first; and the bills about the city or town alone. Every bill the tour lists says when one of the person's legislators filed it or signed on. The legislators' bills come from their member records (`SponsoredBills`, `CoSponsoredBills`). A town's bills are those the Legislature lists under the town (the bill search's `city` field) together with those whose title names it as a city or town ("the town of Acton"); see `listTownBills` in `components/getStarted/closeToHome.ts` for why both.
- Once the person has an account, the legislators fill the profile's empty seats. Seats the profile already has are left alone, and the legislators step offers to replace them.

## When it goes wrong

- If MassGIS doesn't answer, the user is pointed to the legislature's own [find your legislator tool](https://malegislature.gov/Search/FindMyLegislator), as before.
- The matched address is always shown, so a user can see when the geocoder chose the wrong place.

## Keeping it current

- `districtNames.fixture.json` holds the 200 district names as MassGIS and the legislature each publish them, and a test checks that they match one to one. If a district comes back with no member for a seat that isn't vacant, refresh the fixture from both sources and look for a naming difference.
- After the 2030 census the districts will be redrawn and MassGIS will publish new layers. Update `HOUSE_DISTRICTS_URL`, `SENATE_DISTRICTS_URL` and the field names in `massgis.ts`, and refresh the fixture.
