# Content format

Status: revision 2, 2026-11-14, after the Codex plan review (thread
`01a1d8db-94d8-7fd0-b982-3d35c73ea08e`). Not final until the validator and the
first sample lesson (step 1b) prove it works in both apps.

All teaching content lives in `content/` as plain-text files, separate from
app code. A build script checks the files and turns them into **one JSON file**
(the *content bundle*). Both apps read only that bundle.

## Folders

```
content/
  units.yaml                    unit list: id, title, order
  lessons/u1-01-truth.md        lesson text, small header
  exercises/u1-01.yaml          quiz + writing tasks for lesson u1-01
  flaws/u1.yaml                 spot-the-flaw items for unit 1
  worksheets/strategy.yaml      case worksheet steps
```

**Why exercises sit in their own file:** lesson text is long prose, and
exercises are exact data. Keeping them apart makes each easy to review and
each change easy to see. They are linked by ID, and the validator checks the
links. There is still one source for each thing.

## IDs and versions

Every item that progress can point at has a **permanent ID**: lessons,
questions, options, flaw items, writing tasks, and worksheet steps.

| Item | Example ID |
|---|---|
| Lesson | `u1-01` |
| Question | `u1-01-q1` |
| Option | `u1-01-q1-a` |
| Flaw item | `f-u1-001` |
| Writing task | `u1-01-w1` |

Rules:
- **IDs freeze at the first public release.** Until then they may change.
  After the last content fix, and before the final check and the commit, run
  `npm run content -- --register`. It records in
  `content/id-registry.json` every ID, the highest version of each lesson,
  question, writing task, and flaw item, and which ones are retired. From then
  on, the validator refuses to build if a recorded ID is missing, a version
  goes down, or a retired item comes back.
- **An ID never changes and is never reused.** Removing an item marks it
  `retired: true`. It is not deleted, so old progress still makes sense. A
  retired item stays retired: to bring it back, write a new item with a new ID.
- **What can be retired:** lessons, questions, writing tasks, and flaw items.
  Retiring a lesson also retires its questions, writing tasks, and flaw items,
  and a retired lesson must be removed from its unit's list. **Options can't be
  retired or removed on their own**: to change a question's options, retire the
  question and write a new one. New options may be added (raise the version).
- **The display order is separate from identity.** Options are shuffled or
  reordered freely, because answers are saved by option ID, never by position.
- **Every question and flaw item has its own `version`.**
  - Raise it for a change in meaning (a new correct answer, a changed
    prompt). Saved answers to older versions are not counted as current
    mastery. (Both apps show a note, "You answered an earlier version",
    and ask the question again.)
  - Typo and wording fixes that keep the meaning don't raise it.
  - If the question asks something different now, retire it and add a new ID
    instead.
- The bundle carries a `format_version` (shape of the files) and a
  `content_release` (a short hash of the content: same content, same value),
  so an app can tell which content it has.

## Lesson file

```markdown
---
id: u1-01
version: 1
unit: u1
title: What makes something true
minutes: 8
skill: Tell a checkable fact from a preference   # what the learner can do after
based_on:                    # private-to-reviewers source map, ideas only
  - book: beyond-feelings
    edition: 9
    chapter: 3
    pages: "32–46"
read_in_book:                # optional: where to read in your own copy
  - book: beyond-feelings
    edition: 9
    chapter: 3
    pages: "32–46"
    note: Look for how the author tells a fact from an opinion.
key_terms:
  - term: fact
    meaning: Something that can be checked and is the case whether we like it or not.
---

## The idea
…short paragraphs, invented examples…

## Worked example
…one example solved step by step…
```

**`read_in_book` (optional)** lists places in the learner's own copy of a book.
The apps show it as a "Read in the book" box at the end of the lesson. Each
entry needs all five fields:

- `book`, `edition`, `chapter`: the same checks as `based_on`.
- `pages`: text, such as `"4–14"`. For The Craft of Research, write the
  chapter and section numbers instead of pages, for example
  `"Ch. 3, sections 3.1–3.2"`.
