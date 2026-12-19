# Reason Room

A free course in clear thinking, careful arguing, and honest persuasion. It is
written in short sentences and common words, so it is easy to read if English
is not your first language.

The course has five units, then a final review:

1. Foundations: truth, opinions, evidence, and what an argument is.
2. Spotting thinking errors.
3. Thinking an issue through.
4. From a topic to a question, and building an argument.
5. Persuading honestly.

The final review mixes everything, with arguments and writing tasks you have not seen.

Every lesson has a short quiz, "spot the flaw" items (some arguments are
sound), and a writing task with a model answer and a checklist. A daily review
brings earlier questions back after 1, 3, 7, and 21 days.

The course is based on the ideas in two books, written again in original
words with invented examples: *Beyond Feelings* by Vincent Ryan Ruggiero (9th
edition) and *The Craft of Research* by Booth, Colomb, Williams, Bizup, and
FitzGerald (4th edition). The books themselves, and any extract of them, are
not in this repository.

## Two apps, one set of lessons

- **The public site** runs in any browser. No account, no server, no AI. It
  saves your progress only in your own browser.
- **A private page** for claude.ai. It uses the same lessons and adds an AI
  practice partner and feedback on writing. It is built as one HTML file and
  published on claude.ai by its owner. It is not a public service, and you do
  not need it to use the course.

## Run it yourself

You need Node.js 24 (see `.nvmrc`).

```
npm install
npm run dev       # starts the public site on your computer
npm test          # runs all the tests
npm run lint      # checks the code style
npm run build     # builds both apps, and checks that the public site
                  # holds nothing from the private page
```

The public site is built into `dist/`, and the private page into
`dist-private/`. The lessons are in `content/`. How lesson files are written
is in `docs/content-format.md`. The roadmap is in `PLAN.md`, and the reasons
behind each choice are in `DECISIONS.md`.

## Licenses

- The code is under the **MIT license**: see `LICENSE`.
- The lessons and exercises (`content/`) are under **Creative Commons
  Attribution 4.0 (CC BY 4.0)**: see `content/LICENSE`. You may reuse them if
  you give credit.
