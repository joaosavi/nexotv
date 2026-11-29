import { Express, Router } from 'express';
import fs from 'fs';
import env from '../config/env';
import { makeLogger } from '../utils/logger';
import * as store from '../curation/store';

const log = makeLogger();

/**
 * Curation routes for self-hosted instances. Nothing is mounted unless CURATION_DIR
 * is set, so on the public instance /curation/... falls through to the token
 * router exactly as before. Profiles are files in CURATION_DIR; the Customize
 * page (CUSTOMIZE_ENABLED) is where a profile is edited in the browser.
 */
export function mountCuration(app: Express) {
    if (!env.CURATION_DIR) return;
    const router = Router();

    // Public: Stremio loads curated logos from here
    router.get('/curation/:profile/logos/:file', (req, res) => {
        const file = store.logoPath(req.params.profile, req.params.file);
        if (!file) return res.status(404).json({ error: 'Not found' });
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.type(file.endsWith('.png') ? 'image/png' : 'image/webp');
        fs.createReadStream(file).pipe(res);
    });

    router.use('/curation', (_req, res) => res.status(404).json({ error: 'Not found' }));
    app.use(router);
    log.info(`[CURATION] Profiles in ${env.CURATION_DIR}`);
}
