"""Structured parser for Massachusetts legislative bill amendments.

Splits a bill's ``DocumentText`` into its ``SECTION n.`` blocks and parses each
block into one or more structured :class:`Amendment` records with:

- ``target``: statutory target (:class:`Target`) pointing to either the
  Massachusetts General Laws (``code="GL"``) or Massachusetts session laws
  (``code="Acts"`` with ``year``), or ``None`` for non-amending / unparsed
  sections.
- ``operation``: one of ``strike_and_insert``, ``strike``, ``insert``,
  ``insert_new_section``, ``repeal``, ``add``, ``non_amending``, ``unknown``.
- ``struck_text`` and ``inserted_text`` where stated by the bill.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

CodeType = Literal["GL", "Acts"]
OperationType = Literal[
    "strike_and_insert",
    "strike",
    "insert",
    "insert_new_section",
    "repeal",
    "add",
    "non_amending",
    "unknown",
]

# Chapter token: e.g. 21N, 93K, 242, 64H, 151B, 176X, 92A½, 159A½, 159 ¾
_CHAPTER_NUM = r"\d+[A-Za-z]*(?:\s*(?:½|¾|1/2|3/4))?"
# Section token: e.g. 1, 5S, 15MMMMMM, 2DDDDDD, 3-116, 107 ½, 107½, 2A1/2
_SECTION_NUM = r"\d+(?:-\d+)?[A-Za-z]*(?:\s*(?:½|¾|1/2|3/4))?"

# Top-level bill section header: "SECTION 1.", "SECTION 2A.", "SECTION 3. TITLE"
_UPPER_SECTION_HEADER_RE = re.compile(
    r"(?m)^[ \t]*SECTION[ \t]+(\d+[A-Za-z]?)[ \t]*(?:\.|:|(?=[ \t]+\S|$))"
)
# Title-case bill section header (only used when the bill has no uppercase SECTION headers
# and starts directly with "Section 1." / "Section 1:" not followed by "of chapter ...")
_TITLE_SECTION_HEADER_RE = re.compile(
    r"(?m)^[ \t]*Section[ \t]+(\d+[A-Za-z]?)[ \t]*[.:](?!\s*of\s+(?:said\s+)?(?:chapter|c\.|ch\.)\b)"
)

_ENACTING_PREAMBLE_RE = re.compile(
    r"^\s*Be\s+it\s+enacted\s+by\s+the\s+Senate\s+and\s+House\s+of\s+Representatives"
    r".*?as\s+follows\s*[:;.-]*\s*",
    re.IGNORECASE | re.DOTALL,
)

# Amending verbs that mark the boundary between target specification and operation.
_AMENDING_VERB_RE = re.compile(
    r"\b(?:"
    r"(?:is|are)\s+hereby\s+(?:further\s+)?amended"
    r"|(?:is|are)\s+further\s+hereby\s+amended"
    r"|(?:is|are)\s+(?:further\s+)?amended"
    r"|shall\s+be\s+(?:further\s+)?amended"
    r"|(?:is|are)\s+hereby\s+(?:further\s+)?repealed"
    r"|(?:is|are)\s+further\s+hereby\s+repealed"
    r"|(?:is|are)\s+repealed"
    r"|shall\s+be\s+repealed"
    r"|(?:is|are)\s+hereby\s+(?:stricken|struck)(?:\s+out)?"
    r")\b",
    re.IGNORECASE,
)

# Signals that a section appears to attempt a statutory amendment even if our
# structured parser failed to extract it (used to separate "unknown" from "non_amending").
_AMENDMENT_SIGNAL_RE = re.compile(
    r"\b(?:"
    r"(?:is|are|shall\s+be)\s+(?:hereby\s+(?:further\s+)?|further\s+hereby\s+)(?:amended|repealed|stricken|struck)"
    r"|(?:is|are)\s+further\s+amended"
    r"|hereby\s+amended\s+by\s+(?:striking|inserting|adding|deleting|repealing)"
    r")\b",
    re.IGNORECASE,
)

_LEADING_QUALIFIER_RE = re.compile(
    r"^(?:"
    r"Notwithstanding\s+(?:(?!\bis\s+hereby\b|\bare\s+hereby\b)[^.;])+?to\s+the\s+contrary\s*,?\s*"
    r"|Subject\s+to\s+appropriation\s*,\s*"
    r"|\([a-z0-9]+\)\s*"
    r")+",
    re.IGNORECASE,
)

# Provenance / history clauses attached to a statutory target that reference a
# session law without changing the target's body of law (GL vs earlier Acts).
_PROVENANCE_CLAUSE_RE = re.compile(
    r",?\s*(?:"
    r"(?:as\s+)?(?:most\s+recently\s+)?(?:amended|inserted|added|revised|established|enacted|substituted|rewritten)\s+by\s+"
    r"(?:sections?\s+[^,;]+?\s+of\s+)?(?:said\s+)?(?:chapter|c\.|ch\.)\s*"
    + _CHAPTER_NUM
    + r"\s+of\s+the\s+(?:special\s+)?acts\s+of\s+\d{4}"
    r"|as\s+appearing\s+in\s+sections?\s+[^,;]+?\s+of\s+(?:said\s+)?(?:chapter|c\.|ch\.)\s*"
    + _CHAPTER_NUM
    + r"\s+of\s+the\s+(?:special\s+)?acts\s+of\s+\d{4}"
    r")",
    re.IGNORECASE,
)

_EDITION_RE = re.compile(
    r",?\s*as\s+(?:so\s+)?appearing\s+in\s+the\s+(\d{4}\s+(?:Official\s+)?Edition)\b",
    re.IGNORECASE,
)

_AS_SO_APPEARING_RE = re.compile(
    r",?\s*(?:as\s+so\s+appearing(?:\s+in\s+the\s+(?:Massachusetts\s+)?General\s+Laws?)?|as\s+appearing\s+in\s+the\s+(?:Massachusetts\s+)?General\s+Laws?)\b",
    re.IGNORECASE,
)

_ACTS_BODY_RE = re.compile(
    r"(?:of|as\s+appearing\s+in)\s+the\s+(?:special\s+)?(?:acts|resolves)\s+of\s+(\d{4})\b",
    re.IGNORECASE,
)

_GL_BODY_RE = re.compile(
    r"\b(?:(?:of\s+)?the\s+(?:Massachusetts\s+)?General\s+Laws?|Massachusetts\s+General\s+Laws?|M\.?\s*G\.?\s*L\.?|G\.?\s*L\.?)\b",
    re.IGNORECASE,
)

_QUOTED_TEXT_RE = re.compile(r'["“]([^"”]+)["”]')

# Chained amendment split: "; and is hereby further amended" / "; and is further amended"
_CHAINED_AMENDMENT_RE = re.compile(
    r";\s*and\s+(?:(?:is|are)\s+)?(?:hereby\s+)?(?:further\s+)?amended\b",
    re.IGNORECASE,
)

# Section-spec patterns: ranges ("3 to 5, inclusive"), lists ("28, 52 and 144"), or single ("15MMMMMM")
_RANGE_RE = re.compile(
    r"^(\d+)\s+(?:to|through|-|–)\s+(\d+)(?:\s*,?\s*inclusive)?$",
    re.IGNORECASE,
)

_SUBDIVISION_PREFIX_RE = re.compile(
    r"^(?:The\s+|Said\s+)?"
    r"(?:(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|final|penultimate|"
    r"introductory|opening|closing|\d+(?:st|nd|rd|th))\s+"
    r"(?:paragraph|sentence|clause|subparagraph|subsection|subdivision|line|item|part|definition|proviso)"
    r"|(?:paragraph|sentence|clause|subparagraph|subsection|subdivision|item|part|definition|line)\s*"
    r"(?:\([^)]+\)|[0-9A-Za-z]+)?)"
    r"(?:\s+of\s+(?:the\s+|said\s+)?(?:(?:first|second|third|fourth|fifth|last|\d+(?:st|nd|rd|th))\s+)?"
    r"(?:paragraph|sentence|clause|subparagraph|subsection|subdivision|item|part|definition)(?:\s*\([^)]+\))?)*",
    re.IGNORECASE,
)

# Body delimiters that introduce inserted text (e.g. ":-", ":–", ":—", ":--", ": -", ":", "–")
_FOLLOWING_BODY_RE = re.compile(
    r"\b(?:(?:the\s+)?following(?:\s+(?:new|additional|\d+))?(?:\s+[a-zA-Z0-9_(),-]+){0,6}"
    r"|as\s+follows"
    r"|which\s+shall\s+state\s+as\s+follows"
    r"|stating)\s*(?::\s*[-–—]{0,2}|[-–—])\s*",
    re.IGNORECASE,
)

_FOLLOWING_INLINE_QUOTED_RE = re.compile(
    r"\bthe\s+following\s+(?:words?|figure|figures|phrase|phrases|number|numbers|text)\s*"
    r"(?::\s*[-–—]{0,2}|[-–—])?\s*[\"“]([^\"”]+)[\"”]",
    re.IGNORECASE,
)

_INSERT_NEW_CHAPTER_AFTER_RE = re.compile(
    r"\b(?:inserting|adding)\s*,?\s+(?P<side>after|before)\s+chapter\s+("
    + _CHAPTER_NUM
    + r")(?:\s*,[^:;-]{0,80},)?\s*,?\s*(?:(?:the\s+)?following(?:\s+new)?|a\s+new)\s+chapter\b"
    r"|\badding\s+chapter\s+("
    + _CHAPTER_NUM
    + r")\s+after\s+chapter\s+("
    + _CHAPTER_NUM
    + r")\b",
    re.IGNORECASE,
)

_ADD_NEW_CHAPTER_RE = re.compile(
    r"\b(?:adding|inserting)\s+(?:at\s+the\s+end\s+(?:thereof|of\s+[^,:-]+)\s+)?"
    r"(?:(?:the\s+)?following\s+(?:new\s+)?chapter|a\s+new\s+chapter)\b",
    re.IGNORECASE,
)

_INSERT_NEW_SECTION_AFTER_RE = re.compile(
    r"\b(?:inserting|adding)\s*,?\s+(?P<side>after|before)\s+section\s+(?P<section>"
    + _SECTION_NUM
    + r")(?:\s+of\s+(?:said\s+)?(?:chapter|c\.|ch\.)\s*(?P<chapter>"
    + _CHAPTER_NUM
    + r"))?(?:\s*,[^:;-]{0,80},)?\s*,?\s*(?:the\s+)?following"
    r"(?:\s+(?:new\s+)?(?:\d+\s+)?sections?\b|(?P<bare>\s*[:–—-]))",
    re.IGNORECASE,
)

_ADD_NEW_SECTION_RE = re.compile(
    r"\b(?:(?:by\s+)?(?:adding|inserting)|to\s+add|by\s+the\s+addition\s+of)\s+"
    r"(?:at\s+the\s+end\s+(?:thereof|of\s+[^,:-]+)\s+)?"
    r"(?:(?:the\s+)?following\s+(?:new\s+)?(?:\d+\s+)?sections?\b|a\s+new\s+section\b)",
    re.IGNORECASE,
)

_NEW_CHAPTER_HEAD_RE = re.compile(
    r"\bCHAPTER\s+(" + _CHAPTER_NUM + r")\b",
    re.IGNORECASE,
)

_NEW_SECTION_HEAD_RE = re.compile(
    r"(?:^|\n|\s)Section\s+(" + _SECTION_NUM + r"|XX+)\s*[.,:]",
)

# Inserted text that opens with a section heading, e.g. "Section 12A. ..."
_LEADING_SECTION_HEAD_RE = re.compile(
    r"\s*[\"“]?\s*Section\s+(?:" + _SECTION_NUM + r"|XX+)\s*[.,:]",
)

_STRIKE_OR_REPEAL_SECTION_IN_OP_RE = re.compile(
    r"\b(?:striking\s+(?:out\s+)?|deleting\s+|repealing\s+|to\s+repeal\s+)"
    r"(?:(?:in\s+[^,]+,\s*)?)sections?\s+("
    + _SECTION_NUM
    + r"(?:\s+(?:to|through)\s+"
    + _SECTION_NUM
    + r"(?:\s*,?\s*inclusive)?|(?:\s*,\s*"
    + _SECTION_NUM
    + r")*(?:\s*,?\s*and\s+"
    + _SECTION_NUM
    + r"))?)",
    re.IGNORECASE,
)

_IN_SECTION_IN_OP_RE = re.compile(
    r"\b(?:in|at\s+the\s+end\s+of|of|amending)\s+(?:said\s+)?sections?\s+("
    + _SECTION_NUM
    + r")(\([^)]+\))?\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Target:
    """Statutory target of an amendment."""

    code: CodeType
    chapter: str
    section: str | None = None
    subdivision: str | None = None
    year: int | None = None
    edition: str | None = None

    def to_dict(self) -> dict:
        data: dict = {
            "code": self.code,
            "chapter": self.chapter,
            "section": self.section,
        }
        if self.subdivision is not None:
            data["subdivision"] = self.subdivision
        if self.year is not None:
            data["year"] = self.year
        if self.edition is not None:
            data["edition"] = self.edition
        return data


@dataclass(frozen=True)
class Amendment:
    """Structured amendment parsed from a bill section."""

    section_number: str
    target: Target | None
    operation: OperationType
    struck_text: str | None = None
    inserted_text: str | None = None
    raw_text: str = ""

    def to_dict(self) -> dict:
        return {
            "section_number": self.section_number,
            "target": self.target.to_dict() if self.target is not None else None,
            "operation": self.operation,
            "struck_text": self.struck_text,
            "inserted_text": self.inserted_text,
        }


@dataclass
class _ParserState:
    """Cross-section citation context for resolving 'said chapter' / 'said section'."""

    last_code: CodeType | None = None
    last_chapter: str | None = None
    last_section: str | None = None
    last_year: int | None = None
    last_edition: str | None = None


def _normalize_whitespace(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _normalize_token(token: str) -> str:
    token = re.sub(r"\s+", "", token.strip())
    token = token.replace("1/2", "½").replace("3/4", "¾")
    return token


def _strip_enacting_preamble(text: str) -> str:
    return _ENACTING_PREAMBLE_RE.sub("", text).strip()


def split_sections(document_text: str) -> list[tuple[str, str]]:
    """Split bill ``DocumentText`` into ``(section_number, body)`` blocks."""
    if not document_text or not document_text.strip():
        return []

    normalized = _normalize_whitespace(document_text)
    matches = list(_UPPER_SECTION_HEADER_RE.finditer(normalized))

    if not matches:
        cleaned = _strip_enacting_preamble(normalized)
        if not cleaned:
            return []
        # Only split on title-case "Section 1." when the bill itself starts with one
        # (and not a statutory citation like "Section 57 of chapter 131...").
        title_matches = list(_TITLE_SECTION_HEADER_RE.finditer(cleaned))
        if title_matches and title_matches[0].start() == 0:
            matches = title_matches
            normalized = cleaned
        else:
            return [("1", cleaned)]

    blocks: list[tuple[str, str]] = []
    for idx, match in enumerate(matches):
        sec_num = match.group(1)
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(normalized)
        body = normalized[start:end].strip()
        blocks.append((sec_num, body))
    return blocks


def _find_first_unquoted_verb(text: str) -> re.Match[str] | None:
    """Return the first amending verb outside quotation marks."""
    quote_spans: list[tuple[int, int]] = [
        (m.start(), m.end()) for m in _QUOTED_TEXT_RE.finditer(text)
    ]

    for match in _AMENDING_VERB_RE.finditer(text):
        pos = match.start()
        if any(start <= pos < end for start, end in quote_spans):
            continue
        return match
    return None


def _split_chained_clauses(clause: str) -> list[tuple[str, bool]]:
    """Split a clause on top-level '; and is further amended' chains.

    Returns a list of ``(subclause_text, inherits_prior_target)`` tuples.
    """
    verb_match = _find_first_unquoted_verb(clause)
    if verb_match is None:
        return [(clause, False)]

    body_intro = _FOLLOWING_BODY_RE.search(clause, verb_match.end())
    search_limit = body_intro.start() if body_intro else len(clause)

    quote_spans = [(m.start(), m.end()) for m in _QUOTED_TEXT_RE.finditer(clause)]
    split_points: list[tuple[int, int]] = []
    for m in _CHAINED_AMENDMENT_RE.finditer(clause, verb_match.end(), search_limit):
        if any(start <= m.start() < end for start, end in quote_spans):
            continue
        split_points.append((m.start(), m.end()))

    if not split_points:
        return [(clause, False)]

    parts: list[tuple[str, bool]] = []
    first_end = split_points[0][0]
    parts.append((clause[:first_end].strip(), False))
    for i, (_, match_end) in enumerate(split_points):
        next_start = (
            split_points[i + 1][0] if i + 1 < len(split_points) else len(clause)
        )
        remainder = clause[match_end:next_start].strip()
        parts.append((f"is hereby further amended {remainder}", True))
    return parts


def _split_subsectioned_clauses(section_text: str) -> list[str]:
    """Split a SECTION block with top-level (a) / (b) amending subsections if applicable."""
    stripped = section_text.strip()
    if not re.match(r"^\([a-z]\)\s+", stripped):
        return [stripped]

    markers = list(re.finditer(r"(?m)^[ \t]*\([a-z]\)[ \t]+", stripped))
    if len(markers) < 2:
        return [stripped]

    chunks = []
    for idx, m in enumerate(markers):
        end = markers[idx + 1].start() if idx + 1 < len(markers) else len(stripped)
        chunks.append(stripped[m.start() : end].strip())

    verb_count = sum(1 for c in chunks if _find_first_unquoted_verb(c) is not None)
    if verb_count >= 2:
        return chunks
    return [stripped]


def _expand_section_spec(spec: str) -> tuple[list[str], str | None]:
    """Expand a section list or range (e.g. '3 to 5, inclusive' or '28, 52 and 144').

    Also extracts an inline parenthesized subsection like '3-116(c)' -> ('3-116', '(c)').
    """
    cleaned = re.sub(r"\s+", " ", spec.strip()).rstrip(".,;:")
    inline_subdivision: str | None = None

    inline_match = re.match(
        r"^(" + _SECTION_NUM + r")(\([^)]+\)(?:\([^)]+\))*)$", cleaned
    )
    if inline_match:
        return [_normalize_token(inline_match.group(1))], inline_match.group(2)

    range_match = _RANGE_RE.match(cleaned)
    if range_match:
        start_num = int(range_match.group(1))
        end_num = int(range_match.group(2))
        if start_num <= end_num and end_num - start_num <= 200:
            return [str(n) for n in range(start_num, end_num + 1)], None

    cleaned_no_inclusive = re.sub(r",?\s*inclusive\b", "", cleaned, flags=re.IGNORECASE)
    parts = re.split(r"\s*,\s*|\s+and\s+", cleaned_no_inclusive)
    sections: list[str] = []
    for part in parts:
        part = part.strip()
        if not part:
            continue
        sub_range = _RANGE_RE.match(part)
        if sub_range:
            s_num, e_num = int(sub_range.group(1)), int(sub_range.group(2))
            if s_num <= e_num and e_num - s_num <= 200:
                sections.extend(str(n) for n in range(s_num, e_num + 1))
                continue
        if re.fullmatch(_SECTION_NUM, part):
            sections.append(_normalize_token(part))

    return sections, inline_subdivision


@dataclass
class _ParsedSubject:
    code: CodeType | None
    chapter: str | None
    sections: list[str]
    subdivision: str | None
    year: int | None
    edition: str | None
    is_general_laws_root: bool = False
    used_said_chapter: bool = False
    used_said_section: bool = False
    as_so_appearing: bool = False


def _parse_subject(subject_text: str, state: _ParserState) -> _ParsedSubject:
    """Parse the target specification preceding the amending verb."""
    work = re.sub(r"\s+", " ", subject_text).strip()
    work = _LEADING_QUALIFIER_RE.sub("", work).strip()

    # Handle typo "The Section 95 of chapter 143..."
    work = re.sub(r"^The\s+(Sections?\s+\d)", r"\1", work, flags=re.IGNORECASE)

    # 1. Extract and strip edition / provenance clauses first so "as amended by
    #    section X of chapter Y of the acts of Z" never overrides a GL target.
    edition: str | None = None
    as_so_appearing = False

    edition_match = _EDITION_RE.search(work)
    if edition_match:
        edition = edition_match.group(1)
        work = _EDITION_RE.sub("", work)

    if _PROVENANCE_CLAUSE_RE.search(work):
        work = _PROVENANCE_CLAUSE_RE.sub("", work)

    if _AS_SO_APPEARING_RE.search(work):
        as_so_appearing = True
        work = _AS_SO_APPEARING_RE.sub("", work)

    work = re.sub(r"\s+", " ", work).strip(" ,;.")

    # 2. Detect body of law (GL vs Acts) and year (for Acts).
    code: CodeType | None = None
    year: int | None = None

    acts_match = _ACTS_BODY_RE.search(work)
    if acts_match:
        code = "Acts"
        year = int(acts_match.group(1))
        work_no_body = _ACTS_BODY_RE.sub("", work)
    elif _GL_BODY_RE.search(work):
        code = "GL"
        work_no_body = _GL_BODY_RE.sub("", work)
    else:
        work_no_body = work

    work_no_body = re.sub(r"\s+", " ", work_no_body).strip(" ,;.")

    # Check "The General Laws" (or "TITLE XV of Part 1 of the General Laws") root target.
    if code == "GL" and (
        not work_no_body
        or re.fullmatch(
            r"(?:TITLE\s+[IVXLC0-9]+\s+of\s+Part\s+[IVXLC0-9]+\s+of)?",
            work_no_body,
            re.IGNORECASE,
        )
    ):
        return _ParsedSubject(
            code="GL",
            chapter=None,
            sections=[],
            subdivision=None,
            year=None,
            edition=edition,
            is_general_laws_root=True,
            as_so_appearing=as_so_appearing,
        )

    # 3. Extract leading subdivision (e.g. "The first paragraph", "Subsection (g)")
    subdivision: str | None = None
    sub_of_match = re.match(
        r"^(" + _SUBDIVISION_PREFIX_RE.pattern[1:] + r")\s+of\s+",
        work_no_body,
        re.IGNORECASE,
    )
    if sub_of_match:
        subdivision = sub_of_match.group(1).strip()
        work_no_body = work_no_body[sub_of_match.end() :].strip()

    # 4. Extract chapter & section(s) across the standard MA citation orders.
    chapter: str | None = None
    sections: list[str] = []
    used_said_chapter = bool(
        re.search(r"\bsaid\s+(?:chapter|c\.|ch\.)\b", work_no_body, re.IGNORECASE)
    )
    used_said_section = bool(
        re.search(r"\bsaid\s+sections?\b", work_no_body, re.IGNORECASE)
    )

    sec_list_pat = (
        r"(?:"
        + _SECTION_NUM
        + r"(?:\([^)]+\))*"
        + r"(?:\s+(?:to|through)\s+"
        + _SECTION_NUM
        + r"(?:\s*,?\s*inclusive)?|(?:\s*,\s*"
        + _SECTION_NUM
        + r")*(?:\s*,?\s*and\s+"
        + _SECTION_NUM
        + r"))?)"
    )

    # Pattern A: "[said] section(s) <secs> of [said] chapter/c./ch. <ch>"
    m_sec_of_ch = re.search(
        r"\b(?:said\s+)?sections?\s+("
        + sec_list_pat
        + r")\s*,?\s*of\s+(?:said\s+)?(?:chapter|c\.|ch\.)\s*("
        + _CHAPTER_NUM
        + r")\b",
        work_no_body,
        re.IGNORECASE,
    )
    # Pattern B: "[said] chapter/c./ch. <ch>[,] section(s)/§ <secs>"
    m_ch_then_sec = re.search(
        r"\b(?:said\s+)?(?:chapter|c\.|ch\.)\s*("
        + _CHAPTER_NUM
        + r")\s*,?\s*(?:sections?|sec\.|§§?)\s*("
        + sec_list_pat
        + r")\b",
        work_no_body,
        re.IGNORECASE,
    )
    # Pattern B2: shorthand "MGL 128 Section 1a" (number right after stripped MGL)
    m_mgl_num_sec = (
        re.match(
            r"^("
            + _CHAPTER_NUM
            + r")\s*,?\s*(?:sections?|sec\.|§§?)\s*("
            + sec_list_pat
            + r")\b",
            work_no_body,
            re.IGNORECASE,
        )
        if code == "GL"
        else None
    )
    # Pattern C: "[said] chapter/c./ch. <ch>" only (section may appear in predicate)
    m_ch_only = re.search(
        r"\b(?:said\s+)?(?:chapter|c\.|ch\.)\s*(" + _CHAPTER_NUM + r")\b",
        work_no_body,
        re.IGNORECASE,
    )
    # Pattern D: "[said] section(s) <secs>" without explicit chapter
    m_sec_only = re.search(
        r"\b(?:said\s+)?sections?\s+(" + sec_list_pat + r")\b",
        work_no_body,
        re.IGNORECASE,
    )
    # Pattern E: bare "said section [of said chapter]" / "said chapter" / "said subsection (...)"
    m_bare_said_sec = re.search(r"\bsaid\s+section\b", work_no_body, re.IGNORECASE)
    m_bare_said_ch = re.search(r"\bsaid\s+chapter\b", work_no_body, re.IGNORECASE)
    m_bare_said_sub = re.match(
        r"^(?:said\s+(?:subsection|paragraph|clause|subparagraph|subdivision|sentence|definition)(?:\s*\([^)]+\))?)$",
        work_no_body,
        re.IGNORECASE,
    )

    inline_sub: str | None = None
    if m_sec_of_ch:
        sections, inline_sub = _expand_section_spec(m_sec_of_ch.group(1))
        chapter = _normalize_token(m_sec_of_ch.group(2))
    elif m_ch_then_sec:
        chapter = _normalize_token(m_ch_then_sec.group(1))
        sections, inline_sub = _expand_section_spec(m_ch_then_sec.group(2))
    elif m_mgl_num_sec:
        chapter = _normalize_token(m_mgl_num_sec.group(1))
        sections, inline_sub = _expand_section_spec(m_mgl_num_sec.group(2))
    elif m_ch_only:
        chapter = _normalize_token(m_ch_only.group(1))
    elif m_sec_only:
        sections, inline_sub = _expand_section_spec(m_sec_only.group(1))
        chapter = state.last_chapter
    elif m_bare_said_sec:
        chapter = state.last_chapter
        if state.last_section is not None:
            sections = [state.last_section]
    elif m_bare_said_sub:
        chapter = state.last_chapter
        if state.last_section is not None:
            sections = [state.last_section]
        if not subdivision:
            subdivision = work_no_body
        used_said_section = True
    elif m_bare_said_ch:
        chapter = state.last_chapter

    if inline_sub and not subdivision:
        subdivision = inline_sub

    # 5. Resolve inherited code, year, and edition from state.
    if code is None:
        if edition is not None:
            code = "GL"
        elif (
            used_said_chapter or used_said_section or as_so_appearing or not m_ch_only
        ) and state.last_code is not None:
            code = state.last_code
            if code == "Acts" and (chapter == state.last_chapter or chapter is None):
                year = state.last_year
        elif chapter is not None:
            code = "GL"

    if edition is None and as_so_appearing and code == "GL":
        edition = state.last_edition

    return _ParsedSubject(
        code=code,
        chapter=chapter,
        sections=sections,
        subdivision=subdivision,
        year=year,
        edition=edition,
        used_said_chapter=used_said_chapter,
        used_said_section=used_said_section,
        as_so_appearing=as_so_appearing,
    )


def _extract_body_after_intro(predicate: str) -> tuple[str, str | None]:
    """Split a predicate into ``(operation_head, inserted_text)``."""
    inline_m = _FOLLOWING_INLINE_QUOTED_RE.search(predicate)
    if inline_m:
        head = predicate[: inline_m.start()].strip()
        return head, inline_m.group(1)

    intro_m = _FOLLOWING_BODY_RE.search(predicate)
    if intro_m:
        head = predicate[: intro_m.end()].strip()
        body = predicate[intro_m.end() :].strip()
        if (
            len(body) >= 2
            and (
                (body[0] == '"' and body[-1] == '"')
                or (body[0] == "“" and body[-1] == "”")
            )
            and body.count("\n") == 0
        ):
            body = body[1:-1]
        elif (
            len(body) >= 3
            and body.endswith(".")
            and (
                (body[0] == '"' and body[-2] == '"')
                or (body[0] == "“" and body[-2] == "”")
            )
            and body.count("\n") == 0
        ):
            body = body[1:-2]
        return head, body if body else None

    return predicate.strip(), None


def _extract_struck_text(op_head: str) -> str | None:
    """Extract the literal quoted text being struck, if the bill states it."""
    strike_m = re.search(r"\b(?:striking|deleting|replacing)\b", op_head, re.IGNORECASE)
    if not strike_m:
        return None

    rest = op_head[strike_m.end() :]
    split_m = re.search(
        r"\b(?:and\s+(?:inserting|replacing|substituting|adding)|with)\b",
        rest,
        re.IGNORECASE,
    )
    strike_part = rest[: split_m.start()] if split_m else rest
    strike_part = _PROVENANCE_CLAUSE_RE.sub("", strike_part)

    quoted = _QUOTED_TEXT_RE.search(strike_part)
    if quoted:
        return quoted.group(1)
    return None


def _extract_inline_inserted_text(op_head: str) -> str | None:
    """Extract quoted inserted text when there is no 'the following:-' delimiter."""
    ins_m = re.search(
        r"\b(?:inserting\s+in\s+place\s+thereof|replacing\s+(?:(?!\bwith\b).)+?\s+with|substituting(?:\s+therefor)?|changing\s+(?:(?!\bto\b).)+?\s+to)\b",
        op_head,
        re.IGNORECASE,
    )
    if not ins_m:
        return None
    quoted = _QUOTED_TEXT_RE.search(op_head[ins_m.end() :])
    return quoted.group(1) if quoted else None


def _is_non_amending_subject(subject_text: str, verb_text: str) -> bool:
    """Return True if a verb match occurs in a non-amending / conditional sentence."""
    if re.search(r"\bhereby\b", verb_text, re.IGNORECASE):
        return False
    lead = subject_text.strip()
    if re.match(
        r"^(?:If|Unless|When|Where|Whenever|Provided|Any|No|Every|Nothing|For\s+the\s+purposes?\s+of|"
        r"As\s+used\s+in|There\s+(?:is|shall\s+be)|Resolved\b|The\s+(?:department|secretary|commissioner|"
        r"board|division|office|authority|town|city|commonwealth|governor|attorney\s+general|court)\b)",
        lead,
        re.IGNORECASE,
    ):
        return True
    return False


def _parse_single_clause(
    section_number: str,
    clause: str,
    state: _ParserState,
    inherit_target: Target | None = None,
) -> tuple[list[Amendment], Target | None]:
    """Parse one amending (or non-amending) clause into Amendment record(s)."""
    verb_match = _find_first_unquoted_verb(clause)

    if verb_match is None:
        if _AMENDMENT_SIGNAL_RE.search(clause):
            return [
                Amendment(
                    section_number=section_number,
                    target=None,
                    operation="unknown",
                    raw_text=clause,
                )
            ], None
        return [
            Amendment(
                section_number=section_number,
                target=None,
                operation="non_amending",
                raw_text=clause,
            )
        ], None

    subject_text = clause[: verb_match.start()].strip()
    verb_text = verb_match.group(0)
    predicate_text = clause[verb_match.end() :].strip()

    if not inherit_target and _is_non_amending_subject(subject_text, verb_text):
        return [
            Amendment(
                section_number=section_number,
                target=None,
                operation="non_amending",
                raw_text=clause,
            )
        ], None

    if inherit_target is not None:
        parsed_sub = _ParsedSubject(
            code=inherit_target.code,
            chapter=inherit_target.chapter,
            sections=[inherit_target.section] if inherit_target.section else [],
            subdivision=inherit_target.subdivision,
            year=inherit_target.year,
            edition=inherit_target.edition,
        )
    else:
        parsed_sub = _parse_subject(subject_text, state)

    # 1. Repeal via verb ("is hereby repealed" / "are hereby repealed")
    if re.search(r"\brepealed\b", verb_text, re.IGNORECASE):
        if parsed_sub.code and parsed_sub.chapter:
            secs: list[str | None] = (
                list(parsed_sub.sections) if parsed_sub.sections else [None]
            )
            amendments = [
                Amendment(
                    section_number=section_number,
                    target=Target(
                        code=parsed_sub.code,
                        chapter=parsed_sub.chapter,
                        section=sec,
                        subdivision=parsed_sub.subdivision,
                        year=parsed_sub.year,
                        edition=parsed_sub.edition,
                    ),
                    operation="repeal",
                    raw_text=clause,
                )
                for sec in secs
            ]
            last_t = amendments[-1].target
            _update_state(state, last_t)
            return amendments, last_t
        return [
            Amendment(
                section_number=section_number,
                target=None,
                operation="unknown",
                raw_text=clause,
            )
        ], None

    # 2. Direct strike via verb ("is hereby stricken out")
    if re.search(r"\b(?:stricken|struck)\b", verb_text, re.IGNORECASE):
        has_insert = bool(
            re.search(
                r"\b(?:inserting|replacing|replaced|substituting)\b",
                predicate_text,
                re.IGNORECASE,
            )
        )
        op_head, inserted_text = _extract_body_after_intro(predicate_text)
        if has_insert and inserted_text is None:
            inserted_text = _extract_inline_inserted_text(op_head)
        operation: OperationType = "strike_and_insert" if has_insert else "strike"
        if parsed_sub.code and parsed_sub.chapter:
            secs = list(parsed_sub.sections) if parsed_sub.sections else [None]
            amendments = [
                Amendment(
                    section_number=section_number,
                    target=Target(
                        code=parsed_sub.code,
                        chapter=parsed_sub.chapter,
                        section=sec,
                        subdivision=parsed_sub.subdivision,
                        year=parsed_sub.year,
                        edition=parsed_sub.edition,
                    ),
                    operation=operation,
                    inserted_text=inserted_text if has_insert else None,
                    raw_text=clause,
                )
                for sec in secs
            ]
            last_t = amendments[-1].target
            _update_state(state, last_t)
            return amendments, last_t
        return [
            Amendment(
                section_number=section_number,
                target=None,
                operation="unknown",
                raw_text=clause,
            )
        ], None

    # 3. Amended verb: analyze predicate to classify operation & refine target.
    op_head, inserted_text = _extract_body_after_intro(predicate_text)

    # 3a. Inserting / adding a brand-new chapter into the General Laws
    new_ch_after_m = _INSERT_NEW_CHAPTER_AFTER_RE.search(op_head)
    add_new_ch_m = (
        _ADD_NEW_CHAPTER_RE.search(op_head) if parsed_sub.is_general_laws_root else None
    )
    if new_ch_after_m or add_new_ch_m:
        anchor_sub: str | None = None
        new_ch: str | None = None
        if new_ch_after_m:
            if new_ch_after_m.group(2):
                anchor_ch = _normalize_token(new_ch_after_m.group(2))
                side = new_ch_after_m.group("side").lower()
                anchor_sub = f"{side} chapter {anchor_ch}"
                new_ch = anchor_ch
            elif new_ch_after_m.group(3) and new_ch_after_m.group(4):
                new_ch = _normalize_token(new_ch_after_m.group(3))
                anchor_sub = (
                    f"after chapter {_normalize_token(new_ch_after_m.group(4))}"
                )
        if inserted_text:
            ch_head = _NEW_CHAPTER_HEAD_RE.search(inserted_text[:160])
            if ch_head:
                new_ch = _normalize_token(ch_head.group(1))
        if new_ch is None:
            ch_in_head = _NEW_CHAPTER_HEAD_RE.search(op_head)
            if ch_in_head:
                new_ch = _normalize_token(ch_in_head.group(1))
        if new_ch:
            target = Target(
                code="GL",
                chapter=new_ch,
                section=None,
                subdivision=anchor_sub,
                edition=parsed_sub.edition,
            )
            _update_state(state, target)
            return [
                Amendment(
                    section_number=section_number,
                    target=target,
                    operation="insert_new_section",
                    inserted_text=inserted_text,
                    raw_text=clause,
                )
            ], target

    # 3b. Inserting / adding brand-new section(s) into a chapter
    is_new_sec_after = _INSERT_NEW_SECTION_AFTER_RE.search(op_head)
    # A bare "the following:-" can also add text to the section named before it, so
    # it needs the heading of the new section.
    if (
        is_new_sec_after
        and is_new_sec_after.group("bare")
        and not _LEADING_SECTION_HEAD_RE.match(inserted_text or "")
    ):
        is_new_sec_after = None
    is_add_new_sec = _ADD_NEW_SECTION_RE.search(op_head)
    if (is_new_sec_after or is_add_new_sec) and not re.search(
        r"\b(?:striking|deleting)\b", op_head, re.IGNORECASE
    ):
        chapter_for_new = parsed_sub.chapter
        if (
            not chapter_for_new
            and is_new_sec_after
            and is_new_sec_after.group("chapter")
        ):
            chapter_for_new = _normalize_token(is_new_sec_after.group("chapter"))
        if parsed_sub.code and chapter_for_new:
            anchor_sub = parsed_sub.subdivision
            if is_new_sec_after:
                anchor_sec = _normalize_token(is_new_sec_after.group("section"))
                side = is_new_sec_after.group("side").lower()
                anchor_sub = f"{side} section {anchor_sec}"
            elif not anchor_sub:
                m_anchor = re.search(
                    r"\b(after|before)\s+section\s+(" + _SECTION_NUM + r")\b",
                    op_head,
                    re.IGNORECASE,
                )
                if m_anchor:
                    anchor_sub = (
                        f"{m_anchor.group(1).lower()} section "
                        f"{_normalize_token(m_anchor.group(2))}"
                    )

            new_sec: str | None = None
            m_head_sec = re.search(
                r"\bnew\s+section\s*,?\s*Section\s+(" + _SECTION_NUM + r")\b",
                op_head,
                re.IGNORECASE,
            )
            if m_head_sec:
                new_sec = _normalize_token(m_head_sec.group(1))
            elif inserted_text:
                m_body_sec = _NEW_SECTION_HEAD_RE.search(inserted_text[:160])
                if m_body_sec:
                    new_sec = _normalize_token(m_body_sec.group(1))

            target = Target(
                code=parsed_sub.code,
                chapter=chapter_for_new,
                section=new_sec,
                subdivision=anchor_sub,
                year=parsed_sub.year,
                edition=parsed_sub.edition,
            )
            state.last_code = parsed_sub.code
            state.last_chapter = chapter_for_new
            if parsed_sub.year is not None:
                state.last_year = parsed_sub.year
            if parsed_sub.edition is not None:
                state.last_edition = parsed_sub.edition
            return [
                Amendment(
                    section_number=section_number,
                    target=target,
                    operation="insert_new_section",
                    inserted_text=inserted_text,
                    raw_text=clause,
                )
            ], target

    # 3c. Standard operations on existing target(s)
    has_strike = bool(
        re.search(r"\b(?:striking|deleting|removing)\b", op_head, re.IGNORECASE)
    )
    has_replace = bool(
        re.search(r"\b(?:replacing|substituting|changing)\b", op_head, re.IGNORECASE)
    )
    has_insert = bool(
        re.search(
            r"\b(?:inserting|to\s+insert|including|to\s+include)\b",
            op_head,
            re.IGNORECASE,
        )
    )
    has_add = bool(
        re.search(r"\b(?:adding|to\s+add|addition\s+of)\b", op_head, re.IGNORECASE)
    )
    has_as_follows = bool(
        re.search(
            r"\b(?:(?:so\s+as\s+)?to\s+(?:read|provide)(?:\s+in\s+its\s+entirety)?\s+as\s+follows|^as\s+follows\b|amending\s+section\s+"
            + _SECTION_NUM
            + r"(?:\([^)]+\))?\s+as\s+follows)",
            op_head,
            re.IGNORECASE,
        )
    )
    has_repeal = bool(
        re.search(r"\b(?:repealing|to\s+repeal)\b", op_head, re.IGNORECASE)
    )
    # Omitted "by inserting" before "after the word ... the following ..."
    has_implicit_insert = bool(
        re.search(
            r"\bafter\s+(?:the\s+(?:words?|sentence|last\s+sentence|paragraph|definition)|subsection)\b.*?\b(?:the\s+)?following\b",
            op_head,
            re.IGNORECASE | re.DOTALL,
        )
    )

    if (
        (has_strike and (has_insert or has_add or has_replace))
        or has_replace
        or has_as_follows
    ):
        operation = "strike_and_insert"
    elif has_strike:
        operation = "strike"
    elif has_repeal:
        operation = "repeal"
    elif has_add:
        operation = "add"
    elif has_insert or has_implicit_insert:
        operation = "insert"
    else:
        operation = "unknown"

    # If the subject only named a chapter, recover target section(s) from op_head.
    sections = list(parsed_sub.sections)
    subdivision = parsed_sub.subdivision
    if not sections:
        m_strike_sec = _STRIKE_OR_REPEAL_SECTION_IN_OP_RE.search(op_head)
        if m_strike_sec:
            sections, inline_sub = _expand_section_spec(m_strike_sec.group(1))
            if inline_sub and not subdivision:
                subdivision = inline_sub
        else:
            m_in_sec = _IN_SECTION_IN_OP_RE.search(op_head)
            if m_in_sec:
                sections = [_normalize_token(m_in_sec.group(1))]
                if m_in_sec.group(2) and not subdivision:
                    subdivision = m_in_sec.group(2)

    if not (parsed_sub.code and parsed_sub.chapter):
        return [
            Amendment(
                section_number=section_number,
                target=None,
                operation="unknown",
                raw_text=clause,
            )
        ], None

    struck_text = (
        _extract_struck_text(op_head)
        if operation in ("strike", "strike_and_insert")
        else None
    )
    if operation == "strike_and_insert" and inserted_text is None:
        inserted_text = _extract_inline_inserted_text(op_head)
    if operation in ("insert", "add") and inserted_text is None:
        quoted_ins = _QUOTED_TEXT_RE.findall(op_head)
        if len(quoted_ins) == 1 and not re.search(
            r"\b(?:after|before)\s+the\s+words?\s+[\"“]", op_head, re.IGNORECASE
        ):
            inserted_text = quoted_ins[0]

    target_sections: list[str | None] = list(sections) if sections else [None]
    amendments = [
        Amendment(
            section_number=section_number,
            target=Target(
                code=parsed_sub.code,
                chapter=parsed_sub.chapter,
                section=sec,
                subdivision=subdivision,
                year=parsed_sub.year,
                edition=parsed_sub.edition,
            ),
            operation=operation,
            struck_text=struck_text,
            inserted_text=inserted_text if operation != "strike" else None,
            raw_text=clause,
        )
        for sec in target_sections
    ]
    last_t = amendments[-1].target
    _update_state(state, last_t)
    return amendments, last_t


def _update_state(state: _ParserState, target: Target | None) -> None:
    if target is None:
        return
    state.last_code = target.code
    state.last_chapter = target.chapter
    if target.section is not None:
        state.last_section = target.section
    if target.code == "Acts":
        state.last_year = target.year
    else:
        state.last_year = None
    if target.edition is not None:
        state.last_edition = target.edition


def parse_bill_amendments(document_text: str) -> list[Amendment]:
    """Parse bill ``DocumentText`` into a list of structured :class:`Amendment` records."""
    sections = split_sections(document_text)
    if not sections:
        return []

    state = _ParserState()
    results: list[Amendment] = []

    for sec_num, sec_body in sections:
        if not sec_body.strip():
            continue
        sub_clauses = _split_subsectioned_clauses(sec_body)
        for sub_clause in sub_clauses:
            chained = _split_chained_clauses(sub_clause)
            prior_target: Target | None = None
            for clause_text, inherits in chained:
                parsed, last_t = _parse_single_clause(
                    sec_num,
                    clause_text,
                    state,
                    inherit_target=prior_target if inherits else None,
                )
                results.extend(parsed)
                if last_t is not None:
                    prior_target = last_t

    return results


def extract_existing_mgl_targets(document_text: str) -> list[tuple[str, str]]:
    """Return unique ``(chapter, section)`` pairs for existing General Laws targets.

    Skips:
    - session law targets (``code == "Acts"``)
    - newly inserted sections/chapters (``operation == "insert_new_section"``)
    - non-amending or unparsed sections (``target is None``)
    - chapter-level targets without a specific section number
    """
    seen: set[tuple[str, str]] = set()
    targets: list[tuple[str, str]] = []

    for amendment in parse_bill_amendments(document_text):
        if amendment.target is None:
            continue
        if amendment.target.code != "GL":
            continue
        if amendment.operation == "insert_new_section":
            continue
        if not amendment.target.chapter or not amendment.target.section:
            continue
        pair = (amendment.target.chapter, amendment.target.section)
        if pair not in seen:
            seen.add(pair)
            targets.append(pair)

    return targets
