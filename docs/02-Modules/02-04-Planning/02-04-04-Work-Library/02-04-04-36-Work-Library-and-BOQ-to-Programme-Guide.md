# Work Library and BOQ to Programme: user guide

Status: built locally on 2026-12-07; not yet committed.

There are two places to know about:

| Place | Question it answers | Scope |
| --- | --- | --- |
| **Work Library** | What is our standard way to build each activity? | Company. Set up once, reused on every project. |
| **BOQ to Programme** | Is this project's BOQ turned into a programme yet? | One project. Uses the selected project. |

## 1. Work Library: one activity list, one activity page

There is one activity list (table `plan_act_masters`). Two menus show it:

- **Administration › Work Library** lists activities by CSI division, with what each one needs.
- **Planning › Work Library** lists the same activities for planning: status, sector and templates.

Clicking an activity in either list opens the same activity page, which has four tabs:

| Tab | What you find there |
| --- | --- |
| What it needs | Details and requirements: method statements, materials, coordination, shop drawings, resources, T&C, procurement package. Also the BOQ items the activity covers. |
| How to plan it | Overview, construction approaches, output rates, resources, quantity rules, logic, QA/QC, HSE, documents, and where it applies. |
| Templates | Templates that use the activity. |
| History | Versions, and the changes against the previous version. |

A user who cannot open Planning still sees the Work Library dialog when they click an activity in Administration.

## 2. BOQ to Programme: four steps for one project

Open **Planning › BOQ to Programme › Overview**. Each step shows a live status: done, needs work, in progress or not started. The next step to do is highlighted. Each step opens the existing page where the work is done, and every step page shows a ① ② ③ ④ bar that links back.

| Step | Page | Done when |
| --- | --- | --- |
| ① Link BOQ | Suggested links, then Linked BOQ lines | Every BOQ line is fully linked to activities |
| ② Check | BOQ mapping check | Nothing is counted twice or linked more than one way, and no BOQ change is waiting for a decision |
| ③ Generate | Generate from BOQ (or Generate from templates) | The programme has activities |
| ④ Requirements | Requirements | Every required shop drawing, method statement and T&C item is done |

The step logic is in `lib/planning/boq-programme/boq-steps.ts`, and the data loading is in `boq-steps-service.ts` in the same folder. The Planning Overview checklist's "Map BOQ" and "Generate" steps link to this page.

## 3. Old name → new name

| Old | New |
| --- | --- |
| Activity Library (menu group) | Work Library |
| Templates | Activity templates |
| Kits / Generation kits | Building templates |
| Step Templates | Activity steps |
| QS Bridge | BOQ rules |
| BOQ & Requirements (menu group) | BOQ to Programme |
| BOQ Mapping | ① Link BOQ (suggested links) |
| Quantity Links | Linked BOQ lines |
| BOQ Mapping Check | ② Check |
| Generate (Activity Library) | Generate from templates |
| Requirements Tracker | ④ Requirements |
| Construction work library (page title) | Work Library: what each activity needs |

Every URL is unchanged, and so are the saved menu settings (`nav_item_settings` keys are hrefs and group keys). No data or migrations changed.
