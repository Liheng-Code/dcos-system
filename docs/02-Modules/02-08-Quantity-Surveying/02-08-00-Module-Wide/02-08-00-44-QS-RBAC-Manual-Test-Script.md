# 02-08-00-44 QS RBAC Manual Test Script

| Field | Value |
|---|---|
| Document ID | DCOS-QS-RBAC-003 |
| Status | R0 draft, 2026-12-09, for the owner to run on the **local** app before the production push |
| Covers | Approval chains (R10), the rules R5–R8, and the role changes in 02-08-00-41 |
| Time | About 60 minutes |
| Related | [02-08-00-41 Permission Matrix](02-08-00-41-QS-RBAC-Permission-Matrix.md), [02-08-00-42 Rollout Plan](02-08-00-42-QS-RBAC-Production-Rollout-Plan.md) |

The automated checks already pass (tsc, eslint, 166 Vitest tests, 31 database tests). They do not click
through the screens. This script does.

---

## 0. Before you start

1. Local app: `http://localhost:3000`, local database only. Do not test on production.
2. Use a private browser window for each user, so sessions do not mix. Log out between users.
3. Passwords for the demo accounts are in `supabase/seeds/seed_staff_list.sql`.
4. Write **Pass** or **Fail** and a note in the last column. A failure is "I expected X and saw Y". Expectations come from the design in 02-08-00-41. Where I am not sure, the row says "Record": note what you saw and I will compare.

### Test accounts (local)

| Short name | Account | Roles | Why |
|---|---|---|---|
| **DIR-A** | Sophat (General Manager) | L2 + SYSADMIN | A Director who approves |
| **DIR-B** | Default Admin | L0 + SYSADMIN | A second Director |
| **PM** | Vuthy (Project Manager) | L3 | PM step, tests PM limits |
| **MGR** | Chenda (Architecture Manager) | L4 | Loses bid approval |
| **EMP** | Bophea (Senior Site Engineer) | L6 | Library read only |

Avoid the Managing Director's account for these tests: it holds L1, L4 and SYSADMIN together and hides
role effects.

Nobody locally has the **QS** role. Section F gives one temporarily. Remove it when done (F5).

### Test data

Pick one project that has a BOQ (for example one with the 3 draft claims). Call it **the project**. You
create the test records below, and delete or reject them afterwards. Prefix titles with `ZZ-TEST` so they
are easy to find.

---

## A. Settings: Commercial approvals

Go to Projects › the project › **Settings** tab › **Commercial approvals**
(direct link: `/dashboard/projects/<project-code>/settings?section=approval-chains`).

| # | As | Do | Expect | Result |
|---|---|---|---|---|
| A1 | DIR-A | Open the section | Three chains: progress claim, variation order, tender bid. Each says "Company default." Claim shows 2 steps, VO 3 steps with amounts 0, 5,000, 50,000, tender 4 steps | |
| A2 | DIR-A | Change the VO step 2 amount to 8000 and click **Save** | Saved. The row now says "Set for this project." | |
| A3 | DIR-A | Click **Use default** on the VO chain, then **Save** | Back to "Company default." with 5,000 | |
| A4 | DIR-A | Set VO step 2 amount to 8000 and step 3 amount to 100, then Save | Refused with a message, or corrected. Amounts may not go down from one step to the next | |
| A5 | DIR-A | Type a role code that does not exist (for example `XX9`) in a claim step and Save | Refused | |
| A6 | PM | Open the same section | Chains are shown but **read only** (fields disabled, no Save) | |
| A7 | EMP | Open the same section | Read only or not visible. No Save. Record which | |
| A8 | DIR-A | Reload the page | Nothing else on the Settings page lost (check **Approval flows**, **Calendar**, **Document numbering** sections still have their data) | |

---

## B. Progress claim chain

Go to Sidebar › Quantity Surveying › **Claims** (`/dashboard/qs/claims`), the project selected.

Default chain: **Step 1 QS** (QS, L0, L1, L2), **Step 2 PM** (L3, L0, L1, L2).

| # | As | Do | Expect | Result |
|---|---|---|---|---|
| B1 | PM | **New IPC**, create `ZZ-TEST claim`, **Save & Recalculate** | A draft claim is created | |
| B2 | PM | Click **Submit for internal review** | Status becomes internal review | |
| B3 | PM | Look at the claim | It shows "Awaiting Step 1 approval" and **no** Approve button for step 1 (PM is not in step 1, and may not approve their own claim) | |
| B4 | DIR-A | Open the claim | **Approve (Step 1)** and **Reject** buttons show | |
| B5 | DIR-A | Click **Approve (Step 1)** | Step 1 approved. Claim now awaits Step 2 | |
| B6 | DIR-A | Look at Step 2 | Record: is there an Approve button for DIR-A on step 2? (Tells us whether one person can take both steps.) | |
| B7 | PM | Look at Step 2 | PM sees no Approve button: PM submitted the claim | |
| B8 | DIR-B | Click **Approve (Step 2)** | Claim becomes PM endorsed | |
| B9 | DIR-B | Click **Submit to client** | Claim becomes submitted | |
| B10 | any | Try to edit the quantities of the submitted claim | Not possible, or refused with a message (frozen after submit) | |
| B11 | PM | Create a second claim, submit for review. DIR-A **Reject**s step 1 with a reason | Claim becomes rejected, reason shown | |
| B12 | PM | Click **Reset to Draft** | Back to draft | |
| B13 | PM | Submit again, then try to skip: with the claim in review, is there any button that sends it to the client? | No. Only the step buttons | |
| B14 | EMP | Open Claims | Record what the L6 user sees (my expectation: no claim data, or view only). Not a failure either way unless they can change a claim | |

