/** Stream format of an Xtream panel's live links: the panel's `output`, HLS by default. */
export type XtreamOutput = 'm3u8' | 'ts';

/** The format for a config value: MPEG-TS only when asked, HLS otherwise. */
export function toXtreamOutput(value: unknown): XtreamOutput {
    return value === 'ts' ? 'ts' : 'm3u8';
}
