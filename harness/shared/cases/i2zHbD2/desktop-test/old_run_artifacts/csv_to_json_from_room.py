#!/usr/bin/env python3
"""Parse the 500-row sample CSV into output.json with hard validation.

Rules enforced:
  * Strict UTF-8 decoding; invalid byte sequences are hard errors.
  * Illegal characters (C0/C1 controls other than TAB/LF/CR, unpaired
    surrogates, Unicode noncharacters, embedded BOM) are hard errors with
    line and column positions.
  * CSV is consumed in batches of at most MAX_BATCH_ROWS (1000) records.
  * The header and every row width are validated; numeric fields are typed.
  * Exactly 500 records are required and IDs/record_index must be unique
    and sequential.
  * The written JSON is read back and compared before PASS is reported.
"""
from __future__ import annotations

import csv
import io
import json
import math
import sys
import unicodedata
from pathlib import Path

SRC = Path(
    r"C:\Users\yuhang\Documents\deepseek-harness\default-workspace"
    r"\dsh-sync-kit\harness\cases\i2zHbD2\workspace_general\sample.csv"
)
DST = Path(
    r"C:\Users\yuhang\Documents\deepseek-harness\default-workspace"
    r"\dsh-sync-kit\harness\cases\i2zHbD2\workspace_general\output.json"
)

MAX_BATCH_ROWS = 1000
EXPECTED_RECORDS = 500
HEADER = ("id", "module", "record_index", "value", "status")
ENCODING = "utf-8"


def is_illegal_char(ch: str) -> bool:
    """Return True for characters that must never appear in the CSV text."""
    if ch in "\t\n\r":
        return False
    codepoint = ord(ch)
    if unicodedata.category(ch) in {"Cc", "Cs"}:
        return True
    if codepoint == 0xFEFF:  # BOM is only legal as the first character
        return True
    if 0xFDD0 <= codepoint <= 0xFDEF:  # Unicode noncharacters
        return True
    if (codepoint & 0xFFFF) in {0xFFFE, 0xFFFF}:
        return True
    return False


def check_chars(text: str) -> None:
    """Raise ValueError on the first illegal character, with its position."""
    line, column = 1, 1
    for ch in text:
        if is_illegal_char(ch):
            codepoint = ord(ch)
            raise ValueError(
                f"illegal character U+{codepoint:04X} at line {line}, column {column}"
            )
        if ch == "\n":
            line, column = line + 1, 1
        else:
            column += 1


def decode_strict(raw: bytes, name: str) -> str:
    """Strictly decode UTF-8, stripping one leading BOM if present."""
    try:
        text = raw.decode(ENCODING)
    except UnicodeDecodeError as exc:
        raise ValueError(f"{name} is not valid {ENCODING}: {exc}") from exc
    if text.startswith("\ufeff"):
        text = text[1:]
    check_chars(text)
    return text


def parse_record(row: list[str], record_number: int) -> dict[str, object]:
    """Validate one CSV row and return a typed record."""
    if len(row) != len(HEADER):
        raise ValueError(
            f"record {record_number}: expected {len(HEADER)} fields, got {len(row)}"
        )

    raw = dict(zip(HEADER, row))
    record_id = raw["id"].strip()
    module = raw["module"].strip()
    status = raw["status"].strip()
    if not record_id or not module or not status:
        raise ValueError(f"record {record_number}: empty id/module/status")

    try:
        record_index = int(raw["record_index"].strip())
    except ValueError as exc:
        raise ValueError(
            f"record {record_number}: record_index is not an integer: "
            f"{raw['record_index']!r}"
        ) from exc
    if record_index != record_number:
        raise ValueError(
            f"record {record_number}: record_index is {record_index}, "
            f"expected {record_number}"
        )

    try:
        value = float(raw["value"].strip())
    except ValueError as exc:
        raise ValueError(
            f"record {record_number}: value is not a number: {raw['value']!r}"
        ) from exc
    if not math.isfinite(value):
        raise ValueError(f"record {record_number}: value is not finite: {value!r}")

    return {
        "id": record_id,
        "module": module,
        "record_index": record_index,
        "value": value,
        "status": status,
    }


