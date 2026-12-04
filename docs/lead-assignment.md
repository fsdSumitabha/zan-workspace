# Lead assignment

Giving each lead to the person who works it.
Last updated 2026-12-01.

A manager picks leads and gives them to a BDE. The BDE sees the leads with their name on them.
Everyone else still sees every lead, as before, with the name of the person who works it.

---

## 1. Who can do what

The role lists are in `src/constants/leadAssignRoles.ts`. The API routes, the page guard in `src/proxy.ts`
and the buttons all read them.

| Who | Roles | What they can do |
|---|---|---|
| Assign | 10 Admin, 15 Operations Manager, 45, 50 Digital Marketer, 69 US Leads Manager | Assign and reassign leads, one at a time or many at once |
| Take leads | 60 Business Development Executive, 65 US Sales Agent | Be given leads. Their leads list has a **My leads** button |
| Everyone else who can open leads | as before | See who works each lead. Change nothing |

Region still applies on top. A manager only assigns leads in their own regions, and only to people who
hold every region of those leads. So a US lead never goes to someone who cannot open it.

---

## 2. Where it shows

| Place | What |
|---|---|
| **Assign leads** page, `/admin/operations/leads/assign` | Tick leads, or the box at the top for the whole page. Press **Assign to...** in the bar at the bottom. Pick a person. Filters: person, stage, search. It starts on open leads that nobody works yet. |
| Lead page | A thin line under the ad source: "Assigned to Asha Rao · by Robin Sharma · 2 days ago". Assigners get an **Assign** or **Reassign** button. |
| Leads list | A small tag with the person's name on each card. An **Assign leads** button for assigners. A **My leads** button for BDEs. |
| Import report | "Assign them to people" opens the Assign leads page with the leads of that import. |

A person who can no longer log in is shown in amber, so a manager sees that the lead needs someone new.
The person filter still lists them, so their leads can be found and moved.

---

## 3. The rules

The code is in `src/lib/leads/assign.ts`. It works like the lead source bulk assign.

- One request takes up to 200 leads. The page shows 50 at a time.
- Only leads the caller can see change: in their regions, not deleted. Other ids are skipped.
- A lead already with that person is left alone. It counts as "already with".
- Each write repeats the person it read. If another manager reassigned a lead in between, that lead is
  left alone and counted as skipped.
- There is no "unassign". A lead can only move to another person.

---

## 4. The notification

ONE notification per assignment, never one per lead. Event code 1040, `LEADS_ASSIGNED`.

| Case | Title | Body |
|---|---|---|
| One lead | Robin assigned Arjun Mehta to Asha Rao | Reassigned from Vikram Shah (only when it had a person) |
| Many leads | Robin assigned 12 leads to Asha Rao | Arjun Mehta, Neha Gupta and 10 more · 4 reassigned from Vikram Shah |

Who gets it:

- the roles in the rule for 1040 (`src/constants/notificationRules.ts`): the same as a new lead, so every BDE;
- the new person, whatever their role;
- everyone the leads were taken from, if they can still log in. A person who left is not told;
- never the person who assigned.

One lead opens that lead. Many leads open the leads list, filtered to the new person, newest assignments first.

---

## 5. Data

| Field on Lead | |
|---|---|
| `assignedTo` | The person. It already existed: a lead converted from a lead source keeps that source's person. |
| `assignedAt` | When it was last assigned. Empty on leads assigned before 2026-12-01. |
| `assignedBy` | Who assigned it. Empty on leads assigned before 2026-12-01. |

Index: `{ assignedTo: 1, assignedAt: -1 }`. Run `npm run db:indexes` after deploy.

The activity log gets one `assignedTo` row per moved lead, from the old person to the new one, in the
assigner's name.

---

## 6. API

| Route | Who | What |
|---|---|---|
| `POST /api/admin/operations/leads/assign` | assigners | Body `{ ids, assignedTo }`. Answer `{ updated, unchanged, skipped, assignee }`. |
| `GET /api/admin/operations/leads/assignees?regions=IN` | assigners | People who can take leads in all those regions. |
| `GET /api/admin/operations/leads/assignees?holders=1` | assigners | The same, plus everyone who holds a lead now (`canTake: false`). |
| `GET /api/admin/operations/leads?assignedTo=` | everyone who can open leads | A person's id, `none` or `any`. Also `status=open` and `sort=assigned`. |

`GET /api/admin/operations/leads/:id` also answers `assignment`: the person, who assigned, and when.

---

## 7. Not built yet

- Unassigning a lead.
- A line in the lead's timeline for each assignment. The activity log has it.
- Selecting leads across pages. A selection is one page, at most 50 leads.
- Giving new leads to BDEs in turn, without a manager.
