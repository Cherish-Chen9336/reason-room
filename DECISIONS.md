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
