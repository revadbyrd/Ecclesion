# Ecclesion Priorities — Priority Management System

A priority (time) management system built on the QUIT Priority system: capture projects and tasks,
rank them by Quadrant, Urgency, Importance and Time, share them with other people, and see what
needs you now on the Focus tab. (The folder and database keep the short internal name `PMS`.)

| Part | Folder | Stack |
|------|--------|-------|
| Database + auth | `supabase/` | Supabase (PostgreSQL, Row Level Security) |
| Website | `web/` | Vite + React + TypeScript |
| Mobile app | `mobile/` | Expo (React Native) + TypeScript |

## Projects and tasks
Two separate but connected levels, each with its own QUIT code, due date and status code:

| | Project | Task |
|---|---|---|
| What it is | The overall category | A step-by-step activity inside one project |
| Belongs to | nothing | exactly one project |
| QUIT code | yes | yes |
| Due date | yes | yes |
| Estimated completion date | no | yes (flagged ⚠ when later than the due date) |
| Status code (3 characters) | Project Status, e.g. `INP` | Task Status, e.g. `1IP` |

**Look and Focus view.** Colors and type follow the bishop's site (burgundy, royal blue, gold on ivory). The website bundles its fonts (Anton, Barlow Condensed, Source Serif 4) so no visitor's browser contacts Google; the phone uses the system font. The **Focus** tab is the home screen: everything open that is overdue, due today (or marked Stop everything) or due within 2 business days, sorted by QUIT code. QUIT codes show as colored badges (red overdue, gold urgency 1, light gold 2, blue outline 3, tan 4) with the number always visible. Gold is never used as text on ivory because it fails contrast (2:1). Add forms open from **+ New project / + New task**, and the **?** button explains the codes.

**Backups.** The free Supabase plan has no automatic backups, so follow `docs/BACKUP.md` weekly. The **?** button has a **Download a backup copy of my data** link.

**Edit and delete.** Every project and task has an Edit button (web) or Edit link (phone) that opens all of its fields, including notes, the project a task belongs to, and Urgency for items with no due date. Delete asks for confirmation and warns when a project's tasks will go with it.

**Sharing.** The owner can assign any project or task to another PMS user (found by their exact sign-in email).
- **One shared QUIT code.** The owner sets the code, due date and title; the assignee sees the same code.
- **Assignee limits.** An assignee can change only the status, notes and (for tasks) the estimated completion date. They cannot rename, re-prioritise, reassign, move or delete. They can **decline**, which returns the item to its owner.
- **What an assignee sees.** Assigned a project: that project and the tasks its owner created. Assigned a single task: that task and its project's name only.
- **An assignee's own tasks.** Someone assigned a project can add tasks of their own to it. They have full control of those tasks, and the owner never sees them (an assignee may give one to the project owner, never to a third person). Tasks the owner created stay limited to status, notes and estimated completion. If the owner takes the project back or reassigns it, the assignee keeps their own tasks (only they can see them) and a new assignee never sees them.
- **Deleting a shared project.** The owner has complete control and can delete the project, including tasks the assignee added. The delete confirmation says how many such tasks exist, and the assignee gets a notice naming who deleted it and how many of their own tasks went with it.
- **Live updates.** Both apps listen through Supabase Realtime. When the other person changes something, your lists refresh and a notice appears (website: bottom right; phone: bottom of the screen). The **Activity** tab keeps the history of who changed what.
- Both people must have accounts. Supabase invites: Authentication, Users, Invite user.

**Status drives completion.** Setting a project to `CMP`/`CNC`, or a task to `5CP`/`5CL`, closes it.

## Roles: executive, admin, user

Everyone starts as **user**. A person's role decides which records they can **see**:

| Role | Sees | Can change | Can delete |
|---|---|---|---|
| user | records they own and records assigned to them | what they own (and, as an assignee, what the sharing rules allow) | what they own |
| admin | the same, plus every record owned by an **executive** | everything they can see, except who owns a record | only what they own |
| executive | every project and task | only what they own (and what the sharing rules allow as an assignee) | only what they own |

