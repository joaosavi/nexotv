import type { Request } from 'express';
import env from '../config/env';

/**
 * Origin of the links the addon hands out, such as the manifest's configureUrl.
 *
 * PUBLIC_URL wins when set. A proxy can forward a Host header that is not the
 * public name: BeamUp's nginx proxies to an upstream named after the app, so the
 * Host it forwards is the app name without the domain, and no X-Forwarded-Host
 * carries the domain.
 */
export function publicOrigin(req: Request): string {
    return env.PUBLIC_URL ?? `${req.protocol}://${req.get('host')}`;
}
