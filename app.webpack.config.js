const webpackConfig = require('./webpack.config.js');
const webpack = require('webpack');
const { existsSync, readdirSync, readFileSync } = require('fs');
const { basename, dirname, isAbsolute, join, relative, resolve } = require('path');
const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer');
const nsWebpack = require('@akylas/nativescript-webpack');
const CopyPlugin = require('copy-webpack-plugin');
const ForkTsCheckerWebpackPlugin = require('fork-ts-checker-webpack-plugin');
const { sentryWebpackPlugin } = require('@sentry/webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const IgnoreNotFoundExportPlugin = require('./tools/scripts/IgnoreNotFoundExportPlugin');
const { defineAgentBridge } = require('./tools/scripts/agentBridge');
const SpeedMeasurePlugin = require('speed-measure-webpack-plugin');
const MinimizerPlugin = require('minimizer-webpack-plugin');

function fixedFromCharCode(codePt) {
    if (codePt > 0xffff) {
        codePt -= 0x10000;
        return String.fromCharCode(0xd800 + (codePt >> 10), 0xdc00 + (codePt & 0x3ff));
    } else {
        return String.fromCharCode(codePt);
    }
}

module.exports = (env, params = {}) => {
    Object.keys(env).forEach((k) => {
        if (env[k] === 'false' || env[k] === '0') {
            env[k] = false;
        } else if (env[k] === 'true' || env[k] === '1') {
            env[k] = true;
        }
    });
    env.commonjs = true;

    if (env.adhoc_sentry) {
        env = Object.assign(
            {},
            {
                production: true,
                sentry: true,
                uploadSentry: true,
                testlog: true,
                devlog: true,
                noconsole: false,
                sourceMap: true,
                uglify: true
            },
            env
        );
    } else if (env.adhoc) {
        env = Object.assign(
            {},
            {
                production: true,
                sentry: false,
                uploadSentry: false,
                testlog: false,
                devlog: false,
                noconsole: true,
                sourceMap: false,
                uglify: true
            },
            env
        );
    } else if (env.adhoc_logging) {
        env = Object.assign(
            {},
            {
                production: true,
                testlog: true,
                devlog: true,
                noconsole: false,
                sentry: false,
                uploadSentry: false,
                sourceMap: false,
                uglify: true
            },
            env
        );
    } else if (env.timeline) {
        env = Object.assign(
            {},
            {
                production: true,
                sentry: false,
                noconsole: false,
                uploadSentry: false,
                keep_classnames_functionnames: true,
                sourceMap: false,
                uglify: true
            },
            env
        );
    }

    const isCatalyst = !!(env && env.catalyst);
    // Catalyst builds are iOS builds, they only differ by platforms folder.
    const platform = env && ((env.android && 'android') || ((env.ios || isCatalyst) && 'ios'));
    const isIOS = platform === 'ios';
    const isAndroid = platform === 'android';
    const {
        accessibility = true,
        // --env.fakeall
        adhoc,
        appId,
        appPath,
        appResourcesPath, // --env.playStoreBuild
        devlog, // --env.testlog
        fakeall, // --env.report
        fork = true, // --env.sourceMap
        hiddenSourceMap,
        hmr, // --env.includeOWMKey
                inlineSourceMap, // --env.theme
        keep_classnames_functionnames = false, // --env.timeline
        locale = 'en', // --env.uglify
        noconsole,
        playStoreBuild = true, // --env.hmr
        production, // --env.fakeall
        profile, // --env.profile
        report, // --env.inlineSourceMap
        sentry, // --env.production
        sourceMap, // --env.devlog
        testlog,
        // --env.locale
        theme = 'auto',
        // --env.adhoc
        timeline, // --env.verbose
        uglify, // --env.sentry
        uploadSentry,
        verbose, // --env.includeDefaultLocation
        includeDefaultLocationUnused // --env.unused
    } = env;
    // console.log('env', env);
    env.appComponents = env.appComponents || [];
    env.appComponents.push('~/android/activity.android', '~/services/player/android/MediaSessionService', '~/services/player/android/CustomMediaButtonReceiver');

    // the Svelte 4 codes, and the Svelte 5 ones: `android:marginTop` and `prop:mainContent` are NativeScript attributes
    const svelteMajor = parseInt(require(require.resolve('svelte/package.json', { paths: [__dirname] })).version, 10);
    const ignoredSvelteWarnings = new Set(['a11y-no-onchange', 'a11y-label-has-associated-control', 'illegal-attribute-character', 'a11y_no_onchange', 'a11y_label_has_associated_control', 'a11y_autofocus', 'attribute_illegal_colon']);

    nsWebpack.chainWebpack((config, env) => {
        console.log('externals from env', env.externals);
        config.externals(env.externals);

        // Svelte 5 + svelte-native 5: the webpack flavor aliases `svelte$` to the Svelte 4 `svelte/internal`
        config.resolve.alias.delete('svelte$');
        // Svelte's requestAnimationFrame loop (svelte/motion) needs esm-env's BROWSER flag.
        config.module.rule('svelte-esm-env').test(/[\\/]node_modules[\\/]esm-env[\\/]/).resolve.set('conditionNames', ['browser', '...']);

        // plugins ship their svelte 5 components as .svelte sources: compile those too
        config.module
            .rule('svelte')
            .exclude.clear()
            .add((filePath) => /node_modules/.test(filePath) && !/@nativescript-community[\\/][^\\/]+[\\/]svelte5[\\/][^\\/]+\.svelte$/.test(filePath));
        config.module
            .rule('svelte')
            .use('svelte-loader')
            .tap((options) => {
                options.onwarn = function (warning, onwarn) {
                    return ignoredSvelteWarnings.has(warning.code) || onwarn(warning);
                };
                return options;
            });
        config.when(env.production, (config) => {
            config.module
                .rule('svelte')
                .use('string-replace-loader')
                .loader('string-replace-loader')
                .before('svelte-loader')
                .options({
                    search: 'createElementNS\\("https:\\/\\/svelte.dev\\/docs\\/special-elements#svelte-options"',
                    replace: 'createElementNS(svN',
                    flags: 'gm'
                })
                .end();
        });

        return config;
    });
    const config = webpackConfig(env, params);
    config.resolve.conditionNames = config.resolve.conditionNames || ['import', 'require', 'node', 'default'];
    config.resolve.conditionNames.unshift('svelte-custom-renderer');
    config.resolve.conditionNames.push('svelte');
    const mode = production ? 'production' : 'development';
    const projectRoot = params.projectRoot || __dirname;
    const dist = nsWebpack.Utils.platform.getDistPath();
    const appResourcesFullPath = resolve(projectRoot, appResourcesPath);

    if (profile) {
        const StatsPlugin = require('stats-webpack-plugin');

        config.plugins.unshift(
            new StatsPlugin(resolve(join(projectRoot, 'webpack.stats.json')), {
                preset: 'minimal',
                chunkModules: true,
                modules: true,
                usedExports: true
            })
        );
        // config.profile = true;
        // config.parallelism = 1;
        // config.stats = { preset: 'minimal', chunkModules: true, modules: true, usedExports: true };
    }

    const supportedLocales = readdirSync(join(projectRoot, appPath, 'i18n'))
        .filter((s) => s.endsWith('.json'))
        .map((s) => s.replace('.json', ''));
    const supportedColorThemes = readdirSync(join(projectRoot, appPath, 'themes'))
        .filter((s) => s.endsWith('.json'))
        .map((s) => s.replace('.json', ''));

    if (isIOS) {
        supportedColorThemes.forEach((l) => {
            config.externals.push(`~/themes/${l}.json`);
        });
    }
    config.externals.push(function ({ context, request }, cb) {
        if (/i18n$/i.test(context)) {
            return cb(null, join('~/i18n/', request));
        }
        cb();
    });
    supportedLocales.forEach((l) => {
        config.externals.push(`~/i18n/${l}.json`);
    });

    // disable resolve of symlinks so that stack dont use real path but node_modules ones
    config.resolve.symlinks = false;
    const coreModulesPackageName = fork ? '@akylas/nativescript' : '@nativescript/core';
    if (fork) {
        config.resolve.modules = [resolve(__dirname, `node_modules/${coreModulesPackageName}`), resolve(__dirname, 'node_modules'), `node_modules/${coreModulesPackageName}`, 'node_modules'];
        Object.assign(config.resolve.alias, {
            '@nativescript/core': `${coreModulesPackageName}`,
            'tns-core-modules': `${coreModulesPackageName}`
        });
    }
    Object.assign(config.resolve.alias, {
        '@shared': resolve(__dirname, 'tools/app'),
        'svelte-native': '@nativescript-community/svelte-native'
    });
    let appVersion;
    let buildNumber;
    if (platform === 'android') {
        const gradlePath = resolve(projectRoot, appResourcesPath, 'Android/app.gradle');
        const gradleData = readFileSync(gradlePath, 'utf8');
        appVersion = gradleData.match(/versionName "((?:[0-9]+\.?)+(?:-(?:[a-z]|[A-Z])+)?)"/)[1];
        buildNumber = gradleData.match(/versionCode ([0-9]+)/)[1];
    } else if (platform === 'ios') {
        const plistPath = resolve(projectRoot, appResourcesPath, 'iOS/Info.plist');
        const plistData = readFileSync(plistPath, 'utf8');
        appVersion = plistData.match(/<key>CFBundleShortVersionString<\/key>[\s\n]*<string>(.*?)<\/string>/)[1];
        buildNumber = plistData.match(/<key>CFBundleVersion<\/key>[\s\n]*<string>([0-9]*)<\/string>/)[1];
    }

    const package = require('./package.json');
    const APP_STORE_ID = process.env.IOS_APP_ID;
    // shared by the scss variables and the ICON_FONT_FAMILIES global: icons drawn without a root view (widgets refreshed in the background) have no css variable to read
    const iconFontFamilies = {
        app: 'musicplayer',
        icons: 'Phosphor',
        iconsFill: 'Phosphor-Fill'
    };
    const defines = {
        PRODUCTION: !!production,
        process: 'global.process',
        'global.TNS_WEBPACK': 'true',
        __UI_LABEL_USE_LIGHT_FORMATTEDSTRING__: true,
        __UI_USE_EXTERNAL_RENDERER__: true,
        __ACCESSIBILITY_DEFAULT_ENABLED__: false,
        __ONLY_ALLOW_ROOT_VARIABLES__: true,
        __UI_USE_XML_PARSER__: false,
        __CSS_USE_CSS_TOOLS__: false,
        __IOS__: isIOS,
        __ANDROID__: isAndroid,
        // the major version of svelte decides which implementation of tools/app/utils/svelte/impl is bundled
        __SVELTE5__: svelteMajor >= 5,
        __CATALYST__: isCatalyst,
        'global.autoLoadPolyfills': false,
        TNS_ENV: JSON.stringify(mode),
        __APP_ID__: `"${appId}"`,
        __APP_VERSION__: `"${appVersion}"`,
        __APP_BUILD_NUMBER__: `${buildNumber}`,
        ICON_FONT_FAMILIES: JSON.stringify(iconFontFamilies),
        SUPPORTED_LOCALES: JSON.stringify(supportedLocales),
        SUPPORTED_COLOR_THEMES: JSON.stringify(supportedColorThemes),
        // the design palette (design/tokens.json) is the default; dynamic colours stay a choice
        APP_DEFAULT_COLOR_THEME: '"default"',
        __INAPP_PURCHASE_ID_PREFIX__: `""`,
        FALLBACK_LOCALE: `"${locale}"`,
        DEFAULT_THEME: `"${theme}"`,
        SENTRY_ENABLED: !!sentry,
        NO_CONSOLE: noconsole,
        SENTRY_DSN: `"${process.env.SENTRY_DSN}"`,
        SENTRY_PREFIX: `"${!!sentry ? process.env.SENTRY_PREFIX : ''}"`,
        GIT_URL: `"${package.repository}"`,
        SUPPORT_URL: `"${package.bugs.url}"`,
        PLAY_STORE_BUILD: playStoreBuild,
        STORE_LINK: `"${isAndroid ? `https://play.google.com/store/apps/details?id=${appId}` : `https://itunes.apple.com/app/id${APP_STORE_ID}`}"`,
        STORE_REVIEW_LINK: `"${isIOS ? `https://itunes.apple.com/app/id${APP_STORE_ID}?action=write-review` : `market://details?id=${appId}`}"`,
        SPONSOR_URL: '"https://github.com/sponsors/farfromrefug"',
        DEV_LOG: !!devlog,
        __AGENT_BRIDGE__: defineAgentBridge(env, { releaseFlags: ['production', 'adhoc', 'adhoc_sentry', 'adhoc_logging'] }),
        TEST_LOG: !!devlog || !!testlog,
        TIDAL_DEFAULT_QUALITY: '"high"',
        TIDAL_DEVICE_CLIENT_SECRET: JSON.stringify(process.env.TIDAL_DEVICE_CLIENT_SECRET || '')
    };
    Object.assign(config.plugins.find((p) => p.constructor.name === 'CompatDefinePlugin').definitions, defines);

    // Phosphor codepoints: `ph-name` and `ph-fill-name` in the sources become the glyph at build time
    const phosphorRoot = resolve(projectRoot, 'node_modules/@phosphor-icons/web/src');
    const readIconCodepoints = (cssPath, selectorPrefix) => {
        const codepoints = {};
        if (!existsSync(cssPath)) {
            return codepoints;
        }
        for (const [, name, code] of readFileSync(cssPath, 'utf8').matchAll(new RegExp(`\\.${selectorPrefix}\\.ph-([a-z0-9-]+):before\\s*\\{\\s*content:\\s*"\\\\([0-9a-f]+)"`, 'g'))) {
            codepoints[name] = fixedFromCharCode(parseInt(code, 16));
        }
        return codepoints;
    };
    const regularIcons = readIconCodepoints(join(phosphorRoot, 'regular/style.css'), 'ph');
    const fillIcons = readIconCodepoints(join(phosphorRoot, 'fill/style.css'), 'ph-fill');
    const reverseIcons = (prefix, glyphOf, icons) => Object.fromEntries(Object.entries(icons).map(([name, value]) => [glyphOf(value), prefix + name]));
    const agentBridgeIcons = defines.__AGENT_BRIDGE__
        ? {
              [iconFontFamilies.icons]: Object.fromEntries(Object.entries(regularIcons).map(([name, glyph]) => [glyph, 'ph-' + name])),
              [iconFontFamilies.iconsFill]: Object.fromEntries(Object.entries(fillIcons).map(([name, glyph]) => [glyph, 'ph-fill-' + name]))
          }
        : undefined;
    Object.assign(config.plugins.find((p) => p.constructor.name === 'CompatDefinePlugin').definitions, { __AGENT_BRIDGE_ICONS__: agentBridgeIcons ? JSON.stringify(agentBridgeIcons) : 'undefined' });

    const scssPrepend = `$appFontFamily: ${iconFontFamilies.app};
    $iconFontFamily: ${iconFontFamilies.icons};
    $iconFillFontFamily: ${iconFontFamilies.iconsFill};
    `;
    const scssLoaderRuleIndex = config.module.rules.findIndex((r) => r.test && r.test.toString().indexOf('scss') !== -1);
    config.module.rules.splice(scssLoaderRuleIndex, 1, {
        test: /\.scss$/,
        use: [
            { loader: 'apply-css-loader' },
            {
                loader: 'css2json-loader',
                options: { useForImports: true }
            }
        ]
            .concat(
                !!production
                    ? [
                          {
                              loader: 'postcss-loader',
                              options: {
                                  postcssOptions: {
                                      plugins: [
                                          [
                                              'cssnano',
                                              {
                                                  preset: 'advanced'
                                              }
                                          ],
                                          ['postcss-combine-duplicated-selectors', { removeDuplicatedProperties: true }]
                                      ]
                                  }
                              }
                          }
                      ]
                    : []
            )
            .concat([
                {
                    loader: 'sass-loader',
                    options: {
                        sourceMap: false,
                        additionalData: scssPrepend
                    }
                }
            ])
        // },
        // {
        //     test: /\.module\.scss$/,
        //     use: [
        //         { loader: 'css-loader', options: { url: false } },
        //         {
        //             loader: 'sass-loader',
        //             options: {
        //                 sourceMap: false,
        //                 additionalData: scssPrepend
        //             }
        //         }
        //     ]
    });

    config.module.rules.push({
        // rules to replace phosphor icons and not use nativescript-font-icon
        test: /\.(ts|js|scss|css|svelte)$/,
        exclude: /node_modules/,
        use: [
            {
                loader: 'string-replace-loader',
                options: { search: '\\bph-fill-([a-z0-9-]+)', replace: (match, name) => fillIcons[name] || match, flags: 'g' }
            },
            {
                loader: 'string-replace-loader',
                options: { search: '\\bph-([a-z0-9-]+)', replace: (match, name) => regularIcons[name] || match, flags: 'g' }
            },
            {
                loader: 'string-replace-loader',
                options: {
                    search: '__PACKAGE__',
                    replace: appId,
                    flags: 'g'
                }
            }
        ]
    });
    // we remove default rules
    config.plugins = config.plugins.filter((p) => ['CopyPlugin', 'ForkTsCheckerWebpackPlugin'].indexOf(p.constructor.name) === -1);
    // we add our rules
    const globOptions = { dot: false, ignore: [`**/${relative(appPath, appResourcesFullPath)}/**`] };

    const context = nsWebpack.Utils.platform.getEntryDirPath();
    // folders need to exist (app/fonts, app/fonts/android... ) or it will trigger webpack unwanted changes
    const copyPatterns = [
        { context, from: 'fonts/!(ios|android)/**/*', to: 'fonts/[name][ext]', noErrorOnMissing: true, globOptions },
        { context, from: 'fonts/*', to: 'fonts/[name][ext]', noErrorOnMissing: true, globOptions },
        { context, from: `fonts/${platform}/**/*`, to: 'fonts/[name][ext]', noErrorOnMissing: true, globOptions },
        { context, from: '**/*.jpg', noErrorOnMissing: true, globOptions },
        { context, from: '**/*.png', noErrorOnMissing: true, globOptions },
        { context, from: 'assets/**/*', noErrorOnMissing: true, globOptions },
        { context: 'tools', from: 'assets/**/*', noErrorOnMissing: true, globOptions },
        {
            context,
            from: 'i18n/**/*.json',
            globOptions,
            transform: !!production
                ? {
                      transformer: (content, path) => Promise.resolve(Buffer.from(JSON.stringify(JSON.parse(content.toString())), 'utf8'))
                  }
                : undefined
        },
        { from: join(phosphorRoot, 'regular/Phosphor.ttf'), to: 'fonts', globOptions, noErrorOnMissing: true },
        { from: join(phosphorRoot, 'fill/Phosphor-Fill.ttf'), to: 'fonts', globOptions, noErrorOnMissing: true },
        ...(params.copyPatterns || [])
    ];
    config.plugins.unshift(new CopyPlugin({ patterns: copyPatterns }));

    config.plugins.unshift(
        new webpack.ProvidePlugin({
            svN: '@shared/svelteNamespace'
        })
    );

    config.plugins.push(new SpeedMeasurePlugin());

    config.plugins.unshift(
        new webpack.ProvidePlugin({
            setTimeout: [require.resolve(coreModulesPackageName + '/timer/index.' + platform), 'setTimeout'],
            clearTimeout: [require.resolve(coreModulesPackageName + '/timer/index.' + platform), 'clearTimeout'],
            setInterval: [require.resolve(coreModulesPackageName + '/timer/index.' + platform), 'setInterval'],
            clearInterval: [require.resolve(coreModulesPackageName + '/timer/index.' + platform), 'clearInterval'],
            requestAnimationFrame: [require.resolve(coreModulesPackageName + '/animation-frame'), 'requestAnimationFrame'],
            cancelAnimationFrame: [require.resolve(coreModulesPackageName + '/animation-frame'), 'cancelAnimationFrame']
        })
    );
    config.plugins.push(new webpack.ContextReplacementPlugin(/dayjs[\/\\]locale$/, new RegExp(`(${supportedLocales.map((l) => l.replace('_', '-').toLowerCase()).join('|')}).\js`)));

    // cache group is named `defaultVendor` in the commonjs base config, `vendor` in the esm one
    const cacheGroups = config.optimization.splitChunks.cacheGroups;
    const vendorCacheGroup = cacheGroups.defaultVendor || cacheGroups.vendor;
    vendorCacheGroup.test = function (module) {
        const absPath = module.resource;
        if (absPath) {
            const relativePath = relative(projectRoot, absPath);
            return absPath.indexOf('node_modules') !== -1 || !(relativePath && !relativePath.startsWith('..') && !isAbsolute(relativePath));
        }
        return false;
    };
    config.plugins.push(new IgnoreNotFoundExportPlugin());

    const nativescriptReplace = '(NativeScript[\\/]dist[\\/]packages[\\/]core|@nativescript/core|@akylas/nativescript)';
    config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/http/, (resource) => {
            if (resource.context.match(nativescriptReplace) || resource.request === '@nativescript/core/http' || resource.request === '@akylas/nativescript/http') {
                resource.request = '@nativescript-community/https';
            }
        })
    );
    if (fork && production) {
        if (!accessibility) {
            config.plugins.push(
                new webpack.NormalModuleReplacementPlugin(/accessibility$/, (resource) => {
                    if (resource.context.match(nativescriptReplace)) {
                        resource.request = '@shared/shims/accessibility';
                    }
                })
            );
        }
        config.plugins.push(
            new webpack.NormalModuleReplacementPlugin(/action-bar$/, (resource) => {
                if (resource.context.match(nativescriptReplace)) {
                    resource.request = '@shared/shims/action-bar';
                }
            })
        );
    }
    // save as long as we dont use calc in css
    config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /reduce-css-calc$/ }));
    config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /punnycode$/ }));
    config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /^url$/ }));

    if (!!production && !timeline) {
        console.log('removing N profiling');
        config.plugins.push(
            new webpack.NormalModuleReplacementPlugin(/profiling$/, (resource) => {
                if (resource.context.match(nativescriptReplace)) {
                    resource.request = '@shared/shims/profile';
                }
            })
        );
        if (!sentry) {
            config.plugins.push(
                new webpack.NormalModuleReplacementPlugin(/trace$/, (resource) => {
                    if (resource.context.match(nativescriptReplace)) {
                        resource.request = '@shared/shims/trace';
                    }
                })
            );
        }
        config.module.rules.push(
            {
                // rules to replace mdi icons and not use nativescript-font-icon
                test: /\.(js)$/,
                use: [
                    {
                        loader: 'string-replace-loader',
                        options: {
                            search: /__decorate\(\[((\s|\t|\n)*?)([a-zA-Z]+\.)?profile((\s|\t|\n)*?)\],.*?,.*?,.*?\);?/gm,
                            replace: (match, p1, offset, str) => '',
                            flags: 'gm'
                        }
                    }
                ]
            },
            {
                // rules to replace mdi icons and not use nativescript-font-icon
                test: /\.(ts)$/,
                use: [
                    {
                        loader: 'string-replace-loader',
                        options: {
                            search: '@profile',
                            replace: (match, p1, offset, str) => '',
                            flags: ''
                        }
                    }
                ]
            },
            // rules to clean up all Trace in production
            // we must run it for all files even node_modules
            {
                test: /\.(ts|js)$/,
                use: [
                    {
                        loader: 'string-replace-loader',
                        options: {
                            search: /if\s*\(\s*Trace.isEnabled\(\)\s*\)/gm,
                            replace: (match, p1, offset, str) => 'if (false)',
                            flags: 'g'
                        }
                    }
                ]
            }
        );
    }

    if (!!production) {
        config.plugins.push(
            new ForkTsCheckerWebpackPlugin({
                async: false
            })
        );
    }

    if (report) {
        // Generate report files for bundles content
        config.plugins.push(
            new BundleAnalyzerPlugin({
                analyzerMode: 'static',
                openAnalyzer: false,
                generateStatsFile: true,
                reportFilename: resolve(projectRoot, 'report', 'report.html'),
                statsFilename: resolve(projectRoot, 'report', 'stats.json')
            })
        );
    }

    if (hiddenSourceMap || sourceMap) {
        if (!!sentry) {
            // in production maps are only emitted by the plugin below, outside the app bundle: devtool would
            // add a copy next to each chunk. Dev keeps it, the CLI uses those maps for device logs.
            config.devtool = production ? false : 'source-map';
            config.plugins.push(
                new webpack.SourceMapDevToolPlugin({
                    append: `\n//# sourceMappingURL=${process.env.SOURCEMAP_REL_DIR}/[name].js.map`,
                    filename: join(process.env.SOURCEMAP_REL_DIR, '[name].js.map')
                })
            );
            if (!!uploadSentry) {
                config.plugins.push(
                    sentryWebpackPlugin({
                        telemetry: false,
                        org: process.env.SENTRY_ORG,
                        url: process.env.SENTRY_URL,
                        project: process.env.SENTRY_PROJECT,
                        authToken: process.env.SENTRY_AUTH_TOKEN,
                        release: {
                            name: `${appId}@${platform}${isAndroid ? (playStoreBuild ? '.playstore' : '.fdroid') : ''}@${appVersion}+${buildNumber}`,
                            dist: `${buildNumber}.${platform}${isAndroid ? (playStoreBuild ? '.playstore' : '.fdroid') : ''}`,
                            setCommits: {
                                auto: true,
                                ignoreEmpty: true,
                                ignoreMissing: true
                            },
                            create: true,
                            cleanArtifacts: true
                        },
                        sourcemaps: {
                            rewriteSources: (source, map) => source.replace('webpack:///', 'webpack://'),
                            ignore: ['tns-java-classes', 'hot-update'],
                            assets: [join(dist, '**/*.js'), join(dist, process.env.SOURCEMAP_REL_DIR, '*.map')]
                        }
                    })
                );
            }
        } else {
            config.devtool = 'inline-nosources-cheap-module-source-map';
        }
    } else {
        config.devtool = false;
    }
    config.externalsPresets = { node: false };
    config.resolve.fallback = config.resolve.fallback || {};
    // config.resolve.fallback.timers = require.resolve('timers/');
    config.resolve.fallback.stream = false;
    config.resolve.fallback.timers = false;
    config.resolve.fallback.buffer = false;
    config.resolve.fallback.util = false;
    config.resolve.fallback.path = false;
    config.resolve.fallback.crypto = false;
    config.resolve.fallback.fs = false;
    config.resolve.fallback.assert = false;
    config.resolve.fallback.tty = false;
    config.resolve.fallback.os = false;
    config.optimization.minimize = uglify !== undefined ? !!uglify : production;
    const isAnySourceMapEnabled = !!sourceMap || !!hiddenSourceMap || !!inlineSourceMap;
    const actual_keep_classnames_functionnames = keep_classnames_functionnames || platform !== 'android';
    config.optimization.usedExports = true;
    config.optimization.minimizer = [
        // new MinimizerPlugin({
        //     minify: MinimizerPlugin.esbuildMinify,
        //     // `minimizerOptions` will be passed to `swc` (`@swc/core`)
        //     // Link to options - https://swc.rs/docs/config-js-minify
        //     minimizerOptions: {},
        // })
        new TerserPlugin({
            parallel: true,
            terserOptions: {
                ecma: 2020,
                module: true,
                toplevel: false,
                keep_classnames: actual_keep_classnames_functionnames,
                keep_fnames: actual_keep_classnames_functionnames,
                output: {
                    comments: false,
                    semicolons: !isAnySourceMapEnabled
                },
                mangle: {
                    properties: {
                        // webpack mangleExports emits 2-char export names like `mR`: they must not match
                        reserved: ['__metadata', 'mFontInternal', 'mNeedsFontUpdate'],
                        regex: /^m[A-Z][A-Za-z0-9_$]{3,}/
                    }
                },
                compress: {
                    ecma: 2020,
                    directives: false, // messed span vertical align
                    unused: false, //breaks css on first start
                    // The Android SBG has problems parsing the output
                    // when these options are enabled
                    collapse_vars: platform !== 'android',
                    sequences: platform !== 'android',
                    passes: 3,
                    drop_console: production && noconsole
                }
            }
        })
    ];
    return config;
};

