# Channel curation

Curation changes how an install's channels look in Stremio without touching the provider: your own
categories first, renamed channels, hidden groups and channels, and logos you choose. It is for
self-hosted instances. The public instance does not have it.

## Turn it on

| Variable | What it does |
| --- | --- |
| `CURATION_DIR` | Folder that holds the profiles. Unset, no curation code runs and `/curation/...` does not exist. |
| `CURATION_EDITOR_PASSWORD` | Password of the editor at `/curation/editor`, 12 characters or more. Unset, the editor and its API do not exist; profiles still work. |

With Docker, put the folder in the data volume:

```bash
docker run -d --name nexotv -p 7000:7000 \
  -e CONFIG_SECRET="$(openssl rand -hex 32)" \
  -e CURATION_DIR=/app/data/curation \
  -e CURATION_EDITOR_PASSWORD='a long password' \
  -v ./data:/app/data savibrabo/nexotv:latest
```

## Use the editor

1. Open `https://<your host>/curation/editor` and enter the password.
2. Create a profile, for example `living-room`.
3. Paste the addon URL of an install (the link that ends in `/manifest.json`) and click **Load channels**.
4. **Categories**: add categories and pick the provider groups each one takes. They come first in
   Stremio, in the order of the list. Choose whether the groups no category takes stay after them or
   are hidden.
5. **Channels**: rename a channel, move it to a category, upload a PNG or WebP logo (200 KB at most),
   or hide it.
6. **Hidden**: hide whole provider groups.
7. **Save profile**, then **Preview** to see the genres Stremio will show and the rules that match
   nothing.
8. **Get install link** and install that link in Stremio. It is the same install with
   `curation: "<profile>"` in its configuration, encrypted when `CONFIG_SECRET` is set.

Channel ids stay the ones the install had, so favourites and "continue watching" survive. Edits to a
saved profile reach Stremio on the next catalog or manifest request; no restart is needed.

## Profile file

Each profile is `CURATION_DIR/<name>/profile.json`, with its logos in `CURATION_DIR/<name>/logos/`.
The editor writes it, and you can also edit it by hand.

```json
{
  "categories": [
    { "name": "Sports", "groups": ["SPORTS HD", "SPORTS FHD"] },
    { "name": "News", "groups": ["NEWS"] }
  ],
  "otherGroups": "keep",
  "hideGroups": ["ADULT"],
  "hideChannels": ["Test Channel"],
  "channels": [
    { "name": "Channel One", "category": "News", "logo": "channel-one.png", "sources": [{ "match": "CHANNEL ONE HD" }] }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `categories` | Categories in the order Stremio shows them, each with the provider groups it takes. A group belongs to the first category that lists it. |
| `otherGroups` | `keep` shows the remaining provider groups after the categories, in the provider's order; `hide` hides them. |
| `hideGroups`, `hideChannels` | Provider groups and channel names to leave out. |
| `channels` | Per-channel changes. `sources[].match` is the provider's channel name; `name`, `category` and `logo` replace what the provider sends. `logo` is a file in the profile's `logos/` folder or an `http(s)` URL. |

Names match without case, accents or extra spaces: `"band hdtv"` matches `BAND HDTV`. There are no
regular expressions. Limits: 256 KB per file, 2,000 entries, 200 KB per logo, 1,000 logos per profile.

A file that stops parsing keeps the last good version in memory, and the server log says why. The
install's `check.json` lists the rules that match nothing in the current provider list.

## Security

- The editor API takes the password as a Bearer token. The browser never sends it on its own, so
  another site cannot drive the editor from your browser. Ten wrong passwords from one address lock
  it for 15 minutes.
- Logos are served only as PNG or WebP, checked by their first bytes, with `nosniff`.
- Profile and file names are lowercase letters, digits, dots and dashes, so no path leaves
  `CURATION_DIR`.
