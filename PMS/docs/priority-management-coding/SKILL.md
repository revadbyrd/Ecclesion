---
name: priority-management-coding
description: "Use this skill whenever the user asks Claude to rank, code, compare, or decide the order of their own personal to-dos, whether they say so outright or just hand over a list of tasks with deadlines. It applies Bishop's own QUIT Priority system: a four-character code such as B212, where the letter is the quadrant (A scheduled, B to-do, C future, D pending) and the three digits are urgency, importance and effort. Use it when he wants to know \"what do I work on first\", wants a task coded, wants his master list sorted, extended or refreshed from due dates, or asks what a code means or which of two codes comes first. Any string of letter A–D plus three digits, or the words QUIT, PMC or Aria, is a strong signal. Don't use it for general productivity-tool recommendations, explaining the Eisenhower matrix, meal or event planning lists, calendar math, or \"quit\" as in resigning or a UI button."
---

# Priority Management Coding (the QUIT Priority)

Bishop also calls this system the **QUIT Priority**: **Q**uadrant, **U**rgency, **I**mportance, **T**ime. The four letters map to the four characters of the code, in order. "Time" is the fourth plane, the length of time and effort a task takes (the tables below call it Effort). Treat "QUIT code", "QUIT priority", and "priority management code" as the same thing.

Bishop sorts his master to-do list by a four-character code. Sorting codes ascending gives the order he engages tasks each day. Characters, left to right:

| Pos | Plane | Values |
|---|---|---|
| 1 | Quadrant (letter) | **A** Scheduled Work · **B** To-Do-List Item · **C** Futuristic Item · **D** Pending |
| 2 | Urgency (digit) | **0** Overdue · **1** Preeminent · **2** Very Urgent · **3** Urgent · **4** Not Urgent |
| 3 | Importance (digit) | **1** Money Maker/Superior · **2** Goal Related · **3** Relationship Building/Marketing · **4** Work Enhancement |
| 4 | Effort (digit) | **1** Quick Task · **2** Standard Effort · **3** Lengthy Task · **4** Labor Intensive |

Example: `B312` = to-do item, urgent, goal related, standard effort.

## Urgency is the only automatic digit

Urgency depends on the gap between today and the due date, so it changes by itself as days pass. The other three characters change only when Bishop changes them. Counting uses **business days** (Mon–Fri), counting the days after today up to and including the due date.

| Condition | Digit |
|---|---|
| Past its due date and not completed | 0 |
| "Stop everything, do it now", or due today (same day) | 1 |
| Due in 1–2 business days | 2 |
| Due in 3–7 business days | 3 |
| Due in more than 7 business days | 4 |

Urgency 0 means the due date has passed and the task is not done. It never changes the quadrant, so an overdue task stays in its own quadrant and sorts first within it, because 0 comes before 1 (a `B012` sorts above a `B111`, but below any `A` item). That puts a missed deadline ahead of even Preeminent work in the same quadrant. It applies as soon as today is after the due date (due Thursday, still open Friday → 0), and it beats a "stop everything" pin when a due date exists. Completed tasks are not overdue, whatever their due date. Keep each one on the list, at the bottom below all active tasks, with its code unchanged, and remove it 7 business days after its completion date (completed Tue 12/15 → gone on Thu 12/24). The clock needs a completion date, so when Bishop says a task is done, record that date; if he gives none and you cannot tell, ask once. In the CSV, put the completion date (YYYY-MM-DD) in the `done` column; the script ages them out and prints what it removed. A plain "yes" keeps the task on the list indefinitely, so ask for the date.

Check with his example (due 12/24/2026): on 12/18 → `B312`; on 12/22 → `B212`; on 12/24 → `B112`.

Do not compute this by hand. Run the script, because off-by-one errors at the 2/3 and 7/8 boundaries and across weekends are easy to make:

```bash
python scripts/pmc.py urgency --due 2026-12-24 [--today 2026-12-22] [--holidays 2026-12-25,2027-01-01] [--verbose]
python scripts/pmc.py code --quadrant B --due 2026-12-24 --importance 2 --effort 2
python scripts/pmc.py refresh tasks.csv     # recompute urgency for every dated task
python scripts/pmc.py sort tasks.csv        # refresh, then sort ascending
```

Use `--verbose` whenever you tell Bishop how many business days remain, and quote that number as printed; counting the days by hand once produced a wrong figure next to a correct code. `today` defaults to the system date; if the conversation states today's date, pass it with `--today`. Holidays are skipped only when listed, since Bishop has not specified a holiday calendar.

## Assigning the other digits

- **Quadrant, importance, effort:** infer from what Bishop says, using the tables above. If the task text clearly signals one (e.g. "revenue", "invoice client" → importance 1; "quick email" → effort 1), say what you inferred. If a digit is genuinely unclear, ask one short question rather than guessing, because a wrong digit silently misorders his day.
- **"Stop everything" tasks:** urgency 1 regardless of date, unless a due date has already passed (then 0). Keep this pin when refreshing (CSV column `pin` = yes).
- **No due date:** keep urgency as Bishop gave it. If he gave none, default to 4 for quadrants C and D and ask for quadrant A and B, since A items are scheduled and should have a date.

## Output format

Present lists as a table sorted by code ascending: Code, Task, Due, and a one-line note only where a digit was inferred. Sorting is plain text order: A before B before C before D, then urgency, importance, and effort within that. Urgency 0 needs no special handling; it simply comes before 1. Example: `A024, A322, B012, B233, B241, C213, C411, D012`. After a refresh, mention which tasks changed code and from what to what, since that is what Bishop needs to notice each morning.

## Reminders to raise (briefly, when relevant)

- Quadrant is the first character, and overdue never changes it, so every A item sorts above every B item, even an A4 above a B1. If a result looks wrong to Bishop, this is why; offer to sort by urgency first instead.
- D (Pending) items are waiting on someone else; if a due date arrives, they still escalate in urgency, which may be what he wants as a nudge.
