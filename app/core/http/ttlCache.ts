/** Small in-memory cache with a time to live and a size bound, for responses the https plugin cannot cache (POST bodies such as YouTube's InnerTube calls). Oldest entries leave first. */
export class TtlCache<T> {
    private readonly entries = new Map<string, { value: T; expiresAt: number }>();

    constructor(
        private readonly ttlMs: number,
        private readonly maxEntries = 100,
        private readonly now: () => number = Date.now
    ) {}

    get(key: string): T | undefined {
        const entry = this.entries.get(key);
        if (!entry) {
            return undefined;
        }
        if (entry.expiresAt <= this.now()) {
            this.entries.delete(key);
            return undefined;
        }
        return entry.value;
    }

    set(key: string, value: T) {
        this.entries.delete(key);
        this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
        while (this.entries.size > this.maxEntries) {
            const oldest = this.entries.keys().next();
            if (oldest.done) {
                break;
            }
            this.entries.delete(oldest.value);
        }
    }

    /** The cached value, else the loaded one, which is then kept. A failure is not kept. */
    async getOrLoad(key: string, load: () => Promise<T>): Promise<T> {
        const cached = this.get(key);
        if (cached !== undefined) {
            return cached;
        }
        const value = await load();
        this.set(key, value);
        return value;
    }

    clear() {
        this.entries.clear();
    }
}
