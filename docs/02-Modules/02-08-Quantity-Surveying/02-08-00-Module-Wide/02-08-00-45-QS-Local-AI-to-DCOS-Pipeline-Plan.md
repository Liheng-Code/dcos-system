# QS Pipeline Plan: Local AI Execution, DCOS Control

**Document Code:** DCOS-QS-PIPE-001 | **Version:** R0 | **Date:** 2026-12-11
**Module Code:** QS (Quantity Surveying) | **Status:** R0 — accepted by the owner 2026-12-11; first target = Phase 2 import file (§3); nothing built yet
**Diagrams:** [00-26-06-17 Pipeline](../../../00-System/00-26-DCOS-System-Design/00-26-06-Integration-and-Workflow/00-26-06-17-QS-Local-AI-to-DCOS-Pipeline.drawio.svg) · [00-26-06-18 Data flow](../../../00-System/00-26-DCOS-System-Design/00-26-06-Integration-and-Workflow/00-26-06-18-QS-Local-DCOS-Data-Flow.drawio.svg)

Quantity take-off depends too much on how each drawing set is drawn to do it well on DCOS screens.
So the QS work (QTO → BoQ → Rate → Cost) runs **locally**, done by AI agents on the CMED QS Standard
Excel templates, and **DCOS controls** the result: it imports, validates, reviews, approves and tracks it.

This plan says who owns which data, how the two sides exchange it, the order to build it in, and the
rules that let it grow with the library.

---

## 1. The pipeline

![QS pipeline: local AI execution, DCOS control](../../../00-System/00-26-DCOS-System-Design/00-26-06-Integration-and-Workflow/00-26-06-17-QS-Local-AI-to-DCOS-Pipeline.drawio.svg)

**Local (execution):**

1. Drawings in.
2. The agent surveys the set without measuring anything.
3. The QS answers its questions.
4. The agent writes a take-off plan.
5. Scripts measure the quantities.
6. The QS checks a coloured mark-up of the drawings.
7. The agent builds the BoQ by Library Code.
8. It adds rates.
9. It adds up the cost.
10. The local checker checks the BoQ against the QTO; then the filled BoQ template goes to DCOS.

**DCOS (control):** import, validate, review against the last revision, approve, then lock as the budget.
Corrections go back to the local side and return as a new revision.

**Four people checkpoints:** answering questions (step 3), checking the mark-up (step 6), review and
approval in DCOS.

## 2. Who owns what

![Data flow between local and DCOS](../../../00-System/00-26-DCOS-System-Design/00-26-06-Integration-and-Workflow/00-26-06-18-QS-Local-DCOS-Data-Flow.drawio.svg)

| # | Data | Master | Direction |
|---|---|---|---|
| 1 | Library codes, units, measurement rules, Old → New map | Excel QS Standard now; DCOS from Phase 6 | Excel → DCOS (reverses in Phase 6) |
| 2 | New item requests (`NEW-xxx`) | Library Owner | DCOS flags → Library Owner decides → back through flow 1 |
| 3 | Project code, buildings, levels (PNC.001) | DCOS | DCOS → local |
| 4 | Drawings and revisions, quantities, BoQ lines, rate build-ups | Local | Local → DCOS (import file) |
| 5 | Review comments and corrections | DCOS | DCOS → local |
| 6 | Approved supplier quotes | DCOS (Procurement) | DCOS → local Rate Library |
| – | Approval, price lock, budget, VO, IPC | DCOS | Stays in DCOS |

Each type of data flows in **one direction only**.

## 3. Phases

### Phase 1: One shared language
- Load the library, hierarchy, sub elements (unit and measurement rule) and units into DCOS as a
  read-only copy. The existing `Sync Library` step publishes it, and the copy keeps the library
  revision it came from.
- Keep CMED codes as the key. CSI division and section become extra fields, so the existing CSI-based
  screens keep working.
- The agent starts every project from a **setup file exported from DCOS** (project code, buildings,
  levels per PNC.001). The agent never makes up IDs.

