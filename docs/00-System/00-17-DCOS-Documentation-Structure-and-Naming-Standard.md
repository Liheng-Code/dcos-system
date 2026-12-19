# DCOS Documentation Structure and Naming Standard

> **Version**: 3.0  
> **Status**: Hierarchical Number Sequence Standard  
> **Scope**: All repository documentation under `d:\dcos-system\docs\`

This guide defines the **strict multi-tier number sequences** (`XX`, `XX-YY`, `XX-YY-ZZ`) used to organize DCOS documentation. Folder names and supporting files without formal document IDs use the hierarchy; controlled documents retain their stable document IDs without a duplicate folder-sequence prefix.

---

## 1. Top-Level Number Sequences

```text
d:\dcos-system\docs\
├── 00-System/                 # Core Platform, Architecture & AI Agent Team
├── 01-Master-Data-Standards/  # MDM Standards, CSI Divisions & Naming Codes
├── 02-Modules/                # Business Module Specifications (1:1 with Codebase)
├── 03-Operations-SOP/         # Standard Operating Procedures & User Manuals
├── 04-Templates-Samples/      # WBS Templates, Sample BOQs & Reference Projects
├── 99-Archive/                # Consolidated Archive (Historical Notes & Backups)
└── README.md                  # Master Entrance & Navigation Hub
```

---

## 2. Full Hierarchical Sequence Tree

```text
docs/
│
├── 00-System/                                                 # Core Platform & Architecture
│   ├── README.md
│   ├── 00-01-DCOS-Vision.md                                   # Vision & core principles
│   ├── 00-02-DCOS-System-Architecture.md                      # Full stack Next.js/Supabase architecture
│   ├── 00-03-DCOS-Module-Map.md                               # Registry of system modules
│   ├── 00-04-DCOS-System-Modules.md                           # Detailed module boundaries
│   ├── 00-05-DCOS-Roadmap.md                                  # Delivery roadmap & milestones
│   ├── 00-06-DCOS-Coding-Convention.md                        # TypeScript, React 19, Tailwind rules
│   ├── 00-07-DCOS-Developer-Onboarding.md                     # Dev environment & setup guide
│   ├── 00-08-DCOS-Modularisation-Plan.md                      # Architecture isolation rules
│   ├── 00-09-Agent-Architecture/                              # AI Agent Team & orchestration
│   ├── 00-10-DCOS-AI-Agent-Usage-Guide.md                     # Antigravity/Codex agent guidelines
│   ├── 00-11-DCOS-Licensing-Control-Plane-Design.md           # Cryptographic licensing & entitlements
│   ├── 00-12-DCOS-Governance-Framework.md                    # Data governance & platform controls
│   ├── 00-13-DCOS-RLS-Security-Remediation-Tracker.md         # Database Row-Level Security policies
│   ├── 00-14-DCOS-Document-Control-Procedure.md               # Document management procedures
│   ├── 00-15-DCOS-Deploy-Module-Selection-Prompt.md           # Module deployment prompt
│   ├── 00-16-DCOS-Repository-Structure-and-Deployment-Readiness-Plan.md
│   ├── 00-17-DCOS-Documentation-Structure-and-Naming-Standard.md
│   ├── 00-18-ADR-001-Construction-DCOS-Deployment-and-v1.0.md
│   ├── 00-19-Construction-DCOS-v1.0-Plan.md
│   ├── README.md                                               # System documentation index
│   └── _assets/00-02-DCOS-Reorganized-System-Architecture.pptx
│
├── 01-Master-Data-Standards/                                  # Master Data & Classification
│   ├── README.md
│   ├── 01-01-CSI-MasterFormat-Standard.md                     # 35 CSI Divisions standard
│   ├── 01-02-MDM-Master-Data-Management/                      # MDM Governance
│   │   ├── README.md
│   │   ├── 01-02-01-MDM-CAT-001-Catalogue/                    # Master Data Catalogue
│   │   ├── 01-02-02-MDM-COD-001-Coding/                       # Coding & Naming Rules
│   │   ├── 01-02-03-MDM-STD-001-Standard/                     # Enterprise MDM Standard
│   │   ├── 01-02-04-Decisions-ADR/                            # Architecture Decision Records
│   │   └── 01-02-05-Implementation-Planning/                  # MDM implementation plan and phases
│   │       ├── README.md
│   │       ├── 01-02-05-01-MDM-Implementation-Todo-Plan.md
│   │       ├── 01-02-05-02-MDM-Phase-0-Current-State-and-Decisions.md
│   │       ├── 01-02-05-03-MDM-Phase-1-Governance-Foundation-Design.md
│   │       ├── 01-02-05-04-MDM-Phase-2-Core-Masters-Reconciliation.md
│   │       └── 01-02-05-05-MDM-Phase-3-Operational-and-Commercial-Libraries.md
│   └── 01-03-Naming-Conventions/                              # Naming Standards
│       ├── README.md
│       ├── 01-03-01-DCOS-Naming-Convention-Standard.md
│       └── _assets/                                            # Numbered DOCX, PDF, and HTML files
│
├── 02-Modules/                                                # Business Modules, in left-sidebar order
│   ├── README.md
│   ├── 02-00-Module-Status-Tracker.md                          # Status of every sidebar group
│   ├── 02-01-Project/                                          # sidebar groups: Projects, WBS, Tasks
│   │   ├── 02-01-01-Projects/                                # shared docs, plus one folder per project status
│   │   │   ├── 02-01-01-19-Tenders/
│   │   │   ├── 02-01-01-20-Awarded/
│   │   │   ├── 02-01-01-21-On-Hold/
│   │   │   ├── 02-01-01-22-Completed/
│   │   │   └── 02-01-01-23-Archived/
│   │   ├── 02-01-02-WBS/
│   │   └── 02-01-03-Tasks/
│   ├── 02-02-Reporting/
│   ├── 02-03-Document-Control/
│   ├── 02-04-Planning/
│   │   ├── 02-04-00-Module-Wide/                               # docs that cover the whole module
│   │   ├── 02-04-01-Schedule/
│   │   ├── 02-04-02-Resources-and-Reports/
│   │   ├── 02-04-03-Productivity/
│   │   ├── 02-04-04-Work-Library/
│   │   └── 02-04-05-BOQ-to-Programme/
│   ├── 02-05-Design/
│   ├── 02-06-Procurement/
│   ├── 02-07-Inventory/                                        # includes the CWIMS reference package
│   ├── 02-08-Quantity-Surveying/                               # 00-Module-Wide, then one folder per sidebar group
│   │   └── 02-08-05-Cost-Control/02-08-05-01-IPC-Progress-Claims/
│   ├── 02-09-Construction/
│   │   └── 02-09-01-Site-and-Quality/02-09-01-01-Daily-Reporting/
│   ├── 02-10-HR-Management/
│   │   ├── 02-10-01-Workforce/
│   │   └── 02-10-02-Time-and-Payroll/
│   ├── 02-11-Account/
│   └── 02-12-Administration/
│       ├── 02-12-01-User-Management/
│       └── 02-12-02-Stakeholders/
│
├── 03-Operations-SOP/                                         # Standard Operating Procedures
│   ├── README.md
│   ├── 03-01-SOP-User-Management/                             # User onboarding & profile SOP
│   ├── 03-02-SOP-Stakeholder-Management/                      # Stakeholder registration SOP
│   ├── 03-03-SOP-Project-Setup/                               # Project creation & kickoff SOP
│   ├── 03-04-SOP-WBS-Management/                              # WBS breakdown & spine SOP
│   ├── 03-05-SOP-Task-Management/                             # Task update & alert SOP
│   ├── 03-06-SOP-Planning-Scheduling/                         # Schedule & CPM engine SOP
│   └── 03-07-SOP-Quantity-Surveying/                          # BOQ measurement & IPC claim SOP
│
├── 04-Templates-Samples/                                      # Reference Blueprints & Sample Datasets
│   ├── README.md
│   └── 04-01-Project-Examples/
│       └── 04-01-01-Hattha-Bank-Tower/                        # Complete reference high-rise package
│
└── 99-Archive/                                                # Consolidated Historical Archive; preserve original paths
    ├── README.md                                               # Archive scope, collections & preservation rules
    ├── early-startup/                                         # Prototype requirements and partial module drafts
    ├── legacy-structure-backup/                               # Preserved original folder backups
    ├── Old/                                                    # Older QS reference copies
    ├── Project Example/                                        # Historical project example; provenance to confirm
    └── root-loose-files/                                      # Loose notes with unknown original location
```

---

## 3. Rules for Adding New Items

1. **Use the next available number in the parent folder**. Do not reuse a number already assigned to a file or folder. In `00-System/`, the next available number is currently `00-27`.
2. **Keep 3-digit sub-numbering for feature modules**:
   * E.g., `02-05-02-Bill-of-Quantities`, `02-05-03-Quantity-Take-Off`.
3. **Use descriptive hyphen-separated names after the number prefix**, preserving standard acronyms such as `DCOS` and `ADR`.
4. **Keep stable document IDs in controlled-document filenames** (for example, `DCOS-MDM-COD-001-Coding-and-Naming-Standard.md` or `ADR-MDM-001-Canonical-Identity-and-Scope.md`). Do not prepend a second hierarchy number to a filename that already has a formal document ID.
5. **Number supporting files without formal document IDs** using their parent hierarchy and the next available item number (for example, `01-02-05-01-MDM-Implementation-Todo-Plan.md`).
6. **Store binary files and generated publication copies in a local `_assets/` folder** and keep their names aligned with the source document ID/title and revision.
7. **Keep `README.md` as the unnumbered navigation index** for each documentation folder.
