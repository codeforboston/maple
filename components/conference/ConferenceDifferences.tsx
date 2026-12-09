import {
  Fragment,
  KeyboardEvent,
  ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from "react"
import { Trans, useTranslation } from "next-i18next"
import ReactMarkdown from "react-markdown"
import styled, { css } from "styled-components"
import { shortName } from "../formatting"
import { yoursKey } from "./Conferees"
import { useMatches, useMyLegislators } from "./hooks"
import { ArrowRight, Check, ChevronRight, Star } from "./input/icons"
import {
  brand,
  caution,
  chamberInk,
  ink,
  keptTint,
  lawInk,
  line,
  positive,
  red,
  shadow,
  wash,
  yea
} from "./input/tokens"
import { useWide } from "./input/useWide"
import { AnalysisDisclosure } from "./AboutThisAnalysis"
import {
  CardTitle,
  CommitteeCard,
  Eyebrow,
  MOBILE_LAYOUT,
  PHONE_GUTTER,
  phoneBleed,
  SHEET
} from "./styles"
import {
  Chip,
  ChipCount,
  EditedMark,
  OUTCOMES,
  OutcomeChip,
  OutcomeFilter,
  countOutcomes
} from "./ConferenceResolution"
import {
  CHAMBERS,
  ConfereeView,
  ConferenceSummary,
  DifferenceView,
  SimilarityView
} from "./types"

/** The mockup's card: 32px at the left as at the right, so its content lines
 * up with the committee card's above (Card's 2rem); in the mobile layout,
 * 16px, as the committee card's on a phone, so the questions have the
 * width. */
const Frame = styled(CommitteeCard)`
  padding: 24px 32px 32px 32px;

  @media ${MOBILE_LAYOUT} {
    && {
      padding: 20px 16px 24px;
    }
  }
  ${phoneBleed}
`

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 28px;
  padding-top: 24px;

  @media (min-width: 640px) {
    gap: 40px;
  }
  /* Below 576px, close under the title, and wide apart between the note,
     the overview and the open questions, so each reads as its own part. */
  @media ${SHEET} {
    gap: 48px;
    padding-top: 16px;
  }
`

const Gist = styled.div`
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0 0 2px;

  /* The paragraph's own text, not the label above it, in the questions'
     grey (#40403d). */
  > div p {
    margin: 0;
    font-size: 1rem;
    line-height: 1.65;
    color: ${ink.midheavy};
  }
  > div p + p {
    margin-top: 8px;
  }

  /* Below 576px, closer to the note above it than the parts are to each
     other (Body's 48px): 20px. */
  @media ${SHEET} {
    margin-top: -28px;
  }
`

const DottedLink = styled.a`
  font-weight: 600;
  color: var(--maple-brand-primary);
  text-decoration: underline dotted;
  text-underline-offset: 4px;
  &:hover {
    color: ${brand.fill};
  }
`

const Grid = styled.div<{ $wide: boolean }>`
  display: grid;
  gap: 32px 80px;
  align-items: start;
  /* Two columns. The questions (Toggle) run on past their column: 48px
     wider, less the 16px of the Toggle's own -8px margin and 8px padding,
     puts their words 32px into the 80px gap, 48px short of the column
     beside. */
  ${({ $wide }) =>
    $wide &&
    "grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); --question-reach: 48px;"}
`

const List = styled.ul<{ $gap: number }>`
  display: flex;
  flex-direction: column;
  gap: ${({ $gap }) => $gap}px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
`

/** The open questions under their heading from 576px, 24px down. */
const HeadedList = styled(List)`
  margin-top: 24px;
`

/** Below 576px, the window onto the strip of open questions
 * (QuestionCarousel): out to the screen's edges, as the Senate and House
 * boxes are, and as tall as the question shown, so a long one elsewhere
 * leaves no gap. Clipped at its sides only, so a term's note can hang
 * below. Up and down stay the page's scroll; sideways is the drag. */
const Viewport = styled.div`
  margin: 16px calc(-1 * ${PHONE_GUTTER}) 0;
  /* Clipping alone still lets the questions side by side count toward the
     card's width; contained, the card keeps the page's. */
  contain: inline-size;
  overflow-x: clip;
  touch-action: pan-y;
  transition: height 250ms ease;

  &[data-dragging] {
    user-select: none;
    cursor: grabbing;
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

/** The questions side by side, one the window's width each, moved by a
 * transform: with the finger while dragged, eased to the next once let go.
 * Each the same height whatever its length, sized as the bill text's tray
 * is (Well in ConferenceText.tsx), so moving between questions doesn't move
 * the page. Its Senate and House boxes fill the rest of it, each text
 * scrolling within its box where it runs longer (AnswerText). */
const Strip = styled.ul`
  display: flex;
  align-items: flex-start;
  margin: 0;
  padding: 0;
  list-style: none;
  transition: transform 250ms ease;

  [data-dragging] > & {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }

  > li {
    flex: 0 0 100%;
    min-width: 0;
    display: flex;
    flex-direction: column;
    /* 60% of the window's height, at most 370px; half of it on a short
       screen (an iPhone SE's 667px), where 60% would leave little else in
       view, and at most 350px there. */
    height: min(60vh, 370px);
    @media (max-height: 700px) {
      height: min(50vh, 350px);
    }
    padding: 0 ${PHONE_GUTTER};
  }
`

/** The site's eyebrow, as the SENATE and HOUSE labels are (Eyebrow,
 * styles.ts), for a column: in a row with what follows it, such as a
 * count. */
const Label = styled(Eyebrow)`
  display: flex;
  align-items: baseline;
  gap: 8px;
`

const Count = styled.span`
  font-variant-numeric: tabular-nums;
  color: ${ink.faint};
`

/** The section's own headings (Overview, Open questions, Where the bills
 * agree): a smaller version of the section's title (CardTitle), as a card's
 * heading within it, any count beside it a step down. */
const SubHead = styled(Label)`
  && {
    font-family: var(--maple-font-heading);
    font-size: 1.125rem;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: normal;
    text-transform: none;
    /* A step lighter than the section's title. */
    color: var(--maple-text-body);
  }
  ${Count} {
    font-size: 0.875rem;
    font-weight: 400;
  }
`

/** One dot a question, centred under the Senate and House boxes, the one
 * shown in dark grey; tapping one shows its question. In the room already
 * under the boxes, and in its middle: the 8px they keep under themselves
 * (Answers) and the card's 24px padding below 768px (Frame), taken back
 * above and below, with 3px more each side of that. A sideways drag here
 * moves between questions, as anywhere on the card (DragArea). */
const Segments = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 3px 0;
  margin: -8px 0 -24px;
  touch-action: pan-y;
`

const Segment = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 32px;
  padding: 0;
  border: 0;
  background: none;

  &::before {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: ${line.strong};
  }
  &[aria-current]::before {
    background: ${ink.midheavy};
  }
`

/** Below 576px, the whole of the open questions' card, out over its padding
 * (Frame's 20px above, 24px below and PHONE_GUTTER at the sides), so a
 * sideways drag anywhere on it moves between the questions; up and down
 * is the page's. */
const DragArea = styled.div`
  margin: -20px calc(-1 * ${PHONE_GUTTER}) -24px;
  padding: 20px ${PHONE_GUTTER} 24px;
  touch-action: pan-y;
`

/** The open questions' heading, and at the far right of its line the way
 * on (Next). */
const HeadRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`

/** The way to the next question, round from the last to the first: a 44px
 * square to tap, reaching past the heading's line without making it
 * taller, its chevron's point in line with the card's content (the icon
 * draws it 7.5px inside its 20px box, so 19.5px inside the square). */
const Next = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  margin: -10px -19.5px -10px 0;
  padding: 0;
  border: 0;
  background: none;
  color: ${ink.mid};
`

/** Below 576px, the open questions, and under them the points where the
 * bills agree, each in a card of their own under the section's, as far
 * from it as the page's sections are from each other. */
const QuestionsFrame = styled(Frame)`
  margin-top: 1.5rem;
`

/** "Overview", left out below 576px, where the note above says what it is. */
const OverviewHead = styled(SubHead)`
  @media ${SHEET} {
    && {
      display: none;
    }
  }
`

/** Turned a quarter by the toggle it sits in, once that is open. */
const Chevron = styled.span`
  display: flex;
  flex-shrink: 0;
  transition: transform 150ms;
  [aria-expanded="true"] > &,
  [aria-expanded="true"] > * > & {
    transform: rotate(90deg);
  }
`

/** From 576px, how many of the open questions are open to start; the rest
 * are folded to their headings (Difference's defaultOpen). */
const OPEN_FIRST = 5

/** From 576px, an open question's number, after its chevron, its words 44px
 * in, where the boxes under them start (Answers). Its slot wide enough
 * (31px, with the 5px its chevron gives up at the card's edge, Toggle) for
 * a number of two figures, so every heading's words start at one line. Set
 * to its right, 6px short of the words, reaching left toward the chevron
 * for a number of two figures; one of a single figure 3px further from the
 * words (data-single). The heading's 8px gap after it is taken back. */
const QuestionNumber = styled.span`
  flex-shrink: 0;
  width: 31px;
  margin: 0 -8px 0 -9px;
  padding-right: 6px;
  text-align: right;
  /* In Lexend at 16px, the heading's size, and a half step lighter in
     colour, halfway between ink.mid and the heading's ink.midheavy, on its
     baseline (Toggle). */
  font-family: var(--maple-font-heading);
  font-size: 1rem;
  color: #595959;

  &[data-single] {
    padding-right: 9px;
  }
`

/** One open question: its heading, and both texts under it. From 576px its
 * heading folds them away and opens them again (Difference's listed), and
 * each text is cut after CLAMP_LINES until Show more (CutAnswer). */
const QuestionItem = styled.li`
  /* Out into the gap beside its column, two thirds as far as the grid lets
     a heading (Grid's --question-reach, 48px): 32px, heading and texts
     alike, so its texts end about where its heading's lines do and keep
     clear of the matches beside it. */
  --item-reach: calc(var(--question-reach, 0px) * 2 / 3);
  margin-right: calc(-1 * var(--item-reach));
`

/** A point's heading, pressed to open its two texts. The chevron carries the
 * hover; the words stay as they are. */
const Toggle = styled.button`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  /* Its column, and past it where the grid lets it (Grid's --question-reach). */
  width: calc(100% + var(--question-reach, 0px));
  /* In an open question, which reaches that far itself (QuestionItem), its
     width and the 8px either side its margins take back; beside the matches,
     half the grid's reach further (24px), past the boxes under it into the
     gap, so a heading a word too long keeps to fewer lines. */
  ${QuestionItem} > & {
    width: calc(100% + 16px + var(--question-reach, 0px) / 2);
  }
  margin: -4px -8px;
  padding: 4px 8px;
  background: none;
  border: 0;
  border-radius: 8px;
  text-align: left;
  /* The question in the card's Nunito, a step lighter than the texts under
     it. */
  font-family: var(--maple-font-body);
  font-weight: 400;
  font-size: 1rem;
  line-height: 1.35;
  color: ${ink.midheavy};

  ${Chevron} {
    margin-top: 1px;
    color: ${ink.faint};
  }
  &:hover ${Chevron} {
    color: ${ink.strong};
  }
  /* Its number, in another face and size, and its words on one baseline. */
  ${QuestionNumber}, ${QuestionNumber} + span {
    align-self: baseline;
  }

  /* In the mobile layout, where the texts under it come out to the card's
     edge (Answers), the open chevron's stroke in line with their edge: the
     icon draws it about 4px inside its box at 19px. */
  @media ${MOBILE_LAYOUT} {
    ${Chevron} {
      margin-left: -4px;
    }
  }
  /* From 576px, an open question's out at the card's content edge, in line
     with "Open questions" above it (the icon draws it about 5px inside its
     box), the room it gives up going to its number (QuestionNumber). */
  ${QuestionItem} > & ${Chevron} {
    margin-left: -5px;
  }
  /* From 576px, an open question's words at a resolved question's 16px; its
     number keeps its own size (QuestionNumber), and its chevron is drawn at
     19px whatever the text. */
  @media (min-width: 576px) {
    ${QuestionItem} > & {
      font-size: 1rem;
    }
  }
  /* Below 576px, in Lexend, as the page's headings are, and as wide as its
     margins make it: set at 100%, its -8px at each side would leave its
     words 16px short of the card's right edge. */
  @media ${SHEET} {
    width: auto;
    font-family: var(--maple-font-heading);
    font-size: 0.9375rem;
  }
`

/** The two chambers' cards, under an open question, with room under them
 * before the next question; closed, they and that room are gone. */
const Answers = styled.div`
  display: flex;
  gap: 14px;
  margin-top: 14px;
  margin-bottom: 8px;

  /* In line with the question's words, past its chevron (Toggle). */
  @media (min-width: 390px) {
    padding-left: 27px;
  }
  /* In the mobile layout, in line with the question's chevron rather than
     its words, for the width. */
  @media ${MOBILE_LAYOUT} {
    padding-left: 0;
  }
  /* From 576px, under an open question, at every width, in line with its
     heading's words, past its chevron (27px) and number (17px,
     QuestionNumber). */
  @media (min-width: 576px) {
    ${QuestionItem} > & {
      padding-left: 44px;
    }
  }
  /* Below 576px the two boxes meet, out to the screen's edges as the card
     is (phoneBleed), for the width. */
  @media ${SHEET} {
    gap: 0;
    margin-left: calc(-1 * ${PHONE_GUTTER});
    margin-right: calc(-1 * ${PHONE_GUTTER});
  }
  /* In the carousel, the rest of its slide's height (Strip), and no more:
     each text scrolls within its box instead (AnswerText). */
  ${Strip} > li > & {
    flex: 1;
    min-height: 0;
  }
`

/** Each chamber's text on its own surface, outlined in the chamber's ink. */
/** The Senate and House boxes' tints: the outcome chips' (outcomeInk in
 * input/tokens.ts), at 30% opacity. */
const ANSWER_TINT = {
  senate: "rgba(234, 241, 251, 0.3)",
  house: "rgba(251, 243, 227, 0.3)"
}

/** "Not in the bill" in each box: the House in the warm grey ink.muted was
 * before (#94938d), the Senate in its cool opposite, as light. */
const ABSENT_INK = { senate: "#919298", house: "#94938d" }

const Answer = styled.div<{
  $ink: string
  $silent?: boolean
  $tint?: string
}>`
  flex: 1 1 0;
  /* Its label, its text and, shown whole, Show less at its foot (LessToggle),
     so the two boxes' line up. */
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 16px;
  background: ${({ $tint }) => $tint ?? "var(--maple-surface-base)"};
  border: 1px
    ${({ $silent, $ink }) =>
      $silent ? `dashed ${line.strong}` : `solid ${$ink}`};
  border-radius: var(--maple-radius-xl);

  /* Tighter in the mobile layout, so the words have more of the width. */
  @media ${MOBILE_LAYOUT} {
    padding: 10px;
  }
  /* Below 576px, each half its tint and the faint rules above and below
     it, its words as far in as the page's at the screen's edges, and less
     either side of the middle, for their lines. */
  @media ${SHEET} {
    ${Answers} > & {
      padding: 10px ${PHONE_GUTTER};
      border: 0;
      /* Ruled above and below, faintly (4% black), so each box's edge holds
         on the card's white; fainter still (2%) where the two meet. */
      border-block: 1px solid rgba(0, 0, 0, 0.04);
      border-radius: 0;
    }
    ${Answers} > &:first-child {
      padding-right: 8px;
      border-right: 1px solid rgba(0, 0, 0, 0.02);
    }
    ${Answers} > &:last-child {
      padding-left: 14px;
      border-left: 1px solid rgba(0, 0, 0, 0.02);
    }
  }
  /* In the carousel, its label held at the top and its text the rest of its
     height, scrolling there (AnswerText). */
  ${Strip} & {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
`

const Chamber = styled(Label)<{ $ink: string }>`
  color: ${({ $ink }) => $ink};
`

/** From 576px, how many lines of a chamber's text show under an open
 * question before Show more (CutAnswer). */
const CLAMP_LINES = 5

/** Below 576px, what scrolls within its own box: a chamber's text in the
 * carousel (AnswerText). Only one that runs past its box (data-more,
 * measured in ChamberAnswers) scrolls at all, so one that fits keeps still
 * and whole, with no fade. No scrollbar to take its width: its edges say
 * it goes on. Its foot fades out over 24px, over the 16px of its own room
 * under the last line, so that can be scrolled clear of the fade; once
 * scrolled (data-scrolled, set as it scrolls), its top fades too, over
 * 16px. */
const scrollFades = css`
  overflow-y: hidden;
  touch-action: pan-y;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
  &[data-more] {
    overflow-y: auto;
    padding-bottom: 16px;
    -webkit-mask-image: linear-gradient(
      to bottom,
      #000 calc(100% - 24px),
      transparent
    );
    mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent);
  }
  &[data-more][data-scrolled] {
    -webkit-mask-image: linear-gradient(
      to bottom,
      transparent,
      #000 16px,
      #000 calc(100% - 24px),
      transparent
    );
    mask-image: linear-gradient(
      to bottom,
      transparent,
      #000 16px,
      #000 calc(100% - 24px),
      transparent
    );
  }
`

/** Faint italic is for the bare fallback alone: an absence, not content. */
const AnswerText = styled.p<{ $absent: boolean; $absentInk?: string }>`
  margin: 2px 0 0;
  /* In the card's Nunito, as its chamber's label (Label) and the question
     over it (Toggle) are: 13px, 12.5px below 576px, 12px below 390px. At
     the size and weight of the points where the bills agree beside it
     (RowTitle), its lines a little closer (1.4), as a block of text. */
  font-family: var(--maple-font-body);
  font-weight: 500;
  font-size: 0.8125rem;
  line-height: 1.4;
  color: ${({ $absent, $absentInk }) =>
    $absent ? $absentInk ?? ink.faint : ink.strong};
  font-style: ${({ $absent }) => ($absent ? "italic" : "normal")};

  /* Below 576px, where each text has half the screen, a half step smaller,
     12.5px, its lines a little closer, and long words break across lines (in
     English, from the page's lang) so the lines fill more evenly. */
  @media ${SHEET} {
    font-size: 0.78125rem;
    line-height: 1.4;
    hyphens: auto;
  }
  /* Smaller again below 390px: 12px. After the rule above, so it wins. */
  @media (max-width: 389.98px) {
    font-size: 0.75rem;
  }
  /* In the carousel, a text longer than its box scrolls within it, under
     the label (scrollFades, ChamberAnswers), so what has gone up passes
     softly under the label. Up and down only: a sideways drag is the
     carousel's (Viewport). */
  ${Strip} & {
    flex: 1;
    min-height: 0;
    ${scrollFades}
  }
`

/** From 576px, Show more on the last line of a text cut short, and Show
 * less on the last line of one shown whole (CutAnswer): at the line's far
 * right, at the words' size, weight 600, in MAPLE blue, as the Public Input
 * cards' Show more is (ClampedText). Floated, so it takes the line's end
 * where there is room on it, and the next line's end where there is not. */
const MoreToggle = styled.button`
  float: right;
  margin-left: 8px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: ${brand.fill};
  &:hover {
    color: ${red.hover};
  }

  /* While the cut is measured, run on after the words, so its width, its
     8px and the "…" before it are read as one (cutAt). */
  [data-tail] > & {
    float: none;
  }
`

/** A chamber's text under an open question from 576px (CutAnswer), holding
 * its Show more however that falls, so it never hangs out of the box. */
const CutText = styled(AnswerText)`
  display: flow-root;
`

/** Under a text shown whole, at its box's foot and right: the two boxes the
 * same height, the two Show less on one line, under the longer text's last
 * line. */
const LessToggle = styled(MoreToggle)`
  align-self: flex-end;
  margin-top: auto;
  padding-top: 4px;
  /* At the words' size, as Show more is inside them: under them, it would
     take the box's larger one. */
  font-size: 0.8125rem;
`

/** Below 576px, the points where the bills agree in their own card. Folded,
 * four of them and half the fifth (its height measured,
 * ConferenceDifferences), the fifth fading out over its last 40px, to say
 * there are more; the rest wait for Show all (AgreeToggle). */
const AgreeList = styled(List)`
  &[data-folded] {
    overflow: hidden;
    -webkit-mask-image: linear-gradient(
      to bottom,
      #000 calc(100% - 40px),
      transparent
    );
    mask-image: linear-gradient(to bottom, #000 calc(100% - 40px), transparent);
  }
`

/** Under the points where the bills agree, Show all, and once open Show
 * less: a pill centred under the list, in the flow rather than over a fade,
 * so it covers none of the points. Its words in Lexend, the card's own
 * heading face, and its edge much lighter (10%), quieter than the points
 * above it. */
const AgreeToggle = styled.button`
  display: flex;
  align-items: center;
  margin: 12px auto 0;
  padding: 6px 16px;
  border: 1px solid rgba(0, 0, 0, 0.1);
  border-radius: 9999px;
  background: var(--maple-surface-base);
  font-family: var(--maple-font-heading);
  font-size: 0.875rem;
  font-weight: 500;
  color: ${ink.midheavy};
  &:hover {
    background: rgba(0, 0, 0, 0.03);
  }
`

/** A resolved question's heading, with how it was resolved under it and its
 * outcome beside, falling below on a narrow screen. */
const ToggleHead = styled.span`
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px 16px;
  min-width: 0;
`

const ToggleText = styled.span`
  display: flex;
  flex: 1 1 320px;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

const ResolutionLine = styled.span`
  /* Nunito, as the card, under the question's Lexend (Toggle). */
  font-family: var(--maple-font-body);
  max-width: 72ch;
  font-weight: 400;
  font-size: 0.875rem;
  line-height: 1.5;
  color: ${ink.mid};
`

const OutcomeMarks = styled.span`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

/** A resolved question opened: the two bills, then the law, then why it
 * matters. */
const Opened = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 14px;

  @media (min-width: 390px) {
    padding-left: 27px;
  }
  & > ${Answers} {
    margin: 0;
    padding: 0;
  }
`

/** The law's card, beside the bills' in shape. */
const Law = styled(Answer)`
  flex: none;
  background: ${lawInk.tint};
`

/** The 4px under it as padding: the eyebrow's m-0 holds its margins at 0. */
const LawLabel = styled(Label)`
  justify-content: space-between;
  flex-wrap: wrap;
  align-items: center;
  padding-bottom: 4px;
  color: ${lawInk.fill};
`

const Why = styled.p`
  margin: 0;
  padding: 12px 14px;
  font-size: 0.875rem;
  line-height: 1.55;
  color: ${ink.strong};
  background: ${wash.default};
  border-radius: 12px;
`

/** A span rather than a button, so a term of several words breaks across
 * lines like the sentence around it. */
const TermText = styled.span`
  position: relative;
  cursor: default;
  text-decoration: underline dotted ${line.strong};
  text-underline-offset: 4px;
`

const Note = styled.span<{ $up: boolean }>`
  position: absolute;
  left: 0;
  ${({ $up }) =>
    $up ? "bottom: 100%; margin-bottom: 8px;" : "top: 100%; margin-top: 8px;"}
  /* Under the sticky title and tabs, as the menus are (input/menu.tsx). */
  z-index: 12;
  display: block;
  width: 320px;
  max-width: 80vw;
  padding: 14px;
  background: var(--maple-surface-base);
  border: 1px solid ${line.strong};
  border-radius: 8px;
  box-shadow: ${shadow.popover};
  pointer-events: none;
  text-align: left;
  font-style: normal;
`

/** The 8px under it as padding, as LawLabel's. */
const NoteTitle = styled(Label).attrs({ as: "span" })`
  padding-bottom: 8px;
  letter-spacing: 0.07em;
`

const NoteLine = styled.span`
  display: flex;
  gap: 8px;
  margin-top: 6px;
  font-size: 0.8125rem;
  line-height: 1.55;
  color: ${ink.strong};
  &:first-of-type {
    margin-top: 0;
  }
`

const Yours = styled.p`
  margin: 48px 0 0;
  font-size: 0.875rem;
  line-height: 1.6;
  color: ${ink.strong};

  & > svg {
    display: inline;
    vertical-align: -2px;
    margin-right: 8px;
    color: ${caution};
  }
`

const ShareLink = styled.button`
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 0;
  background: none;
  border: 0;
  font-weight: 600;
  color: ${brand.ink};
  text-decoration: underline dotted;
  text-underline-offset: 4px;
  &:hover {
    color: ${brand.fill};
  }
  svg {
    align-self: center;
    margin: 0;
    color: currentColor;
  }
`

const OnRecord = styled.span`
  font-weight: 600;
  color: ${positive};
`

const RowToggle = styled.button`
  display: flex;
  align-items: flex-start;
  gap: 6px;
  width: 100%;
  padding: 5px 0;
  background: none;
  border: 0;
  text-align: left;
  /* The mockup's buttons are medium, and the title takes it. */
  font-weight: 500;

  ${Chevron} {
    margin-top: 2px;
    color: ${line.strong};
  }
  &:hover ${Chevron} {
    color: ${ink.faint};
  }
`

const Marks = styled.span`
  display: flex;
  flex-shrink: 0;
  align-items: flex-start;
  gap: 10px;
`

const Tick = styled.span`
  display: flex;
  justify-content: center;
  width: 18px;
  margin-top: 3px;
  color: ${yea};
`

/** A point's title and explanation below 576px, at the open questions'
 * texts' size there (AnswerText): 12.5px, 12px below 390px. */
const phoneRowText = css`
  @media ${SHEET} {
    font-size: 0.78125rem;
  }
  @media (max-width: 389.98px) {
    font-size: 0.75rem;
  }
`

const RowTitle = styled.span`
  flex: 1 1 auto;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: ${ink.strong};
  ${phoneRowText}
`

/** A point's explanation, under its title, past the chevron and the tick. */
const RowBody = styled.p`
  margin: 0;
  padding: 0 0 12px 49px;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: ${ink.mid};
  ${phoneRowText}
`

/** The groups a resolved conference's questions fall in: which chambers'
 * bills took each one up. */
const GROUPS = ["both", "house", "senate", "neither"] as const

const Sub = styled.p`
  margin: -12px 0 0;
  max-width: 68ch;
  font-size: 0.875rem;
  line-height: 1.6;
  color: ${ink.mid};
`

const Filters = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const FiltersLabel = styled.span`
  margin-right: 4px;
  font-size: 0.8125rem;
  color: ${ink.mid};
`

const Group = styled.section`
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const GroupHead = styled.div`
  h3 {
    margin: 0;
    font-family: var(--maple-font-heading);
    font-weight: 500;
    font-size: 1.0625rem;
    color: ${ink.strong};
  }
  p {
    margin: 2px 0 0;
    max-width: 70ch;
    font-size: 0.875rem;
    color: ${ink.mid};
  }
`

const KeptChip = styled(Chip)`
  color: ${yea};
  background: ${keptTint};
`

const Settled = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 12px;
    align-items: start;
    padding-block: 12px;
    border-top: 1px solid ${line.default};
  }
  li:first-child {
    border-top: 0;
  }
`

const SettledWhat = styled.span`
  display: block;
  font-weight: 600;
  font-size: 0.9375rem;
  color: ${ink.strong};
`

const SettledNote = styled.span`
  display: block;
  font-size: 0.875rem;
  line-height: 1.55;
  color: ${ink.mid};
`

/**
 * What the two chambers still disagree on, with the points where their texts
 * already match beside it: written by people, set out as the mockup's "What
 * needs to be resolved?". Left out where a conference has neither.
 */
export function ConferenceDifferences({
  conference,
  gist,
  differences,
  similarities,
  conferees,
  onShare,
  posted,
  resolved,
  filter,
  onFilter
}: {
  /** Whose texts the overview compares, and when it was last checked. */
  conference: ConferenceSummary
  gist: string | null
  differences: DifferenceView[]
  similarities: SimilarityView[]
  conferees: ConfereeView[]
  /** Offered beside the reader's own legislator while input is taken. */
  onShare?: () => void
  /** The reader is already on the record. */
  posted: boolean
  /** Once the report is filed: the questions say how the law resolved them,
   * and which to show is shared with the resolution's bar. */
  resolved: boolean
  filter: OutcomeFilter
  onFilter: (f: OutcomeFilter) => void
}) {
  const { t } = useTranslation("conferences")
  const body = useRef<HTMLDivElement>(null)
  // The mockup's container query: below 720px the matches are left out.
  const wide = useWide(body, 720)
  const yours = (
    <YourLegislators conferees={conferees} onShare={onShare} posted={posted} />
  )
  // Below 576px the open questions come one at a time (QuestionCarousel),
  // each as the list's are wider.
  const phone = useMatches(SHEET)
  // Below 576px, the points where the bills agree, in their own card, folded
  // past five to four points and half the fifth (AgreeList) until Show all
  // (AgreeToggle). The fold measured before it is drawn, and again as any
  // point changes height, opened, folded or rewrapped at a new width, so an
  // opened point grows the card rather than slipping under the fade.
  const agreeList = useRef<HTMLUListElement>(null)
  const [agreeAll, setAgreeAll] = useState(false)
  const agreeFolds = similarities.length > 5
  useLayoutEffect(() => {
    const l = agreeList.current
    if (!l) return
    const fit = () => {
      const fifth = l.children[4] as HTMLElement | undefined
      l.style.maxHeight =
        fifth && agreeFolds && !agreeAll
          ? `${
              fifth.getBoundingClientRect().top -
              l.getBoundingClientRect().top +
              fifth.offsetHeight / 2
            }px`
          : ""
    }
    fit()
    // The points, not the list: the list's own height is what fit sets.
    const ro = new ResizeObserver(fit)
    Array.from(l.children).forEach(point => ro.observe(point))
    return () => ro.disconnect()
  }, [phone, resolved, similarities, agreeFolds, agreeAll])
  const questions = (
    <Grid $wide={wide}>
      <div>
        {phone ? (
          // Afresh for each conference, from its first question.
          <QuestionCarousel key={conference.id} differences={differences} />
        ) : (
          <>
            {/* Named and counted as the matches beside them are. */}
            <SubHead id="open-questions">
              {t("decided.open")}
              <Count>{differences.length}</Count>
            </SubHead>
            {/* 34px apart, so each question, heading and texts, reads as
                one. All of them, the first OPEN_FIRST open to start and the
                rest folded to their headings. */}
            <HeadedList $gap={34} aria-labelledby="open-questions">
              {differences.map((d, i) => (
                <Difference
                  key={d.heading}
                  d={d}
                  listed
                  defaultOpen={i < OPEN_FIRST}
                  n={i + 1}
                />
              ))}
            </HeadedList>
          </>
        )}
        {yours}
      </div>
      {wide && similarities.length > 0 && (
        <div>
          <SubHead>
            {t("decided.match")}
            <Count>{similarities.length}</Count>
          </SubHead>
          <List $gap={2}>
            {similarities.map(s => (
              <Similarity key={s.heading} s={s} />
            ))}
          </List>
        </div>
      )}
    </Grid>
  )

  return (
    <>
      <Frame aria-labelledby="decided-q">
        {/* The heading scrolls with the section, as the other sections'
          headings do, rather than holding under the tabs. */}
        <CardTitle id="decided-q" className="mb-0">
          {t(resolved ? "resolved.list_title" : "decided.title")}
        </CardTitle>
        <Body ref={body}>
          {/* On the whole section, not one part of it, so above them all. */}
          {!resolved && <AnalysisDisclosure conference={conference} />}
          {gist && (
            <Grid $wide={wide}>
              <Gist>
                <OverviewHead>{t("decided.overview")}</OverviewHead>
                <div>
                  <ReactMarkdown
                    components={{
                      a: ({ node: _node, ...props }) => (
                        <DottedLink
                          {...props}
                          target="_blank"
                          rel="noopener noreferrer"
                        />
                      )
                    }}
                  >
                    {gist}
                  </ReactMarkdown>
                </div>
              </Gist>
            </Grid>
          )}
          {resolved ? (
            <Resolved
              differences={differences}
              similarities={similarities}
              filter={filter}
              onFilter={onFilter}
              yours={yours}
            />
          ) : (
            !phone && questions
          )}
        </Body>
      </Frame>
      {!resolved && phone && (
        <QuestionsFrame aria-labelledby="open-questions">
          {questions}
        </QuestionsFrame>
      )}
      {!resolved && phone && similarities.length > 0 && (
        <QuestionsFrame aria-labelledby="bills-agree">
          <SubHead id="bills-agree">
            {t("decided.match")}
            <Count>{similarities.length}</Count>
          </SubHead>
          <AgreeList
            ref={agreeList}
            id="bills-agree-list"
            $gap={2}
            data-folded={(agreeFolds && !agreeAll) || undefined}
          >
            {similarities.map((s, i) => {
              // Folded, the fifth on are under the fade or past it: out of
              // reach, and closed afresh each time the list folds, so one
              // opened while it was all shown folds back closed.
              const under = agreeFolds && i >= 4
              return (
                <Similarity
                  key={under ? `${s.heading}-${agreeAll}` : s.heading}
                  s={s}
                  away={under && !agreeAll}
                />
              )
            })}
          </AgreeList>
          {agreeFolds && (
            <AgreeToggle
              type="button"
              aria-expanded={agreeAll}
              aria-controls="bills-agree-list"
              onClick={() => setAgreeAll(x => !x)}
            >
              {t(agreeAll ? "decided.show_less" : "decided.show_all")}
            </AgreeToggle>
          )}
        </QuestionsFrame>
      )}
    </>
  )
}

/**
 * Below 576px, the open questions one at a time, each whole, round and
 * round: after the last comes the first, as if beside it. A sideways drag
 * moves between them, following the finger, and a tap on one of the dots
 * under them picks one; the heading says which is shown, of how many. Let
 * go past a fifth of the width, or flicked, it moves on; short of that, it
 * eases back.
 */
function QuestionCarousel({ differences }: { differences: DifferenceView[] }) {
  const { t } = useTranslation("conferences")
  const n = differences.length
  const loops = n > 1
  // The questions with a copy of the last before them and of the first
  // after, so the strip passes from either end to the other as from one
  // question to the next. Where it stands: 1 to n on the questions, 0 or
  // n + 1 on a copy, only on its way round.
  const slides = loops
    ? [differences[n - 1], ...differences, differences[0]]
    : differences
  const [pos, setPos] = useState(loops ? 1 : 0)
  const at = pos < slides.length ? pos : loops ? 1 : 0
  const current = loops ? (at - 1 + n) % n : 0
  // Without motion there is no easing onto a copy, so a step lands on the
  // question itself.
  const still = useMatches("(prefers-reduced-motion: reduce)")
  // The drag under way: where it began, how far it has come, and how fast
  // it was last going, for a flick.
  const drag = useRef<{
    id: number
    start: number
    x: number
    y: number
    on: boolean
    dx: number
    lastX: number
    lastT: number
    v: number
  }>(undefined)
  // A drag let go over a button is not a press of it.
  const dragged = useRef(false)
  const viewport = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLUListElement>(null)
  // Set straight on the strip as the finger moves rather than through a
  // render of every question, so the drag keeps up with it.
  const place = (i: number, dx = 0) => {
    if (strip.current)
      strip.current.style.transform = dx
        ? `translateX(calc(${-i * 100}% + ${dx}px))`
        : `translateX(${-i * 100}%)`
  }
  // To `to` with no move to see: the ease off, the strip laid out there,
  // the ease back on.
  const jump = (to: number) => {
    const s = strip.current
    if (s) {
      s.style.transition = "none"
      place(to)
      s.getBoundingClientRect()
      s.style.transition = ""
    }
    setPos(to)
  }
  // Where a step from here starts: on a copy, still easing onto it, from
  // the question it copies, so a quick second step or drag goes on from
  // there.
  const from = () => {
    if (!loops || (at !== 0 && at !== n + 1)) return at
    const real = at === 0 ? n : 1
    jump(real)
    return real
  }
  const go = (to: number) => {
    const p = !loops ? 0 : still ? ((to - 1 + n) % n) + 1 : to
    place(p)
    setPos(p)
  }

  // The window takes the shown question's height, as it changes.
  const [height, setHeight] = useState<number>()
  useEffect(() => {
    const el = viewport.current?.querySelector<HTMLElement>(
      `:scope > ul > li:nth-child(${at + 1})`
    )
    if (!el) return
    const measure = () => setHeight(el.offsetHeight)
    measure()
    const resized =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(measure)
        : undefined
    resized?.observe(el)
    return () => resized?.disconnect()
  }, [at])

  const letGo = () => {
    const g = drag.current
    drag.current = undefined
    if (!g?.on) return
    dragged.current = true
    const w = viewport.current?.clientWidth ?? 1
    // A quick flick moves on however short; 0.4px a millisecond is a flick.
    const next =
      g.dx < 0 && (g.dx < -w / 5 || g.v < -0.4)
        ? g.start + 1
        : g.dx > 0 && (g.dx > w / 5 || g.v > 0.4)
        ? g.start - 1
        : g.start
    // The ease back on with the move, in the same frame, so it eases.
    viewport.current?.removeAttribute("data-dragging")
    go(next)
  }

  return (
    <>
      {/* A sideways drag anywhere on the card moves between the questions;
          the words in it are left to select. */}
      <DragArea
        onPointerDown={e => {
          if (e.button !== 0) return
          dragged.current = false
          drag.current = {
            id: e.pointerId,
            start: from(),
            x: e.clientX,
            y: e.clientY,
            on: false,
            dx: 0,
            lastX: e.clientX,
            lastT: e.timeStamp,
            v: 0
          }
        }}
        onPointerMove={e => {
          const g = drag.current
          if (!g || g.id !== e.pointerId) return
          const mx = e.clientX - g.x
          if (!g.on) {
            const my = e.clientY - g.y
            if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
            // Up or down is the page's scroll, not a drag.
            if (Math.abs(my) >= Math.abs(mx)) {
              drag.current = undefined
              return
            }
            g.on = true
            viewport.current?.setAttribute("data-dragging", "")
            e.currentTarget.setPointerCapture(e.pointerId)
            window.getSelection()?.removeAllRanges()
          }
          // A lone question gives a third as far, with nowhere to go.
          g.dx = loops ? mx : mx / 3
          g.v = (e.clientX - g.lastX) / Math.max(e.timeStamp - g.lastT, 1)
          g.lastX = e.clientX
          g.lastT = e.timeStamp
          place(g.start, g.dx)
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onClickCapture={e => {
          if (!dragged.current) return
          dragged.current = false
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <HeadRow>
          {/* Named as the matches beside them are, and counted from the
              question shown, "1 of 5". */}
          <SubHead id="open-questions">
            {t("decided.open")}
            <Count>
              {loops ? t("decided.position", { n: current + 1, count: n }) : n}
            </Count>
          </SubHead>
          {/* The one tap that moves on, round from the last to the first;
              otherwise a drag does, so the words can be selected. */}
          {loops && (
            <Next
              type="button"
              aria-label={t("decided.next")}
              onClick={() => go(from() + 1)}
            >
              <ChevronRight size={20} />
            </Next>
          )}
        </HeadRow>
        <Viewport ref={viewport} style={{ height }}>
          <Strip
            ref={strip}
            aria-labelledby="open-questions"
            style={{ transform: `translateX(${-at * 100}%)` }}
            // Eased onto a copy, the question it copies takes its place.
            onTransitionEnd={e => {
              if (e.target !== e.currentTarget || !loops) return
              if (at === 0) jump(n)
              else if (at === n + 1) jump(1)
            }}
          >
            {slides.map((d, i) => (
              <Difference
                key={
                  loops && (i === 0 || i === n + 1) ? `copy-${i}` : d.heading
                }
                d={d}
                away={i !== at}
              />
            ))}
          </Strip>
        </Viewport>
        {loops && (
          <Segments>
            {differences.map((d, i) => (
              <Segment
                key={d.heading}
                type="button"
                aria-label={t("decided.question_n", { n: i + 1 })}
                aria-current={i === current || undefined}
                onClick={() => {
                  from()
                  go(i + 1)
                }}
              />
            ))}
          </Segments>
        )}
      </DragArea>
    </>
  )
}

function Difference({
  d,
  away = false,
  listed = false,
  defaultOpen = true,
  n
}: {
  d: DifferenceView
  /** In the carousel, out of view: out of reach of the keyboard and screen
   * readers too. */
  away?: boolean
  /** From 576px, in the list: its heading, after a chevron, folds its texts
   * away and opens them again, as dev's does; its texts cut after
   * CLAMP_LINES, with Show more (CutAnswer). In the carousel, always open
   * and whole. */
  listed?: boolean
  /** Open to start, as the list's first OPEN_FIRST are. */
  defaultOpen?: boolean
  /** From 576px, its number in the list, after its chevron (QuestionNumber). */
  n?: number
}) {
  const { t } = useTranslation("conferences")
  const [open, setOpen] = useState(defaultOpen)
  return (
    <QuestionItem inert={away}>
      {listed ? (
        <Toggle aria-expanded={open} onClick={() => setOpen(o => !o)}>
          <Chevron>
            <ChevronRight size={19} />
          </Chevron>
          {n !== undefined && (
            <QuestionNumber data-single={n < 10 || undefined}>
              {t("decided.question_number", { n })}
            </QuestionNumber>
          )}
          <span>{d.heading}</span>
        </Toggle>
      ) : (
        <Toggle as="div">
          <span>{d.heading}</span>
        </Toggle>
      )}
      {(!listed || open) && <ChamberAnswers d={d} clamp={listed} />}
    </QuestionItem>
  )
}

/** A text's next sentence, from its start: one ends at . ! or ? after a
 * small letter, a digit, a bracket or a quote, and before a capital, an
 * opening bracket or quote, or §, so "G.L." and "c. 93A", as the texts cite
 * the law, run on. */
const SENTENCE = /^[\s\S]*?[a-z0-9)\]"”’][.!?]["”’)]?(?=\s+[A-Z(“"‘§])/

/** A text in its lines: each a sentence, and after it whatever follows it in
 * brackets, such as its citation of the bill, which runs on after it. */
const lines = (text: string) => {
  const out: { sentence: string; after: string[] }[] = []
  let rest = text
  let m: RegExpMatchArray | null
  const add = (s: string) =>
    out.length && s.startsWith("(")
      ? out[out.length - 1].after.push(s)
      : out.push({ sentence: s, after: [] })
  while ((m = rest.match(SENTENCE))) {
    add(m[0])
    rest = rest.slice(m[0].length).trimStart()
  }
  if (rest) add(rest)
  // A first sentence of one word, such as "Yes." or "Banned.", runs on into
  // the next rather than standing on a line alone.
  const [first, next] = out
  if (next && !first.after.length && !/\s/.test(first.sentence))
    out.splice(0, 2, {
      sentence: `${first.sentence} ${next.sentence}`,
      after: next.after
    })
  return out
}

/** A part of a text (Split). Below 576px on a line of its own, half a line
 * under the part before; from 576px run on after it, a space between, the
 * text one paragraph. */
const Sentence = styled.span`
  display: block;
  & + & {
    margin-top: 0.5em;
  }

  @media (min-width: 576px) {
    display: inline;
  }
`

/** A chamber's text by its sentences (lines), each with its brackets after
 * it and its terms marked: below 576px a sentence a line, from 576px one
 * paragraph (Sentence). */
function Split({
  text,
  notes,
  tail
}: {
  text: string
  notes: Record<string, string[]>
  /** Run on at the end of the last line (CutAnswer's Show more). */
  tail?: ReactNode
}) {
  const parts = lines(text)
  return (
    <>
      {parts.map(({ sentence, after }, i) => (
        <Fragment key={i}>
          {/* Between two run on (from 576px); at the start of a line of
              its own, below 576px, the page draws it as nothing. */}
          {i > 0 && " "}
          <Sentence>
            <Marked text={sentence} notes={notes} />
            {after.map((a, j) => (
              <Fragment key={j}>
                {" "}
                <Marked text={a} notes={notes} />
              </Fragment>
            ))}
            {i === parts.length - 1 && tail}
          </Sentence>
        </Fragment>
      ))}
    </>
  )
}

/** Each chamber's text in its own card. A chamber whose bill was silent is
 * drawn as an absence, even where its text says what it lacked. */
function ChamberAnswers({
  d,
  clamp = false
}: {
  d: DifferenceView
  /** From 576px, under an open question: each text cut after CLAMP_LINES,
   * with Show more run on where it runs past (CutAnswer). */
  clamp?: boolean
}) {
  const { t } = useTranslation("conferences")
  const { addressedBy } = d
  // From 576px, both texts shown whole or both cut, as one (CutAnswer).
  const [shown, setShown] = useState(false)
  // In the carousel, whether each text runs past its box (scrollFades'
  // data-more), its own room under the last line not counted, so one that
  // fits keeps still, with no fade; again as the box changes size. Written
  // straight to the text, not through state.
  const pair = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const texts = pair.current?.querySelectorAll<HTMLElement>("[data-answer]")
    if (!texts?.length || typeof ResizeObserver !== "function") return
    const mark = (p: HTMLElement) => {
      const room = parseFloat(getComputedStyle(p).paddingBottom) || 0
      const more = p.scrollHeight - room > p.clientHeight + 1
      p.toggleAttribute("data-more", more)
      if (!more) {
        p.scrollTop = 0
        p.removeAttribute("data-scrolled")
      }
    }
    const resized = new ResizeObserver(entries =>
      entries.forEach(e => mark(e.target as HTMLElement))
    )
    texts.forEach(p => {
      mark(p)
      resized.observe(p)
    })
    return () => resized.disconnect()
  }, [])
  return (
    <Answers ref={pair}>
      {CHAMBERS.map(chamber => {
        const key = chamber === "Senate" ? "senate" : "house"
        const text = d[key]
        // Before a report nothing says which bills took a question up.
        const absent =
          !!addressedBy && addressedBy !== "both" && addressedBy !== key
        const answerText = (
          <AnswerText
            $absent={!text}
            $absentInk={ABSENT_INK[key]}
            data-answer=""
            // In the carousel, where a long text scrolls in its box, whether
            // it has been, for its top's fade; set straight on it as it
            // scrolls rather than through a render.
            onScroll={e =>
              e.currentTarget.toggleAttribute(
                "data-scrolled",
                e.currentTarget.scrollTop > 0
              )
            }
          >
            {text ? (
              <Split text={text} notes={d.notes} />
            ) : (
              t("decided.not_in_bill")
            )}
          </AnswerText>
        )
        return (
          <Answer
            key={chamber}
            $ink={chamberInk[chamber]}
            $silent={absent}
            $tint={absent ? undefined : ANSWER_TINT[key]}
          >
            <Chamber $ink={absent ? ink.mid : chamberInk[chamber]}>
              {t(key)}
            </Chamber>
            {clamp && text ? (
              <CutAnswer
                text={text}
                notes={d.notes}
                shown={shown}
                setShown={setShown}
              />
            ) : (
              answerText
            )}
          </Answer>
        )
      })}
    </Answers>
  )
}

/**
 * Where to cut `text`, as `el` shows it whole with its tail ([data-tail],
 * "…" and Show more) run on at its end, so that it ends within `max` lines
 * with the tail beside it on the last, running up to it as text overflowing
 * its line would: the index in `text` after the last character that fits,
 * or null where all of it fits within `max` lines. Read from where each
 * character is drawn, so it holds for the text's own breaks between
 * sentences and its terms.
 */
function cutAt(el: HTMLElement, text: string, max: number): number | null {
  const tail = el.querySelector("[data-tail]")
  // The tail's width as its parts', the "…", Show more and the room
  // between, however the tail itself falls across lines as measured.
  const dots = tail?.querySelector("[data-dots]")
  const more = tail?.querySelector("button")
  const room =
    (dots?.getBoundingClientRect().width ?? 0) +
    (more
      ? more.getBoundingClientRect().width +
        parseFloat(getComputedStyle(more).marginLeft)
      : 0)
  const range = document.createRange()
  const chars: { letter: string; r: DOMRect }[] = []
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    if (tail?.contains(node)) continue
    const t = node as Text
    for (let i = 0; i < t.length; i++) {
      range.setStart(t, i)
      range.setEnd(t, i + 1)
      chars.push({ letter: t.data[i], r: range.getBoundingClientRect() })
    }
  }
  // The lines, by where their characters stand.
  const tops: number[] = []
  for (const { r } of chars)
    if (r.width && (!tops.length || r.top > tops[tops.length - 1] + 2))
      tops.push(r.top)
  if (tops.length <= max) return null
  const last = tops[max - 1]
  const right =
    el.getBoundingClientRect().right -
    parseFloat(getComputedStyle(el).paddingRight) -
    room
  // How many characters are drawn before the last line ends, or on it short
  // of the tail.
  let end = 0
  for (let j = 0; j < chars.length; j++) {
    const { r } = chars[j]
    if (!r.width) continue
    if (r.top > last + 2 || (r.top > last - 2 && r.right > right)) break
    end = j + 1
  }
  // As many of the text's letters, spaces aside: the page draws no space
  // between one sentence's line and the next.
  let letters = 0
  for (let j = 0; j < end; j++) if (/\S/.test(chars[j].letter)) letters++
  let k = 0
  for (; k < text.length && letters > 0; k++) if (/\S/.test(text[k])) letters--
  return k
}

/**
 * From 576px, a chamber's text under an open question. Past CLAMP_LINES it
 * stops on that line's last, running up to Show more at the line's far
 * right as text overflowing its line would, "…" where it is cut (none if
 * the cut ends a sentence), 8px before Show more. Shown whole, Show less
 * at the far right of its last line. Measured as laid out, before it is
 * drawn, again as its width changes and once the page's fonts have come.
 */
function CutAnswer({
  text,
  notes,
  shown,
  setShown
}: {
  text: string
  notes: Record<string, string[]>
  /** Shown whole: the question's two texts together (ChamberAnswers), so
   * Show more or Show less on either opens or cuts both. */
  shown: boolean
  setShown: (shown: boolean) => void
}) {
  const { t } = useTranslation("conferences")
  const ref = useRef<HTMLParagraphElement>(null)
  // Undefined while to be measured, the text whole; null where it all fits;
  // else where to cut it.
  const [cut, setCut] = useState<number | null>()
  useLayoutEffect(() => {
    if (cut !== undefined || shown) return
    const el = ref.current
    if (el) setCut(cutAt(el, text, CLAMP_LINES))
  }, [cut, shown, text])
  // Measured again at a new width, which rewraps the text, and once the
  // page's fonts have come, as a first measure in a stand-in font cuts in
  // the wrong place.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let live = true
    document.fonts?.ready.then(() => live && setCut(undefined))
    if (typeof ResizeObserver !== "function")
      return () => {
        live = false
      }
    let width = el.clientWidth
    const resized = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      setCut(undefined)
    })
    resized.observe(el)
    return () => {
      live = false
      resized.disconnect()
    }
  }, [])
  const cutShort = typeof cut === "number" && !shown
  // Cut where a sentence ends, as the text's own sentences end (SENTENCE),
  // with nothing after; anywhere else, "…", with no stop or comma left
  // hanging before it, so "(G.L." cut after its "G." reads "(G…".
  const endsSentence =
    cutShort &&
    /[a-z0-9)\]"”’][.!?]["”’)]?\s*$/.test(text.slice(0, cut)) &&
    /^\s+[A-Z(“"‘§]/.test(text.slice(cut))
  const head = !cutShort
    ? text
    : endsSentence
    ? text.slice(0, cut).trimEnd()
    : text
        .slice(0, cut)
        .trimEnd()
        .replace(/[.,;:]+$/, "")
  const tail =
    cut === null || shown
      ? undefined
      : (() => {
          const more = (
            <MoreToggle
              type="button"
              aria-expanded={false}
              onClick={() => setShown(true)}
            >
              {t("input.show_more")}
            </MoreToggle>
          )
          // While measured, the whole text and the tail run on together, its
          // width read; cut, the "…" after the words and Show more far right.
          return cut === undefined ? (
            <span data-tail="">
              <span data-dots="">{"…"}</span>
              {more}
            </span>
          ) : (
            <>
              {endsSentence ? null : "…"}
              {more}
            </>
          )
        })()
  return (
    <>
      <CutText ref={ref} $absent={false}>
        <Split text={head} notes={notes} tail={tail} />
      </CutText>
      {shown && cut !== null && (
        <LessToggle type="button" aria-expanded onClick={() => setShown(false)}>
          {t("input.show_less")}
        </LessToggle>
      )}
    </>
  )
}

/** A question the law has resolved: how, under its heading, and opened, the
 * two bills, the law and why it matters. */
function ResolvedDifference({ d }: { d: DifferenceView }) {
  const { t } = useTranslation("conferences")
  const [open, setOpen] = useState(false)
  const { outcome } = d
  if (!outcome) return null
  return (
    <li>
      <Toggle aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Chevron>
          <ChevronRight size={19} />
        </Chevron>
        <ToggleHead>
          <ToggleText>
            <span>{d.heading}</span>
            {d.resolution && <ResolutionLine>{d.resolution}</ResolutionLine>}
          </ToggleText>
          <OutcomeMarks>
            <OutcomeChip o={outcome} />
            {d.edited && (
              <EditedMark>
                {t("resolved.edited_note", { note: d.edited })}
              </EditedMark>
            )}
          </OutcomeMarks>
        </ToggleHead>
      </Toggle>
      {open && (
        <Opened>
          <ChamberAnswers d={d} />
          {d.law && (
            <Law $ink={lawInk.fill}>
              <LawLabel>
                <span>{t("resolved.law")}</span>
                <OutcomeChip o={outcome} />
              </LawLabel>
              <AnswerText $absent={false}>{d.law}</AnswerText>
            </Law>
          )}
          {d.why && (
            <Why>
              <strong>{t("resolved.why")}</strong> {d.why}
            </Why>
          )}
        </Opened>
      )}
    </li>
  )
}

/** A resolved conference's questions: filtered by outcome, grouped by which
 * bills took them up, with what both passed and the law kept below. */
function Resolved({
  differences,
  similarities,
  filter,
  onFilter,
  yours
}: {
  differences: DifferenceView[]
  similarities: SimilarityView[]
  filter: OutcomeFilter
  onFilter: (f: OutcomeFilter) => void
  yours: JSX.Element
}) {
  const { t } = useTranslation("conferences")
  const counts = countOutcomes(differences)
  const shown = differences.filter(
    d => filter === "all" || d.outcome === filter
  )
  return (
    <>
      <Sub>{t("resolved.list_sub")}</Sub>
      <Filters role="group" aria-label={t("resolved.filters")}>
        <FiltersLabel>{t("resolved.show")}</FiltersLabel>
        <Chip
          as="button"
          type="button"
          aria-pressed={filter === "all"}
          onClick={() => onFilter("all")}
        >
          {t("resolved.all")} <ChipCount>{differences.length}</ChipCount>
        </Chip>
        {OUTCOMES.filter(o => counts[o]).map(o => (
          <OutcomeChip
            key={o}
            o={o}
            count={counts[o]}
            pressed={filter === o}
            onClick={() => onFilter(o)}
          />
        ))}
      </Filters>
      {GROUPS.map(g => {
        const items = shown.filter(d => d.addressedBy === g)
        if (!items.length) return null
        return (
          <Group key={g} aria-labelledby={`group-${g}`}>
            <GroupHead>
              <h3 id={`group-${g}`}>
                {t(`resolved.group.${g}.title`)} <Count>({items.length})</Count>
              </h3>
              <p>{t(`resolved.group.${g}.note`)}</p>
            </GroupHead>
            <List $gap={26}>
              {items.map(d => (
                <ResolvedDifference key={d.heading} d={d} />
              ))}
            </List>
          </Group>
        )
      })}
      {yours}
      {similarities.length > 0 && (
        <div>
          <GroupHead>
            <h3>{t("resolved.settled")}</h3>
            <p>{t("resolved.settled_note")}</p>
          </GroupHead>
          <Settled>
            {similarities.map(s => (
              <li key={s.heading}>
                <KeptChip>{t("resolved.kept")}</KeptChip>
                <span>
                  <SettledWhat>{s.heading}</SettledWhat>
                  <SettledNote>{s.body}</SettledNote>
                </span>
              </li>
            ))}
          </Settled>
        </div>
      )}
    </>
  )
}

/** The text, with each phrase that carries a note made into a term. */
function Marked({
  text,
  notes
}: {
  text: string
  notes: Record<string, string[]>
}) {
  const terms = Object.keys(notes).filter(k => text.includes(k))
  if (!terms.length) return <>{text}</>
  const escaped = terms.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  const parts = text.split(new RegExp(`(${escaped.join("|")})`))
  return (
    <>
      {parts.map((part, i) =>
        terms.includes(part) ? (
          <Term key={i} label={part} note={notes[part]} />
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  )
}

/** The height a note can take at its widest, plus its gap. */
const NOTE_H = 380

function Term({ label, note }: { label: string; note: string[] }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const show = () => {
    const r = ref.current?.getBoundingClientRect()
    if (r) {
      const below = window.innerHeight - r.bottom
      setUp(below < NOTE_H && r.top > below)
    }
    setOpen(true)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false)
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      open ? setOpen(false) : show()
    }
  }
  return (
    <TermText
      ref={ref}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      onPointerEnter={show}
      onPointerLeave={() => setOpen(false)}
      onFocus={show}
      onBlur={() => setOpen(false)}
      onKeyDown={key}
    >
      {label}
      {open && (
        <Note role="tooltip" $up={up}>
          <NoteTitle>{label}</NoteTitle>
          {note.map(n => (
            <NoteLine key={n}>
              <span aria-hidden style={{ color: ink.faint }}>
                &bull;
              </span>
              <span>{n}</span>
            </NoteLine>
          ))}
        </Note>
      )}
    </TermText>
  )
}

/** The one line about the reader rather than the bills: one of the people
 * deciding is theirs. */
function YourLegislators({
  conferees,
  onShare,
  posted
}: {
  conferees: ConfereeView[]
  onShare?: () => void
  posted: boolean
}) {
  const { t } = useTranslation("conferences")
  const mine = useMyLegislators()
  const yours = conferees.filter(c => mine.has(c.memberCode))
  if (!yours.length) return null
  return (
    <Yours>
      <Star size={14} fill="currentColor" />
      <span>
        {yours.length > 1 ? (
          <Trans
            t={t}
            i18nKey="decided.yours_both"
            values={{
              a: shortName(yours[0].name),
              b: shortName(yours[1].name)
            }}
            components={[<b key="a" />, <b key="b" />]}
          />
        ) : (
          <Trans
            t={t}
            i18nKey="decided.yours_one"
            values={{
              who: t(yoursKey(yours[0])),
              name: shortName(yours[0].name)
            }}
            components={[<b key="name" />]}
          />
        )}
      </span>{" "}
      {posted ? (
        <OnRecord>{t("input.yours_on_record")}</OnRecord>
      ) : (
        onShare && (
          <ShareLink onClick={onShare}>
            {t("input.share")}
            <ArrowRight size={14} />
          </ShareLink>
        )
      )}
    </Yours>
  )
}

function Similarity({
  s,
  away = false
}: {
  s: SimilarityView
  /** Below 576px, fading out under the folded list, or hidden past it:
   * out of reach of a tap, the keyboard and screen readers. */
  away?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <li inert={away}>
      <RowToggle aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Marks>
          <Chevron>
            <ChevronRight size={15} />
          </Chevron>
          <Tick>
            <Check size={15} strokeWidth={2.5} />
          </Tick>
        </Marks>
        <RowTitle>{s.heading}</RowTitle>
      </RowToggle>
      {open && <RowBody>{s.body}</RowBody>}
    </li>
  )
}