- `note`: plain English, 30 words or fewer. It says what to look for on those
  pages, in the course's own words. It never quotes or closely paraphrases the
  book, and it has no quotation marks. Single quotes count too: a note is
  rejected when an opening single quote (at the start or after a space, bracket,
  or dash, and directly before a letter) is followed later by a closing one
  (after a non-space character, and before a space, punctuation, or the end).
  Apostrophes (don't, author's, '90s) are fine.

  Accepted limits. An apostrophe and a single quote look the same, so a
  pattern cannot tell them apart every time. The owner chose to keep this
  check as it is and document what it misses. These can pass the check:
  - a quote glued to a letter, such as ‘idea’s meaning;
  - a quote right after a colon, such as Compare:‘idea’;
  - quoted text that starts with a digit, such as '123 reasons';
  - quoted text with a space just inside the quote, such as ‘ idea ’.

  One false alarm: a leading elision (a word with its first letters dropped),
  such as ’tis, can pair with a later apostrophe and be rejected. Example:
  Study ’tis and the dogs' habits. The author should reword it.

  Human review checks the quotes in every lesson (see "Human review" below,
  step 2 on originality and step 4 on clarity).

The repo is public, so this field points to pages and never holds book text.

**`kind` (optional).** Left out, the lesson is an ordinary lesson. `kind: review`
marks the final review (`u6-01`). It is an optional field, so the format version
stays 1. Any other value is an error. A review lesson:

- has no quiz;
- has at least one live (not retired) flaw item that names it in `lesson`, called
  its mixed arguments;
- has at least one live writing task.

Its sections read in this order: the lesson text, then "Mixed arguments" (its flaw
items), then "Writing tasks". When it has more than one live task, each task has
a heading such as "Writing task 1 of 2". When every mixed argument has a current
answer, the page says, for example, "First try: 9 of 12 right." It counts the
oldest current answer to each item, so "Try again" never changes it. Answers to
an earlier version, and to retired items, are not counted. The line gives a count
in plain words, with no grade. An ordinary lesson keeps its order (text, Quiz,
Writing task, Spot the flaw) and its labels. A review normally has no `read_in_book` and no
key terms, because it teaches nothing new.

## Exercise file

```yaml
lesson: u1-01
quiz:
  - id: u1-01-q1
    version: 1
    difficulty: 1            # 1 easy, 2 medium, 3 hard
    prompt: …
    options:
      - id: u1-01-q1-a
        text: …
        correct: true
        why: …
      - id: u1-01-q1-b
        text: …
        why: …
writing:
  - id: u1-01-w1
    version: 1
    task: …                  # e.g. "Rewrite this claim so it can be checked."
    model_answer: …
    checklist:               # shown before writing, then ticked after
      - Does it name something that could be observed or measured?
    hints:                   # optional; shown one at a time, the most help last
      - Ask yourself: what could be measured here?
      - 'Try this start: "Since …, ___ has gone from ___ to ___."'
    own_problem:             # optional; private page only (see below)
      context_label: …       # optional; name of the first box (default: "Your reader, their question, and your facts")
      checklist:
        - Does it answer your reader's question with a clear recommendation?
      hints:                 # optional
        - Write your reader, their question, and your facts first.
```

**`own_problem` (optional).** It lets the learner use her own problem instead
of the given case, on the private page only. It holds a general `checklist`
(non-empty, plain text), optional `hints`, and an optional `context_label`. Rules: no names, numbers, or
facts from the given case, because the AI checks her own case against it. The
text she writes is never saved, never put in progress, and never exported.
The block does not change the task's `version`. The public site shows no
control for it.

## Spot-the-flaw file

Each item belongs to one lesson (its `lesson` field) and appears at the end of
that lesson, after the writing task. There is no separate screen. In a lesson
with `kind: review`, the items are the lesson's "Mixed arguments" and appear
before its writing tasks.

```yaml
- id: f-u1-001
  version: 1
  lesson: u1-03
  setting: work              # work | interview | daily | news
  difficulty: 2
  argument: …
  options:
    - id: f-u1-001-a
      text: Hasty conclusion
      correct: true
      why: …
    - id: f-u1-001-b
      text: No flaw: this reasoning is sound
      why: …
```

Some items are **sound arguments** whose correct option is "No flaw", so the
learner learns to judge, not to hunt for a flaw every time.

## Saved progress (both apps)

```json
{ "progress_format": 1,
  "answers": [
    { "item": "u1-01-q1", "item_version": 1, "chose": "u1-01-q1-a",
      "correct": true, "at": "2026-11-20T09:12:00Z", "release": "ab12cd34" } ] }
```

- Saved records are **only ever added**, never rewritten or removed, so two
  open tabs can't erase each other's answers.
- The public site keeps this in the browser, read again just before each save.
  Anything it can't fully read is first copied to
  `reason-room:progress:damaged`.
- The private page keeps it in its private storage under `data/users/<id>/`,
  which only the owner's own account can read. claude.ai storage has no
  transactions, so **each visit writes only its own document** (`visit-…`), and
  loading merges all of them. A visit starts a new document before ~200 KB (the
  limit is 256 KB). The first test version's single `progress` document is
  still read, never written. Documents with unreadable records are reported on
  screen and left untouched.
- A writing answer is at most 4,000 characters.
- Known limit: about one document per visit. claude.ai allows 25,000
  documents per page, so merging old visits together can wait (step 5).
- An app never deletes saved answers when content changes. It interprets them
  with the rules above.

## Automatic checks (validator)

- IDs are unique, match their pattern, and are never reused, including retired
  ones. The validator compares against the registry: no released ID missing,
  no version going down, no retired item coming back.
- Fields have the right type: lists are lists, and `correct` and `retired` are
  true/false values, not text.
- Options are never retired, and retired lessons are not listed in a unit.
- Each quiz and flaw item has exactly one correct option, and every option has
  a `why`.
- `kind`, if present, is `review`. A review lesson has no quiz, at least one live
  flaw item and at least one live writing task (a retired review is not asked for
  these).
- Every link (`lesson`, `unit`) points to a real item.
- `based_on` names a known book, edition, and chapter.
- Each `read_in_book` entry has a known book, its edition, a real chapter,
  `pages`, and a `note` of 30 words or fewer with no quotation marks.
- Text is rendered as plain Markdown. No HTML or scripts are allowed in content.

## Human review (per lesson, recorded in `docs/reviews/`)

Automatic checks can't judge truth or teaching quality. Each lesson gets:

1. **Accuracy**: Claude or Codex checks the ideas against the cited pages (or
   chapter and section numbers) in the right edition.
2. **Originality**: no close paraphrase of the books, and examples are
   invented (see "Copyright" in `DECISIONS.md`).
3. **Defensible answers**: each correct answer is clearly right, and each
   wrong one is clearly wrong for the stated reason.
4. **Clarity**: the owner reads it as a non-native reader.
5. **Privacy**: no work messages or real cases.
