# Workflow

These steps apply to every task in this project.

1. **Plan.** The project lead (Octavian) plans the work. Caesar approves the plan. Approval can
   be once per unit or once per step, as Caesar decides. A unit approval
   covers only the steps the plan names. Any other step needs its own approval.
2. **Build.** Pullo builds only in the scope given. Pullo runs these checks
   and reports the results (use Node 24):
   - `npm run content`
   - `npx vitest run`
   - `npm run lint`
   - `npx tsc -b`

   When a task adds or changes anything in `content/`, run
   `npm run content -- --register` after the last content fix and before the
   final check. Commit `content/id-registry.json` with the change. If an item
   that was never published has to be removed after registering, restore the
   registry file from the last pushed commit, put back any "retired" entry
   added by hand since that commit, and register again. Never remove an ID
   that has been published.
3. **Codex review.** Use Node 20. Run:

   ```
   codex exec --sandbox read-only -C <project path> \
     -o .cc-suite/audits/review-<task>.md "<review prompt>" </dev/null
   ```

   Stdin must come from `/dev/null`. Fix real findings, then recheck. After the
   last fix, repeat the four step-2 checks, Vorenus (step 4), and this Codex
   recheck. A review of an earlier version does not count.

   Book check rule: check the book only against the private copy, which
   is the book file we own, unpacked in `/home/web-ella/.claude/scratch-rr/`
   (`cor/` for The Craft of Research, `bf.txt` for Beyond Feelings). Never use
   web copies, search results, or any other copy of the book. Say so in the
   review prompt.
4. **Verify.** Vorenus runs the "done when" checks himself and reads the diff.
   Vorenus is read-only.
5. **Records.** Posca records the result and checks the ledger rules.
6. **Commit.** Commit only after the plan is approved (step 1), the Codex
   review is done (step 3), and Vorenus has verified (step 4). The trailer
   names the model that made the change, in the form
   `Co-Authored-By: Claude <model name and version> <noreply@anthropic.com>`.
   Never commit `.cc-suite/audits/`, `.team/`, `.claude/agents/`, or
   `.claude/settings.local.json`.
7. **Push.** Push once steps 2 to 6 have passed, with the final check after the
   last fix: the four step-2 checks, Vorenus, and the Codex recheck, all run
   again (Caesar's standing rule, 2026-12-15). First scan the unpushed commits
   for secrets, team files, and audit files.
8. **Ledger.** Posca keeps `.team/ledger.md` and `.team/waiting.md`; the lead
   reports each state change to Posca.

## Audit files

Codex audit files live in `.cc-suite/audits/`. The folder is listed in
`.gitignore`, so new audit files cannot be committed by accident. Files already tracked
before this rule (`audit-20261116-*.md`) are not covered by `.gitignore`. The
repo is public, so keep audits local.

## Lesson content

Lesson checks are in `docs/content-format.md`. It has a human review
checklist. The owner's clarity read is check 4. An agent never marks check 4
as passed.
