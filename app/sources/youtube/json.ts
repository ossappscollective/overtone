export type Json = Record<string, unknown>;

export function isRecord(value: unknown): value is Json {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function child(node: unknown, ...path: string[]): Json | undefined {
    let cursor: unknown = node;
    for (const key of path) {
        if (!isRecord(cursor)) {
            return undefined;
        }
        cursor = cursor[key];
    }
    return isRecord(cursor) ? cursor : undefined;
}

export function list(node: unknown, key: string): unknown[] {
    const value = isRecord(node) ? node[key] : undefined;
    return Array.isArray(value) ? value : [];
}

export function text(node: unknown, key: string): string | undefined {
    const value = isRecord(node) ? node[key] : undefined;
    return typeof value === 'string' ? value : undefined;
}

/** Every `rendererKey` object below `node`, depth first: the response layout changes often, the renderer names do not. */
export function* findRenderers(node: unknown, rendererKey: string): Generator<Json> {
    if (Array.isArray(node)) {
        for (const value of node) {
            yield* findRenderers(value, rendererKey);
        }
    } else if (isRecord(node)) {
        const match = node[rendererKey];
        if (isRecord(match)) {
            yield match;
        }
        for (const value of Object.values(node)) {
            yield* findRenderers(value, rendererKey);
        }
    }
}

export function firstRenderer(node: unknown, rendererKey: string): Json | undefined {
    for (const renderer of findRenderers(node, rendererKey)) {
        return renderer;
    }
    return undefined;
}

export function runsText(node: unknown): string | undefined {
    const runs = list(node, 'runs');
    const joined = runs.map((run) => text(run, 'text') ?? '').join('');
    return joined || undefined;
}
