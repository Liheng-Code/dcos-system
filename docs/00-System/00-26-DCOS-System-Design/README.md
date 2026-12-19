# DCOS System Design Diagrams

Architecture diagrams for CONSTRUCTION-DCOS, grouped by the architecture sections of the
[Master Document Register](./DCOS-GOV-00.01-Master-Document-Register.md) (MDR).

- **Editable diagrams** (`.drawio.svg`) are the maintained versions. Open them in VS Code with
  *Open With… → Draw.io Editor*. Where a `.spec.json` sits beside one, regenerate it with the
  `dcos-drawio-diagram` skill instead of editing by hand.
- **PNG files** in each `_assets/` folder are the original exported diagrams, kept for reference.
  A PNG marked *superseded* has been redrawn as an editable diagram; use that one instead.

| Folder | MDR section |
|---|---|
| [00-26-01-Overall-Architecture](./00-26-01-Overall-Architecture/) | 02.01 Overall System Architecture |
| [00-26-02-Application-Architecture](./00-26-02-Application-Architecture/) | 02.02 Application Architecture |
| [00-26-03-Database-and-Storage](./00-26-03-Database-and-Storage/) | 02.03 Database Architecture |
| [00-26-04-Security-and-Permissions](./00-26-04-Security-and-Permissions/) | 02.05 Security Architecture |
| [00-26-05-Infrastructure-and-Deployment](./00-26-05-Infrastructure-and-Deployment/) | 02.06 Infrastructure Architecture |
| [00-26-06-Integration-and-Workflow](./00-26-06-Integration-and-Workflow/) | 02.08 Integration Architecture |
| [00-26-07-Reporting](./00-26-07-Reporting/) | 02.07 Reporting Architecture |
| [00-26-08-AI-Architecture](./00-26-08-AI-Architecture/) | 12.01 AI System Architecture |
| [00-26-09-Implementation-and-Scalability](./00-26-09-Implementation-and-Scalability/) | 02.09 Scalability / 14 Implementation |

## 00-26-01 Overall Architecture

MDR 02.01 Overall System Architecture.

- [00-26-01-01 DCOS System Overview](./00-26-01-Overall-Architecture/00-26-01-01-DCOS-System-Overview.drawio.svg) (editable, [spec](./00-26-01-Overall-Architecture/00-26-01-01-DCOS-System-Overview.spec.json))
- [00-26-01-02 Overall system architecture](./00-26-01-Overall-Architecture/_assets/00-26-01-02-Overall-System-Architecture.png) (PNG, superseded by [00-26-01-01](./00-26-01-Overall-Architecture/00-26-01-01-DCOS-System-Overview.drawio.svg))
- [00-26-01-03 High-level architecture](./00-26-01-Overall-Architecture/_assets/00-26-01-03-High-Level-Architecture.png) (PNG, superseded by [00-26-01-01](./00-26-01-Overall-Architecture/00-26-01-01-DCOS-System-Overview.drawio.svg))
- [00-26-01-04 Overall system architecture diagram](./00-26-01-Overall-Architecture/_assets/00-26-01-04-Overall-System-Architecture-Diagram.png) (PNG, superseded by [00-26-01-01](./00-26-01-Overall-Architecture/00-26-01-01-DCOS-System-Overview.drawio.svg))
- [00-26-01-05 Technology architecture](./00-26-01-Overall-Architecture/_assets/00-26-01-05-Technology-Architecture.png) (PNG)

## 00-26-02 Application Architecture

MDR 02.02 Application Architecture.

- [00-26-02-01 Business module architecture](./00-26-02-Application-Architecture/_assets/00-26-02-01-Business-Module-Architecture.png) (PNG)
- [00-26-02-02 Application architecture overview](./00-26-02-Application-Architecture/_assets/00-26-02-02-Application-Architecture-Overview.png) (PNG)
- [00-26-02-03 Module architecture](./00-26-02-Application-Architecture/_assets/00-26-02-03-Module-Architecture.png) (PNG)
- [00-26-02-04 Complete application module map](./00-26-02-Application-Architecture/_assets/00-26-02-04-Complete-Application-Module-Map.png) (PNG)
- [00-26-02-05 Module-to-module communication](./00-26-02-Application-Architecture/_assets/00-26-02-05-Module-to-Module-Communication.png) (PNG)
- [00-26-02-06 Application request lifecycle](./00-26-02-Application-Architecture/_assets/00-26-02-06-Application-Request-Lifecycle.png) (PNG)
- [00-26-02-07 Developer ownership and module boundaries](./00-26-02-Application-Architecture/_assets/00-26-02-07-Developer-Ownership-and-Module-Boundaries.png) (PNG)

