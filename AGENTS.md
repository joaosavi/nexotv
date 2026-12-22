# NexoTV

Stremio addon that turns an Xtream Codes panel, an M3U playlist or the iptv-org list into a catalog of
live channels with a program guide. One public instance runs on BeamUp; anyone can self-host the Docker
image.

## Commands

- `pnpm install` once, then `pnpm dev` (backend on :7000, configure page with hot reload).
- `pnpm --filter backend build:check` type-checks the backend.
- `pnpm --filter backend test` runs unit, integration, security and e2e tests (no network: the e2e
  tests start a fake provider).
- `pnpm build` builds both packages; `pnpm --filter frontend build` type-checks the configure page.

## Rules

- Write all repo and GitHub content only in English, because global reviewers read it and fixing commits
  requires rewriting history. This includes commits, branches, PR titles, headings and bodies, issues,
  comments, reviews, releases, docs, code and code comments; it always overrides any global or personal
  language rule, even on non-English prompts. Conversation with the caller stays in their language;
  inherently non-English data (like test channel or show names, UI translations or quotes) stays as is.
- The repository is public. Commits, code, docs, `CHANGELOG.md` and README name no private deployment,
  brand or customer. PR bodies follow `.github/pull_request_template.md`.
- The public BeamUp instance is small: a feature that costs RAM or CPU per user stays behind an
  environment variable that only self-hosters turn on (`EPG_NATIVE_ENABLED`, `CURATION_DIR`). With the
  variable unset, the public instance serves the same responses as before the feature;
  `tests/e2e/curationOff.test.ts` checks them byte for byte against `tests/e2e/golden/curation-off.json`.
- The server only fetches lists and hands out links: no stream proxy, no DRM, no remux.
- Commits follow Conventional Commits (`feat:`, `fix:`, `perf:`, `docs:`, `chore:`). release-please reads
  them, opens the release PR with the version and `CHANGELOG.md`, and its merge creates the tag `vX.Y.Z`
  and publishes the Docker image. Nobody edits the version fields or `CHANGELOG.md` by hand.
- PRs merge by squash, with the PR title (a Conventional Commit) as the commit: release-please also
  reads merge commits, and a merge commit repeats the PR title, which lists each change twice.
- `GET /health` and the manifest report the running version.

## Delivery

- Level: product
- Target: `main` by PR
- Test: `pnpm --filter backend build:check && pnpm --filter backend test`
- Regression: `pnpm --filter backend test` (e2e with a fake provider and `curationOff`, responses byte for byte without `CURATION_DIR`)
- Structure: `(^|/)src/addon/manifest\.ts$|(^|/)src/routes/[^/]+\.ts$|(^|/)src/curation/schema\.ts$`
- Reviewer: clean context for a feature; the screen-review skill for a screen (Delegation section)

## Delegation

What whoever opens an agent here reads before deciding how the work closes.

- A feature change closes with a clean-context reviewer, a second agent that reads the change without the
  executor's conversation.
- A configure-page change goes through the screen-review skill.
- Docs, CI, release and chore changes close on the executor's proof (the command and its result).
