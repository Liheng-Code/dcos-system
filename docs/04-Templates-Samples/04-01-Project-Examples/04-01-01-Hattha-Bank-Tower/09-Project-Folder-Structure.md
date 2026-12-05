# 09 – Project Folder Structure

**Project:** PJR-2026-013 Hattha Bank Tower (HTBT)
**Date:** 28 October 2026

The folder tree mirrors DCOS: each top-level folder is one sidebar module, each subfolder one page of that module, and drawing folders use the same location codes as the project WBS. A file's folder therefore tells you where it belongs in the system.

## Rules

1. **Root folder = DCOS project code + short name + name**: `PJR-2026-001-HTBT-Hattha-Bank-Tower`. The code is assigned by DCOS; never invent one.
2. **Top-level folders follow the DCOS sidebar order**: Project → Tender → Design → Document Control → Planning → QS → Procurement → Construction → Reporting. HR, Inventory and Account are company-wide, so they have no project folder.
3. **Location folders use the WBS codes** from Project › WBS (`documents.building_code` / `level_code`):
   - Buildings: `BA` Bank Tower, `BB` Parking Building, `BX` External Works.
   - Levels: `<building>.<seq>.<floor>`, e.g. `BA.01.GF`, `BA.05.FF`, `BB.02.MF`. The tower has no 13F or 14F; 4F is named `FF`.
4. **Procurement folders use the package code** from the package list, e.g. `03.07-Structural-Works-Tower`.
5. **No spaces in folder names**; use hyphens and a two-digit prefix so folders sort in sidebar order.
6. **File names use the project ID `12HTBT` and no spaces** (hyphens instead of spaces and underscores):
   - Drawings: `CMED-12HTBT-<description>`, e.g. `CMED-12HTBT-GF-KEY-PLAN.pdf`, `CMED-12HTBT-SECTION-A-A.dwg`. The name without extension is the drawing number in the Master Register.
   - Other documents: `12HTBT-<description>-<yyyymmdd>`, e.g. `12HTBT-Contract-Signed-20210127.pdf`.

## Tree