## 00-26-03 Database and Storage

MDR 02.03 Database Architecture.

- [00-26-03-01 Database architecture](./00-26-03-Database-and-Storage/_assets/00-26-03-01-Database-Architecture.png) (PNG)
- [00-26-03-02 Document and storage architecture](./00-26-03-Database-and-Storage/_assets/00-26-03-02-Document-and-Storage-Architecture.png) (PNG)
- [00-26-03-03 Database integration architecture](./00-26-03-Database-and-Storage/_assets/00-26-03-03-Database-Integration-Architecture.png) (PNG)
- [00-26-03-04 Database and document storage architecture](./00-26-03-Database-and-Storage/_assets/00-26-03-04-Database-and-Document-Storage-Architecture.png) (PNG)
- [00-26-03-05 Overall database architecture](./00-26-03-Database-and-Storage/_assets/00-26-03-05-Overall-Database-Architecture.png) (PNG)
- [00-26-03-06 High-level entity relationship diagram](./00-26-03-Database-and-Storage/_assets/00-26-03-06-High-Level-Entity-Relationship-Diagram.png) (PNG)
- [00-26-03-07 QS module example database design alignment](./00-26-03-Database-and-Storage/_assets/00-26-03-07-QS-Module-Example-Database-Design-Alignment.png) (PNG)
- [00-26-03-08 Logical database layout](./00-26-03-Database-and-Storage/_assets/00-26-03-08-Logical-Database-Layout.png) (PNG)
- [00-26-03-09 Migration architecture](./00-26-03-Database-and-Storage/_assets/00-26-03-09-Migration-Architecture.png) (PNG)
- [00-26-03-10 Storage architecture](./00-26-03-Database-and-Storage/_assets/00-26-03-10-Storage-Architecture.png) (PNG)
- [00-26-03-11 Transaction standards](./00-26-03-Database-and-Storage/_assets/00-26-03-11-Transaction-Standards.png) (PNG)

## 00-26-04 Security and Permissions

MDR 02.05 Security Architecture.

- [00-26-04-01 Security and permission architecture](./00-26-04-Security-and-Permissions/_assets/00-26-04-01-Security-and-Permission-Architecture.png) (PNG)
- [00-26-04-02 Security architecture](./00-26-04-Security-and-Permissions/_assets/00-26-04-02-Security-Architecture.png) (PNG, overlaps 00-26-04-01)
- [00-26-04-03 Authorization model](./00-26-04-Security-and-Permissions/_assets/00-26-04-03-Authorization-Model.png) (PNG)
- [00-26-04-04 Audit architecture](./00-26-04-Security-and-Permissions/_assets/00-26-04-04-Audit-Architecture.png) (PNG)

## 00-26-05 Infrastructure and Deployment

MDR 02.06 Infrastructure Architecture.

