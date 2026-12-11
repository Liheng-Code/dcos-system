# QS Import File Format

**Document Code:** DCOS-QS-PIPE-002 | **Version:** R1 | **Date:** 2026-12-11
**Module Code:** QS (Quantity Surveying) | **Status:** draft, tried on mock data only
**Plan:** [02-08-00-45 QS Pipeline Plan](02-08-00-45-QS-Local-AI-to-DCOS-Pipeline-Plan.md) (Phase 2)

**The CMED BoQ template is the import file.** There is no separate import layout (owner decision
2026-12-11, replacing R0). **DCOS takes the BoQ only** (owner decision, same day). The take-off is checked on
the local side before the BoQ is sent.

| File | Template | Naming (PNC.001) | Goes to |
|---|---|---|---|
| BoQ | `CMED BoQ Standard Template` | `<Project>-CMED-BOQ-<Disc>-<nnn>-<Rxx>-<INTxx>.xlsx` | local checker and DCOS |
| QTO | `CMED QTO Template` | `<Project>-CMED-QTO-<Disc>-<nnn>-<Rxx>-<INTxx>.xlsx` | local checker only |

The files must be **saved by Excel**, so that the formula results are stored in them.

## 1. What DCOS reads

Columns are found by their header name, so moving a column does not break the import.

| Sheet (header row) | Used for |
|---|---|
| `Project Info` | Project Code (B5), Discipline (B6), Revision (B7), Status (B8), Library revision (B14) |
| `BoQ Input` (5) | Building, Level, Zone / Area ID, Element ID / Type Mark, Library Code, Standard Description, Unit, Quantity, Material / Labour / Plant Rate, Amount, Check, Rate Check |

The local checker also reads the QTO's `Project Info`, `QTO Detail` and `Assumption Register`.

## 2. Validation rules

The templates already check each row (`Check`, `Rate Check`). The checker uses those results and adds
what one workbook cannot do: compare the BoQ with the QTO (local only), and compare revisions.

- **Error:** the file is rejected.
- **Blocker:** the file imports, but cannot be approved until resolved.
- **Warning:** shown to the reviewer.

| ID | Level | Rule | Source |
|---|---|---|---|
| E01 | Error | A required sheet or column is missing | import |
| E02 | Error | Project Code, Discipline or Revision empty, or BoQ and QTO differ | import |
| E03 | Error | Duplicate BoQ line (Building, Level, Zone, Library Code, Element ID) | import |
| E10 | Error | Library Code is not in the library | template `Check` + import |
| E11 | Error | Library item is Obsolete | template `Check` |
| E12 | Error | Unit is not a standard unit | import |
| E13 | Error | Unit differs from the library (formula typed over) | import |
| E14 | Error | Description differs from the library (formula typed over) | import |
| E15 | Error | Level or Building not standard | template `Check` |
| E16 | Error | Drawing not in the Drawing Register | template `Check` |
| E17 | Error | Old or missing drawing revision | template `Check` |
| E18 | Error | BoQ quantity differs from the QTO total, or a quantity is on one side only. Matched on Building, Level, Library Code, and Element ID where the BoQ splits by element | import |
| E19 | Error | Amount is not Quantity × (Material + Labour + Plant) | import |
| E20 | Error | No confidence, no formula or dimensions, or an assumption reference that does not exist | template `Check` + import |
| E22 | Error | Quantity is not a number | import |
| E23 | Error | Manual rate without a remark | template `Rate Check` |
| E24 | Error | Check column empty: the file was not calculated and saved in Excel | import |
| E25 | Error | Any other template `Check` result that is not `OK` | template `Check` |
| B01 | Blocker | `NEW-nnn` item waiting for the Library Owner | template `Check` |
| B02 | Blocker | No rate | template `Rate Check` |
| B03 | Blocker | Desk rate, not verified | template `Rate Check` |
| B05 | Blocker | Other rate problem (old rate, price list issue) | template `Rate Check` |
| B06 | Blocker | QTO row not marked Checked | template `Check` |
| W01 | Warning | Library item is Draft | template `Check` |
| W02 | Warning | Built on an older library revision | import |
| W03 | Warning | More decimals than the unit allows | import |
| W04 | Warning | Open item on the Assumption Register | import |

DCOS does not apply **E16, E17, E18, E20, B06 and W04**: they need the QTO, so only the local checker runs
them. In DCOS, E02 covers only empty values in the BoQ.

A template row shows only its **first** problem, so fixing one can reveal the next.

## 3. Revision comparison

Given the previous BoQ, lines are matched on Building, Level, Zone, Library Code and Element ID, and
reported as **Added**, **Removed** or **Changed** (quantity or rate).

## 4. Checker

`04-QS Standard/tools/qs_import_checker.py`:

```
py qs_import_checker.py "<library.xlsx>" "<BoQ.xlsx>" "<QTO.xlsx>" [--previous "<last BoQ.xlsx>"]
```

Mock files for testing: `05-Projects/_Samples/MOCK-QS-PIPELINE/`.

## 5. In DCOS

Tender **Cost Estimation › BOQ › Add lines › CMED BoQ file** applies the BoQ rules (`apps/web/lib/qs/boq-import/`) against the Standard Library loaded in DCOS. A file that is not rejected can be saved as a draft (`qs_boq_imports`). The draft is compared with the tender BOQ lines from the same BoQ document (Project Info B12 without revision), and a draft with result Pass can be accepted:

- lines are matched on Building, Level, Zone, Library Code and Element ID and updated in place; new ones are added;
- a line missing from the new revision stays with quantity 0 and the note `Removed in <revision>`;
- lines added by hand in DCOS, and lines from other BoQ documents, are not touched;
- Material + Plant becomes material net cost and Labour becomes labour net cost, both with 0% margin; Cost Summary markups are not imported;
- the tender BOQ keeps 2 decimals, and any difference from the Excel total is shown before accepting;
- each line gets the DCOS budget code equal to its Budget Package. A code already on a line is kept. Where DCOS has no such code the line is left without one. Since migration `20261211120000` the DCOS budget codes follow the CMED BoQ template's Budget sheet (same numbers and names; DCOS keeps its extra group headers, C.12, Z.01.xx, Z.30.xx and Z.70), so only "(allocate)" lines (provisional sums) arrive without a code;
- the tender price lock applies. Change the shared rules in the local checker and DCOS together.

DCOS cannot tell whether a BoQ quantity matches the take-off. The BoQ quantity is a typed value, so run the local checker on both files before sending the BoQ.

## 6. Not covered yet

Preliminaries (their own template), the project Price List's quote history, and rate build-ups.

The QTO `Source` list offers IFC, DWG, PDF and Manual. DXF is not listed; use DWG, or add DXF to the
template's list.
