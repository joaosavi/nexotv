<!--
Title: a Conventional Commit (feat:, fix:, perf:, docs:, chore:) that says what changes for the user.
Write the body in English. The five headings and the item labels stay in Portuguese because a script
checks them by name. Remove an item that does not apply. The five headings, "Regressão e performance",
"Não conferi" and "Modelo" always stay.
-->

## Pedido

<!-- Request: the issue this PR answers. Without one, replace the line with where the need came from. -->
Closes #

## Problema

<!-- Problem: what breaks or is missing, for whom, with a number when there is one. One or two sentences. -->

## Mudança

<!--
Change: what changed and the reason for each decision, without a list of files. If a user or a
self-hoster has to reconfigure something, say so.
When the PR changes the manifest, a route or the curation schema (`Estrutura` in the Delivery section of
AGENTS.md), add one line for each, written before the code:
Hoje: what exists today.
Usam: the files that use what changes.
Mudam: the files that change. Every such file in the diff is on this list.
If you tried something and dropped it:
- Tentado: what you tried and why you dropped it.
-->

## Escopo

<!--
Scope: what is in and what stays out.
When they apply:
- Risco: what can break, for whom, and how to undo it.
- Depois do merge: what is left to do after the merge.
-->

## Prova

<!--
Proof: the command and its result with a number, run on the real program.
When they apply, before the two items below:
- Teste que falha antes: for a new or fixed test, the command on the code before the fix and the line that failed.
- Antes e depois: for a screen change, before and after screenshots at 1280 and 390 px; a short video for animation.
-->
- Regressão e performance: <result of `pnpm --filter backend test` on main and on this PR, or Não se aplica: <reason> when nothing runs differently>
- Não conferi: <what you could not check, or nothing>

Modelo: <AI model and tool used, or none>