- [00-26-05-01 Deployment architecture](./00-26-05-Infrastructure-and-Deployment/_assets/00-26-05-01-Deployment-Architecture.png) (PNG, superseded by [00-26-05-06](./00-26-05-Infrastructure-and-Deployment/00-26-05-06-DCOS-Infrastructure-and-Deployment.drawio.svg))
- [00-26-05-02 Environment architecture](./00-26-05-Infrastructure-and-Deployment/_assets/00-26-05-02-Environment-Architecture.png) (PNG, superseded by [00-26-05-06](./00-26-05-Infrastructure-and-Deployment/00-26-05-06-DCOS-Infrastructure-and-Deployment.drawio.svg))
- [00-26-05-03 Environment separation](./00-26-05-Infrastructure-and-Deployment/_assets/00-26-05-03-Environment-Separation.png) (PNG, superseded by [00-26-05-06](./00-26-05-Infrastructure-and-Deployment/00-26-05-06-DCOS-Infrastructure-and-Deployment.drawio.svg))
- [00-26-05-04 Backup architecture](./00-26-05-Infrastructure-and-Deployment/_assets/00-26-05-04-Backup-Architecture.png) (PNG, superseded by [00-26-05-06](./00-26-05-Infrastructure-and-Deployment/00-26-05-06-DCOS-Infrastructure-and-Deployment.drawio.svg))
- [00-26-05-05 Disaster recovery procedure](./00-26-05-Infrastructure-and-Deployment/_assets/00-26-05-05-Disaster-Recovery-Procedure.png) (PNG)
- [00-26-05-06 DCOS Infrastructure and Deployment](./00-26-05-Infrastructure-and-Deployment/00-26-05-06-DCOS-Infrastructure-and-Deployment.drawio.svg) (editable, target design with build status: dashed = planned, [spec](./00-26-05-Infrastructure-and-Deployment/00-26-05-06-DCOS-Infrastructure-and-Deployment.spec.json))
- [00-26-05-07 DCOS Staging Environment Plan](./00-26-05-Infrastructure-and-Deployment/00-26-05-07-DCOS-Staging-Environment-Plan.md) (Phase 1, planned: free Supabase staging project, Vercel previews, `/dbpush staging`)
- [00-26-05-08 DCOS Disaster Recovery Plan](./00-26-05-Infrastructure-and-Deployment/00-26-05-08-DCOS-Disaster-Recovery-Plan.md) (Phase 4, planned: recovery procedure from the R2 backup, rehearsal, scripts still needed)

## 00-26-06 Integration and Workflow

MDR 02.08 Integration Architecture.

