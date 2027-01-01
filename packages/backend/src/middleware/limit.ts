import rateLimit, { MemoryStore, Options } from 'express-rate-limit';
import env from '../config/env';

// A Worker cannot start the memory store's cleanup interval at module load.
// Rotate its buckets on traffic instead. MemoryStore still checks each expiry.
class RequestDrivenStore extends MemoryStore {
    private rotateAt = 0;

    init(options: Options) {
        this.windowMs = options.windowMs;
    }

    increment(key: string) {
        const now = Date.now();
        if (now >= this.rotateAt) {
            this.previous = this.current;
            this.current = new Map();
            this.rotateAt = now + this.windowMs;
        }
        return super.increment(key);
    }
}

export default function limit(options: Partial<Options>) {
    return rateLimit(env.WORKER ? { ...options, store: new RequestDrivenStore() } : options);
}
