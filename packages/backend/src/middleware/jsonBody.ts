import express from 'express';
import { LIMITS } from '../curation/schema';

/** JSON body parser of the server: a profile at the size limit (CURATION_MAX_ENTRIES) fits in one request. */
export function jsonBody() {
    return express.json({ limit: LIMITS.bodyBytes });
}
