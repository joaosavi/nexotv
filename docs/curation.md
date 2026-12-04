# Channel curation

Curation changes how an install's channels look in Stremio without touching the provider: your own
categories first, renamed channels, hidden groups and channels, and logos you choose. It is for
self-hosted instances. The public instance does not have it.

## Turn it on

| Variable | What it does |
| --- | --- |
| `CURATION_DIR` | Folder that holds the profiles. Unset, no curation code runs and `/curation/...` does not exist. |
| `CURATION_PUBLIC_URL` | Origin for curated logo URLs, such as `https://tv.example.com`. Unset, `PUBLIC_URL` or the request's origin is used; set it when the instance answers on more than one host name. |
| `CURATION_MAX_ENTRIES` | Most entries one profile may hold. Default `2000`. The size limit per file grows with it: 256 KB per 2,000 entries, never under 256 KB. |

With Docker, put the folder in the data volume:

```bash
docker run -d --name nexotv -p 7000:7000 \
  -e CONFIG_SECRET="$(openssl rand -hex 32)" \
  -e CURATION_DIR=/app/data/curation \
  -v ./data:/app/data savibrabo/nexotv:latest
```

## Edit a profile

Write `profile.json` by hand (below), then install the same addon URL with `curation: "<profile>"`
in its configuration. To edit channels in the browser, with lists from more than one provider, use
the Customize page instead (`CUSTOMIZE_ENABLED=true`, see the README); its import accepts a
`profile.json`, minus logo files, which Customize takes only as http(s) URLs.

Channel ids stay the ones the install had, so favourites and "continue watching" survive. A merged
channel gets an id made from its name (`cu<prefix>_<name>`), which survives provider URL and id
changes; renaming it changes the id. Edits to a saved profile reach Stremio on the next catalog or
manifest request; no restart is needed.

## Profile file

Each profile is `CURATION_DIR/<name>/profile.json`, with its logos in `CURATION_DIR/<name>/logos/`.
You write it by hand; the server re-reads it when it changes.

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
  "guides": ["https://epg.example.com/guide.xml.gz"],
  "groupLogos": [{ "group": "EVENTS", "logo": "events.png" }]
}
```

| Field | Meaning |
| --- | --- |
| `categories` | Categories in the order Stremio shows them, each with the provider groups it takes. A group belongs to the first category that lists it. |
| `otherGroups` | `keep` shows the remaining provider groups after the categories, in the provider's order; `hide` hides them. |
| `hideGroups`, `hideChannels` | Provider groups and channel names to leave out. |
| `channels` | Per-channel changes. `sources[].match` is the provider's channel name; `name`, `category` and `logo` replace what the provider sends. `logo` is a file in the profile's `logos/` folder or an `http(s)` URL. With two or more sources, they become one channel whose streams are the sources in that order, each shown with its `label`. Inside a category, channels whose rule renames them, sets a category or has several sources come first, in the order the rules are written; a rule with one source that only sets `logo` or `guide` keeps the channel at its provider position. The rest follow in the provider's order. `guide` is the channel id to read the guide from, in the provider guide or in `guides`, for a channel the provider sends without a guide id or with the wrong one. |
| `mergeVariants` | Folds channels of one group whose names differ only by a quality marker at the end (`4K`, `UHD`, `FHD`, `HD+`, `HD`, `SD`, `H265`, `( Alter )` or a trailing `+`) into one channel. Its streams go best first, because Stremio's **Watch live** opens the first one: `4K`, `UHD`, `FHD`, `H265`, `HD+`, `HD`, no marker, `( Alter )` or `+`, `SD`. A channel merged by hand keeps the order of its `sources`. |
| `variantLabels` | Stream label per marker (`4K`, `UHD`, `FHD`, `HD+`, `HD`, `SD`, `H265`, `ALT`, `NONE`); the marker itself otherwise. Markers often lie: measure the streams and label by what they are. |
| `keepSeparate` | Provider channel names the automatic merge leaves alone, for channels that only look like variants. |
| `guides` | Up to 3 extra XMLTV guides (`http(s)` URLs). A channel reads the provider guide first and these after it, in this order. Each URL downloads once for every install of the profile and refreshes on the same interval as the provider guide (`EPG_UPDATE_INTERVAL_MS`); a failed download keeps the last good copy and retries after 5 minutes. `check.json` lists each guide with its channel count or its error, and `curation.channelsWithGuide`. |
| `groupLogos` | A logo for every channel of a provider group, matched by the group's name. It is for groups whose channel names change every day, such as one channel per live event, where a `channels` rule would match today only. A channel rule with its own `logo` wins. `logo` takes the same values as in `channels`, and each entry counts once toward the entry limit. |

Names match without case, accents or extra spaces: `"band hdtv"` matches `BAND HDTV`. There are no
regular expressions. Limits: 2,000 entries and 256 KB per file (both raised by `CURATION_MAX_ENTRIES`), 3 guides, 200 KB per logo, 1,000 logos per profile.

A file that stops parsing keeps the last good version in memory; the server log and the install's
`check.json` (`curation.error`) say why. `check.json` also lists the merges it made and the rules that match nothing in the
current provider list. A channel with no provider group stays under All Channels when the other
groups are kept.

## Security

- Logos are served only as PNG or WebP, checked by their first bytes, with `nosniff`.
- Profile and file names are lowercase letters, digits, dots and dashes, so no path leaves
  `CURATION_DIR`.