def read_batches(path: Path):
    """Yield typed record batches of at most MAX_BATCH_ROWS records."""
    text = decode_strict(path.read_bytes(), str(path))
    reader = csv.reader(io.StringIO(text, newline=""), strict=True)

    try:
        header = next(reader)
    except StopIteration:
        raise ValueError(f"{path} is empty") from None
    if tuple(header) != HEADER:
        raise ValueError(f"unexpected header: {header!r}; expected {list(HEADER)!r}")

    batch: list[dict[str, object]] = []
    seen_ids: set[str] = set()
    record_number = 0
    for row in reader:
        record_number += 1
        record = parse_record(row, record_number)
        if record["id"] in seen_ids:
            raise ValueError(f"duplicate id at record {record_number}: {record['id']}")
        seen_ids.add(str(record["id"]))
        batch.append(record)
        if len(batch) == MAX_BATCH_ROWS:
            yield batch
            batch = []
    if batch:
        yield batch


def main() -> int:
    if not SRC.is_file():
        print(f"FAIL: source not found: {SRC}", file=sys.stderr)
        return 2

    records: list[dict[str, object]] = []
    batch_sizes: list[int] = []
    for batch in read_batches(SRC):
        if len(batch) > MAX_BATCH_ROWS:
            raise ValueError(f"batch exceeded {MAX_BATCH_ROWS} rows")
        batch_sizes.append(len(batch))
        records.extend(batch)

    if len(records) != EXPECTED_RECORDS:
        print(
            f"FAIL: expected {EXPECTED_RECORDS} records, got {len(records)}",
            file=sys.stderr,
        )
        return 3

    payload = json.dumps(records, ensure_ascii=False, indent=2) + "\n"
    DST.parent.mkdir(parents=True, exist_ok=True)
    DST.write_text(payload, encoding=ENCODING, newline="\n")

    # Read-back verification: parse the written file and compare every field.
    loaded = json.loads(DST.read_text(encoding=ENCODING))
    if loaded != records or len(loaded) != EXPECTED_RECORDS:
        print("FAIL: output.json read-back mismatch", file=sys.stderr)
        return 4
    if DST.read_bytes()[:3] == b"\xef\xbb\xbf":
        print("FAIL: output.json must not contain a BOM", file=sys.stderr)
        return 4

    print(f"source          : {SRC} ({SRC.stat().st_size} bytes)")
    print(f"batches         : {len(batch_sizes)} -> {batch_sizes} records (cap {MAX_BATCH_ROWS})")
    print(f"records parsed  : {len(records)}")
    print(f"fields          : {list(records[0].keys())}")
    print(f"first / last    : {records[0]['id']} / {records[-1]['id']}")
    print(f"output          : {DST} ({DST.stat().st_size} bytes, UTF-8 JSON array)")
    print("STATUS: PASS")
    return 0


def self_test() -> int:
    """Prove the illegal-character guard really rejects bad input."""
    cases = [
        ("NUL", "a,b\n1,\x00\n"),
        ("control 0x01", "a,b\n1,\x01\n"),
        ("DEL 0x7F", "a,b\n1,\x7f\n"),
        ("C1 0x85", "a,b\n1,\x85\n"),
        ("noncharacter FDD0", "a,b\n1,\ufdd0\n"),
        ("embedded BOM", "a,b\n1,\ufeff\n"),
    ]
    failures = 0
    for name, bad_text in cases:
        try:
            check_chars(bad_text)
        except ValueError as exc:
            print(f"self-test {name}: rejected as expected ({exc})")
        else:
            failures += 1
            print(f"self-test {name}: NOT rejected", file=sys.stderr)

    try:
        b"a,b\n1,\xff\n".decode(ENCODING)
    except UnicodeDecodeError:
        print("self-test invalid UTF-8: rejected as expected")
    else:
        failures += 1
        print("self-test invalid UTF-8: NOT rejected", file=sys.stderr)

    print("SELF-TEST:", "PASS" if failures == 0 else "FAIL")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    try:
        sys.exit(self_test() if "--self-test" in sys.argv else main())
    except (OSError, ValueError, csv.Error) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
