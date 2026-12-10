# 02-Modules — DCOS Business Modules Directory

> The folders here follow the app's **left sidebar**: one folder per sidebar module, in sidebar
> order, and inside each module one folder per sidebar group. `02-XX-00-Module-Wide` holds
> documents that cover the whole module.

**Where is each module up to?** See the [Module Status Tracker](./02-00-Module-Status-Tracker.md).
It lists every sidebar group with its release status and next step.

---

## Modules in sidebar order

| Code | Module folder | Sidebar groups | Docs |
|---|---|---|---|
| **02-00** | [Module Status Tracker](./02-00-Module-Status-Tracker.md) | — | Status of every group |
| **02-01** | [`02-01-Project/`](./02-01-Project/) | Projects, WBS, Tasks, Department | Projects, WBS, Tasks |
| **02-02** | [`02-02-Reporting/`](./02-02-Reporting/) | Reports, Insights & Automation | None yet |
| **02-03** | [`02-03-Document-Control/`](./02-03-Document-Control/) | Documents, Controller | None yet |
| **02-04** | [`02-04-Planning/`](./02-04-Planning/) | Schedule, Resources & Reports, Productivity, Work Library, BOQ to Programme | All groups |
| **02-05** | [`02-05-Design/`](./02-05-Design/) | Correspondence, Architecture, Structure, MEP | None yet |
| **02-06** | [`02-06-Procurement/`](./02-06-Procurement/) | Overview, Suppliers, Sourcing & Receiving | Module-wide pack, Sourcing & Receiving |
| **02-07** | [`02-07-Inventory/`](./02-07-Inventory/) | Overview, Stock Operations | Module-wide pack (+ CWIMS reference), Overview |
| **02-08** | [`02-08-Quantity-Surveying/`](./02-08-Quantity-Surveying/) | Tender & Estimate, Cost & Rate Library, Cost & Estimation, Cost Database, Cost Control, Subcon Mgmt, Quantity Take-off, Contract Admin | 6 of 8 groups |
| **02-09** | [`02-09-Construction/`](./02-09-Construction/) | Site & Quality, HSE | Site & Quality (Daily Reporting) |
| **02-10** | [`02-10-HR-Management/`](./02-10-HR-Management/) | Workforce, Time & Payroll | Both groups |
| **02-11** | [`02-11-Account/`](./02-11-Account/) | Overview, Reports | None yet |
| **02-12** | [`02-12-Administration/`](./02-12-Administration/) | Settings, Users, Roles, Departments, Security, Audit logs, License, Stakeholders, Master libraries, Work Library, MDM | User Management, Stakeholders |

Each module folder has its own README that maps groups to folders.

### Restructure of 2026-12-09

The folders were renumbered to sidebar order. Item numbers inside a folder were kept, so
Planning "doc 21" is now `02-04-05-21-…` and "doc 35" is `02-04-00-35-…`. The old to new map:

| Old folder | New folder |
|---|---|
| 02-01-Administration | 02-12-Administration |
| 02-02-Project (Project Setup) | 02-01-Project/02-01-01-Projects |
| 02-02-Project (Stakeholder Management) | 02-12-Administration/02-12-02-Stakeholders |
| 02-03-WBS-and-Tasks | 02-01-Project/02-01-02-WBS and 02-01-03-Tasks |
| 02-04-Planning-and-Scheduling | 02-04-Planning (split into group folders) |
| 02-05-Quantity-Surveying | 02-08-Quantity-Surveying (split into group folders) |
| 02-06-Procurement | 02-06-Procurement (pack moved to 02-06-00-Module-Wide) |
| 02-07-Inventory | 02-07-Inventory (pack moved to 02-07-00-Module-Wide) |
| 02-08-Construction | 02-09-Construction |
| 02-09-HR-and-Workforce | 02-10-HR-Management |
| 02-10-CWIMS | merged into 02-07-Inventory |

**When a sidebar module or group is added, renamed or moved:** add, rename or move its folder here too,
and add its row to the tracker.

---

## 📐 File Naming Convention

* Keep `README.md` unnumbered as the navigation index for a folder.
* Prefix supporting files with the complete numbered folder hierarchy, followed by a two-digit item number and a descriptive title.
* Preserve an existing local sequence number when adding the hierarchy prefix. For example, in `02-12-01-User-Management/`, use `02-12-01-01-Business-Requirement.md` and `02-12-01-02-Functional-Specification.md`.
* Assign the next unused two-digit number to files without one. If multiple related files share a sequence, add a two-digit sub-sequence (for example, `02-06-00-12-01-SOP.md` and `02-06-00-12-02-Training-Guide.md`).
* Keep controlled-document IDs stable and do not duplicate the folder hierarchy in front of a formal ID (for example, `DCOS-MOD-04-11-PROC-14-PR-Workflow-Integration-Plan.md`).
* Use descriptive, hyphen-separated titles. Keep file extensions unchanged.
* Keep related supporting files in their existing module folders; use `_assets/` for images, mockups, and publication copies where appropriate.
