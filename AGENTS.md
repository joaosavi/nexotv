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

- The repository is public. Commits, code, docs, `CHANGELOG.md` and README are in English and name no
  private deployment, brand or customer. PR bodies follow `.github/pull_request_template.md`.
- The public BeamUp instance is small: a feature that costs RAM or CPU per user stays behind an
  environment variable that only self-hosters turn on (`EPG_NATIVE_ENABLED`). With the variable unset,
  the public instance serves the same responses as before the feature.
- The server only fetches lists and hands out links: no stream proxy, no DRM, no remux.
- Commits follow Conventional Commits (`feat:`, `fix:`, `perf:`, `docs:`, `chore:`). release-please reads
  them, opens the release PR with the version and `CHANGELOG.md`, and its merge creates the tag `vX.Y.Z`
  and publishes the Docker image. Nobody edits the version fields or `CHANGELOG.md` by hand.
- `GET /health` and the manifest report the running version.

## Delivery

- Nível: produto
- Destino: `main` por PR
- Teste: `pnpm --filter backend build:check && pnpm --filter backend test`
- Regressão: `pnpm --filter backend test` (e2e com provedor falso)
- Estrutura: `(^|/)src/addon/manifest\.ts$|(^|/)src/routes/[^/]+\.ts$`
- Revisor: contexto limpo em funcionalidade; tela pela skill screen-review
