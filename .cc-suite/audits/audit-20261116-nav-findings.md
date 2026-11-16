# Mini audit: one-lesson-per-screen navigation (7727154..0e65fac)

Thread 01a1e48d-7041-7783-bee8-a3b69bb77fdd, gpt-6.1-terra / medium. Verdict: NEEDS ATTENTION.

| # | File | Sev | Issue | Status |
|---|---|---|---|---|
| 1 | App.tsx | Medium | Navigation didn't move focus; Prev/Next button vanishing at the ends lost keyboard focus | fixed: focus moves to the lesson/section |
| 2 | App.tsx | Medium | Screen change scrolled to page top; on phones the contents list hid the lesson | fixed: scrolls to the lesson itself |
| 3 | toc.ts | Medium | "## " inside fenced code blocks split a lesson | fixed + test |
| 4 | toc.ts | Medium | Repeated headings, or a heading named Quiz/Writing, could share ids | fixed: unique suffixes + test |
| 5 | App.tsx | Low | No lessons showed "1 / 0" | fixed: "No lessons yet." |
| 6 | toc.ts | Low | Unused lessonId fields | removed |
| 7 | App.tsx | Low | Sections re-parsed on every render | fixed: computed once (useMemo) |

Verify round 1: 2 new findings, both fixed. A code block now closes only on a
matching fence at least as long as the opening one, with nothing after it
(new test). Jump targets show a focus outline when reached by keyboard.

Verify round 2: 1 Low finding (backtick in a fence info string), fixed with a test. Stopped here.
