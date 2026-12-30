import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const appRoot = resolve(__dirname, '../app');
// the artwork fallback is the one place a colour is allowed to be written out
const ALLOWED = new Set<string>();

function svelteFiles(directory: string): string[] {
    return readdirSync(directory).flatMap((name) => {
        const path = join(directory, name);
        return statSync(path).isDirectory() ? svelteFiles(path) : path.endsWith('.svelte') ? [path] : [];
    });
}

describe('design tokens only', () => {
    it('has no hex colour literal in a .svelte file', () => {
        const offenders = svelteFiles(appRoot)
            .filter((path) => !ALLOWED.has(relative(appRoot, path)))
            .flatMap((path) =>
                readFileSync(path, 'utf8')
                    .split('\n')
                    .map((line, index) => ({ line, index }))
                    .filter(({ line }) => /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-zA-Z-])/.test(line.replace(/&#\d+;/g, '')))
                    .map(({ index }) => `${relative(appRoot, path)}:${index + 1}`)
            );
        expect(offenders).toEqual([]);
    });
});
