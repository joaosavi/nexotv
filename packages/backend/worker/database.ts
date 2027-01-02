import { AsyncLocalStorage } from 'node:async_hooks';

export const storage = new AsyncLocalStorage<SqlStorage>();

// Only the synchronous statements used by customize/store run on the object.
// Resolve storage per request, never retain a Durable Object handle globally.
export default class Database {
    exec(query: string, ...values: SqlStorageValue[]) {
        const sql = storage.getStore();
        if (!sql) throw new Error('Missing configuration storage');
        return sql.exec(query, ...values);
    }

    prepare(query: string) {
        return {
            run: (...values: SqlStorageValue[]) => this.exec(query, ...values),
            get: (...values: SqlStorageValue[]) => {
                const row = this.exec(query, ...values).toArray()[0];
                if (!row) return undefined;
                for (const [key, value] of Object.entries(row)) {
                    if (value instanceof ArrayBuffer) row[key] = Buffer.from(value);
                }
                return row;
            },
        };
    }
}
