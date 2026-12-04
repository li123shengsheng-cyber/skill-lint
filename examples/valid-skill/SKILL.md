---
name: valid-skill
description: Validate a dataset export for missing columns, wrong types and duplicate keys, then print a plain-language quality report. Use when a CSV or JSON export needs a quick sanity check before it is shared, published or loaded into a warehouse.
---

# Valid Skill

Use this skill to sanity-check a dataset export before sharing it.

## Workflow

1. Run the checker first: `scripts/check.sh` takes the export path as its only argument.
2. Read the [checking guide](references/guide.md) for the full rule list and report format.
3. Fix what the checker flags, then re-run it until it exits clean.

## Notes

- The checker is also linked here for convenience: [scripts/check.sh](scripts/check.sh).
- It exits non-zero when it finds problems, so it can gate a publish step.
