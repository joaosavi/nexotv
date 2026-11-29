import { CACHE_ENABLED } from './M3UEPGAddon';
import type { M3UEPGAddon } from './M3UEPGAddon';
import { CheckStep, SourceStats, computeStats } from './sourceReport';
import type { CurationReport } from '../curation/apply';
import { profileProblem } from '../curation/store';
import { ExtraGuideStatus, extraGuideStatus } from '../curation/guides';

/** A failed fetch older than this is retried by the check instead of reported again. */
const RETRY_FAILED_AFTER_MS = 5000;

export interface CheckResult extends SourceStats {
    ok: boolean;
    /** Present only for installs with a curation profile (CURATION_DIR set). */
    curation?: { profile: string; error?: string; guides?: ExtraGuideStatus[]; channelsWithGuide?: number } & CurationReport;
    provider: string;
    vodSkipped: number;
    steps: CheckStep[];
    error?: string;
}

/** Steps whose failure leaves the addon usable: the guide is optional. */
const OPTIONAL_STEPS = new Set(['guide']);

/**
 * Reports what the built addon serves: the steps of its last provider fetch and
 * the counts of channels, groups and programmes. Runs on the same instance that
 * Stremio requests use, so a passed check leaves the cache warm for the install.
 */
export async function runCheck(addon: M3UEPGAddon): Promise<CheckResult> {
    let report = addon.lastReport;

    const failedLongAgo = report !== null && report.hasFailed() &&
        Date.now() - (report.finishedAt ?? 0) > RETRY_FAILED_AFTER_MS;
    if (failedLongAgo) {
        try {
            await addon.updateData(true);
        } catch {
            // The failure is in the new report
        }
        if (CACHE_ENABLED) addon._evictFromMemory();
        report = addon.lastReport;
    }

    let stats = report?.stats ?? null;
    let steps: CheckStep[] = report ? report.steps.map(s => ({ ...s })) : [];
    if (!stats) {
        if (report === null) {
            // Built from the server cache: no fetch ran, so there are no fetch steps
            await addon.ensureDataLoaded();
            await addon.ensureEpgLoaded();
            steps = [{ id: 'cache', label: 'Server cache', status: 'ok', ms: 0, detail: 'Channels loaded from the last download' }];
        }
        stats = computeStats(addon.channels, addon.epgData);
    }

    const failed = steps.find(s => s.status === 'fail' && !OPTIONAL_STEPS.has(s.id));
    const ok = !failed && stats.channels > 0;
    return {
        ok,
        provider: addon.providerName,
        ...stats,
        vodSkipped: report?.vodSkipped ?? 0,
        steps,
        ...(ok ? {} : { error: failed?.detail ?? 'The source has no live channels.' }),
        ...(await curationSummary(addon)),
    };
}

async function curationSummary(addon: M3UEPGAddon): Promise<Pick<CheckResult, 'curation'>> {
    if (!addon.curationName) return {};
    await addon.ensureDataLoaded();
    const curated = addon.curated();
    const problem = profileProblem(addon.curationName);
    if (!curated) {
        return {
            curation: {
                profile: addon.curationName, error: problem ?? 'The profile file is missing.',
                channels: 0, hiddenChannels: 0, renamedChannels: 0, mergedChannels: 0, mergedSources: 0, merges: [], unmatched: [],
            },
        };
    }
    // The extra guides only show when the profile lists some, so older reports stay the same
    const urls = curated.profile.guides;
    let guides: { guides: ExtraGuideStatus[]; channelsWithGuide: number } | Record<string, never> = {};
    if (urls.length) {
        await addon.ensureEpgLoaded();
        const channelsWithGuide = curated.list.channels.filter(c => {
            const list = addon.programmesOf(c.attributes?.['tvg-id'] || c.attributes?.['tvg-name']);
            return Array.isArray(list) && list.length > 0;
        }).length;
        guides = { guides: extraGuideStatus(urls, addon.guideDays), channelsWithGuide };
    }
    return { curation: { profile: addon.curationName, ...(problem ? { error: problem } : {}), ...curated.list.report, ...guides } };
}