- [00-26-06-01 DCOS Module Integration](./00-26-06-Integration-and-Workflow/00-26-06-01-DCOS-Module-Integration.drawio.svg) (editable, [spec](./00-26-06-Integration-and-Workflow/00-26-06-01-DCOS-Module-Integration.spec.json))
- [00-26-06-02 Workflow and interdepartmental integration](./00-26-06-Integration-and-Workflow/_assets/00-26-06-02-Workflow-and-Interdepartmental-Integration.png) (PNG)
- [00-26-06-03 Core module integration dependency map](./00-26-06-Integration-and-Workflow/_assets/00-26-06-03-Core-Module-Integration-Dependency-Map.png) (PNG, superseded by [00-26-06-01](./00-26-06-Integration-and-Workflow/00-26-06-01-DCOS-Module-Integration.drawio.svg))
- [00-26-06-04 Project → All modules](./00-26-06-Integration-and-Workflow/_assets/00-26-06-04-Project-to-All-Modules.png) (PNG)
- [00-26-06-05 All technical and commercial modules](./00-26-06-Integration-and-Workflow/_assets/00-26-06-05-All-Technical-and-Commercial-Modules.png) (PNG)
- [00-26-06-06 Design → QS → Procurement → Construction](./00-26-06-Integration-and-Workflow/_assets/00-26-06-06-Design-to-QS-to-Procurement-to-Construction.png) (PNG)
- [00-26-06-07 Planning ↔ Construction ↔ QS](./00-26-06-Integration-and-Workflow/_assets/00-26-06-07-Planning-Construction-QS.png) (PNG)
- [00-26-06-08 Procurement ↔ Account ↔ Construction](./00-26-06-Integration-and-Workflow/_assets/00-26-06-08-Procurement-Account-Construction.png) (PNG)
- [00-26-06-09 Integration architecture diagram](./00-26-06-Integration-and-Workflow/_assets/00-26-06-09-Integration-Architecture-Diagram.png) (PNG)
- [00-26-06-10 Workflow architecture](./00-26-06-Integration-and-Workflow/_assets/00-26-06-10-Workflow-Architecture.png) (PNG)
- [00-26-06-11 Core module integration diagram](./00-26-06-Integration-and-Workflow/_assets/00-26-06-11-Core-Module-Integration-Diagram.png) (PNG, superseded by [00-26-06-01](./00-26-06-Integration-and-Workflow/00-26-06-01-DCOS-Module-Integration.drawio.svg))
- [00-26-06-12 Hybrid integration architecture](./00-26-06-Integration-and-Workflow/_assets/00-26-06-12-Hybrid-Integration-Architecture.png) (PNG)
- [00-26-06-13 Event architecture](./00-26-06-Integration-and-Workflow/_assets/00-26-06-13-Event-Architecture.png) (PNG)
- [00-26-06-14 QS Core Integration Pipeline](./00-26-06-Integration-and-Workflow/00-26-06-14-QS-Core-Integration-Pipeline.drawio.svg) (editable, QS sub-module flow with build status: dashed = planned, [spec](./00-26-06-Integration-and-Workflow/00-26-06-14-QS-Core-Integration-Pipeline.spec.json))
- [00-26-06-15 Module records → WBS → Project](./00-26-06-Integration-and-Workflow/00-26-06-15-Module-to-WBS-to-Project.drawio.svg) (editable, as built, [spec](./00-26-06-Integration-and-Workflow/00-26-06-15-Module-to-WBS-to-Project.spec.json))
- [00-26-06-16 QS records under the WBS](./00-26-06-Integration-and-Workflow/00-26-06-16-QS-Records-to-WBS.drawio.svg) (editable, as built, drill-down of 00-26-06-15, [spec](./00-26-06-Integration-and-Workflow/00-26-06-16-QS-Records-to-WBS.spec.json))
- [00-26-06-17 QS pipeline: local AI execution, DCOS control](./00-26-06-Integration-and-Workflow/00-26-06-17-QS-Local-AI-to-DCOS-Pipeline.drawio.svg) (editable, proposal, plan 02-08-00-45, [spec](./00-26-06-Integration-and-Workflow/00-26-06-17-QS-Local-AI-to-DCOS-Pipeline.spec.json))
- [00-26-06-18 QS local ↔ DCOS data flow](./00-26-06-Integration-and-Workflow/00-26-06-18-QS-Local-DCOS-Data-Flow.drawio.svg) (editable, proposal, plan 02-08-00-45, [spec](./00-26-06-Integration-and-Workflow/00-26-06-18-QS-Local-DCOS-Data-Flow.spec.json))
- [00-26-06-20 Project lifecycle status pipeline](./00-26-06-Integration-and-Workflow/00-26-06-20-Project-Lifecycle-Status-Pipeline.drawio.svg) (editable, proposal, plan 02-01-01-24: dashed = planned, [spec](./00-26-06-Integration-and-Workflow/00-26-06-20-Project-Lifecycle-Status-Pipeline.spec.json))
- [00-26-06-21 Project lifecycle at a glance](./00-26-06-Integration-and-Workflow/00-26-06-21-Project-Lifecycle-at-a-Glance.drawio.svg) (editable, for all users: Figure 1 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-21-Project-Lifecycle-at-a-Glance.spec.json))
- [00-26-06-22 Three ways a project starts](./00-26-06-Integration-and-Workflow/00-26-06-22-Three-Ways-a-Project-Starts.drawio.svg) (editable, for all users: Figure 2 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-22-Three-Ways-a-Project-Starts.spec.json))
- [00-26-06-23 Pause and resume a project](./00-26-06-Integration-and-Workflow/00-26-06-23-Pause-and-Resume-a-Project.drawio.svg) (editable, for all users: Figure 3 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-23-Pause-and-Resume-a-Project.spec.json))
- [00-26-06-24 Inside tendering: from Go to submission](./00-26-06-Integration-and-Workflow/00-26-06-24-Inside-Tendering.drawio.svg) (editable, for all users: Figure 4 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-24-Inside-Tendering.spec.json))
- [00-26-06-25 From taking over to final closure](./00-26-06-Integration-and-Workflow/00-26-06-25-From-Taking-Over-to-Final-Closure.drawio.svg) (editable, for all users: Figure 5 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-25-From-Taking-Over-to-Final-Closure.spec.json))
- [00-26-06-26 Archive a project](./00-26-06-Integration-and-Workflow/00-26-06-26-Archive-a-Project.drawio.svg) (editable, for all users: Figure 6 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-26-Archive-a-Project.spec.json))
- [00-26-06-27 How DCOS checks a status change](./00-26-06-Integration-and-Workflow/00-26-06-27-How-DCOS-Checks-a-Status-Change.drawio.svg) (editable, for all users: Figure 7 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-27-How-DCOS-Checks-a-Status-Change.spec.json))
- [00-26-06-28 What DCOS does by itself, and what needs a person](./00-26-06-Integration-and-Workflow/00-26-06-28-What-Happens-Automatically.drawio.svg) (editable, for all users: Figure 8 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-28-What-Happens-Automatically.spec.json))
- [00-26-06-29 Reopen a project](./00-26-06-Integration-and-Workflow/00-26-06-29-Reopen-a-Project.drawio.svg) (editable, for all users: Figure 9 of guideline DCOS-PM-GOV-001 V1.1, target design, [spec](./00-26-06-Integration-and-Workflow/00-26-06-29-Reopen-a-Project.spec.json))