```text
PJR-2026-001-HTBT-Hattha-Bank-Tower/
├── 00-Project/                          → Project
│   ├── 01-Overview/                     → Overview + Settings tab
│   ├── 02-Stakeholders/                 → Stakeholders
│   ├── 03-WBS/                          → WBS (buildings, levels, zones, codes)
│   └── 04-Contract/                     → Contract tab
├── 01-Tender/                           → Tender sections (pre-contract)
│   ├── 01-Tender-Documents/
│   ├── 02-Clarifications-Addenda/
│   ├── 03-Cost-Estimation/
│   └── 04-Submission-Outcome/
├── 02-Design/                           → Design
│   ├── 01-ARC/                          → Architecture
│   │   ├── 01-Drawings/
│   │   │   ├── BA/                      → Bank Tower
│   │   │   │   ├── 01-Plans/<level>/    → BA.00.UG … BA.23.TF
│   │   │   │   ├── 02-Elevations/
│   │   │   │   ├── 03-Sections/
│   │   │   │   └── 04-Details/
│   │   │   ├── BB/                      → Parking Building (BB.00.UG … BB.10.TF)
│   │   │   └── BX/                      → External Works (01-Plans, 02-Details)
│   │   ├── 02-RFI/
│   │   ├── 03-Schedules/                → Room Data, Door, Window, Finish
│   │   └── 04-Material-Approval/
│   ├── 02-STR/                          → Structure
│   │   ├── 01-Drawings/
│   │   │   ├── BA/                      → 01-Foundation, 02-Plans/<level>, 03-PT-Slab, 04-Details
│   │   │   ├── BB/                      → 01-Foundation, 02-Plans/<level>, 04-Details
│   │   │   └── BX/                      → 01-Plans, 02-Details
│   │   ├── 02-RFI/
│   │   ├── 03-Calculations/
│   │   └── 04-Rebar-Schedules/
│   ├── 03-MEP/                          → MEP
│   │   ├── 01-Drawings/BA|BB|BX/        → 01-HVAC, 02-Electrical, 03-Plumbing, 04-Fire, 05-ELV
│   │   ├── 02-RFI/
│   │   ├── 03-Schedules/                → Equipment, Load, Sleeve
│   │   └── 04-Commissioning/
│   ├── 04-BIM/                          → BIM Models / Viewer
│   └── 05-Coordination/                 → Coordination, Design Changes, Markup
├── 03-Document-Control/                 → Document Control
│   ├── 01-MDR/                          → Master Register
│   ├── 02-Submittals/
│   ├── 03-Transmittals/
│   ├── 04-Correspondence/               → LTR, MOM, AI, CVI, NOC, NOD
│   └── 05-Handover/                     → As-Built (ASB), O&M (OMM), Handover (HDO)
├── 04-Planning/                         → Planning
│   ├── 01-Master-Schedule/              → Gantt, MS Project Sync, baseline
│   ├── 02-Look-ahead-Weekly/
│   ├── 03-Progress-Reviews/             → S-Curve & EVM
│   └── 04-Delay-EOT/                    → Delay Register, TIA
├── 05-QS/                               → Quantity Surveying
│   ├── 01-BOQ/
│   ├── 02-Quantity-Take-off/BA|BB|BX/
│   ├── 03-Cost-Control/                 → Budget, revisions, Cost/m²
│   ├── 04-Variations/
│   ├── 05-Progress-Claims/              → IPC, Retention, Advance
│   ├── 06-Subcontracts/
│   └── 07-Contract-Admin/               → Notices, Employer Instructions
├── 06-Procurement/                      → Procurement
│   └── <package>/                       → e.g. 03.07-Structural-Works-Tower/
│       └── PR/ RFQ/ Quotations/ PO/ GRN/
├── 07-Construction/                     → Site & Quality + HSE
│   ├── 01-Daily-Reports/YYYY-MM/
│   ├── 02-Progress-Photos/BA|BB|BX/
│   ├── 03-Quality/                      → ITP, IR, NCR
│   └── 04-HSE/                          → Permits, Toolbox-Talks, Incidents, Risk-Assessments
└── 08-Reports/                          → Reporting (monthly reports)
```

## Where the original files went (28 Oct 2026)

| Before | After |
| --- | --- |
| `PRJ-2026-001-Hattha-Bank-Tower/` | `PJR-2026-001-HTBT-Hattha-Bank-Tower/` |
| `01-drawing/01-tower building/01-arc/01-keyplan/01-GF` … `23-TF` | `02-Design/01-ARC/01-Drawings/BA/01-Plans/BA.01.GF` … `BA.23.TF` |
| `01-drawing/01-tower building/01-arc/02-elevation` | `02-Design/01-ARC/01-Drawings/BA/02-Elevations` |
| `01-drawing/01-tower building/01-arc/03-section` | `02-Design/01-ARC/01-Drawings/BA/03-Sections` |
| `19F-22F FLOOR_PT SLAB.*` | `02-Design/02-STR/01-Drawings/BA/03-PT-Slab/CMED-12HTBT-19F-22F-FLOOR-PT-SLAB.*` |
| `project information.pdf` | `00-Project/03-WBS/12HTBT-Project-Information.pdf` |
| `20210331_HTBT Area  Update.xlsx` | `00-Project/03-WBS/12HTBT-Area-Update-20210331.xlsx` |
| `20210127 - HTBT Contract (Signed).pdf` | `00-Project/04-Contract/12HTBT-Contract-Signed-20210127.pdf` |
| `CMED-12HTB-SECTION A-A.*` (and B–D) | `CMED-12HTBT-SECTION-A-A.*` |
| `CMED-12HTBT-GF KEY PLAN.*`, `CMED-12HTBT- WEST ELEVATION.*`, … | `CMED-12HTBT-GF-KEY-PLAN.*`, `CMED-12HTBT-WEST-ELEVATION.*`, … |
| `01-Project-Overview.md` | `00-Project/01-Overview` |
| Empty `02-str`, `03-mep`, `02-parking building`, `03-external` | Replaced by `02-STR`, `03-MEP` and the `BB` / `BX` folders |
