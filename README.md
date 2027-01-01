<p align="center">
  <img alt="NexoTV" src=".github/assets/nexotv-banner.png" width="100%">
</p>

<p align="center">
  Watch your IPTV channels in Stremio. NexoTV turns an Xtream Codes panel, an M3U playlist, or the free iptv-org list into a Stremio addon with channels, logos, and a program guide.
</p>

<p align="center">
  <a href="https://github.com/joaosavi/nexotv/releases/latest"><img src="https://img.shields.io/github/v/release/joaosavi/nexotv?style=flat-square&color=3ecf8e&labelColor=1c1c1c" alt="Latest release"></a>
  <a href="https://hub.docker.com/r/savibrabo/nexotv"><img src="https://img.shields.io/docker/pulls/savibrabo/nexotv?style=flat-square&logo=docker&logoColor=white&color=3ecf8e&labelColor=1c1c1c" alt="Docker pulls"></a>
  <a href="https://github.com/joaosavi/nexotv/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/joaosavi/nexotv/test.yml?branch=main&style=flat-square&label=tests&color=3ecf8e&labelColor=1c1c1c" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/joaosavi/nexotv?style=flat-square&color=3ecf8e&labelColor=1c1c1c" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://263f84288ddb-nexotv.baby-beamup.club/configure"><strong>Open the public instance</strong></a>
</p>

<table>
  <tr>
    <td width="68%"><img alt="The configure page on a desktop browser" src=".github/assets/nexotv-configure-desktop.png"></td>
    <td width="32%"><img alt="The configure page on a phone" src=".github/assets/nexotv-configure-phone.png"></td>
  </tr>
</table>

## Features

