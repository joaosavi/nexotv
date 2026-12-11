# Changelog

## [3.7.0](https://github.com/joaosavi/nexotv/compare/v3.6.0...v3.7.0) (2026-12-11)


### Features

* show programme artwork in the native guide ([8a82fb4](https://github.com/joaosavi/nexotv/commit/8a82fb4e02da8bee942bacbc934a57b28457f751))
* show programme artwork in the native guide ([e1b3e6f](https://github.com/joaosavi/nexotv/commit/e1b3e6f3c5066be232534534b5d8f4449b66e4d7))

## [3.6.0](https://github.com/joaosavi/nexotv/compare/v3.5.1...v3.6.0) (2026-12-02)


### Features

* a curation profile can give one logo to every channel of a provider group ([#88](https://github.com/joaosavi/nexotv/issues/88)) ([e9805ec](https://github.com/joaosavi/nexotv/commit/e9805ec204608821780fd5f47a43e707350fb9c5))

## [3.5.1](https://github.com/joaosavi/nexotv/compare/v3.5.0...v3.5.1) (2026-12-02)


### Bug Fixes

* a rule that only changes a channel's logo keeps the provider order inside its group ([#86](https://github.com/joaosavi/nexotv/issues/86)) ([7e9a0f6](https://github.com/joaosavi/nexotv/commit/7e9a0f6c85fd18b6d0ec0f390dfb083e1fbb467c))

## [3.5.0](https://github.com/joaosavi/nexotv/compare/v3.4.1...v3.5.0) (2026-12-02)


### Features

* an Xtream list can hand out MPEG-TS links instead of HLS ([#83](https://github.com/joaosavi/nexotv/issues/83)) ([f35a3b5](https://github.com/joaosavi/nexotv/commit/f35a3b53e6c7847b23eaf30ca85d2b1fc882a1f3))
* the curation profile entry limit can be raised with CURATION_MAX_ENTRIES ([#82](https://github.com/joaosavi/nexotv/issues/82)) ([c4f60ab](https://github.com/joaosavi/nexotv/commit/c4f60ab95e36d905f5d859b99bf92cab47c8552a))

## [3.4.1](https://github.com/joaosavi/nexotv/compare/v3.4.0...v3.4.1) (2026-12-01)


### Bug Fixes

* a Customize install shows the native guide grid when one of its lists has the guide on ([#80](https://github.com/joaosavi/nexotv/issues/80)) ([6aa4ce4](https://github.com/joaosavi/nexotv/commit/6aa4ce4a25d82e6b512ee7cfcdcd2e8234d952ed))

## [3.4.0](https://github.com/joaosavi/nexotv/compare/v3.3.1...v3.4.0) (2026-11-29)


### Features

* Customize, a saved configuration with several lists and your own catalogs ([#75](https://github.com/joaosavi/nexotv/issues/75)) ([60fde58](https://github.com/joaosavi/nexotv/commit/60fde58604d878b70268c7e5034fa88bbe20cb2f))


### Bug Fixes

* curated channels send no background, so the player does not stretch the logo ([#76](https://github.com/joaosavi/nexotv/issues/76)) ([26f5585](https://github.com/joaosavi/nexotv/commit/26f55852f749b6bb5da999ab460f921e6b1a8d8b))

## [3.3.1](https://github.com/joaosavi/nexotv/compare/v3.3.0...v3.3.1) (2026-11-29)


### Bug Fixes

* **epg:** download the guide again after a restart ([#73](https://github.com/joaosavi/nexotv/issues/73)) ([bc14611](https://github.com/joaosavi/nexotv/commit/bc14611a9cefceafa4666a96325615296ccb23e3))

## [3.3.0](https://github.com/joaosavi/nexotv/compare/v3.2.1...v3.3.0) (2026-11-29)


### Features

* **curation:** profile order inside a category and extra guides per channel ([#71](https://github.com/joaosavi/nexotv/issues/71)) ([753d2e9](https://github.com/joaosavi/nexotv/commit/753d2e952983864db9c3c666dd9733a792ad1964))

## [3.2.1](https://github.com/joaosavi/nexotv/compare/v3.2.0...v3.2.1) (2026-11-29)


### Bug Fixes

* Stremio lists the streams and Watch live opens the best quality ([#69](https://github.com/joaosavi/nexotv/issues/69)) ([a0c25c7](https://github.com/joaosavi/nexotv/commit/a0c25c734e01af03e60098a13a3b0384e33d703b))

## [3.2.0](https://github.com/joaosavi/nexotv/compare/v3.1.0...v3.2.0) (2026-11-29)


### Features

* channel curation and its editor for self-hosted instances ([5f0f0ce](https://github.com/joaosavi/nexotv/commit/5f0f0ced797d3e2675c82a85c8ab68e9d7646bb8))
* **curation:** one channel with several qualities ([9006ec3](https://github.com/joaosavi/nexotv/commit/9006ec306cc87cbd6628ca06c3a6296b8a25ee69))
* square artwork, channel logos in the TV guide, provider group order ([73cb8db](https://github.com/joaosavi/nexotv/commit/73cb8db5b63b2a31c5161b17867ac5743f08db7b))


### Bug Fixes

* **curation:** keep ungrouped channels, free the curated copy on eviction, version logo URLs ([156521a](https://github.com/joaosavi/nexotv/commit/156521ae788b26d1095e2e1932af706aafb2062a))

## [3.1.0](https://github.com/joaosavi/nexotv/compare/v3.0.0...v3.1.0) (2026-10-16)

### Features

* choose portrait or 16:9 channel artwork ([113096a](https://github.com/joaosavi/nexotv/commit/113096a))

### Bug Fixes

* **check:** retry when a proxy cuts a long source check ([250027e](https://github.com/joaosavi/nexotv/commit/250027e))
* **m3u:** parse playlists as they download, so big lists stop crashing the server ([ca5cf9d](https://github.com/joaosavi/nexotv/commit/ca5cf9d))

## [3.0.0](https://github.com/joaosavi/nexotv/releases/tag/v3.0.0) (2026-10-16)

See the [v3.0.0 release notes](https://github.com/joaosavi/nexotv/releases/tag/v3.0.0).
