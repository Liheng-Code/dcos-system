# Company Organization

**As of:** 10 December 2026  
**Employees:** 37  
**Source:** DCOS Employee Master (system and test accounts are not included)

## Reporting lines

```text
Pouth Liheng (Managing Director)
└─ Sophat (General Manager)
   ├─ Vuthy (Project Manager)
   │  ├─ Hanko (MEP Manager)
   │  │  └─ Nita, Samnang, Seyha, Sophea, Vanchhouy
   │  ├─ Tangkea (Structure Manager)
   │  │  └─ Dara, Kosal, The
   │  ├─ Chenda (Architecture Manager)
   │  │  └─ Dany, Pheara
   │  └─ Sophal (Construction Manager)
   │     └─ Bophea (Senior Site Engineer)
   │        └─ Ratanak, Sokun, Sovvan, Vannara
   ├─ Kimseng (HR & Administration Manager)
   │  └─ Kimly, Nalin, Pepsi
   ├─ Visal (Procurement Manager)
   │  └─ Anna, Daros, Lyheang
   ├─ Soly (QS & Commercial Manager)
   │  └─ K.Sovan, Rithy
   └─ Sovanarith (Finance Manager)
      └─ Sreymom (Senior Accountant)
         └─ Sarach, Thida
```

## Departments

| Department | Reports into | Head | Staff |
| --- | --- | --- | --- |
| Design | Project Management | Chenda | 3 |
| Management | — | Pouth Liheng | 2 |
| Project Management | Management | Vuthy | 1 |
| Engineering | Project Management | Tangkea | 4 |
| QS & Commercial | Management | Soly | 3 |
| Procurement | Management | Visal | 4 |
| Construction | Project Management | Sophal | 6 |
| MEP | Project Management | Hanko | 6 |
| Finance | Management | Sovanarith | 4 |
| HR & Administration | Management | Kimseng | 4 |

Departments with no staff yet: Business Development, Tender, Planning, QA/QC & EHS, IT, Document Control, Knowledge Management.

## Employees by department

### Design

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2014-0002 | Chenda | Architecture Manager | Vuthy |
| EMP-2019-0017 | Dany | Architecture | Chenda |
| EMP-2019-0015 | Pheara | Architecture | Chenda |

### Management

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2019-0018 | Pouth Liheng | Managing Director | — |
| EMP-2015-0006 | Sophat | General Manager | Pouth Liheng |

### Project Management

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2022-0021 | Vuthy | Project Manager | Sophat |

### Engineering

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2015-0005 | Tangkea | Structure Manager | Vuthy |
| EMP-2022-0022 | Dara | Structure Engineer | Tangkea |
| EMP-2015-0004 | Kosal | Structure Engineer | Tangkea |
| EMP-2018-0011 | The | Structure Engineer | Tangkea |

### QS & Commercial

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2026-0038 | Soly | QS & Commercial Manager | Sophat |
| EMP-2026-0039 | K.Sovan | QS | Soly |
| EMP-2026-0034 | Rithy | QS | Soly |

### Procurement

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2025-0032 | Visal | Procurement Manager | Sophat |
| EMP-2023-0026 | Anna | Senior Procurement Officer | Visal |
| EMP-2019-0013 | Daros | Procurement Officer | Visal |
| EMP-2014-0001 | Lyheang | Procurement Officer | Visal |

### Construction

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2014-0003 | Sophal | Construction Manager | Vuthy |
| EMP-2018-0009 | Bophea | Senior Site Engineer | Sophal |
| EMP-2024-0031 | Ratanak | Site Engineer | Bophea |
| EMP-2021-0019 | Sokun | Site Engineer | Bophea |
| EMP-2023-0028 | Sovvan | Site Engineer | Bophea |
| EMP-2026-0035 | Vannara | Site Engineer | Bophea |

### MEP

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2024-0030 | Hanko | MEP Manager | Vuthy |
| EMP-2022-0023 | Nita | MEP Engineer | Hanko |
| EMP-2018-0012 | Samnang | MEP Engineer | Hanko |
| EMP-2021-0020 | Seyha | Senior MEP Engineer | Hanko |
| EMP-2019-0014 | Sophea | MEP Engineer | Hanko |
| EMP-2018-0010 | Vanchhouy | Senior MEP Engineer | Hanko |

### Finance

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2017-0008 | Sovanarith | Finance Manager | Sophat |
| EMP-2019-0016 | Sarach | Accountant | Sreymom |
| EMP-2023-0027 | Sreymom | Senior Accountant | Sovanarith |
| EMP-2026-0033 | Thida | Accountant | Sreymom |

### HR & Administration

| Employee ID | Name | Position | Line manager |
| --- | --- | --- | --- |
| EMP-2017-0007 | Kimseng | HR & Administration Manager | Sophat |
| EMP-2024-0029 | Kimly | HR & Admin Officer | Kimseng |
| EMP-2023-0024 | Nalin | HR & Admin Officer | Kimseng |
| EMP-2023-0025 | Pepsi | HR & Admin Officer | Kimseng |

## Keeping this up to date

Employee Master in DCOS is the record of truth. This page is a snapshot: when someone joins, moves or leaves, change DCOS first, then update this page.

## Leave and overtime approval

Approvals follow this organization (database function `hr_approval_chain`, used by web, Telegram and overtime).

| Step | Approver |
|---|---|
| 1 | The line manager. A manager who is not active is skipped. |
| 2 | The head of HR & Administration. |

- No second step when HR is the requester or is already the line manager.
- The person at the top of the chart needs no approval: the request is approved when it is submitted.
- A manual assignment (All approval chains) replaces the chart for one employee.
- Requests already submitted keep their approvers when the chart changes.
