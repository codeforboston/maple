"""Coverage report script for the bill amendment parser across a General Court session.

Fetches all bills from the public Massachusetts Legislature API (no credentials
required) — or reads a previously saved JSONL file via ``--input`` — runs
:func:`amendments.parse_bill_amendments` over every bill, reports the share of
sections classified broken down by operation, and lists ``unknown`` sections for
review.

Usage:
    python llm/amendment_coverage.py --court 194
    python llm/amendment_coverage.py --input bills_194.jsonl
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Iterable

import requests

from amendments import Amendment, parse_bill_amendments

API_BASE = "https://malegislature.gov/api"


def fetch_session_bills(
    court: int = 194,
    *,
    max_workers: int = 16,
    limit: int | None = None,
    timeout: int = 25,
) -> list[dict]:
    """Fetch bill documents for ``court`` from the public MA Legislature API."""
    session = requests.Session()
    adapter = requests.adapters.HTTPAdapter(
        pool_connections=max_workers, pool_maxsize=max_workers, max_retries=3
    )
    session.mount("https://", adapter)

    resp = session.get(f"{API_BASE}/GeneralCourts/{court}/Documents", timeout=30)
    resp.raise_for_status()
    docs = resp.json()
    bill_numbers = sorted({d["BillNumber"] for d in docs if d.get("BillNumber")})
    if limit is not None:
        bill_numbers = bill_numbers[:limit]

    def _fetch_one(bill_number: str) -> dict:
        url = f"{API_BASE}/GeneralCourts/{court}/Documents/{bill_number}"
        r = session.get(url, timeout=timeout)
        if r.status_code != 200:
            return {"BillNumber": bill_number, "error": r.status_code}
        data = r.json()
        return {
            "BillNumber": bill_number,
            "Title": data.get("Title"),
            "DocumentText": data.get("DocumentText"),
        }

    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        return list(pool.map(_fetch_one, bill_numbers))


def load_bills_jsonl(path: Path) -> list[dict]:
    """Load bills from a JSONL file containing ``BillNumber`` and ``DocumentText``."""
    bills: list[dict] = []
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                bills.append(json.loads(line))
    return bills


def analyze_bills(bills: Iterable[dict]) -> dict:
    """Run the amendment parser across ``bills`` and return coverage statistics."""
    total_bills = 0
    bills_with_text = 0
    total_amendments = 0
    operation_counts: Counter[str] = Counter()
    code_counts: Counter[str] = Counter()

    # Track per-section classification (each (bill, section_number) block).
    total_sections = 0
    classified_sections = 0
    section_operation_counts: Counter[str] = Counter()
    unknown_sections: list[dict] = []

    for bill in bills:
        total_bills += 1
        bill_number = bill.get("BillNumber") or bill.get("bill_number") or "UNKNOWN"
        doc_text = bill.get("DocumentText") or bill.get("document_text")
        if not doc_text or not str(doc_text).strip():
            continue
        bills_with_text += 1

        amendments: list[Amendment] = parse_bill_amendments(str(doc_text))
        by_section: dict[str, list[Amendment]] = {}
        for a in amendments:
            total_amendments += 1
            operation_counts[a.operation] += 1
            if a.target is not None:
                code_counts[a.target.code] += 1
            by_section.setdefault(a.section_number, []).append(a)

        for sec_num, sec_amendments in by_section.items():
            total_sections += 1
            ops = {a.operation for a in sec_amendments}
            if "unknown" in ops:
                section_operation_counts["unknown"] += 1
                snippet = " ".join(sec_amendments[0].raw_text.split())[:240]
                unknown_sections.append(
                    {
                        "bill_number": bill_number,
                        "section_number": sec_num,
                        "snippet": snippet,
                    }
                )
            else:
                classified_sections += 1
                # Count primary operation for the section block.
                section_operation_counts[sec_amendments[0].operation] += 1

    classified_pct = (
        (classified_sections / total_sections * 100.0) if total_sections else 0.0
    )
    return {
        "total_bills": total_bills,
        "bills_with_text": bills_with_text,
        "total_sections": total_sections,
        "classified_sections": classified_sections,
        "unknown_section_count": len(unknown_sections),
        "classified_pct": classified_pct,
        "total_amendments": total_amendments,
        "section_operation_counts": dict(section_operation_counts.most_common()),
        "amendment_operation_counts": dict(operation_counts.most_common()),
        "target_code_counts": dict(code_counts.most_common()),
        "unknown_sections": unknown_sections,
    }


def format_report(summary: dict, *, max_unknowns: int = 50) -> str:
    """Format coverage statistics as a human-readable markdown report."""
    lines = [
        "## Amendment Parser Coverage Report",
        "",
        f"- **Bills scanned:** {summary['total_bills']:,} ({summary['bills_with_text']:,} with DocumentText)",
        f"- **Sections parsed:** {summary['total_sections']:,}",
        f"- **Sections classified:** {summary['classified_sections']:,} / {summary['total_sections']:,} ({summary['classified_pct']:.2f}%)",
        f"- **Unclassified (`unknown`) sections:** {summary['unknown_section_count']:,}",
        f"- **Total amendment records emitted:** {summary['total_amendments']:,}",
        "",
        "### Sections by operation",
        "",
        "| Operation | Sections | Share |",
        "| --- | ---: | ---: |",
    ]
    total_sec = summary["total_sections"] or 1
    for op, count in summary["section_operation_counts"].items():
        lines.append(f"| `{op}` | {count:,} | {count / total_sec * 100:.2f}% |")

    lines.extend(
        [
            "",
            "### Targets by body of law",
            "",
            "| Code | Amendment records |",
            "| --- | ---: |",
        ]
    )
    for code, count in summary["target_code_counts"].items():
        lines.append(f"| `{code}` | {count:,} |")

    unknowns = summary["unknown_sections"]
    if unknowns:
        lines.extend(
            [
                "",
                f"### Unknown sections (showing {min(len(unknowns), max_unknowns)} of {len(unknowns)})",
                "",
            ]
        )
        for item in unknowns[:max_unknowns]:
            lines.append(
                f"- **{item['bill_number']} SECTION {item['section_number']}**: {item['snippet']}"
            )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--court", type=int, default=194, help="General Court number")
    parser.add_argument(
        "--input",
        type=Path,
        default=None,
        help="Optional JSONL file of bills instead of fetching from the API",
    )
    parser.add_argument(
        "--save-cache",
        type=Path,
        default=None,
        help="Optional path to save fetched bills as JSONL",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Optional cap on number of bills to fetch",
    )
    parser.add_argument(
        "--max-unknowns",
        type=int,
        default=50,
        help="Maximum number of unknown sections to list in the report",
    )
    args = parser.parse_args(argv)

    if args.input is not None:
        bills = load_bills_jsonl(args.input)
    else:
        bills = fetch_session_bills(args.court, limit=args.limit)
        if args.save_cache is not None:
            with args.save_cache.open("w", encoding="utf-8") as fh:
                for bill in bills:
                    fh.write(json.dumps(bill) + "\n")

    summary = analyze_bills(bills)
    print(format_report(summary, max_unknowns=args.max_unknowns))
    return 0


if __name__ == "__main__":
    sys.exit(main())
