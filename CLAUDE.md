# Reason Room

A course in logic, communication, and honest persuasion, based on the ideas in
*Beyond Feelings* (Ruggiero, 9th ed.) and *The Craft of Research* (Booth et al.,
4th ed.). Two apps share one set of lessons in `content/`: a public static site
and a private claude.ai page. See `PLAN.md` for the roadmap and
`DECISIONS.md` for the reasons behind each choice.

## Working with the owner

- The owner does not write code. Claude writes the code; the owner makes
  decisions and reviews behavior and lesson clarity.
- Explain choices in plain English. Define logic and engineering terms the
  first time they come up.
- Plan each step, or each unit, and get the owner's approval before building.
  The owner decides which of the two applies. Commit after
  each step once the tests pass. Log each decision in `DECISIONS.md`.
- Workflow steps and the Codex audit rule are in docs/workflow.md.
- Get an independent Codex review after each step.

## Content rules

- Teach the books' ideas in original words with invented examples. Never copy
  or closely paraphrase passages, exercises, or diagrams. No quotes. Organize
  lessons around skills, and name thinking errors with common logic terms
  rather than copying the book's own list and grouping.
- Source PDF/EPUB files stay outside the repo (`~/文档/books/`). Never commit
  them or long extracts.
- Never put the owner's real cases, work messages, or practice answers in the
  repo. The repo is public.
- Follow `docs/content-format.md`. IDs never change or get reused.
- Lesson text is for non-native English readers: short sentences, common words,
  one idea per paragraph.
