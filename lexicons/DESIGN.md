# Lexicons design: four procedures on paper

The `ple` lexicons describe how a legislature works. Before any of them is written, this document describes how a measure moves through four legislatures that differ in level, chambers and rules, and follows two real measures through each. Where a real measure does not fit the description, the document says so, and those misfits are the requirements for the lexicons.

The four are the Massachusetts General Court, the New Hampshire General Court, Toronto City Council and the French Parliament.

## How to read this

Each jurisdiction has the same six parts.

- **Bodies**: who can hold a measure.
- **Places**: where a measure can sit. Each place has the jurisdiction's own name, a plain-language explanation, the body that holds it, one kind from the shared vocabulary below, and the ways a measure leaves it.
- **Clocks**: deadlines, lapse and carry-over rules that move measures by date.
- **Public input**: where the public can give input, in what form, and who receives it.
- **Traces**: two real measures, event by event, in the words of the official record. Every event is mapped to a place. Where a table leaves rows out or folds several into one, it says so.
- **Misfits**: where the traced measures, or the record itself, do not fit the places as written.

A measure leaves a place for one of three causes:

- **decision**: a body or office holder decides (a vote, a report, a signature, a referral).
- **rule**: an earlier decision sends it on automatically (a money bill goes to the finance committee).
- **date**: a deadline passes and nobody decides anything.

Everything was read from primary sources on 2026-12-10. Each jurisdiction ends with what could not be verified. Nothing here is from memory unless it says so.

## Shared vocabulary of place kinds

| Kind             | A measure in a place of this kind is                                                  |
| ---------------- | ------------------------------------------------------------------------------------- |
| `drafting`       | being prepared, and not yet formally before the legislature                           |
| `filed`          | lodged with the legislature, and not yet with anyone who will examine it              |
| `gate`           | waiting on an admissibility check it must pass to go further                          |
| `committee`      | with a smaller body that examines it and reports                                      |
| `calendar`       | reported or scheduled, waiting for the full body to take it up                        |
| `floor`          | before the full body for debate and decision                                          |
| `transit`        | passing from one body to another                                                      |
| `reconciliation` | with a body drawn from two chambers that must agree one text                          |
| `finishing`      | decided, and being put into its final legal form                                      |
| `executive`      | with the office holder whose assent, or silence, completes it                         |
| `review`         | with a body outside the legislature that can stop or strike it                        |
| `parked`         | set aside by a decision, with a way back                                              |
| `enacted`        | ended with effect: a law, a by-law, or an adopted decision that needs nothing further |
| `dead`           | ended without effect: rejected, withdrawn, lapsed or vetoed for good                  |

A kind is not a place. "In committee" happens to one French bill up to eight times, in two chambers across four readings. A place in a trace is therefore a kind, the body holding it and, where the procedure counts them, the reading.

### What was taken from prior art

