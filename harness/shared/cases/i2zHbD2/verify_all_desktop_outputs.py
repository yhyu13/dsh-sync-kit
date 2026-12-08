"""Verify the archived desktop JSON outputs against the CSV fixtures."""

import csv
import json
from decimal import Decimal
from pathlib import Path


def read_reference(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return [
            {
                **row,
                "record_index": int(row["record_index"]),
                "value": Decimal(row["value"]),
            }
            for row in csv.DictReader(stream)
        ]


def verify_output(path, expected):
    actual = json.loads(path.read_text(encoding="utf-8-sig"), parse_float=Decimal)
    if not isinstance(actual, list) or len(actual) != len(expected):
        raise ValueError(f"{path.name}: expected an array of {len(expected)} records")

    for row_number, (record, reference) in enumerate(zip(actual, expected), start=1):
        if record != reference:
            raise ValueError(f"{path.name}: row {row_number} differs from the CSV")
        if type(record["record_index"]) is not int or type(record["value"]) not in (int, Decimal):
            raise ValueError(f"{path.name}: row {row_number} has incorrect numeric types")

    print(f"{path.name}: {len(actual)}/{len(expected)} rows match (five fields)")


def main():
    case = Path(__file__).resolve().parent
    evidence = case / "desktop-test" / "desktop_profile_run"
    general_csv = case / "workspace_general" / "sample.csv"
    deep_ptc_csv = case / "workspace_deepptc" / "sample.csv"
    if general_csv.read_bytes() != deep_ptc_csv.read_bytes():
        raise ValueError("The General and Deep PTC fixtures differ")

    rows = read_reference(general_csv)
    if len(rows) != 500:
        raise ValueError(f"Expected 500 fixture records, found {len(rows)}")
    for filename in ("arm1_general_output.json", "arm2_deepptc_output.json"):
        verify_output(evidence / filename, rows)


if __name__ == "__main__":
    main()
