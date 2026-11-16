# Mini audit findings: a19acba..a33f0c6

Codex gpt-6.1-terra, effort medium, thread 01a1e3e4-0e07-71c2-b296-1c489ced46fb, job audit-mwj4b1n6-g7mwfk.

| # | File:Line | Dim | Severity | Issue | Status |
|---|---|---|---|---|---|
| 1 | src/ui/App.tsx:192 | Logic | Medium | "Your saved answer" note could appear for a save that failed | fixed |
| 2 | src/ui/App.tsx:261 | Learner UX | Medium | AI feedback stays after the answer is edited, looks current | fixed |
| 3 | src/ui/App.tsx:182 | Logic | Low | A failed save that later succeeds via pending retry still says "Not saved" | open (accepted) |
| 4 | src/progress/model.ts:184 | Logic | Low | Newest record chosen by string time compare | open (accepted: app writes ISO only; same as latestCurrent) |
| 5 | src/ui/App.tsx:176 | Logic | Low | Another tab's newer answer is not loaded live | open (accepted limit) |
| 6 | src/ui/App.tsx:174 | Refactor | Low | Writing component does many things | open (revisit in step 4) |