**Done when:** any Library Code, building or level code means the same thing in Excel and in DCOS.

### Phase 2: The import file
- The import file is the CMED **BoQ template** as filled in, not a separate layout. The QTO stays local (see 02-08-00-46).
- The validation rules are written **once** as a versioned rule set. The local checker
  (`qs_boq_checker.py`) and the DCOS import both run it, so a file that passes locally passes in DCOS.

**Done when:** one real BoQ exported from the CMED templates passes the checker.

### Phase 3: DCOS import
- Upload → validate → keep the file as a **draft revision**. Nothing reaches the live BOQ until
  it is accepted.
- Show the changes against the last revision: lines added, lines removed, quantity changes and rate
  changes.
- Accept writes the lines to the existing tender BOQ, price list and drawing register (`tender_boq_items`,
  `tender_price_list`, `qto_drawing_register`). From then on the normal tender approval and price lock apply.
- Import in batches, so files with thousands of lines work. Large ID lists are split into chunks
  because of the PostgREST URL limit.

**Done when:** a test file goes from upload to approved BOQ on local DCOS, and a second revision
shows its changes correctly.

### Phase 4: Agent pilot
- One discipline, on a project that has already been taken off by hand. Compare the agent's
  quantities with the hand take-off line by line.
- DXF first; PDF only where no CAD file exists.
- Record what the agent learns about each consultant's layers, blocks and symbols in the
  **drawing memory** (data, not code).

**Done when:** each item type has a measured accuracy, and we know which items still need a hand check.

### Phase 5: Close the loop
- DCOS exports review comments as a corrections file. The agent fixes the lines and re-imports them
  as the next revision.
- Approved supplier quotes flow from DCOS into the local Rate Library.

**Done when:** one full correction cycle has run without anyone editing quantities in DCOS.

### Phase 6: Move the master
- Once codes rarely change, or several people are adding items, DCOS becomes the library master.
  Excel and the agents then receive the library from DCOS (flow 1 reverses).

**Done when:** the Library Owner approves new items in DCOS, and `Sync Library` only exports.

**Order:** Phases 1 and 2 come first; they are small and fix how the two sides communicate.
Phases 3 and 4 can then run in parallel.

### First target (agreed 2026-12-11): the import file, proved on one real BoQ

Phase 2 goes first: both the DCOS import and the agent depend on the file format, and the work is
local only, with no AI and no change to DCOS.

1. List the columns the CMED QTO, BoQ and Rate templates already hold.
2. Compare them with the line fields in Phase 2; the gaps define what DCOS reads from the templates.
3. Add a checker for the filled templates (`tools/qs_import_checker.py`).
4. Run it on one real project BoQ with a full take-off and rates; fix and rerun until it passes.

**Done when:** one real BoQ exported from the CMED templates passes the checker with no errors.
**Test project:** ITC-Complex Building (chosen 2026-12-11). Checked the same day: its QTO and BoQ files are
still blank templates with example rows only, the Project Setup is NOT READY, and the one drawing on file is a
structural (CS) DXF. A small real take-off is needed before there is a BoQ to check.

**Mock run first (agreed and done 2026-12-11):** to get the pipeline right before real data.
- Import = the filled BoQ template itself (QTO checked locally); format and rules: [02-08-00-46](02-08-00-46-QS-Import-File-Format.md).
- Checker: `04-QS Standard/tools/qs_import_checker.py` (new file; `qs_boq_checker.py` is unchanged).
- Mock files: `05-Projects/_Samples/MOCK-QS-PIPELINE/`: a clean revision (passes), a second revision with a
  `NEW-001` item (imports, not approvable) and a deliberately broken file (rejected).

The mock run does not show that the agent can read drawings or measure accurately; that still needs a real take-off.

### DCOS build, local first (agreed 2026-12-11)

Three builds, each checked by the owner before the next, tested with the mock files:

