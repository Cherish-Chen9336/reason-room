# Plan: Reason Room

Status: revision 1, 2026-11-14 (draft; not yet reviewed by Codex).

## Who and why

The owner is a frontend engineer and a non-native English speaker. She doesn't
code: she directs Claude and reviews behavior. She wants to get better at
**logic, communication, and honest persuasion** for work with her team, job
interviews in Japan, everyday decisions, and writing arguments.

The course is based on the ideas in two books:

- Vincent Ryan Ruggiero, *Beyond Feelings: A Guide to Critical Thinking*,
  9th edition: clear thinking, common thinking errors, a step-by-step
  strategy, and Chapter 19, "Persuading Others."
- Wayne C. Booth, Gregory G. Colomb, Joseph M. Williams, Joseph Bizup, and
  William T. FitzGerald, *The Craft of Research*, 4th edition: questions and
  problems, and arguments built from a claim, reasons, evidence, responses to
  objections, and warrants.

## Owner's decisions (fixed)

- **Two apps, one set of lessons.**
  1. **Public site**: anyone can visit. Lessons, quizzes, spot-the-flaw
     exercises, and a case worksheet that saves only on the visitor's device.
     No AI and no server for now. The AI can be added later if needed.
  2. **Private claude.ai page**: for the owner's own practice. The same
     lessons, plus an AI practice partner and real cases from her life, saved
     privately.
- **Public site first.**
- **Course order:** thinking (*Beyond Feelings*), then arguing (*The Craft of
  Research*), then persuading.
- **English only.**
- **Time:** 30+ minutes a day on the private page.

## Course outline

| Unit | Topic | Based on |
|---|---|---|
| 1 | Foundations: truth, knowing, opinions, evidence, what an argument is | BF Ch. 1–7 |
| 2 | Thinking errors: "Mine is better" and errors of perspective, procedure, expression, and reaction | BF Ch. 8–13 |
| 3 | Thinking strategy: know yourself, observe, select an issue, inquire, form a judgment | BF Ch. 14–18 |
| 4 | Building arguments: readers, claims, reasons, evidence, responses to objections, warrants | CoR Ch. 2, 7–11 |
| 5 | Persuading honestly | BF Ch. 19, CoR on credibility (ethos) |

The chapter-to-lesson split inside each unit is decided when the unit is
written.

## Exercise types

- **Quiz**: checks one lesson's idea. Multiple choice with an explanation for
  every option.
- **Spot the flaw**: a short argument from work, interviews, ads, or news. The
  learner picks the error and sees why it is one.
- **Case worksheet**: walks a real decision or disagreement through the
  strategy steps. On the public site it is saved only in the browser.
- **AI partner** (private page only): the learner argues a position, and the AI
  pushes back like a skeptical manager or interviewer. Feedback comes in two
  separate parts, logic and English wording.

## Build steps

1. **Setup** (this step): repo, `PLAN.md`, `DECISIONS.md`, `CLAUDE.md`, and
   the lesson format (`docs/content-format.md`).
2. **Unit 1 content**: lessons, quizzes, and spot-the-flaw items in
   `content/`. The owner reviews them for clarity. Codex checks them for
   accuracy against the books and for wording that is too close to the books.
3. **Public site, Unit 1**: React + TypeScript + Vite on GitHub Pages. A
   content build step turns `content/` into JSON and checks it with tests.
   Includes a lessons list, lesson pages, quizzes, spot the flaw, and progress
   saved in the browser.
4. **Private page, Unit 1**: a claude.ai Artifact using the same JSON, plus
   the AI partner, real cases, and data export.
5. **Units 2–5**: one unit at a time, added to both apps.

A Codex review comes after each step.

## Done means

- Every lesson's ideas match the books, and its wording and examples are
  original.
- Every quiz answer and spot-the-flaw answer has a test checking that it
  exists and is explained.
- The public site works on a phone and a laptop.
- No private data (real cases, practice answers) ever enters the repo.

## Open questions

- **License** for code and lesson text. Poker Tutor uses MIT + CC BY 4.0.
  Decide before the first public release.
- **Look and feel**: decided with a clickable preview in step 3.
- **Diagrams**: which lessons need one. Decided per lesson in step 2.