- **Open Civic Data / Open States** classifies actions, not places. An action is the jurisdiction's own text, a list of shared classifications and one organization ([`common.py`](https://github.com/openstates/openstates-core/blob/main/openstates/data/common.py), [`bill.py`](https://github.com/openstates/openstates-core/blob/main/openstates/data/models/bill.py)). Taken: own text beside a shared classification, and a body on every event. Left: `reading-1/2/3`, `executive-*`, `veto-override-*`, `enrolled` and `concurrence`, which assume a US state. It has no current place, and nothing for reconciliation, review outside the legislature, promulgation or lapse.
- **Akoma Ntoso** keeps two lists apart: `lifecycle` for events that change the text and `workflow` for steps in the procedure, each step with a date, an agent, a role and an outcome ([Part 1, sections 5.9.4 and 5.9.5](https://docs.oasis-open.org/legaldocml/akn-core/v1.0/os/part1-vocabulary/akn-core-v1.0-os-part1-vocabulary.html)). Taken: that split. Left: it prescribes no vocabulary of steps or outcomes, and its own example puts the step name in `outcome`.
- **ELI for Draft Legislation** separates a stage (local), an activity type (local), a process status of ongoing, successful or abandoned, and a decision outcome of adopted or rejected. The current stage is a shortcut derived from the latest activity, and activities nest ([ontology](https://data.europa.eu/eli/eli-draft-legislation-ontology)). Taken: decision outcome kept apart from where the measure is, and place as something derived. Left: it leaves every stage vocabulary to each member state, which is the gap this document works in.
- **The Assemblée nationale's open data** encodes each step as a path such as `AN1-COM-FOND-REUNION`: chamber and reading, then phase, then sub-body, then event. Undated containers are places, dated leaves are events, and the body is a separate reference ([dossiers législatifs](https://data.assemblee-nationale.fr/travaux-parlementaires/dossiers-legislatifs)). Taken: place as a path with a reading counter. Left: it has no place for dead, in transit or with the executive. The Assemblée publishes no table of these codes; the list was read off the 17th legislature's data.

## Massachusetts

Sources: [Joint Rules](https://malegislature.gov/Laws/Rules/Joint) (JR), [House Rules](https://malegislature.gov/Laws/Rules/House) (HR) and [Senate Rules](https://malegislature.gov/Laws/Rules/Senate) (SR) of the 194th General Court, the [Constitution](https://malegislature.gov/Laws/Constitution) and the General Court's [glossary](https://malegislature.gov/StateHouse/Glossary). Both traced bills are from the 193rd, which ran under older Joint Rules; "JR-old" is the text the site showed on [2024-02-23](http://web.archive.org/web/20240223132255/https://malegislature.gov/Laws/Rules/Joint).

### Bodies

The House and the Senate ("branches"), each with a Clerk. Joint standing committees with members of both branches (JR 1). The Joint Committee on Health Care Financing, a mandatory second stop for health-care matters (JR 1E). The Committees on Rules of the two branches acting concurrently. In each branch: Rules, Ways and Means, and a Committee on Bills in the Third Reading; in the House also Steering, Policy and Scheduling. A committee of conference of three members from each branch (JR 11). The Governor.

Since June 2025 a joint committee votes as two halves on most bills: for a bill filed by a member, only the committee members from the branch of filing vote, and the reporting deadline follows that branch (JR 1D, JR 10, HR 27).

### Places

| Place                             | In plain language                                                                                                                 | Held by                                         | Kind             | Leaves by                                                                                                                                                         |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docketed                          | A petition with its bill has been filed and has a docket number (HD, SD) but no bill number or committee.                         | Clerk of the branch of filing                   | `filed`          | decision: the Clerk refers it and the other branch concurs (HR 24, SR 20). date: filed after the deadline, it goes to the late-file gate (JR 12).                 |
| Late-file gate                    | Filed after the third Friday of January in year one. Admitted only on the Rules committees' report and two-thirds of each branch. | Branch Rules, then the Rules committees jointly | `gate`           | decision: "Joint Rule 12 suspended" and referred; or left to die.                                                                                                 |
| Local-approval gate               | A bill for one city or town that lacks that town's approval.                                                                      | Branch Rules                                    | `gate`           | decision: approval arrives and it is referred; otherwise an adverse report (JR 7B).                                                                               |
| In joint committee                | Referred to a subject committee, which must hold a public hearing and report.                                                     | Joint standing committee                        | `committee`      | decision: a report (ought to pass, with amendment, new draft, ought not to pass, study order, discharge to another committee). date: the reporting deadline (C2). |
| In Health Care Financing          | Second joint committee for health-care matters reported favourably.                                                               | Joint Committee on Health Care Financing        | `committee`      | rule in, decision out (JR 1E).                                                                                                                                    |
| In a branch committee             | House Steering, Policy and Scheduling; Senate Rules; either Ways and Means.                                                       | That committee                                  | `committee`      | rule in after first reading (HR 33, HR 41, SR 26, SR 27). decision out: reported to the Orders of the Day, sometimes as a new draft with a new number.            |
| Orders of the Day, second reading | On the branch's calendar: debate and amendment, then the question on ordering to a third reading.                                 | The branch                                      | `floor`          | decision.                                                                                                                                                         |
| Bills in the Third Reading        | Ordered to a third reading and sent to the committee that checks the text.                                                        | That branch's committee                         | `committee`      | decision: the committee reports, or the branch discharges it (HR 22, SR 33).                                                                                      |
| Third reading                     | Final amendments, then the question on passing to be engrossed.                                                                   | The branch                                      | `floor`          | decision.                                                                                                                                                         |
| Engrossed, in transit             | Passed by one branch, on its way to the other.                                                                                    | Clerks                                          | `transit`        | The Clerks transmit it (JR 16).                                                                                                                                   |
| Amendment pending concurrence     | The second branch amended it; the first must concur or not.                                                                       | First branch                                    | `floor`          | decision: concur, or non-concur and ask for a conference (HR 35, SR 36, JR 11).                                                                                   |
| In conference                     | The branches disagree; six conferees hold it until they report.                                                                   | Committee of conference                         | `reconciliation` | decision: a report, which may be a new bill with a new number.                                                                                                    |
| Conference report, waiting        | Filed and public, but not yet open to a vote.                                                                                     | Clerk and both third-reading committees         | `calendar`       | date: 24 hours, or the second calendar day if filed after 8 p.m. (JR 11B).                                                                                        |
| Conference report before a branch | Accept or reject, no amendment.                                                                                                   | Each branch in turn                             | `floor`          | decision.                                                                                                                                                         |
| Engrossing                        | Passed by both; the final copy is prepared.                                                                                       | Clerks and the Engrossing Division              | `finishing`      | Done when the copy is ready (JR 17, JR 22A).                                                                                                                      |
| Enactment                         | The question on enactment, House first, then Senate.                                                                              | Each branch in turn                             | `floor`          | decision; the Senate Clerk lays it before the Governor (JR 20).                                                                                                   |
| Before the Governor               | Ten days to sign, veto, or return with an amendment.                                                                              | Governor                                        | `executive`      | decision. date: ten days pass and it is law, unless adjournment prevents its return, when it is dead (Amendments Art. XC).                                        |
| Returned by the Governor          | Vetoed, or returned with a recommended amendment.                                                                                 | Branch of origin, then the other                | `floor`          | decision: two-thirds of each branch overrides; or amend and re-enact, then back to the Governor once.                                                             |
| In a study order                  | The bill "accompanies" an order authorizing the committee to study it. The order is a separate document with a number.            | Rules committees jointly, for the order         | `parked`         | In rule, a bill can be taken out of study (SR 12B 1/2). In the trace, dissolution.                                                                                |
| On file                           | Placed on file; a member can ask for it back.                                                                                     | Clerk                                           | `parked`         | decision.                                                                                                                                                         |
| Law                               | Signed, or ten days ran, or the veto was overridden. Numbered as a chapter of the Acts of the year.                               |                                                 | `enacted`        |                                                                                                                                                                   |
| Finally rejected                  | An adverse report accepted by the branch (JR 4).                                                                                  |                                                 | `dead`           |                                                                                                                                                                   |
| Dead at dissolution               | Still pending when the General Court ended. The record says "No further action taken".                                            |                                                 | `dead`           |                                                                                                                                                                   |

The second branch repeats the branch committees, the readings and third reading.

Other ways in: the Governor's messages are exempt from the filing deadline, and a committee holding one "may report by bill or otherwise such legislation as may be germane" (JR 3A), which is how a new bill can appear from a committee with no petition behind it. Home rule petitions start from a city or town (Amendments Art. LXXXIX). Committees can report bills of their own after a hearing (JR 3A, SR 12B).

### Diagram

```mermaid
flowchart LR
  filed["Docketed"] --> gate{"Late-file or local-approval gate"}
  filed --> jc["In joint committee"]
  gate --> jc
  jc --> hcf["Health Care Financing"]
  jc --> bc["Branch committee"]
  hcf --> bc
  jc --> study["In a study order"]
  jc --> rejected["Finally rejected"]
  bc --> second["Second reading"]
  second --> btr["Bills in the Third Reading"]
  btr --> third["Third reading"]
  third --> transit["Engrossed, in transit"]
  transit --> bc
  third --> concur["Amendment pending concurrence"]
  concur --> conf["In conference"]
  conf --> report["Conference report"]
  third --> engross["Engrossing"]
  concur --> engross
  report --> engross
  engross --> enact["Enactment"]
  enact --> gov["Before the Governor"]
  gov --> law["Law"]
  gov --> returned["Returned by the Governor"]
  returned --> law
  returned --> gov
  study --> dissolved["Dead at dissolution"]
```

### Clocks

- **C1, filing deadline.** 5 p.m. on the third Friday in January of the first annual session (JR 12).
- **C2, committee reporting deadline.** Set since 2025 "by rule of the branch where the matter was filed" (JR 10). House-filed: 60 days after the hearing, 30 more on the House chair's notice, never past the third Wednesday of March in year two (HR 27). Senate-filed: the Senate has no rule, so the default applies, the first Wednesday of December in year one (JR 10). At the deadline, unreported bills are reported "with a recommendation to study". In the 193rd the date was the first Wednesday of February in year two, and unreported bills got an adverse report (JR-old 10).
- **C3, extensions.** Now by the branch of filing alone (JR 30). In the 193rd, by both branches concurring.
- **C4, hearing notice.** 10 days (JR 1D); 72 hours in the 193rd.
- **C5, formal sessions end** the third Wednesday of November in year one and July 31 in year two, with four exceptions added in 2025 (JR 12A). After that, sessions are informal: no roll calls and no debate (HR 44, SR 5A).
- **C6, carry-over.** Everything pending at the end of year one continues "in the same legislative status" (JR 12B).
- **C7, dissolution.** The day before the first Wednesday of January after year two (Amendments Art. X). Everything unfinished dies.
- **C8, the Governor's ten days** (Amendments Art. XC).

### Public input

| Where                   | Form                                                                                                                     | Received by         | Rule         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------- | ------------ |
| Joint committee hearing | Oral testimony, in person or remote. Every referred matter must get a hearing.                                           | The joint committee | JR 1B, JR 1C |
| Joint committee hearing | Written testimony, to the e-mail and postal address on the hearing agenda. Since 2025 the committee must make it public. | The joint committee | JR 1D        |
| Filing                  | A citizen's petition filed by a legislator "By Request"; a home rule petition from a city or town.                       | Clerk, via a member | glossary     |
| Everywhere else         | None found. Executive sessions and conference committees are open to watch, not to speak at.                             |                     | JR 1A, JR 1D |

No rule fixes speaking time, sign-up or a testimony form. Each joint committee adopts its own rules (JR 1), which were not read.

### What MAPLE infers today

`functions/src/analysis/predictBillStatus.ts` maps history text onto six stages: bill introduced, first committee, second committee, first chamber, second chamber, signed by governor. Against the places above it has no conference, enactment, Governor, veto, study order or any dead end; it puts every branch committee and Health Care Financing in "second committee"; and it treats any history line containing "reported" as the first chamber's floor.

### Trace A: the 2024 firearms law, Chapter 135 of the Acts of 2024

Sources: the history of each document at `https://malegislature.gov/Bills/193/<number>`, for [HD4420](https://malegislature.gov/Bills/193/HD4420), [HD4607](https://malegislature.gov/Bills/193/HD4607), [H4090](https://malegislature.gov/Bills/193/H4090), [H4135](https://malegislature.gov/Bills/193/H4135), [H4139](https://malegislature.gov/Bills/193/H4139), [S2572](https://malegislature.gov/Bills/193/S2572), [S2584](https://malegislature.gov/Bills/193/S2584) and [H4885](https://malegislature.gov/Bills/193/H4885); and the [session law](https://malegislature.gov/Laws/SessionLaws/Acts/2024/Chapter135). Points of order, rule suspensions and individual amendment votes are left out or counted.

The text was carried by four numbers in turn, out of a fifth that had nothing to do with it:

```
HD4420, HD4607   petitions "An Act modernizing firearm laws"; neither got a bill number
H4090            the Governor's FY23 supplemental appropriations bill
  H4135          "Reported, in part" from H4090 by House Ways and Means
    H4139        H4135 as amended on the House floor
      S2572      the Senate's replacement text, typed "Amendment"; reprinted as S2584
      H4885      the conference report, a new bill
```

| Date       | Doc    | Branch    | History text                                                                                                                                                             | Place afterwards                                             |
| ---------- | ------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| 2023-06-26 | HD4420 | House     | "Referred to the committee on House Rules, reported, referred to the committee on Joint Rules, reported, rules suspended and referred to the committee on The Judiciary" | Late-file gate passed; referral awaiting the Senate          |
| 2023-07-10 | HD4420 | Senate    | "Senate NON-concurred in the reference to the committee on The Judiciary and referred to the committee on Public Safety and Homeland Security"                           | No place (misfit 3)                                          |
| 2023-10-16 | HD4607 | House     | "Referred to the committee on House Rules"                                                                                                                               | Late-file gate                                               |
| 2024-12-31 | both   | House     | "No further action taken"                                                                                                                                                | Dead at dissolution                                          |
| 2023-09-14 | H4090  | House     | "Read; and referred to the committee on House Ways and Means"                                                                                                            | In a branch committee (House Ways and Means)                 |
| 2023-10-18 | H4090  | House     | "Reported, in part, by H4135"                                                                                                                                            | H4090 stays in Ways and Means; H4135 begins (misfit 1)       |
| 2023-10-18 | H4135  | House     | "Bill reported favorably by committee and referred to the committee on House Steering, Policy and Scheduling"                                                            | In a branch committee (Steering, Policy and Scheduling)      |
| 2023-10-18 | H4135  | House     | "Committee reported that the matter be placed in the Orders of the Day for the next sitting"                                                                             | Orders of the Day, second reading                            |
| 2023-10-18 | H4135  | House     | "Read second, ordered to a third reading, rules suspended and read third"                                                                                                | Third reading; Bills in the Third Reading skipped (misfit 4) |
| 2023-10-18 | H4135  | House     | 31 amendment lines, then "Published as amended, see H4139"                                                                                                               | H4135 ends; H4139 is at third reading                        |
| 2023-10-18 | H4139  | House     | "Passed to be engrossed - 120 YEAS to 38 NAYS"                                                                                                                           | Engrossed, in transit                                        |
| 2024-01-25 | S2572  | Senate    | "Recommended new text (Creem) for H4139"                                                                                                                                 | H4139 is in the Senate; S2572 is a text, not a measure       |
| 2024-02-01 | H4139  | Senate    | "Read"; a motion to refer to a joint committee "negatived"; "Read second"                                                                                                | Orders of the Day, second reading (Senate)                   |
| 2024-02-01 | H4139  | Senate    | "Amended by striking out all after the enacting clause and inserting in place thereof the text of S2572"                                                                 | Same place; same number; every word and the title replaced   |
| 2024-02-01 | H4139  | Senate    | "Ordered to a third reading"; "Read third"; "Passed to be engrossed -see Roll Call #114 (Yeas 37 to Nays 3)"                                                             | Amendment pending concurrence (House)                        |
| 2024-02-26 | H4139  | House     | "House NON-concurred in the Senate amendment"; "Committee of conference appointed - (Day-Gonzalez-McKenna)"                                                              | Amendment pending concurrence; Senate conferees awaited      |
| 2024-02-29 | H4139  | Senate    | "Committee of conference appointed (Creem-Lovely-Tarr), in concurrence"                                                                                                  | In conference, for four and a half months                    |
| 2024-07-17 | H4139  | House     | "Reported by H4885"; next day "Accompanied H4885"                                                                                                                        | H4139 ends; H4885 begins                                     |
| 2024-07-17 | H4885  | House     | "Reported from the committee of conference"                                                                                                                              | Conference report, waiting                                   |
| 2024-07-18 | H4885  | House     | "Referred to the committee on House Steering, Policy and Scheduling"; reported "the question being on acceptance"                                                        | Conference report before a branch (House)                    |
| 2024-07-18 | H4885  | House     | "Committee of conference report accepted - 124 YEAS to 33 NAYS"                                                                                                          | Conference report before a branch (Senate)                   |
| 2024-07-18 | H4885  | Senate    | "Committee of conference report accepted, in concurrence -see Roll Call #208 (Yeas 35 to Nays 5)"                                                                        | Engrossing                                                   |
| 2024-07-18 | H4885  | House     | "Enacted"                                                                                                                                                                | Enactment (Senate)                                           |
| 2024-07-18 | H4885  | Senate    | "Enacted and laid before the Governor"                                                                                                                                   | Before the Governor                                          |
| 2024-07-25 | H4885  | Executive | "Signed by the Governor, Chapter 135 of the Acts of 2024"                                                                                                                | Law                                                          |

### Trace B: S.1000 of the 193rd, ended in study order S.2851

Sources: [S1000](https://malegislature.gov/Bills/193/S1000) and [S2851](https://malegislature.gov/Bills/193/S2851). S.1000 is "An Act clarifying the child advocate's authority to access juvenile records".

| Date       | Doc   | Branch | History text                                                                                                            | Place afterwards                                        |
| ---------- | ----- | ------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 2023-02-16 | S1000 | Senate | "Referred to the committee on The Judiciary"; House: "House concurred"                                                  | In joint committee                                      |
| 2023-12-12 | S1000 | Joint  | "Hearing scheduled for 12/19/2023 from 01:00 PM-05:00 PM in A-2"                                                        | In joint committee; no entry says the hearing was held  |
| 2024-03-28 | S1000 | Senate | "Reporting date extended to Tuesday April 30, 2024, pending concurrence"; House concurred 2024-04-16                    | In joint committee (misfit 6)                           |
| 2024-05-20 | S1000 | Senate | "Reporting date extended to Sunday June 30, 2024, pending concurrence"; House concurred 2024-05-22                      | In joint committee                                      |
| 2024-07-01 | S1000 | Senate | "Accompanied a study order, see S2851"                                                                                  | In a study order; S1000's history ends here             |
| 2024-07-01 | S2851 | Senate | "Reported from the committee on The Judiciary"; "Accompanied by S936, S980, S1000, S1069 and S1108"                     | The order is a new measure of type "Order"              |
| 2024-07-01 | S2851 | Senate | "Order reported favorably by committee and referred to the committee on Rules of the two branches, acting concurrently" | In a study order (held by the Rules committees jointly) |
| 2024-07-18 | S2851 | Senate | "Discharged to the committee on Senate Rules"                                                                           | In a branch committee (Senate Rules)                    |
| 2024-12-31 | S2851 | Senate | "No further action taken"                                                                                               | Dead at dissolution                                     |

### Misfits

1. **A number is not a measure and not a text.** The firearms text ran H4135, H4139, H4885. H4139 kept its number while the Senate replaced all of its text and its title. The links between numbers are phrases in the history: "reported, in part, by", "published as amended, see", "accompanied", "reported by".
2. **Measures split and merge.** H4090 produced H4135 and later H4167 and stayed where it was. Study order S2851 absorbed five bills.
3. **A referral can deadlock.** HD4420 sat for eighteen months between two committees the branches disagreed on. No rule names that place.
4. **Suspending the rules skips places.** Three readings, the third-reading committee and both branches' enactment were each done in minutes on one day.
5. **One history line can cross four places**, as in HD4420's first entry.
6. **Dates leave no events.** The hearing, the carry-over into year two and the reporting deadline have no history entries. Both of S.1000's extensions were adopted after the dates they extended.
7. **A bill's death is recorded somewhere else.** S.1000's history ends with "Accompanied a study order". Only the order records the end, and the order was "reported favorably".
8. **Amendment texts have bill numbers.** S2572 and S2584 have numbers, pages and histories, and are typed "Amendment". They never hold a place.
9. **The text skipped the public.** The firearms law never went to a joint committee, so no hearing appears in any of its histories.

### Not verified

- Which Joint Rules formally governed the 193rd. JR-old is what the site displayed in February 2024; its adoption header was not captured.
- The 193rd's House and Senate Rules were not read. Branch rule citations are to the 194th.
- That separate branch votes in joint committees are new in 2025 rests on the amendment dates printed in JR 1D, not on a comparison of the two texts.
- Histories were read from the site's public API; only H4885 was compared with its web page.
- Override, amendment return, pocket veto and adverse report are described from rule text only. No bill was traced through them.
- Whether any hearing was held on the firearms text outside the bill histories.
- Why S.1000's extensions post-date the deadlines they extend.

## New Hampshire

Sources: [House Rules 2025-2026](https://gc.nh.gov/house/aboutthehouse/houseRules.pdf) (HR), [Senate Rules 2027-2028](https://gc.nh.gov/senate/about_senate/senate_rules.pdf) (SR), the Constitution Part II art. 44, the House and Senate calendars and journals, and the General Court's [bill status system](https://gc.nh.gov/bill_status/legacy/bs2016/). Both traced bills are from 2023-2024. The rules in force then were not read, so rule numbers below are today's; the 2023 and 2024 deadline dates are from that period's own calendars.

### Bodies

The House, whose Speaker refers bills (HR 4), and the Senate, whose President does (SR 3-10). Standing committees in each: a policy committee holds the hearing; Finance, Ways and Means and a few others act as a "second committee" (HR 47, SR 4-5). A committee of conference, two delegations that "meet jointly but vote separately" and must each be unanimous (HR 50, SR 5-4). The Office of Legislative Services, which drafts every bill. The Governor.

### Places

| Place                                        | In plain language                                                                                                           | Held by                         | Kind             | Leaves by                                                                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| LSR filed                                    | A member's drafting request ("legislative service request"), accepted only inside a filing window.                          | Office of Legislative Services  | `drafting`       | decision: the sponsor signs off the draft. date: unsigned by the deadline, it may be withdrawn (HR 36, HR 39).                                        |
| In committee                                 | Introduced and referred. Every bill gets a public hearing and a report.                                                     | Policy committee                | `committee`      | decision: a report (Ought to Pass, Ought to Pass with Amendment, Inexpedient to Legislate, Refer for Interim Study). date: no report in time, see C2. |
| "Retained in Committee" (House, year one)    | The committee keeps the bill for the second-year session. No floor vote.                                                    | House policy committee          | `parked`         | decision: the committee reports it by the retained-bill deadline (HR 45).                                                                             |
| "Rereferred to Committee" (Senate, year one) | The same idea, but the Senate adopts it on the floor.                                                                       | Senate policy committee         | `parked`         | decision: reported for action by the fourth legislative day of year two (SR 4-2).                                                                     |
| On the calendar                              | Reported, with majority and any minority report printed. Consent calendar, regular calendar, or "Without Recommendation".   | The chamber                     | `calendar`       | decision of the chamber on the report.                                                                                                                |
| On the floor                                 | Second reading: amendments, then the motion on the report. If that motion fails, another may be made.                       | The chamber                     | `floor`          | decision: Ought to Pass adopted, Inexpedient to Legislate, interim study, table, indefinitely postpone, special order.                                |
| "Laid on Table"                              | Set aside with its pending question until a vote takes it off.                                                              | The chamber                     | `parked`         | decision. date: dies at the end of the annual session (House); made Inexpedient to Legislate by SR 3-23 (Senate).                                     |
| In second committee                          | After the chamber adopts Ought to Pass, money and some other bills go to a second committee, which need not hold a hearing. | Second committee                | `committee`      | rule in (HR 47, SR 4-5). decision out: a second report, calendar and floor vote.                                                                      |
| Under notice of reconsideration              | A member on the winning side has given notice; the Clerk holds the bill.                                                    | Clerk                           | `parked`         | decision, or date: the notice expires (HR 25, SR 2-14).                                                                                               |
| Passed, sent to the other chamber            | Ordered to third reading and read a third time, in the House by one blanket resolution at the end of the day.               | In transit                      | `transit`        | Message to the other chamber, by crossover day.                                                                                                       |
| Awaiting concurrence                         | The second chamber amended it; the first must concur, non-concur (which kills it in the Senate), or ask for a conference.   | Originating chamber             | `floor`          | decision (SR 3-22).                                                                                                                                   |
| Conference requested                         | Waiting for the other chamber to accede and name conferees.                                                                 | Other chamber                   | `floor`          | decision.                                                                                                                                             |
| Committee of conference                      | Conferees meet in public. Only the prime sponsor has a right to be heard.                                                   | Committee of conference         | `reconciliation` | decision: a report signed by all. date: the sign-off deadline passes, and the bill is dead.                                                           |
| Conference report filed                      | Each chamber may act only on a later day.                                                                                   | Both chambers                   | `calendar`       | decision of each chamber.                                                                                                                             |
| Enrolling                                    | Final copy checked; an enrolled bill amendment may be adopted.                                                              | Enrolled bills committees       | `finishing`      | decision: each chamber adopts the enrolled bills report.                                                                                              |
| Before the Governor                          | Five days, Sundays excepted, to sign or return.                                                                             | Governor                        | `executive`      | decision. date: five days pass and it is law, unless adjournment prevents its return (art. 44).                                                       |
| Vetoed, awaiting veto day                    | Returned with objections; waits for a session held for vetoes.                                                              | House of origin, then the other | `floor`          | decision: two-thirds of each house overrides.                                                                                                         |
| Law                                          | Signed, law without signature, or veto overridden. Numbered as a chapter.                                                   |                                 | `enacted`        |                                                                                                                                                       |
| "Inexpedient to Legislate"                   | The chamber kills the bill. A substantially similar bill is barred in year two (HR 36, SR 3-21).                            |                                 | `dead`           |                                                                                                                                                       |
| "Interim Study" (year two)                   | The chamber sends the bill to its committee for study. The bill cannot pass; the committee files a report in the autumn.    | Policy committee                | `dead`           |                                                                                                                                                       |
| Other dead ends                              | Indefinitely postponed; "Died on Table"; "Died, Session ended"; withdrawn; veto sustained; pocket veto.                     |                                 | `dead`           |                                                                                                                                                       |

The second chamber repeats committee, calendar, floor and second committee.

### Diagram

```mermaid
flowchart LR
  lsr["LSR filed"] --> com["In committee"]
  com --> retained["Retained or rereferred"]
  retained --> cal["On the calendar"]
  com --> cal
  cal --> floor["On the floor"]
  floor --> table["Laid on table"]
  table --> floor
  floor --> com2["In second committee"]
  com2 --> cal
  floor --> sent["Passed, sent to the other chamber"]
  sent --> com
  floor --> concur["Awaiting concurrence"]
  concur --> coc["Committee of conference"]
  coc --> crep["Conference report filed"]
  floor --> enroll["Enrolling"]
  concur --> enroll
  crep --> enroll
  enroll --> gov["Before the Governor"]
  gov --> law["Law"]
  gov --> veto["Vetoed, awaiting veto day"]
  veto --> law
  floor --> dead["Inexpedient to Legislate and other dead ends"]
  table --> dead
  coc --> dead
  veto --> dead
```

### Clocks

- **C1, filing windows** for drafting requests, set each year (HR 36, SR 3-3). For 2024: 11 to 15 September 2023 in the House.
- **C2, report and act pairs.** Each chamber sets a "last day to report" for committees and a "last day to act" for the chamber a week later (HR 66, SR 7-1). A House bill not reported in time is put on the calendar without recommendation (HR 51).
- **C3, crossover.** The last day for a chamber to act on its own bills: 6 April 2023 and 11 April 2024 in the House.
- **C4, conference deadlines.** Last day to form committees, to sign reports (4 p.m.) and to act on them: 30 May, 6 June and 13 June 2024.
- **C5, carry-over.** Only retained and rereferred bills cross from year one to year two. House retained bills had to be reported by 17 November 2023.
- **C6, end of the annual session.** Tabled bills die in the House in both years. Nothing appears to carry across the biennium; that is read from dockets ending "Died, Session ended", not from a rule.
- **C7, the Governor's five days**, Sundays excepted (art. 44).
- **C8, hearing notice.** Three days in the House, four in the Senate (HR 44, SR 4-1).

Deadline dates are from House Calendars [No. 6 of 2023](https://gc.nh.gov/house/calendars_journals/viewer.aspx?fileName=calendars%5c2023%5cNo+06+January+06+2023.pdf), [No. 31 of 2023](https://gc.nh.gov/house/calendars_journals/viewer.aspx?fileName=calendars%5c2023%5cNo+31+June+30+2023.pdf) and [No. 49 of 2023](https://gc.nh.gov/house/calendars_journals/viewer.aspx?fileName=calendars%5c2023%5cNo+49+December+15+2023.pdf).

### Public input

| Where                               | Form                                                                                                                                            | Received by          | Published                                                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------- |
| Committee hearing                   | Oral testimony in person. In the Senate, a sign-in sheet records name, support or oppose, and whether you wish to speak.                        | The committee        | Hearings are streamed; House minutes record who appeared (HR 108).                                         |
| House online form                   | Sign-in with a position, and an optional PDF of testimony, until the end of the hearing day.                                                    | The House committee  | Yes, in the House's [viewer](https://gc.nh.gov/house/committees/remotetestimony/submitted_testimony.aspx). |
| Senate remote sign-in               | Position only (support, oppose, neutral), with a category such as "A Member of the Public".                                                     | The Senate committee | Not found.                                                                                                 |
| Written testimony                   | Senate: ten copies at the hearing, or e-mail to the committee. House: only paper handed or mailed to the chair or clerk is a "filing" (HR 109). | The committee        | House paper filings are kept by the Clerk. Senate: not found.                                              |
| Second committee, conference, floor | None.                                                                                                                                           |                      |                                                                                                            |

### Trace A: HB 318 of 2023-2024, retained in year one, Chapter 317 of 2024

Source: the bill's [docket](https://gc.nh.gov/bill_status/legacy/bs2016/bill_docket.aspx?lsr=431&sy=2024&txtsessionyear=2024&txtbillnumber=HB318), all 61 rows. The date is the docket's own column, which is the day the row was entered; the action's date, where it differs, is inside the text.

| Entered                  | Body   | Docket text                                                                                                                              | Place afterwards                                        |
| ------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 01/09/2023               | House  | "Introduced (in recess of) 01/05/2023 and referred to Criminal Justice and Public Safety"                                                | In committee                                            |
| 01/18/2023               | House  | "Public Hearing: 01/26/2023 09:00 am SH Reps Hall"                                                                                       | In committee (a notice of a hearing to come)            |
| 01/24/2023               | House  | "Executive Session: 02/03/2023 09:00 am LOB 202-204"                                                                                     | In committee                                            |
| 02/15/2023               | House  | "Retained in Committee"                                                                                                                  | Retained in Committee                                   |
| 08/22/2023 to 11/03/2023 | House  | 19 rows noticing subcommittee work sessions and executive sessions, four of them "==CANCELLED=="                                         | Retained in Committee                                   |
| 11/17/2023               | House  | "Committee Report: Ought to Pass with Amendment # 2023-2460h (NT) 11/15/2023 (Vote 20-0; CC)"                                            | On the calendar (consent)                               |
| 01/03/2024               | House  | "Amendment # 2023-2460h: AA VV"; "Ought to Pass with Amendment 2023-2460h: MA VV"                                                        | On the floor; adopted, but not passed (misfit 3)        |
| 01/03/2024               | House  | "Referred to Finance"                                                                                                                    | In second committee                                     |
| 01/09/2024 to 03/27/2024 | House  | Six rows noticing division work sessions and an executive session                                                                        | In second committee                                     |
| 04/03/2024               | House  | "Committee Report: Ought to Pass with Amendment # 2024-1404h (NT) 04/03/2024 (Vote 24-1; RC)"                                            | On the calendar (regular)                               |
| 04/11/2024               | House  | "Amendment # 2024-1404h (NT): AA VV"; "Ought to Pass with Amendment 2024-1404h: MA VV"                                                   | Passed, sent to the other chamber, on crossover day     |
| 04/16/2024               | Senate | "Introduced 04/11/2024 and Referred to Judiciary"                                                                                        | In committee (Senate)                                   |
| 04/18/2024               | Senate | "Hearing: 04/24/2024, Room 100, SH, 01:00 pm"                                                                                            | In committee                                            |
| 05/09/2024               | Senate | "Committee Report: Ought to Pass with Amendment # 2024-1872s, 05/16/2024, Vote 5-0"                                                      | On the calendar                                         |
| 05/16/2024               | Senate | "Sen. Chandley Floor Amendment # 2024-1998s, RC 10Y-13N, AF"                                                                             | On the floor                                            |
| 05/16/2024               | Senate | "Ought to Pass with Amendment 2024-1872s, RC 22Y-1N, MA; Refer to Finance Rule 4-5"                                                      | In second committee, by rule                            |
| 05/21/2024               | Senate | "Committee Report: Ought to Pass with Amendment # 2024-2096s, 05/22/2024, Vote 6-1"                                                      | On the calendar; "Special Order" twice                  |
| 05/23/2024               | Senate | "Ought to Pass with Amendments 2024-2096s and 2024-2178s, MA, VV; OT3rdg"                                                                | Awaiting concurrence (House)                            |
| 05/29/2024               | House  | "House Non-Concurs with Senate Amendment 2024-2096s and 2024-2178s and Requests CofC (Reps. Roy, Harriott-Gathright, A. Murray, Rhodes)" | Conference requested                                    |
| 05/30/2024               | Senate | "Sen. Carson Accedes to House Request for Committee of Conference, MA, VV"; "President Appoints: Senators Carson, Bradley, Soucy"        | Committee of conference                                 |
| 06/06/2024               | House  | "Conferee Change: Rep. S. Smith Replaces Rep. Harriott-Gathright"                                                                        | Committee of conference                                 |
| 06/07/2024               | Senate | "Conference Committee Report Filed, # 2024-2303c; 06/13/2024"                                                                            | Conference report filed                                 |
| 06/12/2024               | Senate | "Conference Committee Report # 2024-2303c; RC 24Y-0N, Adopted; 06/13/2024"                                                               | Conference report filed (House still to act)            |
| 06/13/2024               | House  | "Conference Committee Report 2024-2303c: Adopted, VV"                                                                                    | Enrolling                                               |
| 07/18/2024               | Senate | "Enrolled Adopted, VV, (In recess 06/13/2024)"; House, entered 07/23/2024: "Enrolled (in recess of) 06/13/2024"                          | Before the Governor, on a date the docket does not give |
| 08/07/2024               | House  | "Signed by Governor Sununu 08/01/2024; Chapter 317; I. Sec 2 eff 11/1/24 II Rem eff 8/2/24"                                              | Law                                                     |

The bill met every clock on its last day or the day before: reported two days before the retained-bill deadline, passed the House on crossover day, conference formed on the last day to form one, report adopted on the last day to act.

### Trace B: HB 59 of 2023, killed on the House floor

Sources: the bill's [docket](https://gc.nh.gov/bill_status/legacy/bs2016/bill_docket.aspx?lsr=13&sy=2023&txtsessionyear=2023&txtbillnumber=HB59), six rows; [House Calendar No. 14 of 2023](https://gc.nh.gov/house/calendars_journals/viewer.aspx?fileName=calendars%5c2023%5cNo+14+March+03+2023.pdf) for the reports; [House Journal No. 8 of 2023](https://gc.nh.gov/house/calendars_journals/viewer.aspx?fileName=journals%5c2023%5cHJ+08+March+9%2c+2023.pdf) for the vote. HB 59 is "requiring a background check prior to any commercial firearm sale".

| Entered    | Body  | Docket text                                                                              | Place afterwards                          |
| ---------- | ----- | ---------------------------------------------------------------------------------------- | ----------------------------------------- |
| 12/23/2022 | House | "Introduced 01/04/2023 and referred to Criminal Justice and Public Safety"               | In committee                              |
| 01/25/2023 | House | "Public Hearing: 02/08/2023 09:45 am SH Reps Hall"                                       | In committee                              |
| 02/07/2023 | House | "Executive Session: 02/16/2023 09:00 am LOB 202-204"                                     | In committee                              |
| 02/27/2023 | House | "Majority Committee Report: Inexpedient to Legislate HB59-FN 02/16/2023 (Vote 10-9; RC)" | On the calendar (regular)                 |
| 02/27/2023 | House | "Minority Committee Report: Ought to Pass with Amendment # 2023-0387h"                   | On the calendar, two reports for one bill |
| 03/09/2023 | House | "Inexpedient to Legislate: MA RC 197-175 03/09/2023"                                     | Inexpedient to Legislate                  |

A third bill, [HB 57 of 2023](https://gc.nh.gov/bill_status/legacy/bs2016/bill_docket.aspx?lsr=7&sy=2023&txtsessionyear=2023&txtbillnumber=HB57), shows what HB 59 does not. It was reported "Without Recommendation"; then on one day "Ought to Pass: MF RC 178-183", "Lay HB57 on Table (Rep. Adjutant): MF DV 180-183" and "Inexpedient to Legislate: MA VV".

### Misfits

1. **The docket date is not the event date.** HB 59's first row is dated 12/23/2022 and says "Introduced 01/04/2023". Hearing rows are notices of a future event, and "==CANCELLED==" rows revoke them. Acts done "in recess" are entered weeks after the day they are attributed to.
2. **A retained bill changes year.** HB 318's whole 2023 history is filed under session year 2024; the same bill number queried under 2023 is not found.
3. **Adopting Ought to Pass is not passing.** With a second committee the House adopted the same motion twice, and the docket text is identical both times. The Senate marks the difference: "Refer to Finance Rule 4-5" against "OT3rdg".
4. **A failed motion is not a disposition.** After HB 57's Ought to Pass failed, the bill was on the floor with nothing decided. A bill left there ends as "Died, Session ended".
5. **Dates kill without a decision**: tabled bills at session end, a conference report not signed in time, a pocket veto. The Senate records one of these as an Inexpedient to Legislate row with no vote.
6. **The same parking is two different decisions.** "Retained" is a House committee's decision alone. "Rereferred" is a floor vote of the Senate.
7. **Interim study ends the bill but not the work.** The committee still meets and files a report months later.
8. **Presentation to the Governor is not in the docket**, so the five-day clock cannot be computed from it.
9. **Third reading is invisible in House dockets.** It happens by a blanket resolution recorded only in the journal.
10. **The title changes.** HB 318 ended as "(Fourth New Title)". The docket shows only the last one; "(NT)" marks the amendments that changed it.
11. **One abbreviation, two meanings.** "RC" is Regular Calendar in a report row and Roll Call in a floor row.

### Not verified

- The 2023-2024 House and Senate rules were not read. Rule numbers are from the House's 2025-2026 rules and the Senate's 2027-2028 rules.
- HB 318's first report was on the consent calendar, though today's HR 52 bars bills with a fiscal impact from it. Not resolved.
- Enrolling, presentation to the Governor and how chapter numbers are assigned: no rule text found.
- How veto day is set.
- Whether Senate sign-ins or e-mailed testimony are published.
- How the House handles in-person sign-in: no House page describing it was found.
- Only art. 44 and 45 of Part II of the Constitution were read, from an [archived copy](http://web.archive.org/web/20250529205255/https://www.nh.gov/glance/governor.htm) of the state's page.

## Toronto

Sources: [Toronto Municipal Code Chapter 27, Council Procedures](https://www.toronto.ca/legdocs/municode/1184_027.pdf) (Ch27), consolidated 25 June 2026; the [City of Toronto Act, 2006](https://www.ontario.ca/laws/statute/06c11) (COTA); [O. Reg. 529/22](https://www.ontario.ca/laws/regulation/220529) and [O. Reg. 582/22](https://www.ontario.ca/laws/regulation/220582); the [Planning Act](https://www.ontario.ca/laws/statute/90p13) (PA); [Mayoral Decision 2-2027](https://www.toronto.ca/legdocs/mayoraldecisions/2027/mayor0002.pdf); the City Clerk's [participation page](https://www.toronto.ca/city-government/council/council-committee-meetings/participate/); and the Council's meeting system, TMMIS.

### Bodies

City Council, one vote per member, a tie is lost (COTA s. 194). The Mayor, who sits on every committee, creates and dissolves committees and assigns their functions (COTA s. 226.6), and can veto certain by-laws (s. 226.9). Committees, which since June 2026 are listed in a Mayoral Decision and no longer in Chapter 27: this term an Executive Committee, five standing committees, special committees and four community councils. Community councils make final decisions on a list of local matters delegated to them (Ch27 § 27-18.4). City officials, whose reports start most business. The Ontario Land Tribunal, for appeals of planning by-laws.

The unit of business is an agenda item, numbered like `2023.PH3.16`: year, body and meeting, item. A committee item keeps its number when it goes on to Council.

### Places

| Place                           | In plain language                                                                                                                  | Held by                    | Kind        | Leaves by                                                                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| With staff                      | A City official is writing a report. Also where an item goes when referred to staff.                                               | A City official            | `drafting`  | The report reaches the Clerk by a committee's agenda deadline (Ch27 § 27-17.1).                                                                               |
| On a committee agenda           | Published for a committee meeting; open to written comments and requests to speak.                                                 | The committee              | `committee` | decision: adopt, amend, defer, refer, receive, forward without recommendation, note and file. A tie or no decision is still reported to Council (§ 27-17.10). |
| Decided at committee, final     | On a delegated matter the community council's decision is the City's.                                                              | Community council          | `enacted`   |                                                                                                                                                               |
| Recommended to Council          | The committee's recommendations wait for the next Council meeting whose deadline they meet.                                        | City Clerk                 | `calendar`  | date: the Council agenda deadline (§ 27-7.4).                                                                                                                 |
| Member motion awaiting referral | A member's motion is on the Council agenda with a committee named beside it.                                                       | City Council               | `gate`      | rule: referred to the named committee. decision: two-thirds of members present waive referral (§ 27-8.3).                                                     |
| Before City Council             | On the meeting's order paper. Items no member holds are adopted together without debate.                                           | City Council               | `floor`     | decision: adopted on consent, or held and then adopted, amended, referred, deferred or received.                                                              |
| Deferred                        | Postponed to a date, an event or indefinitely.                                                                                     | The body that deferred it  | `parked`    | date or decision (§ 27-9.10).                                                                                                                                 |
| Referred                        | Sent to a committee, an official or the Mayor to report back, in three months unless stated.                                       | Whoever it was referred to | `parked`    | decision: a report back (§ 27-9.11).                                                                                                                          |
| Noted and filed                 | The committee is not ready to recommend and tells Council so.                                                                      | The committee              | `parked`    | decision.                                                                                                                                                     |
| Received                        | No action; filed in the Clerk's records.                                                                                           | City Clerk                 | `dead`      | Reopening needs two-thirds (§ 27-8.6).                                                                                                                        |
| Adopted, awaiting bill          | Council has decided; the City Solicitor must draft the by-law. This can take minutes or years.                                     | City Solicitor             | `finishing` | The Solicitor prepares a bill for a meeting (§ 27-15.1). No clock.                                                                                            |
| Bill before Council             | A numbered draft by-law, introduced and passed with many others in one motion at the end of the meeting.                           | City Council               | `floor`     | decision (§ 27-15.4).                                                                                                                                         |
| Voted, in the Mayor's window    | Council voted for the by-law, but it is "deemed not to have been passed" until the Mayor approves in writing or the window closes. | The Mayor                  | `executive` | decision: written approval, or a veto. date: two days after the vote, or fourteen if the Mayor gave notice (COTA s. 226.9).                                   |
| Vetoed                          | The Mayor has vetoed with reasons.                                                                                                 | City Council               | `floor`     | decision: two-thirds of all members override within 21 days. date: otherwise dead.                                                                            |
| Enacted by-law                  | Signed, sealed and numbered like `474-2023`. In force that day unless it says otherwise (Ch27 § 27-15.9).                          | City Clerk                 | `enacted`   |                                                                                                                                                               |
| Appeal period, or under appeal  | A zoning by-law can be appealed for 20 days after notice of its passing; under appeal it is not in force.                          | Ontario Land Tribunal      | `review`    | date: no appeal, and it is in force from the day passed. decision of the Tribunal (PA s. 34).                                                                 |
| Adopted, nothing further        | Council's decision needed no by-law.                                                                                               |                            | `enacted`   |                                                                                                                                                               |

Other ways in: the Mayor may add business straight to Council (Ch27 § 27-8.1D) and may require Council to consider a matter touching a provincial priority (COTA s. 226.8). A by-law the Mayor proposes on such a priority passes with more than one third of members (s. 226.9.1). Named officials may report straight to Council on urgent or statutory matters.

### Diagram

```mermaid
flowchart LR
  staff["With staff"] --> ctte["On a committee agenda"]
  ctte --> final["Decided at committee, final"]
  ctte --> rec["Recommended to Council"]
  ctte --> parked["Deferred, referred, or noted and filed"]
  parked --> ctte
  motion["Member motion awaiting referral"] --> ctte
  motion --> council["Before City Council"]
  rec --> council
  council --> parked
  council --> received["Received"]
  council --> done["Adopted, nothing further"]
  council --> await["Adopted, awaiting bill"]
  await --> bill["Bill before Council"]
  bill --> window["Voted, in the Mayor's window"]
  window --> bylaw["Enacted by-law"]
  window --> vetoed["Vetoed"]
  vetoed --> bylaw
  bylaw --> appeal["Appeal period, or under appeal"]
```

### Clocks

- **Register to speak** by noon of the business day before the committee meets (Ch27 § 27-4.5).
- **Notice of motion** by 4:30 p.m. on the agenda deadline day; motion without notice by noon the business day before Council (§ 27-8.3, § 27-8.4).
- **Hold list** by 4:30 p.m. on the last business day before Council (§ 27-7.6).
- **Report back** on a referral: three months if nothing else is said (§ 27-9.11).
- **Reopening a decision**: barred for 12 months without two-thirds; an election lifts the bar (§ 27-8.6).
- **The Mayor's window**: two days, or fourteen with notice; override within 21 days (COTA s. 226.9).
- **Zoning**: public meeting no earlier than 20 days after notice; appeal within 20 days of notice of passing (PA s. 34).
- **End of term**: outstanding report requests "do not carry forward" (Ch27 § 27-17.11). No rule was found that deferred or referred items lapse.

### Public input

| Where                    | Form                                                                                                                                                   | Received by                | Rule                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- | ------------------------- |
| Committee                | A public presentation ("deputation"): five minutes, in person or remote, unless the committee decides otherwise. The speaker's name stays on the item. | One committee, not Council | Ch27 § 27-4.2 to § 27-4.5 |
| Committee and Council    | A written communication with the author's name. It "becomes part of the public record" and is attached to the item.                                    | The committee, or Council  | Ch27 § 27-4.11            |
| Statutory public meeting | For a zoning by-law, at least one meeting where "every person who attends" may speak, held by a committee for Council.                                 | The committee              | PA s. 34(12)              |
| Petition                 | Introduced by a member, or treated as a communication if it is about an agenda item.                                                                   | Council or committee       | Ch27 § 27-4.12            |
| City Council             | No oral presentations: "The public may not make public presentations to a Council meeting, unless required by legislation."                            |                            | Ch27 § 27-4.2B            |

Since 2024, a person may appeal a zoning by-law only if they spoke at the public meeting or wrote to Council before it passed (PA s. 34(19)). Input given at one place decides standing at a later one.

### Trace A: 2023.PH3.16, the Multiplex Study, By-laws 473-2023 and 474-2023

Sources: the [item](https://secure.toronto.ca/council/agenda-item.do?item=2023.PH3.16); the [minutes of Council meeting 6](https://secure.toronto.ca/council/report.do?meeting=2023.CC6&type=minutes); the [notice of public meeting](https://www.toronto.ca/legdocs/mmis/2023/ph/bgrd/backgroundfile-235906.pdf); By-laws [473-2023](https://www.toronto.ca/legdocs/bylaws/2023/law0473.pdf), [474-2023](https://www.toronto.ca/legdocs/bylaws/2023/law0474.pdf) and [66-2024](https://www.toronto.ca/legdocs/bylaws/2024/law0066.pdf).

| Date             | Body                           | Record                                                                                                                                                          | Place afterwards                                         |
| ---------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 2023-04-03       | City Clerk                     | "NOTICE OF PUBLIC MEETING To be held by the Planning and Housing Committee (Under the Planning Act)"                                                            | With staff; statutory notice running                     |
| 2023-04-13       | City Planning                  | "(April 13, 2023) Report from Chief Planner and Executive Director, City Planning"                                                                              | On a committee agenda                                    |
| 2023-04-27       | Planning and Housing Committee | "That the length of public presentations be limited to 3 minutes." (Carried)                                                                                    | On a committee agenda                                    |
| 2023-04-27       | Planning and Housing Committee | "held a statutory public meeting on April 27, 2023, and notice was given in accordance with the Planning Act." 23 speakers and 324 communications are listed.   | On a committee agenda                                    |
| 2023-04-27       | Planning and Housing Committee | Three motions "to Amend Item (Additional)" carried; "Motion to Adopt Item as Amended (Carried)"                                                                 | Recommended to Council, and partly with staff (misfit 3) |
| 2023-05-08       | City Planning                  | "Supplementary Report" filed directly to Council                                                                                                                | Recommended to Council                                   |
| 2023-05-10       | City Council                   | "The Deputy Mayor has designated Item PH3.16 ... as the Second Key Matter"                                                                                      | Before City Council, held                                |
| 2023-05-10       | City Council                   | "Motion to Refer Item": "Result: Lost / Majority Required", 8 to 16. A motion to defer is marked "(Redundant)".                                                 | Before City Council                                      |
| 2023-05-10       | City Council                   | Six amending motions, one voted in parts, one re-voted after a "Motion to Reconsider Vote (Carried)". 561 communications to Council are listed.                 | Before City Council                                      |
| 2023-05-10       | City Council                   | "Motion to Adopt Item as Amended (Carried)", Yes 18, No 7                                                                                                       | Adopted, awaiting bill                                   |
| 2023-05-12       | City Council                   | "That leave be granted to introduce Bills 357 to 358, 360 to 381 and 383 to 444"; "declared as By-laws and passed subject to Section 226.9". Bills 436 and 437. | Voted, in the Mayor's window                             |
| 2023-05-15       | none                           | By-law headers: "City Council voted in favour of this by-law on May 12, 2023"; "Enacted and passed on May 15, 2023."                                            | Enacted by-law (473-2023 and 474-2023)                   |
| after 2023-05-15 | Ontario Land Tribunal          | No appeal found. The notice said "Only the Minister of Municipal Affairs and Housing may appeal".                                                               | Not confirmed                                            |
| 2024-02-07       | City Council                   | By-law 66-2024 "To amend By-law 474-2023", under the City Solicitor's authority "to correct technical errors in by-laws"; voted and enacted the same day.       | Enacted by-law, with no item and no committee stage      |

### Trace B: 2023.MM6.13, "A Clean Energy Future for Toronto", a member motion

Sources: the [item](https://secure.toronto.ca/council/agenda-item.do?item=2023.MM6.13) and the [motion](https://www.toronto.ca/legdocs/mmis/2023/mm/bgrd/backgroundfile-236260.pdf).

| Date              | Body         | Record                                                                                                                                                                         | Place afterwards                |
| ----------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| before 2023-05-05 | Two members  | "Notice of this Motion has been given." "This Motion is subject to referral to the Infrastructure and Environment Committee. A two-thirds vote is required to waive referral." | Member motion awaiting referral |
| 2023-05-11        | City Council | "Motion to Waive Referral (Carried)"; "Result: Carried / Two-Thirds Required - MM6.13 - Waive referral", Yes 18, No 7                                                          | Before City Council             |
| 2023-05-12        | City Council | "Adoption of Part 1 of the motion only", Yes 16, No 3; "Adoption of the balance of the motion", Yes 19, No 1                                                                   | Adopted, nothing further        |

57 written communications are listed, all to Council. At the same meeting, MM6.30 "was not introduced" after a motion to waive notice failed 11 to 14.

### Misfits

1. **One item, three by-laws, two numbering series.** PH3.16 became Bills 436 and 437, By-laws 473-2023 and 474-2023, and nine months later By-law 66-2024. The only link from by-law to item is a free-text "Authority:" line.
2. **Voted is not enacted.** The by-laws were voted 12 May and enacted 15 May; By-law 66-2024 was voted and enacted on one day because the Mayor approved it in writing. The record contradicts itself: By-law 66-2024 says 474-2023 was enacted on 10 May.
3. **An item is in two places at once.** The committee recommended PH3.16 to Council and, in the same decision, told staff to report directly to Council. The adopted decision started about ten further report requests.
4. **A meeting has three dates.** Council's decision is dated "May 10, 11 and 12, 2023" although the vote was at 6:48 p.m. on the 10th.
5. **Parts of an item are decided separately**, as in Trace B, and motions act on motions: an amendment to a referral, a re-vote, a deferral made redundant.
6. **Practice inverts the rule.** By rule a member motion goes to committee. At that meeting nearly all 45 stayed at Council by waiver, most without a recorded vote.
7. **Three thresholds share a name.** Two-thirds of members present waives referral; two-thirds of all members overrides a veto; more than one third passes a Mayor's priority by-law.
8. **The set of bodies changes, and by one person's decision.** Committees were renamed for this term by Mayoral Decision 2-2027, dated November 2026. Chapter 27 still delegates to a committee name that no longer exists.
9. **The office is not the person.** In May 2023 the Deputy Mayor exercised the Mayor's powers.
10. **Written input outgrew oral input after committee**: 324 communications at committee, 561 at Council.

### Not verified

- TMMIS refused automated requests. Item pages and minutes were read from Internet Archive snapshots of 2025-08-28, 2025-08-30 and 2026-10-12.
- Whether either by-law was appealed, and whether both are in force.
- How the City counts the two-day window: the by-laws show three calendar days.
- Agenda publication timing, and what happens to deferred or referred items at the end of a term.
- The item number format is inferred from examples.
- The Planning Act text read is today's consolidation, not the 2023 wording.
- MM6.30's "waive notice" by two-thirds of members present does not obviously match today's Chapter 27. The 2023 text was not read.

## France

Sources: the [Constitution](https://www.conseil-constitutionnel.fr/le-bloc-de-constitutionnalite/texte-integral-de-la-constitution-du-4-octobre-1958-en-vigueur) (C); the [Règlement de l'Assemblée nationale](https://www.assemblee-nationale.fr/connaissance/reglement.pdf) (RAN); the [Règlement du Sénat](https://www.senat.fr/reglement/reglement_mono.html) (RS); the Assemblée's [fiche on legislative procedure](https://www.assemblee-nationale.fr/dyn/synthese/fonctionnement-assemblee-nationale/travail-legislatif/la-procedure-legislative); the Sénat's page on [lapse](https://www.senat.fr/connaitre-le-senat/role-et-fonctionnement/lapplication-des-regles-de-la-caducite-des-propositions-et-projets-de-loi-au-senat.html). AN is the Assemblée nationale.

### Bodies

The Government, which shares the right to initiate laws, controls half the agenda and holds several procedural powers of its own. The Conseil d'État, which advises on every government bill before it is tabled. The Assemblée nationale, which has the last word, and the Sénat. In each chamber: the Président, the Bureau, the Conférence des présidents, which sets the agenda, and standing committees (commissions permanentes), one of which is the lead committee (saisie au fond) for a text while others may give an opinion (pour avis). The commission mixte paritaire (CMP), seven members from each chamber. The Conseil constitutionnel. The Président de la République, who promulgates.

A government bill is a _projet de loi_; a member's bill is a _proposition de loi_.

### Places

Within Parliament a place is always in one chamber at one reading (_lecture_): first, second, _nouvelle lecture_ after a failed CMP, or _lecture définitive_ at the Assemblée.

| Place                                    | In plain language                                                                                                                           | Held by                                     | Kind             | Leaves by                                                                                                                                                                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Avant-projet, avis du Conseil d'État     | A government bill is drafted, sent for a mandatory legal opinion, and adopted in the Conseil des ministres.                                 | Government, Conseil d'État                  | `drafting`       | decision of the Government to table it, in the chamber it chooses; finance and social security bills go to the AN first (C art. 39).                                                                                                            |
| Dépôt                                    | Tabled. The text gets a number in that chamber.                                                                                             | The chamber's Présidence                    | `filed`          | decision: the Président refers it to a committee (RAN art. 85).                                                                                                                                                                                 |
| Recevabilité financière (art. 40)        | A member's bill may not cut public revenue or add a public charge.                                                                          | Bureau of the chamber                       | `gate`           | decision.                                                                                                                                                                                                                                       |
| Contrôle de l'étude d'impact             | Ten days in which the first chamber may find a government bill's impact study deficient.                                                    | Conférence des présidents                   | `gate`           | date: ten days. decision: the Conseil constitutionnel rules in eight days if the Government disagrees (C art. 39).                                                                                                                              |
| Commission saisie au fond                | The lead committee hears, amends and adopts a text, which becomes the text the floor debates. Not so for finance and social security bills. | The committee and its rapporteur            | `committee`      | decision: the committee adopts its report (C art. 42).                                                                                                                                                                                          |
| Inscription à l'ordre du jour            | Waiting to be scheduled. Two weeks in four belong to the Government.                                                                        | Government or Conférence des présidents     | `calendar`       | decision. date: not before six weeks after tabling in the first chamber, four after transmission in the second (C art. 42, art. 48).                                                                                                            |
| Séance publique                          | The floor: general debate, motions, articles and amendments, vote on the whole.                                                             | The chamber                                 | `floor`          | decision: adopted, adopted unchanged, or rejected. date: the art. 47 and 47-1 clocks for finance and social security bills.                                                                                                                     |
| Engagement de responsabilité (art. 49.3) | At the AN, the Prime Minister stakes the Government on the text. Debate stops.                                                              | Government and the AN                       | `floor`          | date: no motion of censure within 24 hours, and the text is "considéré comme adopté". decision: a motion is voted, and fails or brings down the Government.                                                                                     |
| Transmission                             | Sent to the other chamber, where it gets a new number.                                                                                      | Président of the chamber, or the Government | `transit`        | "sans délai" (RAN art. 115).                                                                                                                                                                                                                    |
| Commission mixte paritaire               | Conciliation on the provisions still in dispute.                                                                                            | CMP                                         | `reconciliation` | decision of the Prime Minister to convene it (for a member's bill, also of the two chambers' presidents together), after two readings each, or one under the accelerated procedure. Then decision of the CMP: agreement or failure (C art. 45). |
| Lecture des conclusions de la CMP        | Each chamber votes on the CMP's text. Only amendments the Government accepts are allowed.                                                   | Each chamber                                | `floor`          | decision.                                                                                                                                                                                                                                       |
| Texte définitif                          | Adopted in the same terms by both chambers, or finally by the AN. Sent to the Government.                                                   | Président de la République                  | `executive`      | decision: promulgation within 15 days (C art. 10); or a request that Parliament deliberate again.                                                                                                                                               |
| Conseil constitutionnel                  | Review before promulgation, on referral by the President, the Prime Minister, either chamber's president, 60 deputies or 60 senators.       | Conseil constitutionnel                     | `review`         | decision within one month: conforming, partly conforming, or not (C art. 61).                                                                                                                                                                   |
| Loi promulguée                           | Signed, numbered like `2023-270`, published in the Journal officiel.                                                                        |                                             | `enacted`        |                                                                                                                                                                                                                                                 |
| Rejeté définitivement                    | The AN rejects both candidate texts at lecture définitive (RAN art. 114).                                                                   |                                             | `dead`           |                                                                                                                                                                                                                                                 |
| Retiré, caduc, censuré                   | Withdrawn; lapsed; or struck down whole by the Conseil constitutionnel.                                                                     |                                             | `dead`           |                                                                                                                                                                                                                                                 |

The shuttle between chambers is the _navette_. After the first reading only articles not yet adopted in identical terms stay open (RAN art. 108). When the CMP fails or its text is rejected, the Government may open a _nouvelle lecture_ in each chamber and then ask the AN to decide alone (C art. 45).

The accelerated procedure (_procédure accélérée_) is a power of the Government. It removes the six-week and four-week waits and allows a CMP after one reading each. Only the two Conférences des présidents acting together can stop it.

### Diagram

```mermaid
flowchart LR
  draft["Avant-projet, Conseil d'État"] --> depot["Dépôt"]
  depot --> gate{"Art. 40, étude d'impact"}
  gate --> com["Commission saisie au fond"]
  depot --> com
  com --> odj["Inscription à l'ordre du jour"]
  odj --> seance["Séance publique"]
  seance --> eng["Engagement de responsabilité, 49.3"]
  eng --> trans["Transmission"]
  seance --> trans
  trans --> com
  seance --> cmp["Commission mixte paritaire"]
  cmp --> concl["Lecture des conclusions de la CMP"]
  concl --> final["Texte définitif"]
  concl --> com
  seance --> final
  eng --> final
  final --> cc["Conseil constitutionnel"]
  cc --> final
  final --> loi["Loi promulguée"]
  seance --> dead["Rejeté définitivement"]
  cc --> dead
```

`Transmission` back to `Commission saisie au fond` is the navette: the same places again, in the other chamber or at the next reading.

### Clocks

- **Six weeks and four weeks** before the floor, in the first and second chamber (C art. 42).
- **Finance bills**: 40 days at the AN, 15 at the Sénat, 70 in all (C art. 47). **Social security financing bills**: 20, 15 and 50 (C art. 47-1). When a chamber's time runs out, the Government sends the text on without a vote. Suspended when Parliament is not sitting.
- **Article 49.3**: 24 hours to file a motion of censure; the vote not before 48 hours after filing (C art. 49).
- **Fifteen days** for the Government to submit a CMP text, and fifteen to ask for the last word; after either, the chamber may resume the navette (RAN art. 113, art. 114).
- **One month** for the Conseil constitutionnel, eight days if urgent. Referral suspends the promulgation clock (C art. 61).
- **Fifteen days** to promulgate (C art. 10).
- **Lapse.** At the end of a legislature, government bills pending before the AN lapse, whatever readings they have had. A senator's bill the Sénat has not ruled on lapses at the opening of the third ordinary session after it was tabled (RS art. 28). The AN's own rules have no lapse article; the Sénat's page calls the AN rule a tradition.

### Public input

| Where                                      | Form                                                                                                                                                                                    | Received by                | Rule                                                                                                      |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------- |
| Committee stage                            | Hearings (_auditions_) by invitation of the rapporteur or the committee. No right to be heard was found. Committee reports list who was heard.                                          | Rapporteur, lead committee | RAN art. 46, as described in the AN's fiches                                                              |
| Tabling at the AN                          | Written observations on a government bill's impact study, collected online and annexed to the committee report.                                                                         | Lead committee             | RAN art. 83, art. 86                                                                                      |
| Sénat                                      | Online consultations opened by a Sénat body on a bill, when it chooses to.                                                                                                              | That body                  | [Sénat](https://www.senat.fr/le-senat-et-vous/participer-aux-consultations/consultations-citoyennes.html) |
| AN, at any time                            | A petition. 100,000 signatures: posted on the AN's site. 500,000 from 30 départements: the Conférence des présidents may schedule a floor debate. Petitions lapse with the legislature. | A standing committee       | RAN art. 147 to 151; [platform](https://petitions.assemblee-nationale.fr/pages/parcours_petition)         |
| Sénat, at any time                         | A petition. 100,000 signatures in six months: sent to the Conférence des Présidents, which alone decides what follows. The threshold is set by the Bureau.                              | Conférence des Présidents  | RS art. 87, art. 88; [platform](https://petitions.senat.fr/pages/aide)                                    |
| Economic, Social and Environmental Council | A petition of 150,000 signatures. Not admissible on a question that a bill under examination already covers.                                                                            | The Council                | C art. 69; [platform](https://petitions.lecese.fr/pages/reglement)                                        |
| Conseil constitutionnel                    | A written "contribution extérieure" from any person, published with the decision. It has no procedural effect.                                                                          | Conseil constitutionnel    | [décision 2022-152 ORGA](https://www.conseil-constitutionnel.fr/decision/2022/2022152ORGA.htm), art. 13   |

Most of these attach to a body, not to a bill. Only hearings, impact-study observations and the Sénat's consultations reach a specific bill at a specific place.

### Trace A: proposition de loi visant à renforcer le droit à l'avortement, loi n° 2022-295 du 2 mars 2022

Sources: the [Sénat dossier](https://www.senat.fr/dossier-legislatif/ppl20-023.html), quoted unless marked (AN); the [AN dossier](https://www.assemblee-nationale.fr/dyn/15/dossiers/renforcement_du_droit_a_lavortement). Neither dossier mentions the accelerated procedure, and the Sénat's dossiers do print it when it applies. Committee reports after the second reading at the Assemblée are left out; they repeat the earlier rows.

| Date       | Body            | Dossier text                                                                                                                 | Number             | Place afterwards                                                          |
| ---------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------- |
| 2020-08-25 | AN              | "Texte n° 3292 ... déposé à l'Assemblée Nationale le 25 août 2020"; (AN) "Renvoyé(e) à la commission des affaires sociales." | AN n° 3292         | Commission saisie au fond, AN, 1st reading                                |
| 2020-09-30 | AN committee    | "Rapport n° 3383 ... déposé le 30 septembre 2020"; "Texte de la commission n° 3383"                                          | n° 3383            | Inscription à l'ordre du jour                                             |
| 2020-10-08 | AN              | "Texte n° 488 adopté par l'Assemblée nationale le 8 octobre 2020"                                                            | T.A. n° 488        | Transmission                                                              |
| 2020-10-09 | Sénat           | "Texte n° 23 (2020-2021) transmis au Sénat le 9 octobre 2020"                                                                | Sénat n° 23        | Commission saisie au fond, Sénat, 1st reading                             |
| 2021-01-13 | Sénat committee | "Rapport n° 263 (2020-2021)"; "Résultat des travaux de la commission n° 264 (2020-2021)"                                     | n° 263, n° 264     | Inscription à l'ordre du jour; the committee adopted no text              |
| 2021-01-20 | Sénat           | "Texte n° 45 (2020-2021) rejeté par l'adoption d'une question préalable le 20 janvier 2021"                                  | T.A. n° 45         | Transmission (misfit 1)                                                   |
| 2021-01-21 | AN              | "Texte n° 3793 transmis à l'Assemblée nationale le 21 janvier 2021"                                                          | AN n° 3793         | Commission saisie au fond, AN, 2nd reading                                |
| 2021-02-10 | AN committee    | "Rapport n° 3879 ... déposé le 10 février 2021"                                                                              | n° 3879            | Inscription à l'ordre du jour, for nine and a half months                 |
| 2021-11-30 | AN              | "Texte n° 719 adopté avec modifications par l'Assemblée nationale le 30 novembre 2021"                                       | T.A. n° 719        | Transmission                                                              |
| 2021-12-01 | Sénat           | "Texte n° 242 (2021-2022) transmis au Sénat le 1er décembre 2021"                                                            | Sénat n° 242       | Commission saisie au fond, Sénat, 2nd reading                             |
| 2022-01-19 | Sénat           | "Texte n° 74 (2021-2022) rejeté par l'adoption d'une question préalable le 19 janvier 2022"                                  | T.A. n° 74         | No place: waiting on a decision to convene the CMP (misfit 7)             |
| 2022-01-19 | not named       | (AN) "Convocation de la commission mixte paritaire chargée de proposer un texte commun"                                      |                    | Commission mixte paritaire                                                |
| 2022-01-20 | CMP             | "Commission mixte paritaire (désaccord)"; "Rapport n° 374 (2021-2022) ... (numéro de dépôt à l'Assemblée Nationale : 4934)"  | n° 374; AN n° 4934 | No place: waiting on the Government to open a nouvelle lecture (misfit 7) |
| 2022-01-20 | AN              | "Texte n° 4929 transmis à l'Assemblée nationale le 20 janvier 2022"                                                          | AN n° 4929         | Commission saisie au fond, AN, nouvelle lecture                           |
| 2022-02-10 | AN              | "Texte n° 799 adopté par l'Assemblée nationale le 10 février 2022"                                                           | T.A. n° 799        | Transmission                                                              |
| 2022-02-16 | Sénat           | "Texte n° 104 (2021-2022) rejeté par l'adoption d'une question préalable le 16 février 2022"                                 | T.A. n° 104        | Transmission                                                              |
| 2022-02-17 | AN              | "Texte n° 5048 transmis à l'Assemblée nationale le 17 février 2022"                                                          | AN n° 5048         | Commission saisie au fond, AN, lecture définitive                         |
| 2022-02-23 | AN              | "Texte n° 812 adopté définitivement par l'Assemblée nationale le 23 février 2022"                                            | T.A. n° 812        | Texte définitif                                                           |
| 2022-03-02 | Président       | "Loi visant à renforcer le droit à l'avortement (n° 2022-295 du 2 mars 2022), parue au JO n° 52 du 3 mars 2022"              | Loi n° 2022-295    | Loi promulguée                                                            |

### Trace B: the 2023 pension reform, loi n° 2023-270 du 14 avril 2023

The projet de loi de financement rectificative de la sécurité sociale pour 2023. Sources: the [AN dossier](https://www.assemblee-nationale.fr/dyn/16/dossiers/plrfss_pour_2023), quoted unless marked (Sénat); the [Sénat dossier](https://www.senat.fr/dossier-legislatif/pjl22-368.html); the Sénat's record of [10 March](https://www.senat.fr/cra/s20230310/s20230310_mono.html); the AN's [votes of 20 March](https://www.assemblee-nationale.fr/dyn/16/comptes-rendus/seance/session-ordinaire-de-2022-2023/premiere-seance-du-lundi-20-mars-2023-annexe.pdf); [décision n° 2023-849 DC](https://www.conseil-constitutionnel.fr/decision/2023/2023849DC.htm). The opinion committees' reports and the Sénat's sitting days are left out.

| Date                | Body                               | Dossier text                                                                                                                                                                 | Number            | Place afterwards                                                     |
| ------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------- |
| 2023-01-23          | AN                                 | "Projet de loi de financement rectificative de la sécurité sociale pour 2023, n° 760, déposé le lundi 23 janvier 2023."; "Renvoyé(e) à la commission des affaires sociales." | AN n° 760         | Commission saisie au fond, AN, 1st reading; two committees pour avis |
| 2023-02-01          | AN committee                       | "Rapport ... n° 814, déposé le mercredi 1er février 2023."                                                                                                                   | n° 814            | Inscription à l'ordre du jour; no committee text                     |
| 2023-02-06          | AN                                 | "Discussion en séance publique Lundi 6 février 2023"; "Voir les 20477 amendements"                                                                                           | n° 760            | Séance publique                                                      |
| 2023-02-17          | none (date)                        | (Sénat) "Texte résultant des délibérations de l'Assemblée nationale à l'issue du délai de vingt jours mentionné au deuxième alinéa de l'article 47-1 de la Constitution"     | none              | Transmission, with no vote (misfit 2)                                |
| 2023-02-18          | Sénat                              | (Sénat) "Texte n° 368 (2022-2023) transmis en application de l'article 47-1, alinéa 2, de la Constitution le 18 février 2023"                                                | Sénat n° 368      | Commission saisie au fond, Sénat, 1st reading                        |
| 2023-02-28          | Sénat committee                    | (Sénat) "Rapport n° 375 (2022-2023) ... déposé le 28 février 2023"                                                                                                           | n° 375            | Inscription à l'ordre du jour                                        |
| 2023-03-03          | Sénat                              | (Sénat) "Motion tendant à proposer au Président de la République de soumettre au référendum le projet de loi"; "Texte rejeté par le Sénat le 3 mars 2023"                    | Sénat n° 388      | Séance publique; the motion was a side track (misfit 6)              |
| 2023-03-10          | Government, at the Sénat           | "le Gouvernement demande au Sénat de se prononcer par un seul vote sur les articles 9 à 20 et sur l'ensemble du texte"                                                       |                   | Séance publique, under a single vote                                 |
| 2023-03-11          | Sénat                              | (Sénat) "Texte n° 68 (2022-2023) adopté par le Sénat le 11 mars 2023"; 195 to 112                                                                                            | T.A. n° 68        | Transmission                                                         |
| 2023-03-13          | not named                          | "Convocation de la commission mixte paritaire chargée de proposer un texte commun"                                                                                           | AN n° 945         | Commission mixte paritaire, after one reading each                   |
| 2023-03-15          | CMP                                | "Commission Mixte Paritaire ... Accord"; (Sénat) "Rapport n° 435 (2022-2023) ... (numéro de dépôt à l'Assemblée Nationale : 950)"                                            | n° 435; AN n° 950 | Lecture des conclusions de la CMP, in both chambers                  |
| 2023-03-16          | Sénat                              | "adopté, dans les conditions prévues à l'article 45, alinéa 3, de la Constitution, par le Sénat ... le 16 mars 2023, T.A. n° 73"; 193 to 114                                 | T.A. n° 73        | Lecture des conclusions de la CMP, AN                                |
| 2023-03-16          | Prime Minister, at the AN          | "Engagement de responsabilité du Gouvernement (Art.49.3) sur le vote du projet de loi ... dans sa version proposée par la commission mixte paritaire"                        |                   | Engagement de responsabilité                                         |
| 2023-03-17          | Deputies                           | "Une motion de censure a été déposée ... le vendredi 17 mars 2023 par 91 députés."; a second "par 88 députés."                                                               |                   | Engagement de responsabilité; two motions pending                    |
| 2023-03-20          | AN                                 | "La motion de censure a été rejetée lors du vote intervenu le lundi 20 mars 2023." Both; one by 278 votes where 287 were needed.                                             |                   | Engagement de responsabilité                                         |
| 2023-03-20          | AN                                 | "considéré comme adopté par l'Assemblée nationale en application de l'article 49, alinéa 3 de la Constitution le 20 mars 2023, T.A. n° 91"                                   | T.A. n° 91        | Texte définitif                                                      |
| 2023-03-21 to 03-23 | Prime Minister, deputies, senators | "Saisine du Conseil constitutionnel par M. le Premier ministre"; "par plus de soixante députés" twice; "par plus de soixante sénateurs"                                      | 2023-849 DC       | Conseil constitutionnel                                              |
| 2023-04-14          | Conseil constitutionnel            | "Décision du Conseil constitutionnel n° 2023-849 DC du 14 avril 2023 partiellement conforme"                                                                                 |                   | Texte définitif, less seven struck provisions (misfit 5)             |
| 2023-04-14          | Président                          | "Loi n°2023-270 du vendredi 14 avril 2023 de financement rectificative de la sécurité sociale pour 2023 ... Publiée au Journal Officiel du samedi 15 avril 2023"             | Loi n° 2023-270   | Loi promulguée                                                       |

Alongside it, two member's bills seeking a referendum to cap the retirement age at 62 were sent to the Conseil constitutionnel and both found not to meet article 11 ([2023-4 RIP](https://www.conseil-constitutionnel.fr/decision/2023/20234RIP.htm), [2023-5 RIP](https://www.conseil-constitutionnel.fr/decision/2023/20235RIP.htm)).

### Misfits

1. **Rejection does not end anything.** The Sénat rejected Trace A three times and the text still became law. A chamber's rejection only ends that reading (RAN art. 109).
2. **A reading can end with no decision.** In Trace B the Assemblée's first reading ended on a date. The dossier has no adopted-text number for it.
3. **A text can be adopted without a vote.** Under 49.3 the event is that a motion of censure failed. The Assemblée never voted on the pension reform at any stage.
4. **Every arrival is a new number.** Trace A was AN n° 3292, 3793, 4929 and 5048 and Sénat n° 23, 242 and 481, with a separate series for adopted texts. The Sénat numbers even a rejection.
5. **Outcomes can be partial.** The Conseil constitutionnel released the law without seven provisions. A single vote can cover "tout ou partie" of a text (C art. 44).
6. **Side tracks hang off a bill** without being on its path: a referendum motion, two referendum bills aimed at undoing it, petitions.
7. **The Government's options are powers, not events,** until used: the accelerated procedure, convening the CMP, submitting its text, asking for the last word. Several transitions are the Government not acting until a clock hands the choice to a chamber.
8. **The two chambers' records disagree.** The AN dates the CMP 19 January 2022 and the Sénat 20 January. The AN's copy of Sénat steps labels the Sénat's rejections as the Assemblée's.
9. **A CMP text is read in both chambers at once.** On 16 March 2023 the same text was before the Sénat and the Assemblée the same day, under two numbers.
10. **Lapse depends on where the text sits and whose it is**, not on how far it has gone.

### Not verified

- Legifrance refused every request. Journal officiel references are as printed on the chambers' dossiers.
- The start of the 20-day clock in Trace B: tabling is dated 23 January and the dossier ends the delay on 17 February, which is 25 days.
- Whether dissolution causes the same lapse as the normal end of a legislature, and what happens to deputies' bills, or texts pending at the Sénat.
- A right for the public to ask to be heard, or any rule on unsolicited written contributions to a rapporteur: not found.
- Online consultations by the Assemblée on specific bills.
- Who convened the CMP in Trace A, and why its second reading at the Assemblée waited nine months.
- RAN art. 46 was not read directly; its content is from the Assemblée's fiche on committee work.

## Sample records

`samples/` holds the traces above as `ple` records, checked by `yarn test:lexicons`. References point at the placeholder authority `did:web:samples.invalid`, which never resolves.

- **Massachusetts and New Hampshire** carry every row of each history and docket, read from the legislature's API and the docket pages, not only the rows the tables above show. A row the tables do not map to a place leaves the place unchanged.
- **Toronto and France** carry the rows quoted above. Left out: PH3.16's six amending motions at Council, its redundant deferral and its re-vote, whose wording was not captured; the appeal row, which records nothing; and the second motion of censure's filing in the pension reform, quoted only in part.
- **MM6.13's notice** has no date in the record. Its first event is dated to the first day of the Council meeting whose agenda carried it.
- **Meetings, people, texts and public input** are records for what the traces touch. New Hampshire's meetings are the docket's notices, so their status is what the notice said. Massachusetts published no testimony in the 193rd. New Hampshire's testimony viewer, PH3.16's 23 speakers and 885 communications, and the people the French committees heard are left out: the viewer could not be read automatically, TMMIS refuses automated reads, and the hearings were not read. France's public input is six of the Conseil constitutionnel's [outside contributions](https://www.conseil-constitutionnel.fr/sites/default/files/as/root/bank_mm/decisions/2023849dc/2023849dc_contributions.pdf) on the pension reform.
- **Submitters are named only when they are organisations or office holders.** A submission from a private person has no submitter.
- **People are those the sources name in full**: Massachusetts sponsors with member records, Majority Leader Creem, and the Speaker and City Clerk who signed Toronto's by-laws. The Deputy Mayor who exercised the Mayor's powers in May 2023 is not a record, because no source read names them.
- **Sitting periods without dates.** Toronto's term and the two French legislatures have no start or end, because none was read from a source. The Toronto term's name, 2022-2026, is not from a source either.

## What the misfits ask of the lexicons

1. **A measure is not its number or its text.** All four jurisdictions renumber: Massachusetts by redraft, France by chamber and reading, Toronto from item to bill to by-law, New Hampshire by session year. A measure needs a list of identifiers, each with the body that issued it, and its texts need to be records of their own.
2. **Measures relate to each other.** Reported in part by, accompanied, substituted, batched into a study order, enacted by, corrected by. The relations are one-to-many and many-to-one.
3. **Place is derived from events, and events are what the record holds.** An event needs the record's own words, the body, and a date. A place needs a kind, a holder and, where the procedure counts them, the chamber and reading.
4. **A measure can be in more than one place**, and in none. Opinion committees, a report request running beside a recommendation, a bill split in two, a referral both branches dispute.
5. **A decision is not a move.** A rejection that sends the text on, an adoption that is not passage, a failed motion that decides nothing, an adoption with no vote. The outcome of a decision and the place it leads to are separate facts, and a decision needs its threshold.
6. **Dates move measures and leave no record.** Reporting deadlines, carry-over, session end, the 20-day clock. Clocks belong to the procedure and the sitting period. A move caused by a date has to be recordable without pretending the record said so.
7. **A date in the record may not be when it happened.** Entry dates, notices of future events, acts attributed to an earlier day, meetings spanning three days, two sources giving two dates.
8. **Bodies change.** Committees are renamed mid-record, a joint committee acts as two halves, a deputy exercises an office. A body needs its own history and a holder distinct from the office.
9. **Public input attaches to a body and a meeting first**, and only sometimes to a measure and a place. Its forms differ: speaking, writing, registering a position without a word, signing a petition. Whether it is published differs within one legislature.
10. **The rule book is not the practice.** Suspension skips places; a default referral is waived nearly every time. The procedure as written and the paths measures take both need to be visible.

## Massachusetts history coverage

To be filled by the count of history-action phrasings across the 193rd and 194th General Courts: how many phrasings there are, and what share of actions and of bills map onto the Massachusetts places above.