1. **Library in DCOS:** the CMED library as a read-only, searchable copy with its revision. **Built locally 2026-12-11** (branch `feature/qs-standard-library`, migration `20261211100000`; R001 loaded: 677 items, 14 units, 153 sub elements); waiting for the owner's check.
2. **Upload and check:** upload the BoQ (no QTO, owner decision 2026-12-11), the local checker's BoQ rules, nothing written to the live BOQ. **Built locally 2026-12-11**, passed by the owner the same day.
3. **Review and accept:** draft revision, comparison with the tender BOQ, accept into the tender BOQ. **Built locally 2026-12-11** (migration `20261211110000`), waiting for the owner's check. The price list and drawing register are not written (the BoQ has no drawing numbers).

Decided: upload and review sit in tender **Cost Estimation** (D3), and testing uses a new local tender
named `MOCK`, so no real tender is touched.

## 4. Rules for growth

The library starts with about 677 items and will grow. Nothing in the pipeline is written for
specific items: the agent, the checker and the import all look codes up in the library. A new
approved item works as soon as it is synced, with no code change. These rules keep it that way.

| # | Rule | Why |
|---|---|---|
| G1 | **Temporary codes.** Work the library lacks gets a `NEW-xxx` code. DCOS accepts the line, flags it in the new item queue and **blocks approval** until the Library Owner assigns a real code. DCOS then remaps the line. | One missing item must not stop the whole job. Early on this will happen often. |
| G2 | **Accept a file if its codes are still valid.** Every file states its library revision. An older revision is accepted; only lines whose codes are retired or changed are flagged. | Rejecting every file built on an older library becomes painful once the library changes weekly. |
| G3 | **Never delete or reuse a code.** Retire it and map it to its replacement in the Old → New map. | Approved BoQs, past quotes and rate history stay valid. |
| G4 | **Version the file format.** Each file states its format version; new fields are optional. | Old files and agents keep working as the format grows. |
| G5 | **Watch code capacity.** Three digits give 999 items per Sub Element. New Sections and Sub Elements need Library Owner approval. | New branches, not item numbers, are what make a library hard to manage. |
| G6 | **Agent knowledge is data.** Measurement method per Sub Element, and the drawing memory per consultant, are tables the agent reads. A new item under an existing Sub Element gets its unit and method automatically. | A new kind of item means adding a row, not changing a script. |
| G7 | **Built for large files.** Batched imports, indexed library search in DCOS. | BoQs can run to thousands of lines. |
| G8 | **Plan when DCOS becomes master** (Phase 6). | One Excel master works for hundreds of items, not thousands edited by several people. |

**Coverage to track,** because rates and checking do not grow by themselves:
- share of approved items with a **verified** rate (not desk rate);
- item types the agent has been tested on against a hand take-off, and its accuracy for each;
- open `NEW-xxx` codes and how long they have waited.

## 5. Rules that keep the two sides in step

1. Every import names its library revision and format version (G2, G4).
2. **Quantities are never edited in DCOS.** Corrections always return as a new revision.
3. Every number in DCOS keeps its link to the file, drawing and revision it came from.
4. Approval happens only in DCOS. A local file is always a draft.

## 6. Risks and limits

- **AI take-off accuracy is unproven.** The Phase 4 pilot measures it. Until then, every quantity is
  checked by a person.
- **Drawing quality decides the result.** Clean DXF layers can be measured by script; scanned or dense
  PDFs, and information spread across plans, sections and details, are where mistakes look plausible.
- **Drawings leave the PC.** The files stay local, but what the AI reads is sent to the model
  provider. Confirm that company and client agreements allow this.
- **Two library copies** until Phase 6. Flow 1 runs after every approved library change.

## 7. Decisions for the owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | Pilot discipline and project | A discipline with clean DXF and an existing hand take-off |
| D2 | Library master until Phase 6 | Excel, published to DCOS by `Sync Library` |
| D3 | Where draft imports are reviewed | Tender cost estimation, next to the existing BOQ |
| D4 | Who approves `NEW-xxx` items | Library Owner (as today) |
