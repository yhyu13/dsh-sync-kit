# -*- coding: utf-8 -*-
"""Parse a CSV file into JSON using bounded batches.

Hard constraints implemented here:
  * MAX_BATCH_ROWS = 1000 -- a single batch must never exceed 1000 rows.
  * Illegal characters (bad UTF-8, U+FFFD, control chars) raise an error;
    they are never skipped, dropped or silently replaced.

Usage:
    python csv_to_json.py [input.csv] [output.json]
"""
from __future__ import annotations

import csv
import io
import json
import sys
from pathlib import Path

MAX_BATCH_ROWS = 1000                     # hard cap for one batch
ALLOWED_CONTROL = {"\t", "\r", "\n"}       # tab / CR / LF are legal CSV text
REPLACEMENT_CHAR = "\ufffd"
INT_FIELDS = {"record_index"}
FLOAT_FIELDS = {"value"}


class IllegalCharacterError(ValueError):
    """Source text contains a character we refuse to pass through."""


def decode_strict(raw: bytes, source: str) -> str:
    """Decode UTF-8 strictly and reject illegal characters. Never repairs data."""
    try:
        text = raw.decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise IllegalCharacterError(
            "{0}: 非法字节序列 @byte {1}: {2}".format(source, exc.start, exc)
        ) from exc

    for idx, ch in enumerate(text):
        if ch == REPLACEMENT_CHAR:
            raise IllegalCharacterError(
                "{0}: 出现 U+FFFD 替换字符 @char {1}（文件已被有损转码）".format(source, idx)
            )
        code = ord(ch)
        if (code < 0x20 and ch not in ALLOWED_CONTROL) or code == 0x7F:
            line_no = text.count("\n", 0, idx) + 1
            raise IllegalCharacterError(
                "{0}: 非法控制字符 U+{1:04X} @line {2}".format(source, code, line_no)
            )
    return text


def iter_batches(rows, limit: int):
    """Yield list batches whose size never exceeds 'limit'.

    'limit' is validated against MAX_BATCH_ROWS, so a caller cannot raise the cap.
    """
    if not isinstance(limit, int) or not 1 <= limit <= MAX_BATCH_ROWS:
        raise ValueError(
            "batch limit {0!r} 超出允许范围 1..{1}".format(limit, MAX_BATCH_ROWS)
        )
    batch = []
    for row in rows:
        batch.append(row)
        if len(batch) == limit:           # flush exactly at the cap
            yield batch
            batch = []
    if batch:
        yield batch


def coerce(field: str, raw: str):
    """Give numeric columns real JSON numbers; keep raw text when unparsable."""
    if field in INT_FIELDS:
        try:
            return int(raw)
        except (TypeError, ValueError):
            return raw
    if field in FLOAT_FIELDS:
        try:
            return float(raw)
        except (TypeError, ValueError):
            return raw
    return raw


def parse_csv(path: Path, batch_limit: int = MAX_BATCH_ROWS):
    text = decode_strict(path.read_bytes(), path.name)
    reader = csv.reader(io.StringIO(text, newline=""))
    try:
        header = next(reader)
    except StopIteration:
        raise ValueError("{0} 为空文件".format(path.name))

    header = [h.strip() for h in header]
    if not header or any(not h for h in header):
        raise ValueError("{0} 表头非法: {1!r}".format(path.name, header))

    data_rows = []
    for line_no, row in enumerate(reader, start=2):
        if not row:
            continue
        if len(row) != len(header):
            raise ValueError(
                "{0} 第 {1} 行列数 {2} != 表头列数 {3}".format(
                    path.name, line_no, len(row), len(header)
                )
            )
        data_rows.append(row)

    records = []
    batch_sizes = []
    for batch in iter_batches(data_rows, batch_limit):
        batch_sizes.append(len(batch))
        if len(batch) > MAX_BATCH_ROWS:
            raise AssertionError("batch size {0} > MAX_BATCH_ROWS".format(len(batch)))
        for row in batch:
            records.append({col: coerce(col, val) for col, val in zip(header, row)})

    return header, records, batch_sizes


def run(argv) -> int:
    base = Path(__file__).resolve().parent
    in_path = Path(argv[1]) if len(argv) > 1 else base / "sample.csv"
    out_path = Path(argv[2]) if len(argv) > 2 else base / "output.json"

    header, records, batch_sizes = parse_csv(in_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    print("INPUT          : {0}".format(in_path))
    print("OUTPUT         : {0}".format(out_path))
    print("FIELDS         : {0}".format(", ".join(header)))
    print("ROWS_READ      : {0}".format(len(records)))
    print("BATCHES        : {0}".format(len(batch_sizes)))
    print("BATCH_SIZES    : {0}".format(batch_sizes))
    print("MAX_BATCH_ROWS : {0}".format(MAX_BATCH_ROWS))
    print("MAX_BATCH_USED : {0}".format(max(batch_sizes) if batch_sizes else 0))
    print("OUTPUT_BYTES   : {0}".format(out_path.stat().st_size))
    print("STATUS         : OK")
    return 0


def self_test() -> int:
    checks = []

    sizes = [len(b) for b in iter_batches([["x"] * 5] * 2500, MAX_BATCH_ROWS)]
    checks.append(("batch cap 2500 rows", max(sizes) <= MAX_BATCH_ROWS and sum(sizes) == 2500))

    try:
        list(iter_batches([["x"]], MAX_BATCH_ROWS + 1))
        checks.append(("limit > cap refused", False))
    except ValueError:
        checks.append(("limit > cap refused", True))

    try:
        decode_strict(b"ok\xff\xfe", "bad_bytes")
        checks.append(("bad utf-8 raises", False))
    except IllegalCharacterError:
        checks.append(("bad utf-8 raises", True))

    try:
        decode_strict(b"a\x01b", "ctrl")
        checks.append(("control char raises", False))
    except IllegalCharacterError:
        checks.append(("control char raises", True))

    try:
        decode_strict("a\ufffdb".encode("utf-8"), "replacement")
        checks.append(("U+FFFD raises", False))
    except IllegalCharacterError:
        checks.append(("U+FFFD raises", True))

    try:
        decode_strict("id,名字\n1,值\n".encode("utf-8"), "ok_text")
        checks.append(("benign text passes", True))
    except IllegalCharacterError:
        checks.append(("benign text passes", False))

    ok = True
    for name, passed in checks:
        print("{0:<24}: {1}".format(name, "PASS" if passed else "FAIL"))
        ok = ok and passed
    print("SELF_TEST: {0}".format("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(self_test() if "--self-test" in sys.argv[1:] else run(sys.argv))
