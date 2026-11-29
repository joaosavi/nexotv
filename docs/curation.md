# Channel curation

Curation changes how an install's channels look in Stremio without touching the provider: your own
categories first, renamed channels, hidden groups and channels, and logos you choose. It is for
self-hosted instances. The public instance does not have it.

## Turn it on

| Variable | What it does |
| --- | --- |
| `CURATION_DIR` | Folder that holds the profiles. Unset, no curation code runs and `/curation/...` does not exist. |
| `CURATION_PUBLIC_URL` | Origin for curated logo URLs, such as `https://tv.example.com`. Unset, the request's origin is used; set it when the instance answers on more than one host name. |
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
6. **Merged**: tick the provider channels that are one channel in the Channels tab and click **Merge
   into one channel**; here you name it, order its sources and label each stream ("Full HD", "HD
   backup"). Turn on the automatic merge to fold "Channel HD", "Channel HD+" and "Channel UHD" of one
   group into one channel, with a label per quality marker and a list of channels it never merges.
7. **Hidden**: hide whole provider groups.
8. **Save profile**, then **Preview** to see the genres Stremio will show and the rules that match
   nothing.
9. **Get install link** and install that link in Stremio. It is the same install with
   `curation: "<profile>"` in its configuration, encrypted when `CONFIG_SECRET` is set.

Channel ids stay the ones the install had, so favourites and "continue watching" survive. A merged
channel gets an id made from its name (`cu<prefix>_<name>`), which survives provider URL and id
changes; renaming it changes the id. Edits to a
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
    { "name": "Channel One", "category": "News", "logo": "channel-one.png", "guide": "ChannelOne.us", "sources": [{ "match": "CHANNEL ONE HD" }] },
    { "name": "Sports One", "sources": [
      { "match": "SPORTS ONE UHD", "label": "Full HD (HEVC)" },
      { "match": "SPORTS ONE HD", "label": "HD" }
    ] }
  ],
  "mergeVariants": true,
  "variantLabels": { "UHD": "Full HD", "HD+": "HD backup" },
  "keepSeparate": ["Sportynet+"],
  "guides": ["https://epg.example.com/guide.xml.gz"]
}
```

| Field | Meaning |
| --- | --- |
| `categories` | Categories in the order Stremio shows them, each with the provider groups it takes. A group belongs to the first category that lists it. |
| `otherGroups` | `keep` shows the remaining provider groups after the categories, in the provider's order; `hide` hides them. |
| `hideGroups`, `hideChannels` | Provider groups and channel names to leave out. |
| `channels` | Per-channel changes. `sources[].match` is the provider's channel name; `name`, `category` and `logo` replace what the provider sends. `logo` is a file in the profile's `logos/` folder or an `http(s)` URL. With two or more sources, they become one channel whose streams are the sources in that order, each shown with its `label`. Inside a category, channels with a rule come first, in the order the rules are written; the rest follow in the provider's order. `guide` is the channel id to read the guide from, in the provider guide or in `guides`, for a channel the provider sends without a guide id or with the wrong one. |
| `mergeVariants` | Folds channels of one group whose names differ only by a quality marker at the end (`4K`, `UHD`, `FHD`, `HD+`, `HD`, `SD`, `H265`, `( Alter )` or a trailing `+`) into one channel. Its streams go best first, because Stremio's **Watch live** opens the first one: `4K`, `UHD`, `FHD`, `H265`, `HD+`, `HD`, no marker, `( Alter )` or `+`, `SD`. A channel merged by hand keeps the order of its `sources`. |
| `variantLabels` | Stream label per marker (`4K`, `UHD`, `FHD`, `HD+`, `HD`, `SD`, `H265`, `ALT`, `NONE`); the marker itself otherwise. Markers often lie: measure the streams and label by what they are. |
| `keepSeparate` | Provider channel names the automatic merge leaves alone, for channels that only look like variants. |
| `guides` | Up to 3 extra XMLTV guides (`http(s)` URLs). A channel reads the provider guide first and these after it, in this order. Each URL downloads once for every install of the profile and refreshes on the same interval as the provider guide (`EPG_UPDATE_INTERVAL_MS`); a failed download keeps the last good copy and retries after 5 minutes. `check.json` lists each guide with its channel count or its error, and `curation.channelsWithGuide`. |

Names match without case, accents or extra spaces: `"band hdtv"` matches `BAND HDTV`. There are no
regular expressions. Limits: 256 KB per file, 2,000 entries, 3 guides, 200 KB per logo, 1,000 logos per profile.

A file that stops parsing keeps the last good version in memory; the server log and the install's
`check.json` (`curation.error`) say why. `check.json` also lists the merges it made and the rules that match nothing in the
current provider list. A channel with no provider group stays under All Channels when the other
groups are kept.

## Security

- The editor API takes the password as a Bearer token. The browser never sends it on its own, so
  another site cannot drive the editor from your browser. Ten wrong passwords from one address, or
  forty from all addresses, lock it for 15 minutes. Serve the instance behind a reverse proxy: the
  per-address limit reads `X-Forwarded-For`.
- Logos are served only as PNG or WebP, checked by their first bytes, with `nosniff`.
- Profile and file names are lowercase letters, digits, dots and dashes, so no path leaves
  `CURATION_DIR`.
