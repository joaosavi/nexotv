# Customize

Customize keeps one configuration on your server with several IPTV lists and lets you build your own
catalogs from them. It is for self-hosted instances. The public instance has only the single-list page
(Lite), and with `CUSTOMIZE_ENABLED` unset your instance behaves the same way.

A configuration has:

- **Lists**: Xtream Codes panels, M3U playlists and [iptv-org](https://github.com/iptv-org/iptv) channels, from
  different providers. An Xtream list hands out HLS links (`.m3u8`) by default; set its stream format to
  MPEG-TS (`.ts`) when the panel's HLS segments fail to load and its `.ts` links play.
- **Guides**: up to 3 extra XMLTV guides, read for the channels whose own list has no guide.
- **Customize**: catalogs in your order, each with channels from any list. One channel can stream from
  several lists, so a second provider becomes the backup of the first.
- **Install**: one install link for Stremio, and import and export of the customization as JSON.

## Turn it on

| Variable | What it does |
| --- | --- |
| `CUSTOMIZE_ENABLED` | `true` serves the Customize page at `/customize` and the install links `/cfg_<id>/manifest.json`. |
| `CUSTOMIZE_DB` | SQLite file of the configurations. Default `data/customize.db`; keep it in a volume. |
| `CONFIG_SECRET` | Required, 16 characters or more. It encrypts the configurations at rest and signs the sessions. |

```bash
docker run -d --name nexotv -p 7000:7000 \
  -e CONFIG_SECRET="$(openssl rand -hex 32)" \
  -e CUSTOMIZE_ENABLED=true \
  -v ./data:/app/data savibrabo/nexotv:latest
```

Keep `CONFIG_SECRET` the same across restarts: a new secret cannot read the saved configurations.

## Create a configuration

1. Open `https://<your host>/customize` and choose **Create**.
2. Name the configuration and choose a password of 10 characters or more. Copy the configuration ID: you
   need it with the password to open the configuration again.
3. In **Lists**, add each list. **Check again** reads the list and shows its channels and how many have a
   guide.
4. In **Customize**, create catalogs and use **Add channels** to pick channels or whole provider groups from
   any list. The result shows, before you confirm, which channel each pick joins and its stream count.
5. Open a channel to rename it, set its logo URL, pick its guide id, and order its streams. Stremio's
   **Watch live** opens the stream under **Default**; the others are **Backups**.
6. **Save**, then in **Install** choose **Install in Stremio**.

Edits stay in a draft until **Save**. **Discard** drops them.

## Logos and guides

Logos are links: upload the image to any public image host and paste its URL. The server stores no
images.

A guide id is the channel id inside a guide (`Band.br`, for example). The channel reads its own list's
guide first, then the extra guides, in order.

With `EPG_NATIVE_ENABLED` on the instance, the install shows Stremio's guide grid when at least one list
is an Xtream or M3U list with its guide turned on, the same rule as a Lite install of that list.
Extra guides alone do not turn the grid on.

## Import and export

**Export JSON** saves the catalogs, channel rules, labels, logo URLs, group logos and extra guides. It holds no list
address, user name or password, so it can be shared. **Import JSON** reads that file, or a curation
profile (`profile.json`), and shows what it changes before it applies:

- **Replace current** replaces the customization.
- **Add to current** adds the catalogs, merges catalogs with the same name and keeps your channel edits.

Channels the file names that none of your lists has are listed as skipped.

A group logo (`groupLogos` in [docs/curation.md](curation.md)) gives one logo to every channel of a
provider group, for groups whose channel names change every day. The page has no editor for it: add it
to the exported JSON and import it back. Its logo must be an `http(s)` URL. Import drops a group
logo that names a file and shows a warning.

## Security

- The install link holds only the configuration ID, 22 random characters. It cannot edit the
  configuration or show the list credentials.
- Editing needs the password. Ten wrong passwords from one address, or forty from all addresses, lock the
  sign-in for 15 minutes. A password change ends the other open sessions.
- List addresses, user names and passwords are encrypted in the database with AES-256-GCM.

Install links of the Lite page keep working as before.
