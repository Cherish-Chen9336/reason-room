# Workflow

These steps apply to every task in this project.

1. **Plan.** The planner writes the plan. The owner approves it. Approval can
   be once per unit or once per step, as the owner decides. A unit approval
   covers only the steps the plan names. Any other step needs its own approval.
2. **Build.** The builder works only in the scope given. The builder runs these
   checks and reports the results (use Node 24):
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
3. **Independent review.** Use Node 20. Run:

   ```
   codex exec --sandbox read-only -C <project path> \
     -o <local audit folder>/review-<task>.md "<review prompt>" </dev/null
   ```

   Stdin must come from `/dev/null`. Fix real findings, then recheck. After the
   last fix, repeat the four step-2 checks, the verification (step 4), and this
   review. A review of an earlier version does not count.

   Book check rule: check the book only against the private copy, which
   is the book file the owner owns, unpacked outside the repo. Never use
   web copies, search results, or any other copy of the book. Say so in the
   review prompt.
4. **Verify.** A separate read-only verifier runs the "done when" checks and
   reads the diff.
5. **Records.** The record keeper records the result and checks the ledger
   rules.
6. **Commit.** Commit only after the plan is approved (step 1), the review is
   done (step 3), and the verification has passed (step 4). The trailer
   names the model that made the change, in the form
   `Co-Authored-By: Claude <model name and version> <noreply@anthropic.com>`.
   Never commit local audit files, local team files, or local agent settings.
7. **Push.** Push once steps 2 to 6 have passed, with the final check after the
   last fix: the four step-2 checks, the verification, and the review recheck,
   all run again (the owner's standing rule, 2026-12-15). First scan the
   unpushed commits for secrets, local team files, and audit files.
8. **Ledger.** The record keeper keeps the local ledger and waiting list; the
   lead reports each state change to the record keeper.

## Audit files

Review audit files stay in a local folder that is listed in `.gitignore`, so
new audit files cannot be committed by accident. The repo is public, so keep
audits local.

## Lesson content

Lesson checks are in `docs/content-format.md`. It has a human review
checklist. The owner's clarity read is check 4. An agent never marks check 4
as passed.
