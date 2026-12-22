<!--
Title: a Conventional Commit (feat:, fix:, perf:, docs:, chore:) that says what changes for the user.
Write the title and the body in English. Keep the five headings. Remove an item that does not apply, except
"Regression and performance", "Cost and time", "Not checked" and "Model".
-->

## Request

<!-- The issue this PR answers. Without one, replace the line with where the need came from. -->
Closes #

## Problem

<!-- What breaks or is missing, for whom, with a number when there is one. One or two sentences. -->

## Change

<!--
What changed and the reason for each decision, without a list of files. If a user or a self-hoster has to
reconfigure something, say so.
If the PR changes the manifest, a route or the curation schema (`Structure` in the Delivery section of
AGENTS.md), add these three lines, written before the code:
Today: what exists now.
Used by: the files that use what changes.
Changes: the files that change. Every such file in the diff is on this list.
If you tried something and dropped it:
- Tried: what you tried and why you dropped it.
-->

## Scope

<!--
What is in and what stays out.
When they apply:
- Risk: what can break, for whom, and how to undo it.
- After the merge: what is left to do after the merge.
-->

## Proof

<!--
The command and its result with a number, run on the real program.
When they apply, before the items below:
- Test that fails before: for a new or fixed test, the command on the code before the fix and the line that failed.
- Before and after: for a screen change, screenshots at 1280 and 390 px; a short video for animation.
-->
- Regression and performance: <result of `pnpm --filter backend test` on main and on this PR, or Not applicable: <reason> when nothing runs differently>
- Cost and time: <hours and tokens when an AI agent did the work, or Not applicable: <reason>>
- Not checked: <what you could not check, or nothing>

Model: <AI model and tool used, or none>
