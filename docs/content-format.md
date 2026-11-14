# Content format

Status: proposal, 2026-11-14. Will be checked by Codex before Unit 1 is written.

All teaching content lives in `content/` as plain-text files, separate from
app code. Both apps (public site and private page) read the same content,
converted to JSON by a build script.

## Why Markdown with a data header

- The owner reviews lessons on GitHub, where Markdown is easy to read.
- Quizzes need exact structure (options, the right answer, an explanation per
  option). That goes in a YAML header at the top of the file, called
  *front matter*.
- There is one source of truth, so lesson text and quiz files can't drift apart.

## Folders

```
content/
  units.yaml                 unit list: id, title, order
  lessons/u1-01-truth.md     one file per lesson
  flaws/u1.yaml              spot-the-flaw items for a unit
```

## IDs

- Lessons: `u1-01`, `u1-02`, … Quiz items: `u1-01-q1`, … Flaw items: `f-u1-001`, …
- **IDs never change and are never reused**, even if a lesson is renamed or
  moved. Saved progress points at IDs.
- Every file has a `version` number. Raise it when the meaning changes.
  The private page can then tell that a saved answer was given to an older
  version.

## Lesson file

```markdown
---
id: u1-01
version: 1
unit: u1
title: What makes something true
minutes: 8
based_on:                     # ideas only, never quotes
  - book: beyond-feelings
    chapter: 3
key_terms:
  - term: fact
    meaning: Something that can be checked and is the case whether we like it or not.
quiz:
  - id: u1-01-q1
    prompt: …
    options:
      - text: …
        correct: true
        why: …
      - text: …
        why: …
---

## The idea

Lesson text in Markdown. Short paragraphs, invented examples, no copied text.

## Try it

…
```

## Spot-the-flaw file

```yaml
- id: f-u1-001
  version: 1
  lesson: u1-03              # where the idea is taught
  setting: work              # work | interview | daily | news
  argument: …                # the short argument to examine
  options:
    - text: Hasty conclusion
      correct: true
      why: …
    - text: …
      why: …
```

## Rules checked by tests

- Every ID is unique and matches the pattern.
- Every quiz and flaw item has exactly one correct option, and every option
  has a `why`.
- Every `lesson` reference points to a real lesson.
- `based_on` names only known books and real chapter numbers.
- No private data: content files never quote work messages or the owner's
  real cases.
