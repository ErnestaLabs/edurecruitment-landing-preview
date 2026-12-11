#!/usr/bin/env python3
"""Sync data/universities.json into the Airtable CRM "Universities" table.

Matches rows on the "slug" column: existing universities are updated,
new ones are added. Nothing is deleted.

Usage:
  AIRTABLE_TOKEN=pat... python3 scripts/sync-airtable-universities.py <baseId>

The token needs data.records:read and data.records:write on that base.
"""

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "data" / "universities.json").read_text())["universities"]

GROUP_TITLES = {
    "undergraduate": "Undergraduate degrees",
    "postgraduate": "Postgraduate – Master’s degrees",
    "hnd": "Higher National Diplomas (HND)",
    "certhe": "Certificate of Higher Education (Cert HE)",
    "studyAreas": "Study areas",
}
ATTENDANCE = {"2 days per week": "part time"}


def fields(uni):
    courses = "\n\n".join(
        GROUP_TITLES[g["type"]] + ":\n" + "\n".join(f"- {c}" for c in g["courses"])
        for g in uni["groups"]
    )
    row = {
        "name": uni["name"],
        "short name": uni["shortName"],
        "slug": uni["slug"],
        "campus": ", ".join(uni["locations"]),
        "intakes": ", ".join(uni["intakes"]),
        "courses offered": courses,
        "partner university": True,
    }
    if uni.get("attendance") in ATTENDANCE:
        row["attendance model"] = ATTENDANCE[uni["attendance"]]
    return row


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    base = sys.argv[1]
    token = os.environ.get("AIRTABLE_TOKEN")
    if not token:
        sys.exit("Set AIRTABLE_TOKEN.")
    records = [{"fields": fields(u)} for u in DATA]
    for i in range(0, len(records), 10):  # Airtable accepts 10 records per request
        body = {
            "performUpsert": {"fieldsToMergeOn": ["slug"]},
            "typecast": True,
            "records": records[i : i + 10],
        }
        req = urllib.request.Request(
            f"https://api.airtable.com/v0/{base}/Universities",
            data=json.dumps(body).encode(),
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            method="PATCH",
        )
        try:
            with urllib.request.urlopen(req) as res:
                out = json.load(res)
        except urllib.error.HTTPError as e:
            sys.exit(f"Airtable error {e.code}: {e.read().decode()}")
        print(
            f"created {len(out.get('createdRecords', []))}, "
            f"updated {len(out.get('updatedRecords', []))}"
        )


if __name__ == "__main__":
    main()