* **Who owns a new record:** executives and users own everything they create. An **admin** may create a project or task for **themselves or for an executive**, never for anyone else (a task for an executive is possible only inside an executive's project). An existing record's owner never changes.
* **Deleting a project always deletes its tasks**, whoever owns them; an assignee is told how many of their own tasks went.
* A record you can see but may not change opens in a "View" screen with no Save, and the database refuses any change. A task an admin adds to an executive's project belongs to the admin unless the admin picks the executive as owner. Records that other people keep to themselves (an assignee's own tasks) are visible to an executive but not to an admin. The Activity feed shows items you own or are assigned, plus (for an admin) the executive-owned records they manage.
* **Role changes are logged** in the Activity feed: the person concerned and every executive can see who changed whose role, from what to what.
* **Roles screen (executives only):** the **Roles** tab on the website, and **Manage roles** on the phone's Account tab, change anyone's role. There must always be one executive. The first executive is set in the Supabase SQL Editor:

```sql
update profiles set role = 'executive' where lower(email) = lower('someone@example.org');
```


## The QUIT Priority system
Every project and task has a four-character code, e.g. `B312`. Sorting codes ascending gives the order to work.
**Q**uadrant · **U**rgency · **I**mportance · **T**ime (effort).

| Char | Plane | Values |
|---|---|---|
| 1 | Quadrant (letter) | **A** Scheduled · **B** To Do List · **C** Futuristic · **D** Pending |
| 2 | Urgency | **0** Overdue (computed) · **1** Preeminent · **2** Very Urgent · **3** Standard · **4** Not Urgent |
| 3 | Importance | **1** Superior/Money Maker · **2** Goal Related · **3** Customer Related · **4** Work Enhancement |
| 4 | Time (effort) | **1** Quick Task · **2** Standard Effort · **3** Lengthy Task · **4** Labor Intensive |

- **Urgency is automatic**, computed from business days (Mon–Fri, minus holidays you list) between today (Dallas time) and the due date:
  past due = 0; due today or "Stop everything" = 1; 1–2 days = 2; 3–7 days = 3; more than 7 = 4. Overdue beats "Stop everything".
- The other three characters change only when you change them. Quadrant A and B items need a due date unless "Stop everything" is on.
- Closed items (Completed or Cancelled) keep their code, sort to the bottom, and are removed 7 business days after closing.
  A closed project stays while it still has tasks, so open work is never deleted with it.
- Full rules: `docs/priority-management-coding/SKILL.md`; `scripts/pmc.py` there is the reference implementation.

### Status codes
**Project Status:** `CMP` Completed · `CNC` Cancelled · `FTR` Future · `INP` In Progress · `ONG` Ongoing · `PND` Pending

**Task Status:** `1IP` In Progress · `1VR` Verifying · `2FU` Follow-Up · `2IQ` In Queue · `2RD` Redirect · `3ON` Ongoing ·
`3OS` Staff Ongoing · `4AR` Awaiting Response · `4DG` Delegated · `4HD` Pending · `4RV` Awaiting Review ·
`4UR` Update Requested · `5CL` Cancelled · `5CP` Completed · `6RN` Renegotiate Deadline

**Task filters** (which statuses each list shows; stored in `task_filter_statuses`, edit the rows to change them):
All = every status · Closed = `5CL`,`5CP` · Incomplete = all but those · Pending = `4AR`,`4DG`,`4HD`,`4RV`,`4UR` ·
Followup = `2FU` · Queued = `2IQ`.

All code captions live in the `codes` table (CodeType / Code / Caption); the apps read them from there.

## Setup
1. Create a Supabase project (supabase.com).
2. Run the files in `supabase/migrations/` **in order** (`0001_init.sql`, `0002_grants.sql`, `0003_sharing.sql`, then `0004_assignee_tasks.sql`, then `0005_caption_changes.sql`, then `0006_roles.sql`) in the Supabase SQL editor (or `supabase db push` with the CLI). 0002 gives signed-in users permission to use the tables; without it the apps show "permission denied".
3. Copy the project URL and the **anon** key into `web/.env` and `mobile/.env` (see each `.env.example`).
   Never commit the `service_role` key.
4. Web: `cd web && npm install && npm run dev`
5. Mobile: `cd mobile && npm install && npx expo start -c`, then scan the QR code with the **Expo Go** app (phone and computer on the same Wi-Fi). If that fails, use `npx expo start --tunnel`. The app targets Expo SDK 58, the version Expo Go supports; when a newer SDK ships, upgrade with `npx expo install expo@latest` then `npx expo install --fix`.

## Tests
On an empty PostgreSQL database: `supabase/tests/run.sh "-h HOST -U USER -d DB"`. It stubs Supabase's `auth` schema,
applies the migrations, then runs `view_test.sql` (codes, ranked lists, closing/reopening, purge), `grants_test.sql` (works as a signed-in user, blocked for anon) and
`compare_urgency.py` (SQL urgency vs `pmc.py`).

See `docs/ROADMAP.md` for planned work.
