import type { RequestHandler } from 'express';

// Express 4 loads iconv-lite's browser build in Wrangler. The API accepts UTF-8 JSON only.
export function json({ limit }: { limit: number }): RequestHandler {
    return async (req, res, next) => {
        if (!req.is('application/json')) return next();
        const chunks: Buffer[] = [];
        let size = 0;
        try {
            for await (const chunk of req) {
                size += chunk.length;
                if (size > limit) return res.sendStatus(413);
                chunks.push(chunk);
            }
            req.body = JSON.parse(Buffer.concat(chunks).toString());
        } catch {
            return res.sendStatus(400);
        }
        next();
    };
}
