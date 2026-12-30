import {
  Array,
  Boolean,
  Dictionary,
  Literal as L,
  Number,
  Optional,
  Record,
  Static,
  String,
  Union
} from "runtypes"
import { Branch, Id, withDefaults } from "../common"

/** Where an authored section came from. Attribution is structural so the page
 * renders it consistently rather than relying on prose. */
export type ConferenceSource = Static<typeof ConferenceSource>
export const ConferenceSource = Record({
  organisation: String,
  url: String,
  publishedAt: Optional(String)
})

/** How the law settled a question: in one chamber's text, assembled from
 * both, one chamber's provision changed in substance, text neither passed, or
 * left out. */
export type ConferenceOutcome = Static<typeof ConferenceOutcome>
export const ConferenceOutcome = Union(
  L("senate"),
  L("house"),
  L("combined"),
  L("modified"),
  L("new"),
  L("dropped")
)

/** Which chambers' bills took up a question. */
export type ConferenceAddressedBy = Static<typeof ConferenceAddressedBy>
export const ConferenceAddressedBy = Union(
  L("both"),
  L("house"),
  L("senate"),
  L("neither")
)

/** One point the chambers disagree on, with a short blob per chamber. Written
 * by journalists, never computed from the texts. A chamber left out has
 * nothing on it in its bill. Once a report is filed, each may say how the law
 * resolved it: all of a conference's questions, or none of them. */
export type ConferenceDifference = Static<typeof ConferenceDifference>
export const ConferenceDifference = Record({
  heading: String,
  senate: Optional(String),
  house: Optional(String),
  /** Phrases in either blob that open a note, each with its points. */
  notes: Optional(Dictionary(Array(String), String)),
  source: Optional(ConferenceSource),
  outcome: Optional(ConferenceOutcome),
  /** Small wording changes made in conference that leave the outcome
   * standing, in a few words. */
  edited: Optional(String),
  /** Which bills took it up. A silent chamber's blob may still say what it
   * lacked. */
  addressedBy: Optional(ConferenceAddressedBy),
  /** How it was resolved, in a line. */
  resolution: Optional(String),
  /** What the law says on it. */
  law: Optional(String),
  why: Optional(String)
})

/** The fields that say how the law resolved a question, which only a
 * conference with a report may set. */
export const conferenceResolutionFields = [
  "outcome",
  "addressedBy",
  "edited",
  "resolution",
  "law",
  "why"
] as const

/** One point where the two texts match, with a short explanation. */
export type ConferenceSimilarity = Static<typeof ConferenceSimilarity>
export const ConferenceSimilarity = Record({
  heading: String,
  body: String,
  source: Optional(ConferenceSource)
})

export type Conferee = Static<typeof Conferee>
export const Conferee = Record({
  memberCode: String,
  branch: Branch,
  /** Named first for their chamber in the appointment action. */
  chair: Optional(Boolean)
})

export type ConferenceStatus = Static<typeof ConferenceStatus>
export const ConferenceStatus = Union(
  L("appointed"),
  L("reportFiled"),
  L("enacted"),
  L("dissolved")
)

/** A committee of conference: the ad-hoc group appointed to reconcile the
 * House and Senate versions of a bill. It references its bills, conferees and
 * hearings; nothing points back. The count fields are owned by the testimony
 * triggers. */
export type Conference = Static<typeof Conference>
export const Conference = withDefaults(
  Record({
    id: String,
    court: Number,
    /** The act title of the bill pair, as the legislature words it. */
    title: String,
    /** A short name for headings and lists ("Phone-Free Schools"), as the
     * press refers to it. Pages fall back to the title. */
    name: Optional(String),
    /** What the bills are, in a short paragraph of markdown, above what is
     * unresolved. */
    gist: Optional(String),
    /** When we last checked the gist, differences and similarities against
     * the bill texts, as a date ("2026-11-18"). The page shows it in the
     * analysis disclosure. Quote it in YAML, which would otherwise read it as
     * a date rather than a string. */
    analysisUpdatedAt: Optional(String),
    senateBillId: Id,
    houseBillId: Id,
    /** The bill whose history carries the appointment actions, one of the
     * pair. Testimony on the conference is filed against this bill. */
    canonicalBillId: Id,
    /** False while we haven't written up this conference: its page carries a
     * notice and takes no testimony. */
    covered: Boolean,
    /** The conference report, which the legislature files as a bill of its
     * own once the committee agrees. */
    reportBillId: Optional(Id),
    /** The day the Legislature finished with the report: "Enacted and laid
     * before the Governor" in the report bill's history, as a date
     * ("2026-12-10"). */
    passedOn: Optional(String),
    /** The day the governor signed the report, as a date. */
    signedOn: Optional(String),
    /** The act it became, as the session laws cite it ("Chapter 113 of the
     * Acts of 2026"). */
    chapter: Optional(String),
    /** Why a dissolved conference produced no law, in a sentence. */
    endedNote: Optional(String),
    conferees: Array(Conferee),
    status: ConferenceStatus,
    /** Linked by hand: conference hearings arrive with an empty agenda and no
     * committee code. */
    hearingIds: Array(String),
    differences: Array(ConferenceDifference),
    similarities: Array(ConferenceSimilarity),
    testimonyCount: Number,
    passNothingCount: Number,
    passSomethingCount: Number,
    passSenateVersionCount: Number,
    passHouseVersionCount: Number
  }),
  {
    covered: true,
    hearingIds: [],
    differences: [],
    similarities: [],
    testimonyCount: 0,
    passNothingCount: 0,
    passSomethingCount: 0,
    passSenateVersionCount: 0,
    passHouseVersionCount: 0
  }
)

/** The fields the testimony triggers own. The sync carries these over from the
 * current document instead of taking them from YAML. */
export const conferenceCountFields = [
  "testimonyCount",
  "passNothingCount",
  "passSomethingCount",
  "passSenateVersionCount",
  "passHouseVersionCount"
] as const
