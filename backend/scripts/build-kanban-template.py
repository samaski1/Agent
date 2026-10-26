"""Build a plain Kanban template from the supplied KRC workbook.

Usage: python scripts/build-kanban-template.py path/to/source.xlsx
The first ten real task rows are kept on a separate Examples sheet that the
importer deliberately ignores. Formulas are read as cached values only.
"""

from datetime import date, datetime, time
from pathlib import Path
import sys

from openpyxl import Workbook, load_workbook


EXPECTED_HEADERS = [
    "Primary Loading Seq.", "Secondary Loading Seq.", "Functional SPOC",
    "Technical SPOC", "Type", "Module", "Data Object", "Activity ID",
    "Activity Description", "Team Responsible", "Activity Owner", "Last Volume Ref.",
    "Duration (Hrs)\n12 Hrs shift", "Revise Planned Start Date", "Start Time (IST)",
    "Formula", "End Date", "End Time", "Consideration",
    "Dependency\nPredecesser", "Tier ", "Data Volume", "Actual Start Date",
    "Actual End Date", "Actual Hours", "Status", None, "Remarks",
]


def plain_value(value):
    if isinstance(value, datetime):
        return value.isoformat(sep=" ", timespec="minutes")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, time):
        return value.strftime("%I:%M %p")
    if isinstance(value, str) and value.startswith("="):
        return "'" + value
    return value


def build(source_path: Path) -> Path:
    source = load_workbook(source_path, read_only=True, data_only=True)
    try:
        source_sheet = source.worksheets[0]
        headers = [source_sheet.cell(1, column).value for column in range(1, 29)]
        if headers != EXPECTED_HEADERS:
            raise ValueError("Source workbook headers do not match KRC Kanban template v3")
        example_rows = []
        for row in source_sheet.iter_rows(min_row=2, max_col=28, values_only=True):
            if row[8] is None or not str(row[8]).strip():
                continue
            example_rows.append([plain_value(value) for value in row])
            if len(example_rows) == 10:
                break
    finally:
        source.close()
    if len(example_rows) != 10:
        raise ValueError("Source workbook has fewer than ten task rows")

    book = Workbook()
    plan = book.active
    plan.title = "Sheet1"
    plan.append(headers)

    examples = book.create_sheet("Examples")
    examples.append(headers)
    for row in example_rows:
        examples.append(row)

    output = Path(__file__).resolve().parents[1] / "templates" / "PMO_Kanban_Plan_Template_v3.xlsx"
    output.parent.mkdir(parents=True, exist_ok=True)
    book.save(output)
    return output


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python scripts/build-kanban-template.py path/to/source.xlsx")
    print(build(Path(sys.argv[1])))
