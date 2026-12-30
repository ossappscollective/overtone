import { createRequire } from 'module';
import { resolve } from 'path';
import { type Plugin, defineConfig } from 'vitest/config';

const STUB_PREFIX = '\0stub:';

// Native packages have no entry Node can load (`index.android.js` / `index.ios.js` only): give each one an empty module so a test can `vi.mock` it (same as tools/vitest.config.mts)
function stubUnresolvable(): Plugin {
    return {
        name: 'stub-unresolvable',
        enforce: 'pre',
        async resolveId(id, importer, options) {
            if (!/^@(nativescript|nativescript-community|akylas)\//.test(id)) {
                return null;
            }
            const resolved = await this.resolve(id, importer, { ...options, skipSelf: true }).catch(() => null);
            return resolved ?? STUB_PREFIX + id;
        },
        load(id) {
            return id.startsWith(STUB_PREFIX) ? 'export default {};' : null;
        }
    };
}

export default defineConfig({
    plugins: [stubUnresolvable()],
    define: {
        // platform flags of app/utils/platform.ts: the tests run on neither
        __IOS__: false,
        __ANDROID__: false,
        // see tools/app/utils/svelte/impl
        __SVELTE5__: parseInt(createRequire(import.meta.url)('svelte/package.json').version, 10) >= 5
    },
    resolve: {
        alias: [
            { find: '~', replacement: resolve(__dirname, 'app') },
            { find: '@shared', replacement: resolve(__dirname, 'tools/app') }
        ]
    },
    test: {
        environment: 'node',
        include: ['app/**/*.test.ts', 'design/**/*.test.ts']
    }
});
