import json
from pathlib import Path
from unittest.mock import patch

import pytest

from amendments import (
    Amendment,
    Target,
    extract_existing_mgl_targets,
    parse_bill_amendments,
    split_sections,
)
import llm_functions


FIXTURES_PATH = Path(__file__).parent / "fixtures" / "bills_194.json"


@pytest.fixture(scope="module")
def bills_194() -> dict[str, dict]:
    return json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))


class TestReal194thBills:
    """Fixtures from 28 real 194th General Court bills covering every operation and body of law."""

    def test_h2995_special_act_does_not_target_general_laws(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H2995"]["document_text"])
        assert len(amendments) == 4

        s1, s2, s3, s4 = amendments
        assert s1.section_number == "1"
        assert s1.target == Target(
            code="Acts",
            chapter="242",
            section="1",
            subdivision="The first paragraph",
            year=2022,
        )
        assert s1.operation == "strike_and_insert"
        assert s1.struck_text == "2 years"
        assert s1.inserted_text == "1 year"

        assert s2.section_number == "2"
        assert s2.target == Target(
            code="Acts",
            chapter="242",
            section="2",
            year=2022,
        )
        assert s2.operation == "strike_and_insert"
        assert s2.struck_text == "2 years"
        assert s2.inserted_text == "1 year."

        assert s3.section_number == "3"
        assert s3.target is None
        assert s3.operation == "non_amending"

        assert s4.section_number == "4"
        assert s4.target is None
        assert s4.operation == "non_amending"

        # H.2995 amends only a 2022 special act; it must yield zero MGL targets.
        assert extract_existing_mgl_targets(bills_194["H2995"]["document_text"]) == []

    def test_h1002_gl_strike_and_insert_without_section_header(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1002"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.target == Target(
            code="GL",
            chapter="10",
            section="35BBB",
            edition="2018 Official Edition",
        )
        assert a.operation == "strike_and_insert"
        assert a.struck_text == "$1"
        assert a.inserted_text == "$5"

    def test_h1004_insert_new_section_and_as_so_appearing(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1004"]["document_text"])
        assert len(amendments) == 9

        # SECTION 1 inserts new section 93A after section 93 of c.143
        assert amendments[0].operation == "insert_new_section"
        assert amendments[0].target is not None
        assert amendments[0].target.code == "GL"
        assert amendments[0].target.chapter == "143"
        assert amendments[0].target.section == "93A"
        assert amendments[0].inserted_text is not None
        assert "Section 93A." in amendments[0].inserted_text

        # SECTION 2 amends existing section 93 of c.143 via "as so appearing"
        assert amendments[1].operation == "strike_and_insert"
        assert amendments[1].target is not None
        assert amendments[1].target.code == "GL"
        assert amendments[1].target.chapter == "143"
        assert amendments[1].target.section == "93"

        # SECTION 9 is non-amending ("Notwithstanding any special or general law...")
        assert amendments[8].operation == "non_amending"
        assert amendments[8].target is None

        # Existing MGL targets must exclude newly inserted 93A and include existing sections
        mgl_targets = extract_existing_mgl_targets(bills_194["H1004"]["document_text"])
        assert ("143", "93A") not in mgl_targets
        assert ("143", "93") in mgl_targets
        assert ("143", "95") in mgl_targets
        assert ("21A", "2") in mgl_targets

    def test_h1005_said_section_and_said_chapter_backref(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1005"]["document_text"])
        assert len(amendments) >= 2
        assert amendments[0].target == Target(
            code="GL",
            chapter="21N",
            section="1",
            edition="2022 Official Edition",
        )
        assert amendments[0].operation == "insert"

        assert amendments[1].target == Target(
            code="GL",
            chapter="21N",
            section="1",
            edition="2022 Official Edition",
        )
        assert amendments[1].operation == "insert"

    def test_h1012_subdivision_and_backref(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1012"]["document_text"])
        assert len(amendments) == 2
        assert amendments[0].target == Target(
            code="GL",
            chapter="21",
            section="43A",
            edition="2020 Official Edition",
        )
        assert amendments[0].operation == "insert"

        assert amendments[1].target == Target(
            code="GL",
            chapter="21",
            section="43A",
            subdivision="Subsection (g)",
            edition="2020 Official Edition",
        )
        assert amendments[1].operation == "strike_and_insert"

    def test_h1016_massachusetts_general_laws_repeal(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1016"]["document_text"])
        assert len(amendments) == 1
        assert amendments[0].target == Target(code="GL", chapter="131", section="57")
        assert amendments[0].operation == "repeal"
        assert extract_existing_mgl_targets(bills_194["H1016"]["document_text"]) == [
            ("131", "57")
        ]

    def test_h1017_non_amending_agency_directive(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1017"]["document_text"])
        assert len(amendments) == 3
        assert all(
            a.operation == "non_amending" and a.target is None for a in amendments
        )

    def test_h1018_insert_and_add_with_said_chapter(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1018"]["document_text"])
        assert len(amendments) == 3
        assert [a.operation for a in amendments] == ["insert", "insert", "add"]
        assert [(a.target.chapter, a.target.section) for a in amendments] == [
            ("21G", "2"),
            ("21G", "2"),
            ("21G", "5"),
        ]

    def test_h1021_gl_with_acts_provenance_stays_gl(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1021"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.target is not None
        assert a.target.code == "GL"
        assert a.target.chapter == "128"
        assert a.target.section == "2"
        assert a.target.year is None
        assert a.operation == "add"
        assert extract_existing_mgl_targets(bills_194["H1021"]["document_text"]) == [
            ("128", "2")
        ]

    def test_h1034_insert_new_section_en_dash(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1034"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.operation == "insert_new_section"
        assert a.target is not None
        assert a.target.code == "GL"
        assert a.target.chapter == "140"
        assert a.target.section == "6C"
        assert extract_existing_mgl_targets(bills_194["H1034"]["document_text"]) == []

    def test_h1054_chapter_before_section_syntax(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1054"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.target == Target(
            code="GL",
            chapter="132A",
            section="2D",
            edition="2020 Official Edition",
        )
        assert a.operation == "insert"

    def test_h1057_gl_insert_after_word(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1057"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.target == Target(
            code="GL",
            chapter="131",
            section="57",
            edition="2022 Official Edition",
        )
        assert a.operation == "insert"
        assert a.inserted_text is not None
        assert "with the exception of deer" in a.inserted_text

    def test_h1064_mixed_gl_and_acts_repeal(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1064"]["document_text"])
        assert len(amendments) == 10
        assert amendments[0].target.code == "GL"
        assert amendments[0].target.chapter == "21A"
        assert amendments[0].target.section == "10G"
        assert amendments[0].operation == "strike_and_insert"
        assert amendments[0].struck_text == "Inland Fish"

        assert amendments[9].target == Target(
            code="Acts", chapter="101", section="14", year=2003
        )
        assert amendments[9].operation == "repeal"

        mgl_targets = extract_existing_mgl_targets(bills_194["H1064"]["document_text"])
        assert ("101", "14") not in mgl_targets
        assert ("21A", "10G") in mgl_targets
        assert ("131", "22A") in mgl_targets

    def test_h1066_add_sentence_double_hyphen(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1066"]["document_text"])
        assert len(amendments) == 1
        assert amendments[0].operation == "add"
        assert amendments[0].target == Target(
            code="GL",
            chapter="131",
            section="11",
            edition="2022 Official Edition",
        )
        assert amendments[0].inserted_text is not None
        assert "George L. Darey" in amendments[0].inserted_text

    def test_h1077_insert_new_section_33a(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1077"]["document_text"])
        assert len(amendments) == 1
        assert amendments[0].operation == "insert_new_section"
        assert amendments[0].target.code == "GL"
        assert amendments[0].target.chapter == "148"
        assert amendments[0].target.section == "33A"
        assert extract_existing_mgl_targets(bills_194["H1077"]["document_text"]) == []

    def test_h1149_new_sections_and_existing_subsection_add(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1149"]["document_text"])
        assert len(amendments) == 4
        assert [a.operation for a in amendments] == [
            "insert_new_section",
            "insert_new_section",
            "add",
            "insert_new_section",
        ]
        # Only section 2 of c.176X already exists in MGL
        assert extract_existing_mgl_targets(bills_194["H1149"]["document_text"]) == [
            ("176X", "2")
        ]

    def test_h1291_acts_with_leading_notwithstanding(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1291"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.target == Target(code="Acts", chapter="260", section="75", year=2020)
        assert a.operation == "insert"
        assert extract_existing_mgl_targets(bills_194["H1291"]["document_text"]) == []

    def test_h1336_strike_only(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1336"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.target == Target(
            code="GL",
            chapter="151A",
            section="6",
            edition="2022 Official Edition",
        )
        assert a.operation == "strike"
        assert a.inserted_text is None

    def test_h1365_strike_only_with_subdivision(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1365"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.target == Target(
            code="GL",
            chapter="118E",
            section="31",
            subdivision="Subsection (b)",
            edition="2020 Official Edition",
        )
        assert a.operation == "strike"

    def test_h14_strike_and_insert_section_then_repeal_then_effective_date(
        self, bills_194
    ):
        amendments = parse_bill_amendments(bills_194["H14"]["document_text"])
        assert len(amendments) == 3
        assert amendments[0].operation == "strike_and_insert"
        assert amendments[0].target.code == "GL"
        assert amendments[0].target.chapter == "30B"
        assert amendments[0].target.section == "23"

        assert amendments[1].operation == "repeal"
        assert amendments[1].target == Target(code="GL", chapter="30B", section="23")

        assert amendments[2].operation == "non_amending"
        assert amendments[2].target is None

        assert extract_existing_mgl_targets(bills_194["H14"]["document_text"]) == [
            ("30B", "23")
        ]

    def test_h1486_resolve_is_non_amending(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1486"]["document_text"])
        assert len(amendments) == 1
        assert amendments[0].operation == "non_amending"
        assert amendments[0].target is None
        assert extract_existing_mgl_targets(bills_194["H1486"]["document_text"]) == []

    def test_h1490_multiple_acts_sections_repeal(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1490"]["document_text"])
        assert len(amendments) == 3
        assert [a.target for a in amendments] == [
            Target(code="Acts", chapter="150", section="28", year=2024),
            Target(code="Acts", chapter="150", section="52", year=2024),
            Target(code="Acts", chapter="150", section="144", year=2024),
        ]
        assert all(a.operation == "repeal" for a in amendments)
        assert extract_existing_mgl_targets(bills_194["H1490"]["document_text"]) == []

    def test_h1583_acts_repeal_without_section_header(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1583"]["document_text"])
        assert len(amendments) == 1
        assert amendments[0].target == Target(
            code="Acts", chapter="26", section="639", year=2003
        )
        assert amendments[0].operation == "repeal"

    def test_h1884_range_strike_in_operation_clause(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H1884"]["document_text"])
        s6 = [a for a in amendments if a.section_number == "6"]
        assert len(s6) == 3
        assert [a.target.section for a in s6] == ["52", "53", "54"]
        assert all(a.target.chapter == "234A" and a.operation == "strike" for a in s6)

        mgl_targets = extract_existing_mgl_targets(bills_194["H1884"]["document_text"])
        for sec in ["49", "50", "51", "52", "53", "54", "55", "59"]:
            assert ("234A", sec) in mgl_targets

    def test_h2071_gl_with_acts_provenance_and_acts_ranges(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H2071"]["document_text"])
        s4 = [a for a in amendments if a.section_number == "4"]
        assert [
            (a.target.code, a.target.chapter, a.target.section, a.target.year)
            for a in s4
        ] == [
            ("Acts", "121", "6", 2018),
            ("Acts", "121", "7", 2018),
            ("Acts", "121", "8", 2018),
            ("Acts", "121", "9", 2018),
        ]
        assert all(a.operation == "repeal" for a in s4)

        # Only GL c.136 §§6 and 16 should be fetched from MGL
        assert extract_existing_mgl_targets(bills_194["H2071"]["document_text"]) == [
            ("136", "6"),
            ("136", "16"),
        ]

    def test_h4833_insert_new_chapter(self, bills_194):
        amendments = parse_bill_amendments(bills_194["H4833"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.operation == "insert_new_section"
        assert a.target is not None
        assert a.target.code == "GL"
        assert a.target.chapter == "38A"
        assert a.target.section is None
        assert extract_existing_mgl_targets(bills_194["H4833"]["document_text"]) == []

    def test_s1001_acts_with_later_acts_provenance_and_said_backref(self, bills_194):
        amendments = parse_bill_amendments(bills_194["S1001"]["document_text"])
        assert len(amendments) == 3
        assert amendments[0].target.code == "Acts"
        assert amendments[0].target.chapter == "193"
        assert amendments[0].target.section == "2"
        assert amendments[0].target.year == 2000
        assert amendments[0].struck_text == "45"
        assert amendments[0].inserted_text == "40."

        assert amendments[1].target.code == "Acts"
        assert amendments[1].target.chapter == "193"
        assert amendments[1].target.section == "3"
        assert amendments[1].target.year == 2000

        assert amendments[2].target.code == "Acts"
        assert amendments[2].target.chapter == "193"
        assert amendments[2].target.section == "3"
        assert amendments[2].target.year == 2000

        assert extract_existing_mgl_targets(bills_194["S1001"]["document_text"]) == []

    def test_s1002_acts_add_after_word(self, bills_194):
        amendments = parse_bill_amendments(bills_194["S1002"]["document_text"])
        assert len(amendments) == 1
        a = amendments[0]
        assert a.target == Target(code="Acts", chapter="150", section="7", year=2024)
        assert a.operation == "add"
        assert a.inserted_text is not None
        assert "single family housing" in a.inserted_text


class TestEdgeCases:
    """Hand-written edge cases for back-references, multi-targets, ranges, and unknown sections."""

    def test_empty_and_whitespace_text(self):
        assert split_sections("") == []
        assert parse_bill_amendments("   \n\t  ") == []
        assert extract_existing_mgl_targets("") == []

    def test_said_section_without_explicit_number_inherits_chapter_and_section(self):
        text = (
            "SECTION 1. Section 5 of chapter 93K of the General Laws, as appearing in the "
            '2022 Official Edition, is hereby amended by striking out the word "old" and '
            'inserting in place thereof the word "new".\n'
            "SECTION 2. Said section, as so appearing, is hereby further amended by "
            'striking out the word "foo".\n'
        )
        amendments = parse_bill_amendments(text)
        assert len(amendments) == 2
        assert amendments[1].target == Target(
            code="GL",
            chapter="93K",
            section="5",
            edition="2022 Official Edition",
        )
        assert amendments[1].operation == "strike"
        assert amendments[1].struck_text == "foo"

    def test_multiple_operations_chained_in_single_section(self):
        text = (
            "SECTION 1. Section 17 of chapter 40A of the General Laws is hereby amended by "
            'striking the words "may appeal" and inserting in place thereof the words '
            '"may petition"; and is further amended by striking out the last sentence.'
        )
        amendments = parse_bill_amendments(text)
        assert len(amendments) == 2
        assert amendments[0].section_number == "1"
        assert amendments[0].operation == "strike_and_insert"
        assert amendments[0].target == Target(code="GL", chapter="40A", section="17")
        assert amendments[1].section_number == "1"
        assert amendments[1].operation == "strike"
        assert amendments[1].target == Target(code="GL", chapter="40A", section="17")

    def test_range_sections_to_inclusive(self):
        text = (
            "SECTION 1. Sections 3 to 5, inclusive, of chapter 10 of the General Laws "
            "are hereby repealed."
        )
        amendments = parse_bill_amendments(text)
        assert len(amendments) == 3
        assert [(a.target.chapter, a.target.section) for a in amendments] == [
            ("10", "3"),
            ("10", "4"),
            ("10", "5"),
        ]
        assert all(a.operation == "repeal" for a in amendments)

    def test_ucc_hyphenated_section_with_subsection(self):
        text = "SECTION 1. Section 3-116(c) of chapter 106 of the General Laws is hereby repealed."
        amendments = parse_bill_amendments(text)
        assert len(amendments) == 1
        assert amendments[0].target == Target(
            code="GL", chapter="106", section="3-116", subdivision="(c)"
        )
        assert amendments[0].operation == "repeal"

    def test_fractional_chapter_and_further_hereby_and_said_subdivision(self):
        text = (
            "SECTION 1. Section 2 of Chapter 159A½, as appearing in the 2022 Official Edition, "
            "is further hereby amended by inserting after subsection (a) the following subsection:- (b) Test.\n"
            "SECTION 2. Said subsection (b) is further amended by adding the following sentence:- More.\n"
            "SECTION 3. Said section of said chapter is amended as follows: Replaced text."
        )
        amendments = parse_bill_amendments(text)
        assert len(amendments) == 3
        assert amendments[0].target == Target(
            code="GL",
            chapter="159A½",
            section="2",
            edition="2022 Official Edition",
        )
        assert amendments[0].operation == "insert"

        assert amendments[1].target is not None
        assert amendments[1].target.chapter == "159A½"
        assert amendments[1].target.section == "2"
        assert amendments[1].operation == "add"

        assert amendments[2].target is not None
        assert amendments[2].target.chapter == "159A½"
        assert amendments[2].target.section == "2"
        assert amendments[2].operation == "strike_and_insert"

    def test_abbreviated_chapter_and_to_repeal_range(self):
        text = (
            "SECTION 1. Section 269 of c. 238 of the Acts of 2024 is amended as follows: New text.\n"
            "SECTION 2. Chapter 150 of the Massachusetts General Laws is hereby amended to repeal sections 3 through 5, inclusive."
        )
        amendments = parse_bill_amendments(text)
        assert amendments[0].target == Target(
            code="Acts", chapter="238", section="269", year=2024
        )
        assert amendments[0].operation == "strike_and_insert"
        assert [
            (a.target.chapter, a.target.section, a.operation) for a in amendments[1:]
        ] == [
            ("150", "3", "repeal"),
            ("150", "4", "repeal"),
            ("150", "5", "repeal"),
        ]

    @pytest.mark.parametrize(
        "insertion, anchor",
        [
            ("inserting after section 12 the following section:-", "after section 12"),
            (
                "inserting before section 12 the following section:-",
                "before section 12",
            ),
            (
                "inserting, before section 12, the following section:-",
                "before section 12",
            ),
            (
                "adding, after section 12, the following 2 sections:-",
                "after section 12",
            ),
            ("inserting after section 12 the following:-", "after section 12"),
            ("inserting, before section 12, the following: ", "before section 12"),
        ],
    )
    @pytest.mark.parametrize("quote", [("", ""), ("“", "”")])
    def test_new_section_keeps_its_anchor(self, insertion, anchor, quote):
        body = (
            f"{quote[0]}Section 11A. The department shall publish a report.{quote[1]}"
        )
        amendments = parse_bill_amendments(
            f"SECTION 3. Chapter 90 of the General Laws is hereby amended by {insertion}\n{body}"
        )
        assert len(amendments) == 1
        assert amendments[0].operation == "insert_new_section"
        assert amendments[0].target == Target(
            code="GL", chapter="90", section="11A", subdivision=anchor
        )
        assert "Section 11A." in amendments[0].inserted_text

    def test_new_section_before_another_with_chapter_in_the_anchor(self):
        amendments = parse_bill_amendments(
            "SECTION 1. The General Laws are hereby amended by inserting, before section 12 "
            "of chapter 90, the following section:-\nSection 11A. The department shall publish a report."
        )
        assert [a.target for a in amendments] == [
            Target(
                code="GL", chapter="90", section="11A", subdivision="before section 12"
            )
        ]

    @pytest.mark.parametrize(
        "insertion, anchor",
        [
            (
                "inserting before chapter 12 the following chapter:-",
                "before chapter 12",
            ),
            (
                "inserting, after chapter 12, the following chapter:-",
                "after chapter 12",
            ),
            ("adding chapter 11A after chapter 12, as follows:-", "after chapter 12"),
        ],
    )
    def test_new_chapter_keeps_its_anchor(self, insertion, anchor):
        amendments = parse_bill_amendments(
            f"SECTION 1. The General Laws are hereby amended by {insertion}\nCHAPTER 11A.\nReports.\nSection 1. Text."
        )
        assert amendments[0].operation == "insert_new_section"
        assert amendments[0].target == Target(
            code="GL", chapter="11A", subdivision=anchor
        )

    @pytest.mark.parametrize(
        "body",
        [
            "The department shall publish a report.",
            "The report under section 11A shall be public.",
            "(b) As set out in Section 11A. the department shall publish a report.",
        ],
    )
    def test_the_following_without_a_section_heading_is_no_new_section(self, body):
        text = f"SECTION 1. Chapter 90 of the General Laws is hereby amended by inserting after section 12 the following:-\n{body}"
        amendments = parse_bill_amendments(text)
        assert [a.operation for a in amendments] == ["insert"]
        assert amendments[0].target.section != "11A"

    def test_malformed_amending_clause_classified_as_unknown(self):
        text = "SECTION 1. The aforementioned statute is hereby amended in an unspecified manner."
        amendments = parse_bill_amendments(text)
        assert len(amendments) == 1
        assert amendments[0].operation == "unknown"
        assert amendments[0].target is None

    def test_to_dict_schema(self):
        a = Amendment(
            section_number="1",
            target=Target(code="Acts", chapter="242", section="1", year=2022),
            operation="strike_and_insert",
            struck_text="2 years",
            inserted_text="1 year",
        )
        assert a.to_dict() == {
            "section_number": "1",
            "target": {
                "code": "Acts",
                "chapter": "242",
                "section": "1",
                "year": 2022,
            },
            "operation": "strike_and_insert",
            "struck_text": "2 years",
            "inserted_text": "1 year",
        }


class TestExtractBillContextIntegration:
    """Verify llm_functions.extract_bill_context uses the structured amendment parser."""

    def test_h2995_does_not_query_mgl_c242_s1(self, bills_194):
        with (
            patch.object(
                llm_functions,
                "query_section_text_all_bills",
                return_value=([], []),
            ) as mock_query,
            patch.object(
                llm_functions,
                "get_chap_sec_names_internal",
                return_value="",
            ) as mock_names,
        ):
            combined_mgl, mgl_names = llm_functions.extract_bill_context(
                bills_194["H2995"]["document_text"]
            )

        mock_query.assert_called_once_with([])
        mock_names.assert_called_once_with([])
        assert combined_mgl == "None"
        assert mgl_names == ""

    def test_existing_gl_targets_passed_and_new_sections_skipped(self, bills_194):
        with (
            patch.object(
                llm_functions,
                "query_section_text_all_bills",
                return_value=(["Section 2 text."], []),
            ) as mock_query,
            patch.object(
                llm_functions,
                "get_chap_sec_names_internal",
                return_value="Chapter 176X: Dental Benefits",
            ) as mock_names,
        ):
            combined_mgl, mgl_names = llm_functions.extract_bill_context(
                bills_194["H1149"]["document_text"]
            )

        mock_query.assert_called_once_with([("176X", "2")])
        mock_names.assert_called_once_with([("176X", "2")])
        assert combined_mgl == "Section 2 text."
        assert mgl_names == "Chapter 176X: Dental Benefits"