---

## C. Variation order chain

Go to Sidebar › Quantity Surveying › **Variations** (`/dashboard/qs/variations`).

Default chain: **PM** (every VO), **QS** (above 5,000), **Director** (above 50,000).

| # | As | Do | Expect | Result |
|---|---|---|---|---|
| C1 | DIR-A | **New VO** `ZZ-TEST VO small`, total **1,000**. **Submit for approval** | Status submitted | |
| C2 | PM | Open it | The chain shows one step only: PM. PM may approve (someone else submitted it) | |
| C3 | PM | Approve | VO becomes **Approved** straight away, because 1,000 needs only the PM step | |
| C4 | PM | Click **Implement VO** | VO becomes implemented | |
| C5 | DIR-A | New VO `ZZ-TEST VO medium`, total **20,000**, submit | Chain shows PM then QS | |
| C6 | PM | Approve step 1 | Waits for the QS step. VO is not approved yet | |
| C7 | DIR-B | Approve the QS step | VO becomes Approved (20,000 is below 50,000, so no Director step) | |
| C8 | DIR-A | New VO `ZZ-TEST VO large`, total **60,000**, submit | Chain shows PM, QS, Director | |
| C9 | PM, DIR-B, then DIR-B or another L0–L2 | Approve the three steps in order | Approved only after the third. DIR-A cannot approve their own VO at any step | |
| C10 | PM | On an approved VO, look for any way back | Only **Implement VO**. No way to edit an approved VO | |
| C11 | DIR-B | **Reject** a submitted VO, then **Reset to Draft** | VO is draft again, and its old approvals are gone (the chain shows all steps pending) | |
| C12 | EMP | Open Variations | Record what the L6 user sees. A failure only if they can create, approve or edit a VO | |

---

## D. Tender bid approval

Go to a project that is in tender: Projects › the project › the pre-contract section, **bid review** panel.
You need a tender with a submitted bid revision. If none exists, record "no test data" and skip D2–D6.

| # | As | Do | Expect | Result |
|---|---|---|---|---|
| D1 | DIR-A | Open the bid review panel | Four step cards: technical, commercial, price, management. Reviewer line lists the roles per step | |
| D2 | MGR (L4) | Open the same panel | **No Approve button** (L4 lost bid approval). The cards are visible | |
| D3 | DIR-A | Approve **technical** | Approved, shows under the card | |
| D4 | DIR-A | Approve commercial and price | Both approved | |
| D5 | DIR-A | Approve **management** | "Bid approved — price locked" | |
| D6 | DIR-A | Try to change a rate on the locked bid | Refused (price locked) | |

---

## E. Roles and what people see

| # | As | Do | Expect | Result |
|---|---|---|---|---|
| E1 | EMP (L6) | Master Libraries › Cost & Rate Library | Opens, view only. No add, edit or delete | |
| E2 | PM (L3) | QS › cost per m² dashboard | **No internal cost/m² warnings** (PM lost them) | |
| E3 | DIR-A | Same dashboard | Internal cost/m² figures show | |
| E4 | DIR-A | QS home, Cost Control, BOQ | Open without an error | |
| E5 | MGR (L4) | Cost & Rate Library | Can edit (L4 gained editing) | |
| E6 | PM | Cost Control › budget revision: create one, then try to approve your own | Refused. Another Director must approve | |

---

## F. QS role (temporary)

| # | Do | Expect | Result |
|---|---|---|---|
| F1 | As DIR-A, Administration › Users: give the **Default Viewer** user, or any spare test user, the **QS** role | Saved | |
| F2 | Repeat B1–B2 with PM. Log in as the QS user and open the claim | **Approve (Step 1)** shows for QS | |
| F3 | QS approves Step 1 | Works. QS cannot approve step 2 (not in PM step) | |
| F4 | QS tries to approve a claim QS submitted | Refused | |
| F5 | **Remove the QS role again** from that user | Cleaned up | |

---

## G. Things that must be refused (database level)

If you can use the Supabase SQL editor (local, `http://127.0.0.1:54323`), these should **error**:

| # | Statement (as a signed-in user, not postgres) | Expect |
|---|---|---|
| G1 | Update a claim from `draft` straight to `submitted` | Error: the approval chain is not complete |
| G2 | Update a VO from `submitted` straight to `implemented` | Error |
| G3 | Insert a decision for a step whose role you do not hold | Error |

Skip G if SQL access is a hurdle: sections B and C already cover these in the app.

---

## H. Clean up

1. Delete or reject the `ZZ-TEST` claims and VOs (drafts can be deleted, others are rejected).
2. Remove the temporary QS role (F5).
3. Reset any VO chain changes in Settings (A3).

---

## I. Report

Send me the list of **Fail** rows with what you saw. I fix them and rerun the automated checks.
Items recorded as "record: ..." (B6, A7) are questions, not failures. Their answers go into the
rollout plan.

## Revision history

| Rev | Date | Change |
|---|---|---|
| R0 | 2026-12-09 | First draft from the built screens (claims, variations, tender bid panel, Settings) and the local test accounts |
