# Plan: Reason Room

Status: revision 2, 2026-11-14, after the Codex plan review (thread
`01a1d8db-94d8-7fd0-b982-3d35c73ea08e`, verdict "needs revision"; changes
listed in `DECISIONS.md`).

## Who and why

The owner is a frontend engineer and a non-native English speaker. She doesn't
code: she directs Claude and reviews behavior. She wants to get better at
**logic, communication, and honest persuasion** for work with her team, job
interviews in Japan, everyday decisions, and writing arguments.

The course is based on the ideas in two books:

- Vincent Ryan Ruggiero, *Beyond Feelings: A Guide to Critical Thinking*,
  9th edition.
- Wayne C. Booth, Gregory G. Colomb, Joseph M. Williams, Joseph Bizup, and
  William T. FitzGerald, *The Craft of Research*, 4th edition.

## Owner's decisions (fixed)

- **Two apps, one set of lessons.** A **public site** that anyone can visit
  (no AI, no server for now) and a **private claude.ai page** for the owner's
  own practice (with an AI practice partner and real cases).
- **Public site first.**
- **Course order:** thinking, then arguing, then persuading.
- **English only.** **Time:** 30+ minutes a day on the private page.

## What the learner can do at the end

| Goal | Practiced by | Checked by |
|---|---|---|
| Tell facts, opinions, and judgments apart; weigh evidence | Units 1, 3 | Quizzes, flaw items |
| Notice errors in her own and others' reasoning | Unit 2 | Flaw items incl. sound arguments |
| Work a real issue through to a careful judgment | Unit 3 | Case worksheet |
| Turn a vague topic into a clear question | Unit 4 | Writing tasks |
| Build an argument and answer objections | Unit 4 | Writing tasks with checklists |
| Persuade honestly at work and in interviews | Unit 5 | Writing tasks; AI partner (private) |
| Use all of it on something new | Final review | Unseen mixed task |

## Course outline

Lessons are organized around **skills the learner practices**, not as a
chapter-by-chapter retelling of the books. `based_on` in each lesson records
which chapters the ideas come from.

| Unit | Skills | Ideas from |
|---|---|---|
| 1 | Foundations: truth, knowing, opinions, evidence, what an argument is, changing your mind when evidence changes | BF Ch. 1–7 |
| 2 | Spotting thinking errors (taught under the common names used in logic) | BF Ch. 8–13 |
| 3 | Thinking an issue through: observe, pick the real issue, inquire, judge | BF Ch. 14–18 |
| 4 | From topic to question; building arguments: readers, claims, reasons, evidence, objections, warrants | CoR Ch. 2–4, 7–11 |
| 5 | Persuading honestly | BF Ch. 19; CoR on credibility |
| — | Final review: mixed, unseen tasks (mixed Spot the flaw items come back here) | all |

## Exercise types

- **Worked example** in every lesson: one problem solved step by step.
- **Quiz**: multiple choice with an explanation for every option, with
  difficulty 1–3.
- **Spot the flaw**: short arguments from work, interviews, daily life, and
  news. Some are sound ("No flaw" is the right answer). Each lesson shows its
  own items at its end. Mixed items from many lessons come back in the final
  review.
- **Writing task**: write or rewrite something (a checkable claim, a reason
  with evidence, an answer to an objection). Then compare with a model answer
  and a self-check list. On the public site, the learner judges her own
  answer; on the private page, the AI also gives feedback.
- **Review**: earlier questions come back after 1, 3, 7, and 21 days
  (*spaced review*, which helps memory), mixed across lessons.
- **Case worksheet**: walks a real issue through the Unit 3 steps. On the
  public site it is saved only in the browser.
- **AI partner** (private page only): argues back like a skeptical manager or
  interviewer. Feedback on **logic** and **English wording** is kept separate,
  and judged against a written rubric.

## Build steps

1. ✅ **1a. Plan**: `PLAN.md`, `DECISIONS.md`, `CLAUDE.md`,
   `docs/content-format.md`.
2. ✅ **1b. Content contract** (done 2026-11-14; Codex verdict "ready" after
   three rounds, thread `01a1d98d-954b-73b0-b1b2-63d81bbd7466`): project setup
   (React + TS + Vite + Vitest), the validator, the converter that makes the
   content bundle, and **one sample lesson** with a quiz, a writing task, and
   two flaw items. Proven in a bare-bones public page **and** a tiny private
   claude.ai page, tested by the owner: shows the lesson, makes one AI call,
   saves answers, survives a reload, exports a readable report, keeps saved
   data after a content update. The owner signed off on clarity on
   2026-11-16.
3. **Unit 1 content**: lessons and exercises, each through the human review in
   `docs/content-format.md`.
4. **Public site, Unit 1**: design preview first, then lessons, quizzes, flaw
   items, writing tasks, spaced review, the case worksheet, and progress saved
   in the browser. Deployed to GitHub Pages.
5. **Private page, Unit 1**: built from the same bundle. The build makes a
   self-contained page with the lessons inside it. Adds the AI partner, real
   cases, Import (reads an exported report back), and "answered an earlier
   version" labels. (Saved writing answers shown again after a reload was
   moved forward; done 2026-11-16.) Updating lessons republishes the page; saved practice
   stays in its private storage.
6. **Units 2–5 and the final review**, one unit at a time, in both apps.

A Codex review comes after each step.

## Done means

- Every lesson passed the five human review checks and the validator.
- The public site works on a phone and a laptop, with keyboard only, and with
  deep links on GitHub Pages. Nothing breaks if browser storage is blocked or
  full.
- Saved progress survives content updates in both apps.
- No private data (real cases, practice answers) ever enters the repo.

## Open questions

- **License** for code and lesson text. Poker Tutor uses MIT + CC BY 4.0.
  Decide before the first public release.
- **Look and feel**: decided with a design preview in step 4.
