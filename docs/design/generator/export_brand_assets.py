#!/usr/bin/env python3
"""Writes the Overtone brand assets (SVG, Android vector drawables, PNG) into an output folder.

Usage: python3 export_brand_assets.py <out-dir>
The geometry here must match BARS / BR in build_boards.py (and docs/design/brand/README.md).
PNG export needs playwright + a Chrome binary; SVG and XML files are written either way.
"""
import os
import sys

BARS = [(29, 52), (48, 34), (67, 20)]  # x, height; width 12, centred on y 54, pill ends, 108 x 108 grid
BW, MID = 12, 54
DARK = ('#8C7BFF', '#B7A9FF', '#E3DEFF')
LIGHT = ('#5B45D6', '#8470F0', '#A99BF7')
TINT = ('#FFFFFF', '#CFCFCF', '#9A9A9A')
WHITE = ('#FFFFFF',) * 3
BLACK = ('#000000',) * 3
GRAD = ('#2D2187', '#150E3A')
DEFS = ('<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>'
        '<radialGradient id="b" cx=".5" cy=".42" r=".55"><stop offset="0" stop-color="#8C7BFF" stop-opacity=".30"/><stop offset="1" stop-color="#8C7BFF" stop-opacity="0"/></radialGradient></defs>' % GRAD)
BGRECTS = '<rect width="108" height="108" fill="url(#a)"/><rect width="108" height="108" fill="url(#b)"/>'


def bars(cols, only=None, scale=1.0):
    g = ''
    for i, ((x, h), c) in enumerate(zip(BARS, cols)):
        if only is not None and i != only:
            continue
        g += '<rect x="%s" y="%s" width="%s" height="%s" rx="6" fill="%s"/>' % (x, MID - h / 2, BW, h, c)
    if scale != 1.0:
        g = '<g transform="translate(54 54) scale(%s) translate(-54 -54)">%s</g>' % (scale, g)
    return g


def svg(vb, inner):
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">%s</svg>\n' % (vb, inner)


def rrect(x, y, w, h, r):
    return 'M%s,%s h%s a%s,%s 0 0 1 %s,%s v%s a%s,%s 0 0 1 -%s,%s h-%s a%s,%s 0 0 1 -%s,-%s v-%s a%s,%s 0 0 1 %s,-%s z' % (
        x + r, y, w - 2 * r, r, r, r, r, h - 2 * r, r, r, r, r, w - 2 * r, r, r, r, r, h - 2 * r, r, r, r, r)


def vector(cols, w, vb, trans=None):
    paths = ''.join('        <path android:fillColor="%s" android:pathData="%s"/>\n' % (c, rrect(x, MID - h / 2, BW, h, 6)) for (x, h), c in zip(BARS, cols))
    if trans:
        paths = '    <group android:translateX="%s" android:translateY="%s">\n%s    </group>\n' % (trans[0], trans[1], paths)
    else:
        paths = paths.replace('        <path', '    <path')
    return ('<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    android:width="%sdp" android:height="%sdp" android:viewportWidth="%s" android:viewportHeight="%s">\n%s</vector>\n' % (w, w, vb, vb, paths))


def main(out):
    os.makedirs(out, exist_ok=True)
    W = lambda n, s: open(os.path.join(out, n), 'w').write(s)
    mv = '28 28 52 52'
    W('mark-dark.svg', svg(mv, bars(DARK)))
    W('mark-light.svg', svg(mv, bars(LIGHT)))
    W('mark-mono.svg', svg(mv, bars(BLACK)))
    W('notification-icon.svg', svg(mv, bars(WHITE)))
    icon = lambda inner: svg('0 0 108 108', inner)
    W('ios-icon-default.svg', icon(DEFS + BGRECTS + bars(DARK, scale=1.12)))
    W('ios-icon-dark.svg', icon('<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A2A38"/><stop offset="1" stop-color="#12121A"/></linearGradient></defs><rect width="108" height="108" fill="url(#a)"/>' + bars(DARK, scale=1.12)))
    W('ios-icon-tinted.svg', icon('<rect width="108" height="108" fill="#000"/>' + bars(TINT, scale=1.12)))
    W('ios-layer-background.svg', icon(DEFS + BGRECTS))
    for i, n in enumerate(('ios-layer-tone-1-fundamental.svg', 'ios-layer-tone-2-middle.svg', 'ios-layer-tone-3-top.svg')):
        W(n, icon(bars(DARK, only=i, scale=1.12)))
    W('android-background.svg', icon(DEFS + BGRECTS))
    W('android-foreground.svg', icon(bars(DARK)))
    W('android-monochrome.svg', icon(bars(WHITE)))
    W('ic_launcher_foreground.xml', vector(DARK, 108, 108))
    W('ic_launcher_monochrome.xml', vector(WHITE, 108, 108))
    W('ic_stat_overtone.xml', vector(WHITE, 24, 52, trans=(-28, -28)))
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print('playwright missing: SVG and XML written, PNG skipped')
        return
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        for name, px, outn in (('ios-icon-default.svg', 1024, 'ios-icon-default-1024.png'), ('ios-icon-dark.svg', 1024, 'ios-icon-dark-1024.png'),
                               ('ios-icon-tinted.svg', 1024, 'ios-icon-tinted-1024.png'), ('ios-icon-default.svg', 512, 'play-store-icon-512.png')):
            pg = b.new_page(viewport={'width': px, 'height': px})
            pg.goto('file://' + os.path.abspath(os.path.join(out, name)))
            pg.wait_for_timeout(200)
            pg.screenshot(path=os.path.join(out, outn))
            pg.close()
        b.close()


if __name__ == '__main__':
    main(sys.argv[1])
