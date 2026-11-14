# Decision log

What was chosen, what else was considered, and why.

## 2026-11-14: Project start

**Goal.** Learn logic, communication, and honest persuasion, based on the ideas
in *Beyond Feelings* (9th ed.) and *The Craft of Research* (4th ed.).

**Two apps, one set of lessons.**
- A public site for anyone: lessons, quizzes, spot the flaw. It is good for a
  portfolio and costs nothing to host.
- A private claude.ai page for the owner's own practice: the AI partner and
  real cases.
- *Considered:* private page only. Codex recommended this first (thread
  `01a1d8cc-55e0-7a72-83b7-87d15ace772d`), because the private page can call
  an AI with no key or server. The owner also wanted something anyone can
  visit, so both were chosen.
- *Considered:* adding tabs to the English Coach page. Rejected: that page is
  already large, and changes there put the owner's daily drill at risk.
- *Considered:* a public site with an AI partner. Postponed: it needs a paid
  API key and a server, and anyone could run up the bill. Can be added later.

**Public site first.** The lessons are needed by both apps, and the public
site needs no AI, so it is the simpler first build.

**One public repo.** It holds the lessons, the public site, and the private
page's code. Private data (practice answers, real cases) lives only in the
private page's claude.ai storage, never in the repo.

**Same tools as Poker Tutor:** React + TypeScript + Vite, Vitest, GitHub Pages.
The owner already knows how they behave, and the job hunt in Japan asks for
React.

**Lessons are data, not code** (see `docs/content-format.md`). Markdown files
with a YAML header, plus stable IDs and version numbers. *Why:* both apps
share them, the owner can review them on GitHub, and saved progress survives
edits.

**Original wording only.** Owning the books doesn't give the right to copy
them, and the site is public. Lessons teach the books' ideas in new words,
with invented examples, and never copy exercises or diagrams. Codex checks
each unit for wording that is too close to the books.

**Source edition.** *Beyond Feelings* comes from the 9th-edition PDF. The EPUB
copy is an older edition without Chapter 19, "Persuading Others."

**English only.** Also serves as English reading practice.

**"Persuasion" means honest argument.** Reasons, evidence, and answering
objections, plus *Beyond Feelings* Chapter 19. Not influence tricks.

## 2026-11-14: Changes after the Codex plan review

Codex (gpt-6.1-sol, high effort, thread `01a1d8db-94d8-7fd0-b982-3d35c73ea08e`)
gave the verdict "needs revision," with 9 findings. What changed:

**Permanent IDs for options too, plus a version per question.** Answers are
saved by option ID, never by position, so reordering options can't corrupt
progress. Removed items are retired, not deleted.

**Exercises moved out of the lesson header** into their own YAML file per
lesson. Long prose and exact data are easier to review apart.

**A working content contract before writing content.** New step 1b: a
validator, a converter, and one sample lesson, proven in both apps, before
Unit 1 is written. *Why:* finding a format problem after 30 lessons is costly.

**How lessons reach the private page:** the build makes a self-contained page
with the lessons inside it. Practice data stays in the page's private storage,
which survives republishing (step 1b checks this).

**More practice that transfers to real life.** Every lesson gets a worked
example. Added writing tasks with model answers and self-check lists, sound
arguments in spot-the-flaw ("No flaw" can be right), difficulty levels, and
spaced review. A final review uses unseen, mixed tasks.

**Turning a topic into a question** (*The Craft of Research*, Ch. 3–4) is now
part of Unit 4. It was one of the goals but had no lesson.

**Human review per lesson**, recorded in `docs/reviews/`: accuracy, originality,
defensible answers, clarity, privacy. Automatic tests check structure only.

**Copyright, made stricter.**
- Lessons are organized around skills, not as a chapter-by-chapter retelling.
- Thinking errors use the common names from logic, not a copy of the book's
  own list and grouping.
- No quotes from the books. This replaces "short quotes if needed."
- Each lesson records its edition and pages, so reviewers can check it isn't
  a close paraphrase.

**Not adopted as "high":** Codex worried that new claude.ai pages might not
support AI calls or private storage. Checked 2026-11-14: both are available,
and English Coach already uses them. Step 1b still tests them on the owner's
account, because that check is cheap.

**Not done:** Codex suggested a legal review of copyright for each country.
That is outside what Claude can give. The safeguards above lower the risk, and
the owner decides whether to get advice before the public release.