## 00-26-07 Reporting

MDR 02.07 Reporting Architecture.

- [00-26-07-01 Central reporting architecture](./00-26-07-Reporting/_assets/00-26-07-01-Central-Reporting-Architecture.png) (PNG)
- [00-26-07-02 Reporting performance](./00-26-07-Reporting/_assets/00-26-07-02-Reporting-Performance.png) (PNG)

## 00-26-08 AI Architecture

MDR 12.01 AI System Architecture.

- [00-26-08-01 AI architecture](./00-26-08-AI-Architecture/_assets/00-26-08-01-AI-Architecture.png) (PNG)

## 00-26-09 Implementation and Scalability

MDR 02.09 Scalability / 14 Implementation.

- [00-26-09-01 Standard module development lifecycle](./00-26-09-Implementation-and-Scalability/_assets/00-26-09-01-Standard-Module-Development-Lifecycle.png) (PNG, superseded by [00-26-09-06](./00-26-09-Implementation-and-Scalability/00-26-09-06-DCOS-Module-Development-Lifecycle.drawio.svg))
- [00-26-09-02 Recommended implementation sequence](./00-26-09-Implementation-and-Scalability/_assets/00-26-09-02-Recommended-Implementation-Sequence.png) (PNG, superseded by [00-26-09-05](./00-26-09-Implementation-and-Scalability/00-26-09-05-DCOS-Implementation-and-Scaling-Roadmap.drawio.svg))
- [00-26-09-03 Future scalability architecture](./00-26-09-Implementation-and-Scalability/_assets/00-26-09-03-Future-Scalability-Architecture.png) (PNG, superseded by [00-26-09-05](./00-26-09-Implementation-and-Scalability/00-26-09-05-DCOS-Implementation-and-Scaling-Roadmap.drawio.svg))
- [00-26-09-04 Scaling roadmap](./00-26-09-Implementation-and-Scalability/_assets/00-26-09-04-Scaling-Roadmap.png) (PNG, superseded by [00-26-09-05](./00-26-09-Implementation-and-Scalability/00-26-09-05-DCOS-Implementation-and-Scaling-Roadmap.drawio.svg))
- [00-26-09-05 DCOS Implementation and Scaling Roadmap](./00-26-09-Implementation-and-Scalability/00-26-09-05-DCOS-Implementation-and-Scaling-Roadmap.drawio.svg) (editable, roadmap with build status: dashed = planned, [spec](./00-26-09-Implementation-and-Scalability/00-26-09-05-DCOS-Implementation-and-Scaling-Roadmap.spec.json))
- [00-26-09-06 DCOS Module Development Lifecycle](./00-26-09-Implementation-and-Scalability/00-26-09-06-DCOS-Module-Development-Lifecycle.drawio.svg) (editable, process as used today, [spec](./00-26-09-Implementation-and-Scalability/00-26-09-06-DCOS-Module-Development-Lifecycle.spec.json))

## Adding a diagram

Give it the next free item number in its category folder (for example `00-26-03-12-…`).
Put PNG exports in that folder's `_assets/`. Add a line to this index.