- **Three sources.** Xtream Codes panels (HLS or MPEG-TS links), M3U and M3U+ playlists, and the free [iptv-org](https://github.com/iptv-org/iptv) channels filtered by country and category.
- **Program guide.** Each channel shows what is on now and next, from the panel's XMLTV, the playlist's `url-tvg`, or a custom guide URL. Gzipped guides work too, and a time offset in hours fixes a guide that runs early or late.
- **Your choice of look and player.** Channel artwork can be portrait, square, or 16:9, and logos can be resized to fit it. An M3U playlist that only answers some players can be read with a player's User-Agent (TiviMate, Kodi, VLC and others) or your own.
- **Source check before install.** The configure page tests the source and reports channels, groups, and guide coverage, with a clear reason when a step fails.
- **One instance, many users.** Each configuration lives in a token inside the addon URL, encrypted when `CONFIG_SECRET` is set, so there are no accounts to manage.
- **Native TV guide** for self-hosted instances: Stremio's Discover opens the catalog as a program grid.
- **Channel curation** for self-hosted instances: rename channels, merge quality variants into one channel with the best stream first, build your own categories, hide groups, add logos per channel or per provider group, and read up to 3 extra guides, all from a profile file. See [docs/curation.md](docs/curation.md).
- **Customize** for self-hosted instances: one saved configuration with several lists (Xtream, M3U, iptv-org) and extra guides, channels from any list in your own catalogs, and one channel with streams from several lists. Turn it on with `CUSTOMIZE_ENABLED=true`; see [docs/customize.md](docs/customize.md).
- **Light on memory.** The guide is parsed as a stream, and movies and series in M3U+ playlists are skipped by default.

## Quick start

### Use the public instance

Open the [configure page](https://263f84288ddb-nexotv.baby-beamup.club/configure), pick your source, and click **Check and install**. When the check passes, click **Install in Stremio**.

Stremio saves addons to your account, so the addon also appears on your TV and phone after you sign in there.

### Self-host with Docker

```bash
docker run -d --name nexotv \
  -p 7000:7000 \
  -e CONFIG_SECRET="$(openssl rand -hex 32)" \
  -v ./data:/app/data \
  --restart unless-stopped \
  savibrabo/nexotv:latest
```

Then open `http://localhost:7000/configure`. `GET /health` returns the running version, memory use, and how many addon instances are in memory.

Keep `CONFIG_SECRET` the same across restarts. If it changes, every installed addon stops working until it is configured again.

To use the addon from other devices, serve NexoTV over HTTPS, for example behind Caddy, Traefik, or a Cloudflare Tunnel. Stremio loads remote addons only over HTTPS, and accepts plain `http://` only for `localhost` and `127.0.0.1`.

A [`docker-compose.yml`](docker-compose.yml) is included. Copy [`.env.example`](.env.example) to `.env` and run `docker compose up -d`.

### Self-host on Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/joaosavi/nexotv)

Set `CONFIG_SECRET` to the output of `openssl rand -hex 32` and keep it across deployments. Open `/configure` on your HTTPS Worker URL. Cloudflare serves the pages through Workers Static Assets and caches channels and guides with the Cache API. SQLite-backed Durable Objects handle large lists and store encrypted configurations when `CUSTOMIZE_ENABLED=true`.

From a local checkout with Node 22 and pnpm, run `pnpm install`, then `pnpm run dev:worker` to preview or `pnpm run deploy` to deploy. Set the secret with `pnpm exec wrangler secret put CONFIG_SECRET` before installing an addon. For local secrets, copy `.dev.vars.example` to `.dev.vars`.

Start with a small list on Workers Free. The defaults in [wrangler.jsonc](wrangler.jsonc) cap M3U at 4 MiB, XMLTV at 8 MiB and dynamic requests at 60 per IP per minute. Large catalogs, including iptv-org, can exceed [runtime limits](https://developers.cloudflare.com/workers/platform/limits/). For [curation](docs/curation.md), put profiles under `data/curation/<profile>/` before running the deploy command. Redeploy after edits.

## Configuration

NexoTV runs with no configuration. These are the variables most installs change:

| Variable | Default | What it does |
| --- | --- | --- |
| `CONFIG_SECRET` | unset | Encrypts the token in each addon URL. Set it on any instance other people use |
| `PORT` | `7000` | HTTP port |
| `EPG_NATIVE_ENABLED` | `false` | Turns on the native TV guide. It keeps days of programmes per user in memory |
| `M3U_INCLUDE_VOD` | `false` | Keeps movies and series from M3U+ playlists |
| `ADDON_NAME` | `NexoTV` | Addon name shown in Stremio |
| `CURATION_DIR` | unset | Folder of curation profiles; turns on [channel curation](docs/curation.md) |
| `CURATION_MAX_ENTRIES` | `2000` | Most entries one curation profile may hold. The profile size limit grows with it: 256 KB per 2,000 entries |
| `CUSTOMIZE_ENABLED` | `false` | Turns on the Customize page at `/customize`: saved configurations with several lists. Needs `CONFIG_SECRET` |
| `CUSTOMIZE_DB` | `data/customize.db` | SQLite file of the saved configurations |

[`.env.example`](.env.example) lists every variable with its default: cache, refresh intervals, timeouts, rate limits, and memory alerts.

## Development

You need Node.js 22, pnpm 9 (`corepack enable` picks the pinned version), and a C++ toolchain for `better-sqlite3`.

```bash
git clone https://github.com/joaosavi/nexotv.git
cd nexotv
pnpm install
pnpm dev          # backend on :7000, configure page with hot reload
pnpm build        # production build of both packages
pnpm --filter backend test
```

The repository is a pnpm workspace:

- `packages/backend` is the Express server: the Stremio addon routes, the providers, the M3U and XMLTV parsers, and the SQLite cache.
- `packages/frontend` is the configure page, built with Vue 3 and Vite.

The end-to-end tests in `packages/backend/tests/e2e` start a fake IPTV provider and run real requests through the addon, so most changes can be checked without opening Stremio.

## Contributing

Bug reports and pull requests are welcome. Open an [issue](https://github.com/joaosavi/nexotv/issues) first for larger changes. Before you send a pull request, run `pnpm --filter backend build:check` and `pnpm --filter backend test`. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`): release-please turns them into the version number and the [changelog](CHANGELOG.md).

## Disclaimer

NexoTV does not provide, host, or distribute any content. You are responsible for the sources you add and for following your provider's terms and the law where you live.

## License

[MIT](LICENSE) © [joaosavi](https://github.com/joaosavi)
