import math, os, json, functools, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else '/mnt/user-data/outputs/musicdesign/project'

DARK = dict(bg='#0E0E14', surface='#17171F', surface2='#21212B', surface3='#2B2B37', ink='#E8E6F2', ink2='#BDBACB', ink3='#8C899C',
            primary='#B7A9FF', onPrimary='#1D0F66', tint='#3A2C94', onTint='#E3DEFF', hair='rgba(255,255,255,.08)',
            outline='#3A3A48', tidal='#4DD6E3', yt='#FF8A8E', local='#7FD79B',
            glass='rgba(40,40,56,.50)', glassBorder='rgba(255,255,255,.16)', hl='rgba(255,255,255,.15)', seg='rgba(255,255,255,.18)',
            track='rgba(255,255,255,.22)', tintA=.55, danger='#FF8A8E')
LIGHT = dict(bg='#F7F6FB', surface='#ECEAF4', surface2='#E1DEEC', surface3='#D6D3E3', ink='#14131C', ink2='#464455', ink3='#5F5D72',
             primary='#5B45D6', onPrimary='#FFFFFF', tint='#E3DEFF', onTint='#1D0F66', hair='rgba(20,19,28,.08)',
             outline='#CFCBDD', tidal='#0FA3B1', yt='#E5484D', local='#3E8E5A',
             glass='rgba(255,255,255,.60)', glassBorder='rgba(255,255,255,.9)', hl='rgba(91,69,214,.13)', seg='#FFFFFF',
             track='rgba(20,19,28,.18)', tintA=.38, danger='#B3261E')

FONT = "font-family:'Figtree',system-ui,sans-serif;"
MONOF = "font-family:'IBM Plex Mono',ui-monospace,monospace;"
EL = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;'

PLAT = 'ios'
C = DARK
THEME = 'dark'
PRE = 'Ios'
UID = 0


def uid():
    global UID
    UID += 1
    return 'k%d' % UID


def IOS():
    return PLAT == 'ios'


# ---------------------------------------------------------------- icons
ICONS = {
    'search': '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    'house': '<path d="M4 11.5 12 4.5l8 7M6 10v9.5h4.5v-5h3v5H18V10"/>',
    'house-fill': '<path d="M12 3.6 3.4 11.2 4.6 12.5 5.5 11.7V20.5h5.2v-5.4h2.6v5.4h5.2V11.7l.9.8 1.2-1.3z" fill="currentColor" stroke="none"/>',
    'library': '<rect x="3.8" y="5" width="4.4" height="14.5" rx="1.2"/><rect x="10" y="5" width="4.4" height="14.5" rx="1.2"/><path d="M16.3 6.8l3.9-1.1 3 12.2-3.9 1.1z" transform="translate(-1.2 0)"/>',
    'library-fill': '<rect x="3.8" y="5" width="4.4" height="14.5" rx="1.2" fill="currentColor"/><rect x="10" y="5" width="4.4" height="14.5" rx="1.2" fill="currentColor"/><path d="M16.3 6.8l3.9-1.1 3 12.2-3.9 1.1z" transform="translate(-1.2 0)" fill="currentColor"/>',
    'gear': '<circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="8.6" stroke-width="2.6" stroke-dasharray="2.25 2.25"/>',
    'gear-fill': '<circle cx="12" cy="12" r="6.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2.6" fill="#000" fill-opacity=".45" stroke="none"/><circle cx="12" cy="12" r="8.6" stroke-width="2.6" stroke-dasharray="2.25 2.25"/>',
    'play': '<path d="M8 5.6v12.8a.8.8 0 0 0 1.2.7l10.4-6.4a.8.8 0 0 0 0-1.4L9.2 4.9A.8.8 0 0 0 8 5.6z" fill="currentColor" stroke="none"/>',
    'pause': '<rect x="6.2" y="5" width="4.2" height="14" rx="1.3" fill="currentColor" stroke="none"/><rect x="13.6" y="5" width="4.2" height="14" rx="1.3" fill="currentColor" stroke="none"/>',
    'next': '<path d="M5.5 6.3v11.4a.8.8 0 0 0 1.2.7l8-5.7a.8.8 0 0 0 0-1.3l-8-5.7a.8.8 0 0 0-1.2.6z" fill="currentColor" stroke="none"/><rect x="16.6" y="5.4" width="2.4" height="13.2" rx="1.2" fill="currentColor" stroke="none"/>',
    'prev': '<g transform="translate(24 0) scale(-1 1)"><path d="M5.5 6.3v11.4a.8.8 0 0 0 1.2.7l8-5.7a.8.8 0 0 0 0-1.3l-8-5.7a.8.8 0 0 0-1.2.6z" fill="currentColor" stroke="none"/><rect x="16.6" y="5.4" width="2.4" height="13.2" rx="1.2" fill="currentColor" stroke="none"/></g>',
    'shuffle': '<path d="M3 7h3.5c5 0 5 10 10 10H20M3 17h3.5c1.8 0 3-.9 4-2.2M13 9.2c1-1.3 2.2-2.2 4-2.2H20M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5"/>',
    'repeat': '<path d="M5 11V9.5A2.5 2.5 0 0 1 7.5 7H19M16 4l3 3-3 3M19 13v1.5a2.5 2.5 0 0 1-2.5 2.5H5M8 14l-3 3 3 3"/>',
    'heart': '<path d="M12 19.8s-7.5-4.5-7.5-9.9A4.2 4.2 0 0 1 12 7.5a4.2 4.2 0 0 1 7.5 2.4c0 5.400-7.500 9.900-7.500 9.900z"/>',
    'heart-fill': '<path d="M12 19.8s-7.5-4.5-7.5-9.9A4.2 4.2 0 0 1 12 7.5a4.2 4.2 0 0 1 7.5 2.4c0 5.400-7.500 9.900-7.500 9.900z" fill="currentColor"/>',
    'plus': '<path d="M12 5v14M5 12h14"/>',
    'dots-v': '<circle cx="12" cy="5.5" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.5" fill="currentColor" stroke="none"/>',
    'dots-h': '<circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
    'chev-down': '<path d="M6 9.5l6 6 6-6"/>',
    'chev-right': '<path d="M9.5 6l6 6-6 6"/>',
    'chev-left': '<path d="M14.5 6l-6 6 6 6"/>',
    'download': '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14"/>',
    'downloaded': '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.3l2.4 2.4 4.6-5"/>',
    'queue': '<path d="M4 7h11M4 12h8M4 17h6"/><path d="M16 12.6v6l5-3z" fill="currentColor"/>',
    'speaker': '<rect x="7" y="3.5" width="10" height="17" rx="2.5"/><circle cx="12" cy="14.5" r="2.6"/><circle cx="12" cy="8" r=".9" fill="currentColor"/>',
    'quote': '<path d="M8 8.5c-2 0-3 1.2-3 3s1 2.8 2.5 2.8c.3 0 .6-.1.8-.2-.2 1.2-1 2-2.3 2.4M17 8.5c-2 0-3 1.2-3 3s1 2.8 2.5 2.8c.3 0 .6-.1.8-.2-.2 1.2-1 2-2.3 2.4"/>',
    'radio': '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
    'drag': '<circle cx="9" cy="7" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="7" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="17" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="17" r="1.4" fill="currentColor" stroke="none"/>',
    'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    'clock': '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    'note': '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
    'sort': '<path d="M7 5v14M4 16l3 3 3-3M17 19V5M14 8l3-3 3 3"/>',
    'x': '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    'person': '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    'disc': '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.4"/>',
    'sparkle': '<path d="M12 4l1.9 5.1L19 11l-5.1 1.9L12 18l-1.9-5.1L5 11l5.1-1.9z"/>',
    'palette': '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor"/>',
    'wave': '<path d="M3 12h2.5M8 8v8M11 5v14M14 9v6M17 7v10M20 12h1"/>',
    'cloud-off': '<path d="M7 18.5h9.500a3.500 3.500 0 0 0 .6-6.950 5 5 0 0 0-9.600-1A4.500 4.500 0 0 0 7 18.500z"/>',
    'folder': '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.500a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    'lock': '<rect x="5.500" y="10.500" width="13" height="9" rx="2.500"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>',
    'share': '<path d="M12 15V4M8 7.500l4-4 4 4M6.500 11H6a1.500 1.500 0 0 0-1.500 1.500v6A1.500 1.500 0 0 0 6 20h12a1.500 1.500 0 0 0 1.500-1.500v-6A1.500 1.500 0 0 0 18 11h-.5"/>',
    'playlist': '<path d="M4 7h11M4 12h11M4 17h6M18 11v7"/><circle cx="16" cy="18" r="2"/>',
    'aa': '<path d="M3.500 18l4.500-12 4.500 12M5.200 14h5.600M15 18v-5a2.300 2.300 0 0 1 4.500 0v5M15 15.500h4.500"/>',
    'arrow-up-right': '<path d="M8 16l8-8M9 8h7v7"/>',
}


ICONS['search-fill'] = '<g stroke-width="2.6">' + ICONS['search'] + '</g>'


def ic(name, size=24, col=None, sw=1.7, ex=''):
    col = col or C['ink']
    return ('<svg width="%d" height="%d" viewBox="0 0 24 24" fill="none" stroke="%s" stroke-width="%s" stroke-linecap="round" '
            'stroke-linejoin="round" style="flex-shrink:0;display:block;color:%s;%s" aria-hidden="true">%s</svg>'
            % (size, size, col, sw, col, ex, ICONS[name]))


# ---------------------------------------------------------------- basic builders
def T(txt, size=15, w=500, col=None, ex=''):
    return '<div style="font-size:%spx;font-weight:%s;color:%s;line-height:1.25;%s">%s</div>' % (size, w, col or C['ink'], ex, txt)


def MONO(txt, size=12, col=None, ex=''):
    return '<div style="%sfont-size:%spx;font-weight:500;color:%s;line-height:1.2;%s">%s</div>' % (MONOF, size, col or C['ink3'], ex, txt)


def FX(kids, d='row', gap=0, ai='center', jc='flex-start', ex=''):
    k = ''.join(kids) if isinstance(kids, (list, tuple)) else kids
    return '<div style="display:flex;flex-direction:%s;gap:%spx;align-items:%s;justify-content:%s;%s">%s</div>' % (d, gap, ai, jc, ex, k)


def COL(kids, gap=0, ai='stretch', jc='flex-start', ex=''):
    return FX(kids, 'column', gap, ai, jc, ex)


def pad(x, l=20, r=20, t=0, b=0, ex=''):
    return '<div style="padding:%dpx %dpx %dpx %dpx;box-sizing:border-box;%s">%s</div>' % (t, r, b, l, ex, x)


def A(h, inner, label='', ex=''):
    lab = ' aria-label="%s"' % label if label else ''
    return '<a href="%s"%s style="display:flex;text-decoration:none;color:inherit;%s">%s</a>' % (h, lab, ex, inner)


def href(name):
    if THEME != 'dark':
        return '#'
    return '%s%s.dc.html' % (PRE, name)


# ---------------------------------------------------------------- artwork
PALS = [
    ('#1B2559', '#FF7A59', '#FFC857', '#6C8CFF'),
    ('#3B1D4F', '#FF5FA2', '#FFB86B', '#9A7BFF'),
    ('#12383A', '#3EE0C5', '#F4E285', '#2B8CA3'),
    ('#4A2A1B', '#F59E4B', '#F2D6A2', '#C9573A'),
    ('#1D3B2A', '#9BE28C', '#F5F0C8', '#3C8F63'),
    ('#2C2C3A', '#E8E6F2', '#8C7BFF', '#FF8A8E'),
    ('#5A1E2E', '#FF9A8B', '#FFD7A8', '#C23B5E'),
    ('#0F2F57', '#7FD3FF', '#FFFFFF', '#3E7BFA'),
]


def cover_inner(i, style=None):
    bg, a, b, c = PALS[i % len(PALS)]
    s = (i % 8) if style is None else style
    o = '<rect width="100" height="100" fill="%s"/>' % bg
    if s == 0:
        o += '<circle cx="50" cy="50" r="27" fill="%s"/>' % a
        for y, h in ((54, 2.4), (61, 3.4), (68, 4.6)):
            o += '<rect x="20" y="%s" width="60" height="%s" fill="%s"/>' % (y, h, bg)
        o += '<rect y="74" width="100" height="26" fill="%s" opacity=".6"/><circle cx="50" cy="50" r="27" fill="none"/>' % c
        o += '<rect y="78" width="100" height="2" fill="%s"/><rect y="84" width="100" height="1.5" fill="%s"/>' % (b, b)
    elif s == 1:
        o += '<path d="M8 92a42 42 0 0 1 84 0z" fill="%s"/><path d="M22 92a28 28 0 0 1 56 0z" fill="%s"/><path d="M36 92a14 14 0 0 1 28 0z" fill="%s"/>' % (a, b, c)
    elif s == 2:
        o += '<circle cx="38" cy="40" r="30" fill="%s"/><circle cx="64" cy="60" r="28" fill="%s" opacity=".9"/><circle cx="46" cy="72" r="16" fill="%s" opacity=".95"/>' % (a, b, c)
    elif s == 3:
        for gx in range(5):
            for gy in range(5):
                r = 2.2 + ((gx * 3 + gy * 2) % 5) * 1.1
                o += '<circle cx="%d" cy="%d" r="%.1f" fill="%s"/>' % (10 + gx * 20, 10 + gy * 20, r, (a, b, c)[(gx + gy) % 3])
    elif s == 4:
        o += '<polygon points="0,60 100,8 100,36 0,88" fill="%s"/><polygon points="0,88 100,36 100,58 0,110" fill="%s"/><circle cx="76" cy="22" r="11" fill="%s"/>' % (a, b, c)
    elif s == 5:
        o += '<circle cx="68" cy="30" r="13" fill="%s"/><polygon points="0,100 0,62 28,36 52,66 74,44 100,70 100,100" fill="%s" opacity=".9"/><polygon points="0,100 0,80 22,60 46,82 70,64 100,86 100,100" fill="%s"/>' % (b, c, a)
    elif s == 6:
        for k, col in enumerate((a, b, c)):
            y = 34 + k * 20
            o += '<path d="M0 %d Q 12.5 %d 25 %d T 50 %d T 75 %d T 100 %d V100 H0 z" fill="%s"/>' % (y, y - 12, y, y, y, y, col)
    else:
        for k, r in enumerate((40, 30, 20)):
            o += '<circle cx="50" cy="50" r="%d" fill="none" stroke="%s" stroke-width="3"/>' % (r, (a, b, c)[k])
        o += '<circle cx="50" cy="50" r="5" fill="%s"/>' % a
    return o


def px(v):
    return v if isinstance(v, str) else '%dpx' % v


def rr(size, k=0.18):
    return round(size * (k if IOS() else k * 1.3))


def cv(i, w, h=None, r=0, style=None, ex=''):
    h = w if h is None else h
    return ('<div style="width:%s;height:%s;border-radius:%spx;overflow:hidden;flex-shrink:0;%s"><svg viewBox="0 0 100 100" width="100%%" height="100%%" '
            'preserveAspectRatio="xMidYMid slice" style="display:block" aria-hidden="true">%s</svg></div>' % (px(w), px(h), r, ex, cover_inner(i, style)))


@functools.lru_cache(maxsize=None)
def cookie_d(n=9, a=0.06, R=47, pts=90):
    d = []
    for k in range(pts):
        th = 2 * math.pi * k / pts
        r = R * (1 + a * math.cos(n * th)) / (1 + a)
        d.append('%.1f %.1f' % (50 + r * math.cos(th), 50 + r * math.sin(th)))
    return 'M' + ' L'.join(d) + 'Z'


def cookie(i, size, n=9, a=0.06, style=None):
    k = uid()
    return ('<svg width="%d" height="%d" viewBox="0 0 100 100" style="flex-shrink:0;display:block" aria-hidden="true"><defs><clipPath id="%s"><path d="%s"/></clipPath></defs>'
            '<g clip-path="url(#%s)">%s</g></svg>' % (size, size, k, cookie_d(n, a), k, cover_inner(i, style)))


def avatar(i, size, style=None):
    """artist picture: circle on iOS, 9-lobe cookie on Android"""
    if IOS():
        return cv(i, size, r=size // 2, style=style)
    return cookie(i, size, 9, 0.055, style)


def shape(size, fill, inner, n=9, a=0.05):
    if IOS():
        return '<div style="width:%dpx;height:%dpx;border-radius:50%%;background:%s;display:flex;align-items:center;justify-content:center;flex-shrink:0">%s</div>' % (size, size, fill, inner)
    return ('<div style="position:relative;width:%dpx;height:%dpx;flex-shrink:0"><svg width="%d" height="%d" viewBox="0 0 100 100" style="position:absolute;left:0;top:0" aria-hidden="true">'
            '<path d="%s" fill="%s"/></svg><div style="position:absolute;left:0;top:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center">%s</div></div>'
            % (size, size, size, size, cookie_d(n, a), fill, inner))


# ---------------------------------------------------------------- tokens-level components
SRC = {'T': 'tidal', 'Y': 'yt', 'L': 'local'}
SRCNAME = {'T': 'Tidal', 'Y': 'YouTube Music', 'L': 'Local'}


def badge(s, on=True, size=16):
    col = C[SRC[s]]
    base = 'width:%dpx;height:%dpx;border-radius:%.1fpx;font-size:%dpx;font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-sizing:border-box;line-height:1;' % (size, size, size * 0.32, round(size * 0.62))
    if on:
        return '<div style="%sbackground:%s;color:#0E0E14">%s</div>' % (base, col, s)
    return '<div style="%sborder:1.5px solid %s;color:%s">%s</div>' % (base, col, C['ink2'], s)


def badges(spec, size=16):
    # spec like 'T' or 'Ty' : uppercase = filled (plays), lowercase = outlined (fallback)
    return FX([badge(ch.upper(), ch.isupper(), size) for ch in spec], gap=3)


def dot(s, size=8):
    return '<div style="width:%dpx;height:%dpx;border-radius:50%%;background:%s;flex-shrink:0"></div>' % (size, size, C[SRC[s]])


def qp(txt, size=10.5):
    return '<div style="%sfont-size:%spx;font-weight:500;padding:2px 6px;border-radius:6px;background:%s;color:%s;line-height:1.3;white-space:nowrap">%s</div>' % (MONOF, size, C['tint'], C['onTint'], txt)


def glass(extra=''):
    return ('background:%s;backdrop-filter:blur(26px) saturate(180%%);-webkit-backdrop-filter:blur(26px) saturate(180%%);border:1px solid %s;'
            'box-shadow:0 10px 30px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.22);%s' % (C['glass'], C['glassBorder'], extra))


def ibtn(name, size=44, label='', h=None, over_art=False, ico=None, col=None):
    """round icon button: glass on iOS, tonal on Android"""
    ico = ico or round(size * 0.5)
    col = col or C['ink']
    if IOS():
        st = glass('') if True else ''
        inner = '<div style="width:%dpx;height:%dpx;border-radius:50%%;display:flex;align-items:center;justify-content:center;flex-shrink:0;%s">%s</div>' % (size, size, st, ic(name, ico, col))
    else:
        bg = 'rgba(14,14,20,.45)' if over_art else C['surface2']
        inner = '<div style="width:%dpx;height:%dpx;border-radius:50%%;background:%s;display:flex;align-items:center;justify-content:center;flex-shrink:0">%s</div>' % (size, size, bg, ic(name, ico, col))
    return A(h, inner, label) if h else inner


def header(title, btns=()):
    top = 60 if IOS() else 52
    tsize, tw, tls = (34, 800, '-.8px') if IOS() else (32, 700, '-.5px')
    b = FX([ibtn(n, 44 if IOS() else 44, lab, h) for n, lab, h in btns], gap=10)
    return pad(FX([T(title, tsize, tw, ex='letter-spacing:%s;line-height:1.1' % tls), b], jc='space-between', ex='height:48px'), t=top)


def sec(title, action='Show all', top=26):
    if IOS():
        left = FX([T(title, 21, 700, ex='letter-spacing:-.3px'), ic('chev-right', 18, C['ink3'], 2.2)], gap=2)
        right = ''
    else:
        left = T(title, 20, 600, ex='letter-spacing:-.2px')
        right = T(action, 14, 600, C['primary'])
    return pad(FX([left, right], jc='space-between'), t=top, b=12)


def scope(active='All'):
    items = [('All', None), ('Tidal', 'T'), ('YouTube', 'Y'), ('Local', 'L')]
    if IOS():
        out = []
        for name, s in items:
            on = name == active
            lead = ''
            if s:
                lead = dot(s, 7)
            else:
                lead = FX([dot('T', 6), dot('Y', 6), dot('L', 6)], gap=-1, ex='')
            st = 'flex:1;height:34px;border-radius:17px;display:flex;align-items:center;justify-content:center;gap:6px;'
            if on:
                st += 'background:%s;box-shadow:0 1px 6px rgba(0,0,0,.18);' % C['seg']
            out.append('<div style="%s">%s%s</div>' % (st, lead, T(name, 13.5, 600 if on else 500, C['ink'] if on else C['ink2'])))
        return pad('<div style="display:flex;padding:3px;border-radius:20px;%s">%s</div>' % (glass(), ''.join(out)), t=14)
    out = []
    for name, s in items:
        on = name == active
        lead = ic('check', 16, C['onTint'], 2.2) if on else (dot(s, 8) if s else FX([dot('T', 6), dot('Y', 6), dot('L', 6)], gap=2))
        st = 'height:36px;border-radius:12px;display:flex;align-items:center;gap:6px;padding:0 12px;box-sizing:border-box;'
        st += ('background:%s;' % C['tint']) if on else ('border:1px solid %s;' % C['outline'])
        out.append('<div style="%s">%s%s</div>' % (st, lead, T(name, 13.5, 600, C['onTint'] if on else C['ink2'])))
    return pad(FX(out, gap=8), t=14)


# ---------------------------------------------------------------- rows
def eq(col):
    return '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="9" width="3" height="8" rx="1.5" fill="%s"/><rect x="8.5" y="3" width="3" height="14" rx="1.5" fill="%s"/><rect x="14" y="6" width="3" height="11" rx="1.5" fill="%s"/></svg>' % (col, col, col)


def trow(ci, title, sub, bd='', dur='3:41', now=False, num=None, cs=48, style=None, more=True, lead_pad=0, trail='more'):
    if num is None:
        lead = cv(ci, cs, r=rr(cs, .2), style=style)
    else:
        lead = FX(eq(C['primary']) if now else MONO(num, 13, C['ink3']), jc='center', ex='width:28px;flex-shrink:0')
    tcol = C['primary'] if now else C['ink']
    subline = FX([bd, T(sub, 13, 500, C['ink2'], EL)], gap=6, ex='min-width:0') if bd else T(sub, 13, 500, C['ink2'], EL)
    mid = COL([T(title, 15.5, 600, tcol, EL), subline], gap=3, ex='flex:1;min-width:0')
    tr = {'more': ic('dots-v', 20, C['ink3']), 'drag': ic('drag', 22, C['ink3']), 'none': ''}[trail if more else 'none']
    right = FX([MONO(dur, 12, C['ink3']), tr] if tr else [MONO(dur, 12, C['ink3'])], gap=6)
    return FX([lead, mid, right], gap=12, ex='min-width:0')


def group(rows, py=6):
    if IOS():
        return ''.join('<div style="padding:%dpx 20px">%s</div>' % (py, r) for r in rows)
    n = len(rows)
    out = []
    for k, r in enumerate(rows):
        tl = 24 if k == 0 else 8
        bl = 24 if k == n - 1 else 8
        out.append('<div style="background:%s;border-radius:%dpx %dpx %dpx %dpx;padding:10px 14px">%s</div>' % (C['surface'], tl, tl, bl, bl, r))
    return '<div style="display:flex;flex-direction:column;gap:2px;padding:0 16px">%s</div>' % ''.join(out)


def setgroup(rows):
    """settings card group (card on iOS with hairlines, tonal segments on Android)"""
    if IOS():
        out = []
        for k, r in enumerate(rows):
            sep = '' if k == len(rows) - 1 else 'border-bottom:1px solid %s;' % C['hair']
            out.append('<div style="padding:11px 16px;%s">%s</div>' % (sep, r))
        return '<div style="margin:0 20px;border-radius:24px;background:%s;overflow:hidden">%s</div>' % (C['surface'], ''.join(out))
    return group(rows)


def label(txt, top=22):
    return pad(T(txt, 13, 700, C['ink3'], 'letter-spacing:.06em;text-transform:uppercase'), t=top, b=10, l=24 if not IOS() else 28)


def toggle(on=True):
    if IOS():
        return ('<div style="width:51px;height:31px;border-radius:16px;background:%s;position:relative;flex-shrink:0"><div style="position:absolute;top:2px;%s:2px;width:27px;height:27px;border-radius:50%%;background:#fff;box-shadow:0 2px 5px rgba(0,0,0,.3)"></div></div>'
                % (C['primary'] if on else C['surface3'], 'right' if on else 'left'))
    if on:
        return ('<div style="width:52px;height:32px;border-radius:16px;background:%s;position:relative;flex-shrink:0"><div style="position:absolute;top:4px;right:4px;width:24px;height:24px;border-radius:50%%;background:%s;display:flex;align-items:center;justify-content:center">%s</div></div>'
                % (C['primary'], C['onPrimary'], ic('check', 14, C['primary'], 3)))
    return ('<div style="width:52px;height:32px;border-radius:16px;background:%s;border:2px solid %s;box-sizing:border-box;position:relative;flex-shrink:0"><div style="position:absolute;top:6px;left:6px;width:16px;height:16px;border-radius:50%%;background:%s"></div></div>'
            % (C['surface'], C['outline'], C['ink3']))


# ---------------------------------------------------------------- cards
def acard(ci, title, sub, size=136, bd=None, style=None):
    r = rr(size, .13)
    art = cv(ci, size, r=r, style=style)
    if bd:
        art = '<div style="position:relative;width:%dpx;height:%dpx;flex-shrink:0">%s<div style="position:absolute;left:8px;bottom:8px">%s</div></div>' % (size, size, art, badges(bd, 18))
    return COL([art, T(title, 14, 600, ex=EL), T(sub, 12.5, 500, C['ink2'], EL)], gap=3, ex='width:%dpx;flex-shrink:0' % size)


def acircle(ci, name, size=92, style=None):
    return COL([avatar(ci, size, style), T(name, 13, 600, ex=EL + 'text-align:center;width:%dpx' % size)], gap=8, ai='center', ex='flex-shrink:0')


def mixcard(ci, title, sub, size=164, style=None):
    r = rr(size, .13)
    art = ('<div style="position:relative;width:%dpx;height:%dpx;border-radius:%dpx;overflow:hidden;flex-shrink:0">%s'
           '<div style="position:absolute;left:0;top:0;right:0;bottom:0;background:linear-gradient(to top,rgba(0,0,0,.62),rgba(0,0,0,0) 62%%)"></div>'
           '<div style="position:absolute;left:14px;bottom:12px;right:12px;color:#fff;font-size:20px;font-weight:800;line-height:1.08;letter-spacing:-.4px">%s</div></div>'
           % (size, size, r, cv(ci, '100%', '100%', style=style, ex='position:absolute;left:0;top:0'), title))
    return COL([art, T(sub, 12.5, 500, C['ink2'], EL)], gap=6, ex='width:%dpx;flex-shrink:0' % size)


def rail(items, gap=12):
    return '<div style="display:flex;gap:%dpx;padding:0 20px;overflow:hidden">%s</div>' % (gap, ''.join(items))


def tile(left, title, s=None):
    r = 16 if IOS() else 20
    d = dot(s, 7) if s else ''
    return ('<div style="display:flex;align-items:center;gap:10px;background:%s;border-radius:%dpx;overflow:hidden;height:56px;padding-right:12px;min-width:0">%s'
            '<div style="flex:1;min-width:0;font-size:13.5px;font-weight:600;line-height:1.2;color:%s;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">%s</div>%s</div>'
            % (C['surface'], r, left, C['ink'], title, d))


def icontile(icon):
    return '<div style="width:56px;height:56px;flex-shrink:0;background:linear-gradient(135deg,%s,%s);display:flex;align-items:center;justify-content:center">%s</div>' % (C['primary'], C['tint'], ic(icon, 24, C['onPrimary'] if THEME == 'dark' else '#fff', 1.8))


# ---------------------------------------------------------------- chrome
TABLINK = {'Search': 'SearchStart'}
TABS = [('Home', 'Home', 'house'), ('Search', 'Search', 'search'), ('Library', 'Library', 'library'), ('Settings', 'Settings', 'gear')]


def tabbar(active):
    if IOS():
        items = []
        for key, lab, icon in TABS:
            on = key == active
            col = C['primary'] if on else C['ink2']
            st = 'flex:1;height:52px;border-radius:26px;flex-direction:column;align-items:center;justify-content:center;gap:2px;'
            if on:
                st += 'background:%s;' % C['hl']
            items.append(A(href(TABLINK.get(key, key)), ic(icon + ('-fill' if on else ''), 24, col, 1.7) + T(lab, 10.5, 600, col), lab, st))
        return '<div style="position:absolute;left:16px;right:16px;bottom:20px;height:64px;border-radius:32px;padding:6px;box-sizing:border-box;display:flex;%s">%s</div>' % (glass(), ''.join(items))
    items = []
    for key, lab, icon in TABS:
        on = key == active
        ind = '<div style="width:64px;height:32px;border-radius:16px;background:%s;display:flex;align-items:center;justify-content:center">%s</div>' % (
            C['tint'] if on else 'transparent', ic(icon + ('-fill' if on else ''), 24, C['onTint'] if on else C['ink2'], 1.8))
        items.append(A(href(TABLINK.get(key, key)), ind + T(lab, 12, 600 if on else 500, C['ink'] if on else C['ink2']), lab, 'flex:1;flex-direction:column;align-items:center;gap:4px;padding-top:12px'))
    return '<div style="position:absolute;left:0;right:0;bottom:0;height:80px;background:%s;display:flex;box-sizing:border-box;border-top:1px solid %s">%s</div>' % (C['surface'], C['hair'], ''.join(items))


def mini():
    cs = 42 if IOS() else 46
    if IOS():
        art = cv(0, cs, r=12)
        body = FX([art, COL([T('Harbour Lights', 14.5, 600, ex=EL), T('Night Ferry', 12.5, 500, C['ink2'], EL)], gap=2, ex='flex:1;min-width:0'),
                   ic('pause', 26, C['ink']), ic('next', 26, C['ink'])], gap=12, ex='padding:0 18px 0 8px;height:100%;box-sizing:border-box')
        return A(href('NowPlaying'), '<div style="width:100%%;height:100%%;border-radius:29px;overflow:hidden;%s">%s</div>' % (glass(), body), 'Open now playing',
                 'position:absolute;left:16px;right:16px;bottom:94px;height:58px')
    art = cookie(0, cs, 8, 0.05)
    play = shape(44, C['primary'], ic('pause', 22, C['onPrimary']), 8, 0.05)
    body = ('<div style="position:relative;width:100%%;height:100%%;border-radius:24px;background:%s;overflow:hidden">'
            '<div style="display:flex;align-items:center;gap:12px;padding:0 14px 0 10px;height:100%%;box-sizing:border-box">%s%s%s%s</div>'
            '<div style="position:absolute;left:16px;right:16px;bottom:5px;height:3px;border-radius:2px;background:%s"><div style="width:38%%;height:3px;border-radius:2px;background:%s"></div></div></div>'
            % (C['surface2'], art, COL([T('Harbour Lights', 15, 600, ex=EL), T('Night Ferry', 13, 500, C['ink2'], EL)], gap=2, ex='flex:1;min-width:0;padding-bottom:4px'), play, ic('next', 26, C['ink']), C['hair'].replace('.08', '.14'), C['primary']))
    return A(href('NowPlaying'), body, 'Open now playing', 'position:absolute;left:12px;right:12px;bottom:88px;height:64px')


def chrome(active, with_mini=True):
    fade = ''
    if IOS():
        fade = '<div style="position:absolute;left:0;right:0;bottom:0;height:190px;background:linear-gradient(to bottom,rgba(0,0,0,0),%s 78%%);pointer-events:none"></div>' % C['bg']
    return fade + (mini() if with_mini else '') + tabbar(active)


def root(inner):
    return ('<div style="position:relative;width:390px;height:844px;overflow:hidden;background:%s;color:%s;%s">%s</div>' % (C['bg'], C['ink'], FONT, inner))


def body(inner, ex=''):
    return '<div style="position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;%s">%s</div>' % (ex, inner)


def tinted(alpha_scale=1.0, col='#4663D8', h=520):
    return '<div style="position:absolute;left:0;top:0;right:0;height:%dpx;background:linear-gradient(to bottom,%s,rgba(0,0,0,0))"></div>' % (h, rgba(col, C['tintA'] * alpha_scale))


def rgba(hexcol, a):
    h = hexcol.lstrip('#')
    return 'rgba(%d,%d,%d,%.2f)' % (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


# ---------------------------------------------------------------- buttons
def btn_group(items, h=52):
    """items: list of (kind, label|None, icon, flex)  kind: p primary, t tonal"""
    out = []
    n = len(items)
    for k, (kind, lab, icon, flex) in enumerate(items):
        bg, fg = (C['primary'], C['onPrimary']) if kind == 'p' else (C['tint'], C['onTint'])
        if IOS():
            if kind == 'p':
                inner = FX([ic(icon, 22, fg)] + ([T(lab, 16, 700, fg)] if lab else []), gap=8, jc='center', ex='height:%dpx;border-radius:%dpx;background:%s;flex:%s' % (h, h // 2, bg, flex))
            else:
                inner = '<div style="width:%dpx;height:%dpx;border-radius:50%%;display:flex;align-items:center;justify-content:center;flex-shrink:0;%s">%s</div>' % (h, h, glass(), ic(icon, 22, C['ink']))
            out.append(inner)
        else:
            tl = h // 2 if k == 0 else 8
            br = h // 2 if k == n - 1 else 8
            rad = '%dpx %dpx %dpx %dpx' % (tl, br, br, tl)
            w = 'flex:%s' % flex if flex else 'width:%dpx;flex-shrink:0' % (h + 4)
            out.append(FX([ic(icon, 22, fg)] + ([T(lab, 16, 700, fg)] if lab else []), gap=8, jc='center', ex='height:%dpx;border-radius:%s;background:%s;%s' % (h, rad, bg, w)))
    return FX(out, gap=10 if IOS() else 3)


# ================================================================ SCREENS
def s_home():
    hd = header('Home', [('clock', 'Recently played', '#'), ('person', 'Account', href('Settings'))])
    tiles = [
        tile(icontile('heart-fill'), 'Liked songs', None),
        tile(cv(1, 56, style=3), 'My Daily Discovery', 'T'),
        tile(cv(5, 56), 'Night Ferry radio', 'Y'),
        tile(icontile('downloaded'), 'Downloads', 'L'),
        tile(cv(2, 56, style=6), 'My New Arrivals', 'T'),
        tile(cv(4, 56), 'Added this week', 'L'),
    ]
    grid = pad('<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">%s</div>' % ''.join(tiles), t=18)
    r1 = rail([acard(0, 'Harbour Lights', 'Night Ferry', 136, 'Ty'), acard(1, 'Slow Weather', 'Marlowe Vane', 136, 'Y'),
               acard(2, 'Salt &amp; Static', 'Low Tide Club', 136, 'TL'), acard(3, 'Golden Hour', 'Saffron Hill', 136, 'T')])
    r2 = rail([mixcard(1, 'My Daily Discovery', 'Fresh finds, every day', 164, 3), mixcard(6, 'My Mix 1', 'Marlowe Vane, Saffron Hill', 164, 2),
               mixcard(7, 'New arrivals', 'From your sources', 164, 7)])
    return root(body(COL([hd, scope('All'), grid, sec('Jump back in'), r1, sec('Made for you'), r2], ex='')) + chrome('Home'))


def s_search():
    if IOS():
        field = pad('<div style="height:48px;border-radius:24px;display:flex;align-items:center;gap:10px;padding:0 16px;box-sizing:border-box;%s">%s%s<div style="width:2px;height:22px;background:%s;margin-left:-6px"></div>%s</div>'
                    % (glass(), ic('search', 20, C['ink2']), T('night fer', 17, 500, ex='flex:0 0 auto'), C['primary'], '<div style="flex:1"></div>' + ic('x', 18, C['ink2'])), t=62)
    else:
        field = pad('<div style="height:56px;border-radius:28px;background:%s;display:flex;align-items:center;gap:14px;padding:0 18px;box-sizing:border-box">%s%s<div style="width:2px;height:24px;background:%s;margin-left:-8px"></div><div style="flex:1"></div>%s</div>'
                    % (C['surface2'], ic('search', 22, C['ink2']), T('night fer', 17, 500, ex='flex:0 0 auto'), C['primary'], ic('x', 22, C['ink2'])), t=54, l=16, r=16)
    sc = scope('All')
    callout = pad(FX([ic('radio', 18, C['ink2']), T('YouTube Music is slow. Showing Tidal and Local first.', 12.5, 500, C['ink2'], 'flex:1;min-width:0'), T('Retry', 13, 700, C['primary'])],
                     gap=10, ex='background:%s;border-radius:14px;padding:9px 14px' % C['surface']), t=12)
    r = 28 if not IOS() else 24
    top = pad(FX([avatar(5, 84, 7), COL([T('Night Ferry', 21, 800, ex='letter-spacing:-.4px'), FX([badges('TYL', 16), T('Artist', 13, 500, C['ink2'])], gap=8),
                                       FX([FX([ic('play', 18, C['onPrimary']), T('Play', 14.5, 700, C['onPrimary'])], gap=6, jc='center', ex='height:38px;padding:0 18px;border-radius:19px;background:%s' % C['primary']),
                                           FX([ic('shuffle', 18, C['onTint'] if not IOS() else C['ink'])], jc='center', ex='height:38px;width:44px;border-radius:19px;background:%s' % (C['tint'] if not IOS() else C['surface3']))], gap=8, ex='margin-top:4px')],
                                      gap=6, ex='flex:1;min-width:0')],
                  gap=16, ex='background:%s;border-radius:%dpx;padding:16px' % (C['surface'] if IOS() else C['surface2'], r)), t=16)
    songs = group([trow(0, 'Harbour Lights', 'Night Ferry · Harbour Lights', badges('Ty', 15)),
                   trow(5, 'Night Ferry', 'Marlowe Vane', badges('Y', 15), '4:05', style=2),
                   trow(4, 'Last Ferry Home', 'Saffron Hill', badges('L', 15), '3:12')])
    albums = rail([acard(0, 'Harbour Lights', 'Night Ferry · 2024', 112), acard(3, 'Night Ferry EP', 'Saffron Hill', 112), acard(6, 'Ferry Songs', 'Various', 112)])
    return root(body(COL([field, sc, callout, top, sec('Songs', top=22), songs, sec('Albums'), albums])) + chrome('Search'))


def s_artist():
    hero = ('<div style="position:absolute;left:0;top:0;right:0;height:372px">%s<div style="position:absolute;left:0;top:0;right:0;bottom:0;background:linear-gradient(to bottom,rgba(0,0,0,.35),rgba(0,0,0,0) 32%%,%s 100%%)"></div></div>'
            % (cv(0, '100%', '100%', style=5), C['bg']))
    top = ('<div style="position:absolute;left:20px;right:20px;top:%dpx;display:flex;justify-content:space-between">%s%s</div>'
           % (60 if IOS() else 52, ibtn('chev-left', 44, 'Back', href('Search'), True, col='#fff' if not IOS() else None), ibtn('dots-h', 44, 'More', '#', True, col='#fff' if not IOS() else None)))
    name = pad(COL([T('Night Ferry', 40, 800, ex='letter-spacing:-1.2px;line-height:1.02'), A(href('ArtistAbout'), FX([T('1.24M monthly listeners', 13.5, 500, C['ink2']), badges('TYL', 16), ic('chev-right', 16, C['ink2'], 2.2)], gap=10), 'About Night Ferry')], gap=8), t=258)
    acts = pad(btn_group([('p', 'Play', 'play', 1), ('t', None, 'shuffle', 0), ('t', None, 'radio', 0), ('t', None, 'plus', 0)], 52 if IOS() else 56), t=18)
    songs = group([trow(0, 'Harbour Lights', 'Harbour Lights', badges('Ty', 15), num='1'),
                   trow(0, 'Glass Tide', 'Harbour Lights', badges('T', 15), '4:12', num='2'),
                   trow(0, 'Lantern Season', 'Harbour Lights', badges('TY', 15), '3:27', num='3')])
    return root(hero + body(COL([name, acts, sec('Top songs', top=22), songs])) + top + chrome('Search'))


def s_album():
    tint = tinted(1.0, '#4663D8', 520)
    top = ('<div style="position:absolute;left:20px;right:20px;top:%dpx;display:flex;justify-content:space-between">%s%s</div>'
           % (60 if IOS() else 52, ibtn('chev-left', 44, 'Back', href('Search')), ibtn('dots-h', 44, 'More', href('TrackMenu'))))
    art = pad('<div style="box-shadow:0 20px 50px rgba(0,0,0,.45);border-radius:%dpx;display:flex">%s</div>' % (rr(208, .1), cv(0, 208, r=rr(208, .1))), t=0, ex='display:flex;justify-content:center')
    meta = COL([T('Harbour Lights', 26, 800, ex='text-align:center;letter-spacing:-.6px'), T('Night Ferry', 17, 600, C['primary'], 'text-align:center'),
                T('Album · 2024 · 12 songs · 48 min', 13, 500, C['ink2'], 'text-align:center'),
                FX([badge('T', True, 18), qp('FLAC 24/96'), badge('Y', False, 18), T('also on YouTube Music', 12, 500, C['ink2'])], gap=8, jc='center', ex='margin-top:4px')], gap=5, ex='margin-top:16px')
    if IOS():
        actions = FX([FX([ibtn('heart', 46), ibtn('download', 46), ibtn('dots-h', 46)], gap=10),
                      FX([ibtn('shuffle', 52), '<div style="width:60px;height:60px;border-radius:50%%;background:%s;display:flex;align-items:center;justify-content:center">%s</div>' % (C['primary'], ic('play', 28, C['onPrimary']))], gap=12)], jc='space-between')
    else:
        actions = FX([FX([ibtn('heart', 48), ibtn('download', 48), ibtn('dots-h', 48)], gap=8),
                      FX([ibtn('shuffle', 52), shape(68, C['primary'], ic('play', 30, C['onPrimary']), 8, 0.05)], gap=10)], jc='space-between')
    actions = pad(actions, t=16)
    tracks = group([trow(0, 'Departures', 'Night Ferry', '', '2:58', num='1', more=False),
                    trow(0, 'Glass Tide', 'Night Ferry', '', '4:12', num='2', more=False),
                    trow(0, 'Harbour Lights', 'Night Ferry', '', '3:41', now=True, num='3', more=False),
                    trow(0, 'Lantern Season', 'Night Ferry', badges('yT', 15), '3:27', num='4', more=False)], py=5)
    return root(tint + body(COL([pad(art, t=112), meta, actions, '<div style="height:12px"></div>', tracks])) + top + chrome('Search'))


def wave_svg(w, until=.38, h=24, amp=3.4):
    n = int(w * until)
    d = 'M0 %d' % (h // 2)
    for x in range(0, n + 1, 2):
        d += ' L%d %.2f' % (x, h / 2 + amp * math.sin(2 * math.pi * x / 20))
    return ('<svg width="%d" height="%d" viewBox="0 0 %d %d" style="display:block" aria-hidden="true"><path d="%s" fill="none" stroke="%s" stroke-width="4" stroke-linecap="round"/>'
            '<path d="M%d %d H%d" stroke="%s" stroke-width="4" stroke-linecap="round"/><rect x="%d" y="1" width="4" height="%d" rx="2" fill="%s"/></svg>'
            % (w, h, w, h, d, C['primary'], n + 10, h // 2, w - 2, C['track'], n + 2, h - 2, C['primary']))


LNK = {}
LAB = {'quote': 'Lyrics', 'speaker': 'Output', 'downloaded': 'Downloaded', 'queue': 'Queue'}


def s_now():
    LNK.update({'quote': href('Lyrics'), 'queue': href('Queue')})
    tint = tinted(1.15, '#4663D8', 600)
    top_y = 56 if IOS() else 48
    top = pad(FX([ibtn('chev-down', 42, 'Close', href('Home')),
                  COL([T('PLAYING FROM ALBUM', 10.5, 700, C['ink2'], 'letter-spacing:.08em;text-align:center'), T('Harbour Lights', 14, 600, ex='text-align:center')], gap=2),
                  ibtn('dots-h', 42, 'More', href('TrackMenu'))], jc='space-between'), t=top_y)
    size = 342
    art = pad('<div style="box-shadow:0 24px 60px rgba(0,0,0,.5);border-radius:%dpx;display:flex">%s</div>' % (rr(size, .08), cv(0, size, r=rr(size, .08))), t=22, ex='display:flex;justify-content:center')
    titles = pad(FX([COL([T('Harbour Lights', 25, 800, ex='letter-spacing:-.5px;' + EL), T('Night Ferry', 17, 500, C['ink2'], EL)], gap=3, ex='flex:1;min-width:0'),
                     ic('heart-fill', 28, C['primary'])], gap=12), t=22, l=24, r=24)
    srcrow = pad(FX([badge('T', True, 18), T('Tidal', 13, 600, C['ink2']), qp('FLAC 24/96'), '<div style="flex:1"></div>', badge('Y', False, 18), T('ready as backup', 12, 500, C['ink2'])], gap=8), t=12, l=24, r=24)
    if IOS():
        seek = '<div style="height:6px;border-radius:3px;background:%s;position:relative"><div style="position:absolute;left:0;top:0;width:38%%;height:6px;border-radius:3px;background:%s"></div></div>' % (C['track'], C['ink'])
        seek = '<div style="height:24px;display:flex;align-items:center"><div style="flex:1">%s</div></div>' % seek
    else:
        seek = wave_svg(342)
    seekrow = pad(COL([seek, FX([MONO('01:34', 12, C['ink2']), MONO('-02:07', 12, C['ink2'])], jc='space-between', ex='margin-top:4px')]), t=16, l=24, r=24)
    if IOS():
        play = '<div style="width:72px;height:72px;border-radius:50%%;background:%s;display:flex;align-items:center;justify-content:center">%s</div>' % (C['primary'], ic('pause', 34, C['onPrimary']))
    else:
        play = shape(84, C['primary'], ic('pause', 38, C['onPrimary']), 8, 0.05)
    trans = pad(FX([ic('shuffle', 24, C['primary']), ic('prev', 36, C['ink']), play, ic('next', 36, C['ink']), ic('repeat', 24, C['ink2'])], jc='space-between'), t=8, l=28, r=28)
    if IOS():
        bottom = pad('<div style="height:56px;border-radius:28px;display:flex;align-items:center;justify-content:space-around;%s">%s</div>' % (glass(), ''.join(A(LNK.get(n, '#'), ic(n, 24, C['ink']), LAB[n]) for n in ('quote', 'speaker', 'downloaded', 'queue'))), t=18, l=20, r=20)
    else:
        items = []
        names = ('quote', 'speaker', 'downloaded', 'queue')
        for k, n in enumerate(names):
            tl = 24 if k == 0 else 8
            br = 24 if k == 3 else 8
            items.append(A(LNK.get(n, '#'), ic(n, 24, C['ink']), LAB[n], 'flex:1;height:52px;border-radius:%dpx %dpx %dpx %dpx;background:%s;align-items:center;justify-content:center' % (tl, br, br, tl, C['surface2'])))
        bottom = pad(FX(items, gap=3), t=18, l=20, r=20)
    return root(tint + body(COL([top, art, titles, srcrow, seekrow, trans, bottom])))


def s_library():
    hd = header('Library', [('plus', 'New playlist', '#'), ('sort', 'Sort', href('SortFilter'))])
    tabs = ['Playlists', 'Albums', 'Artists', 'Songs']
    if IOS():
        tb = pad('<div style="display:flex;padding:3px;border-radius:20px;%s">%s</div>' % (glass(), ''.join(
            '<div style="flex:1;height:34px;border-radius:17px;display:flex;align-items:center;justify-content:center;%s">%s</div>' % (
                ('background:%s;box-shadow:0 1px 6px rgba(0,0,0,.18);' % C['seg']) if k == 0 else '', T(t, 13.5, 600 if k == 0 else 500, C['ink'] if k == 0 else C['ink2'])) for k, t in enumerate(tabs))), t=14)
    else:
        tb = pad(FX([('<div style="padding:10px 4px 12px;position:relative;margin-right:20px">%s%s</div>' % (T(t, 15, 600 if k == 0 else 500, C['ink'] if k == 0 else C['ink2']),
                                                                              '<div style="position:absolute;left:0;right:0;bottom:0;height:3px;border-radius:2px;background:%s"></div>' % C['primary'] if k == 0 else '')) for k, t in enumerate(tabs)], gap=0, ai='flex-end',
                      ex='border-bottom:1px solid %s' % C['hair']), t=10, l=24)
    sc = scope('All')
    filt = pad(FX([FX([ic('downloaded', 18, C['ink2']), T('Downloaded only', 13.5, 500, C['ink2'])], gap=6, ex='height:34px;padding:0 12px;border-radius:12px;border:1px solid %s;box-sizing:border-box' % C['outline']),
                   FX([T('Recently added', 13.5, 600, C['ink2']), ic('chev-down', 16, C['ink2'], 2)], gap=4)], jc='space-between'), t=12)
    sh = group([
        FX([shape(48, C['primary'], ic('heart-fill', 22, C['onPrimary'])), COL([T('Liked songs', 15.5, 600), T('Playlist · 342 songs · 3 sources', 13, 500, C['ink2'])], gap=3, ex='flex:1')], gap=12),
        A(href('Downloads'), FX([shape(48, C['tint'], ic('downloaded', 22, C['onTint'])), COL([T('Downloads', 15.5, 600), T('1.8 GB · FLAC and Opus', 13, 500, C['ink2'])], gap=3, ex='flex:1')], gap=12, ex='width:100%'), 'Downloads', 'display:block'),
        FX([shape(48, C['tint'], ic('clock', 22, C['onTint'])), COL([T('Recently played', 15.5, 600), T('Last 30 days', 13, 500, C['ink2'])], gap=3, ex='flex:1')], gap=12),
    ])

    def collage(a, b, c_, d_):
        r = rr(56, .16)
        return ('<div style="width:56px;height:56px;border-radius:%dpx;overflow:hidden;display:grid;grid-template-columns:1fr 1fr;gap:1px;flex-shrink:0;background:%s">%s%s%s%s</div>'
                % (r, C['bg'], cv(a, '100%', '100%'), cv(b, '100%', '100%'), cv(c_, '100%', '100%'), cv(d_, '100%', '100%')))
    pls = group([
        A(href('Playlist'), FX([collage(0, 1, 2, 3), COL([T('Night drive', 15.5, 600), FX([badges('TYL', 15), T('42 songs', 13, 500, C['ink2'])], gap=6)], gap=4, ex='flex:1')], gap=12, ex='width:100%'), 'Night drive', 'display:block'),
        FX([collage(4, 5, 6, 7), COL([T('Sunday morning', 15.5, 600), FX([badges('TL', 15), T('28 songs', 13, 500, C['ink2'])], gap=6)], gap=4, ex='flex:1')], gap=12),
        FX([collage(2, 6, 1, 4), COL([T('Focus', 15.5, 600), FX([badges('Y', 15), T('64 songs', 13, 500, C['ink2'])], gap=6)], gap=4, ex='flex:1')], gap=12),
    ])
    return root(body(COL([hd, tb, sc, filt, '<div style="height:14px"></div>', sh, '<div style="height:8px"></div>', pls])) + chrome('Library'))


def s_settings():
    hd = header('Settings')
    acct = pad(FX([shape(56, C['primary'], T('F', 24, 800, C['onPrimary']), 9, 0.06),
                   COL([T('farfromrefuge', 17, 700), T('Tidal HiFi Plus · France', 13, 500, C['ink2'])], gap=3, ex='flex:1'), A(href('Welcome'), ic('chev-right', 20, C['ink3']), 'Account and sources')], gap=14,
                  ex='background:%s;border-radius:%dpx;padding:14px 16px' % (C['surface'] if IOS() else C['surface2'], 24 if IOS() else 28)), t=18)

    def srow(n, s, name, sub, on):
        col = COL([T(name, 16, 600), T(sub, 12.5, 500, C['ink2'])], gap=2, ex='flex:1;min-width:0')
        if s == 'T':
            col = A(href('SourceDetail'), col, name, 'display:block;flex:1;min-width:0')
        return FX([ic('drag', 22, C['ink3']), MONO(str(n), 13, C['ink3'], 'width:10px'), badge(s, True, 28), col, toggle(on)], gap=12)
    src = setgroup([srow(1, 'L', 'Local files', '2,418 songs · plays first', True), srow(2, 'T', 'Tidal', 'HiFi Plus · lossless', True),
                    srow(3, 'Y', 'YouTube Music', 'Signed out · Opus 160', True)])
    hint = pad(T('Playback tries sources from top to bottom and moves on when a track is unavailable. Drag to reorder.', 12.5, 500, C['ink2'], 'line-height:1.4'), t=10, l=28 if IOS() else 24, r=28)
    sw = setgroup([FX([shape(36, C['tint'], ic('downloaded', 20, C['onTint'])), COL([T('Offline first', 16, 600), T('Use downloaded copies before streaming', 12.5, 500, C['ink2'])], gap=2, ex='flex:1;min-width:0'), toggle(True)], gap=14)])
    play = setgroup([
        A(href('AudioQuality'), FX([shape(36, C['tint'], ic('wave', 20, C['onTint'])), COL([T('Streaming quality', 16, 600), T('Wi-Fi: Max · Mobile: High', 12.5, 500, C['ink2'])], gap=2, ex='flex:1'), ic('chev-right', 20, C['ink3'])], gap=14, ex='width:100%'), 'Streaming quality', 'display:block'),
        FX([shape(36, C['tint'], ic('repeat', 20, C['onTint'])), COL([T('Gapless and normalise', 16, 600), T('ReplayGain on', 12.5, 500, C['ink2'])], gap=2, ex='flex:1'), ic('chev-right', 20, C['ink3'])], gap=14),
        FX([shape(36, C['tint'], ic('palette', 20, C['onTint'])), COL([T('Appearance', 16, 600), T('Dark · artwork tint on', 12.5, 500, C['ink2'])], gap=2, ex='flex:1'), ic('chev-right', 20, C['ink3'])], gap=14),
    ])
    return root(body(COL([hd, acct, label('Sources and order'), src, hint, '<div style="height:16px"></div>', sw, label('Playback'), play])) + chrome('Settings'))


def s_trackmenu():
    base = s_album()
    # strip the closing root div and add overlay + sheet
    base = base[:-len('</div>')]
    dim = '<div style="position:absolute;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.52)"></div>'
    head = FX([cv(0, 52, r=rr(52, .2)), COL([T('Lantern Season', 17, 700, ex=EL), T('Night Ferry · Harbour Lights', 13, 500, C['ink2'], EL)], gap=3, ex='flex:1;min-width:0'), ic('heart', 24, C['ink2'])], gap=12)

    def prow(s, name, sub, sel, state):
        radio = (ic('check', 20, C['primary'], 2.4) if sel else '<div style="width:20px"></div>')
        bgc = C['tint'] if sel else 'transparent'
        return FX([badge(s, sel, 28), COL([T(name, 15.5, 600), T(sub, 12.5, 500, C['ink2'])], gap=2, ex='flex:1;min-width:0'), state, radio], gap=12,
                  ex='padding:10px 12px;border-radius:%dpx;background:%s' % (18 if IOS() else 16, bgc))
    pf = COL([prow('T', 'Tidal', 'FLAC 24/96 · plays first', True, T('Preferred', 12, 700, C['onTint'])),
              prow('Y', 'YouTube Music', 'Opus 160 · used if Tidal fails', False, T('Fallback', 12, 600, C['ink2'])),
              prow('L', 'Local', 'Not on this device', False, T('Download', 12, 700, C['primary']))], gap=4)

    def act(n, lab):
        return A(href('AddToPlaylist') if lab == 'Add to playlist' else '#', FX([ic(n, 22, C['ink']), T(lab, 15.5, 500)], gap=16, ex='height:46px;width:100%'), lab, 'display:block')
    acts = COL([act('queue', 'Play next'), act('playlist', 'Add to playlist'), act('download', 'Download'), act('person', 'Go to artist'), act('radio', 'Start radio')])
    sheet_inner = COL([ '<div style="width:36px;height:5px;border-radius:3px;background:%s;align-self:center;margin-bottom:14px"></div>' % C['track'], head,
                        '<div style="height:16px"></div>', T('PLAY FROM', 11, 700, C['ink3'], 'letter-spacing:.08em;margin-bottom:8px;padding-left:4px'), pf, '<div style="height:10px"></div>', acts])
    if IOS():
        sheet = '<div style="position:absolute;left:8px;right:8px;bottom:8px;top:176px;border-radius:40px;padding:12px 20px 0;box-sizing:border-box;overflow:hidden;%s">%s</div>' % (glass('background:%s;' % ('rgba(36,36,50,.72)' if THEME == 'dark' else 'rgba(255,255,255,.82)')), sheet_inner)
    else:
        sheet = '<div style="position:absolute;left:0;right:0;bottom:0;top:176px;border-radius:28px 28px 0 0;background:%s;padding:12px 20px 0;box-sizing:border-box;overflow:hidden">%s</div>' % (C['surface'], sheet_inner)
    return base + dim + sheet + '</div>'


# ================================================================ SCREENS, part 2 (inserted into build.py)

def ia(a):
    return rgba(C['ink'], a)


def push_header(title, back='Library', btns=()):
    top = 60 if IOS() else 52
    row = pad(FX([ibtn('chev-left', 44, 'Back', href(back)), FX([ibtn(n, 44, l, h) for n, l, h in btns], gap=10)], jc='space-between'), t=top)
    tsize, tw, tls = (34, 800, '-.8px') if IOS() else (32, 700, '-.5px')
    return row + pad(T(title, tsize, tw, ex='letter-spacing:%s;line-height:1.1' % tls), t=14)


def grab():
    return '<div style="width:36px;height:5px;border-radius:3px;background:%s;align-self:center;margin-bottom:14px;flex-shrink:0"></div>' % C['track']


def sheet(inner, top=176):
    if IOS():
        bgx = 'rgba(36,36,50,.74)' if THEME == 'dark' else 'rgba(255,255,255,.86)'
        return '<div style="position:absolute;left:8px;right:8px;bottom:8px;top:%dpx;border-radius:40px;padding:12px 20px 0;box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column;%s">%s</div>' % (top, glass('background:%s;' % bgx), grab() + inner)
    return '<div style="position:absolute;left:0;right:0;bottom:0;top:%dpx;border-radius:28px 28px 0 0;background:%s;padding:12px 20px 0;box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column">%s</div>' % (top, C['surface'], grab() + inner)


def over(base, extra):
    return base[:-len('</div>')] + extra + '</div>'


def dim(a=.52, blur=False):
    b = 'backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);' if blur else ''
    return '<div style="position:absolute;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,%s);%s"></div>' % (a, b)


def pill(label, icon=None, on=False, ex=''):
    bg = C['tint'] if on else (C['hair'] if IOS() else C['surface2'])
    fg = C['onTint'] if on else C['ink2']
    kids = ([ic(icon, 18, fg, 2)] if icon else []) + [T(label, 13.5, 600, fg)]
    return FX(kids, gap=6, jc='center', ex='height:36px;padding:0 14px;border-radius:%dpx;background:%s;flex-shrink:0;%s' % (18 if IOS() else 12, bg, ex))


def slab(txt, top=14):
    return T(txt, 12, 700, C['ink3'], 'letter-spacing:.06em;text-transform:uppercase;padding:%dpx 0 6px' % top)


def prow(inner):
    return '<div style="padding:6px 0">%s</div>' % inner


def btn(label, kind='p', icon=None, h=40, ex=''):
    if kind == 'p':
        bg, fg = C['primary'], C['onPrimary']
    elif kind == 't':
        bg, fg = (C['tint'] if not IOS() else C['hair']), (C['onTint'] if not IOS() else C['ink'])
    else:
        bg, fg = 'transparent', C['primary']
    kids = ([ic(icon, 18, fg, 2)] if icon else []) + [T(label, 14.5, 700, fg)]
    return FX(kids, gap=6, jc='center', ex='height:%dpx;padding:0 18px;border-radius:%dpx;background:%s;flex-shrink:0;%s' % (h, h // 2 if IOS() else min(h // 2, 20), bg, ex))


# ---------------------------------------------------------------- Queue
def s_queue():
    tint = tinted(1.15, '#4663D8', 600)
    peek = pad(FX([cv(0, 40, r=10), COL([T('Harbour Lights', 14, 600), T('Night Ferry', 12, 500, C['ink2'])], gap=2, ex='flex:1')], gap=12), t=56 if IOS() else 48)
    head = FX([T('Queue', 24, 800, ex='letter-spacing:-.4px'), A(href('NowPlaying'), T('Done', 15, 700, C['primary']), 'Close queue')], jc='space-between', ex='margin-bottom:12px')
    modes = FX([pill('Shuffle', 'shuffle', True), pill('Repeat', 'repeat', False), pill('Autoplay', 'radio', True)], gap=8, ex='margin-bottom:6px')
    rows = [slab('Now playing', 12), prow(trow(0, 'Harbour Lights', 'Night Ferry', badges('Ty', 15), '3:41', now=True, cs=48, more=False, trail='none')),
            slab('Next from Harbour Lights'),
            prow(trow(0, 'Lantern Season', 'Night Ferry', badges('TY', 15), '3:27', trail='drag')),
            prow(trow(0, 'Second Wind', 'Night Ferry', badges('tY', 15), '4:01', trail='drag')),
            prow(trow(0, 'Undertow', 'Night Ferry', badges('T', 15), '5:12', trail='drag')),
            slab('Autoplay · Night Ferry radio'),
            prow(trow(5, 'Salt Lines', 'Marlowe Vane', badges('Y', 15), '3:48', style=2, trail='drag')),
            prow(trow(3, 'Paper Moons', 'Saffron Hill', badges('TL', 15), '2:59', trail='drag')),
            prow(trow(6, 'Low Tide', 'Low Tide Club', badges('T', 15), '4:20', trail='drag'))]
    return root(tint + peek + sheet(head + modes + ''.join(rows), 112))


# ---------------------------------------------------------------- Lyrics
def s_lyrics():
    bgg = '<div style="position:absolute;left:0;top:0;right:0;bottom:0;background:linear-gradient(to bottom,%s,%s 58%%,%s 100%%)"></div>' % (rgba('#4663D8', .9 if THEME == 'dark' else .55), rgba('#4663D8', .35 if THEME == 'dark' else .22), C['bg'])
    top = pad(FX([ibtn('chev-down', 42, 'Close', href('NowPlaying')),
                  COL([T('Harbour Lights', 14.5, 600, ex='text-align:center'), T('Night Ferry', 12.5, 500, C['ink2'], 'text-align:center')], gap=2),
                  ibtn('dots-h', 42, 'More', '#')], jc='space-between'), t=56 if IOS() else 48)

    def line(txt, a, blur=0, big=True):
        f = 'filter:blur(%spx);' % blur if (IOS() and blur) else ''
        return '<div style="font-size:27px;font-weight:800;line-height:1.18;letter-spacing:-.6px;color:%s;%s">%s</div>' % (ia(a), f, txt)
    cur = ('<div style="font-size:27px;font-weight:800;line-height:1.18;letter-spacing:-.6px;color:%s"><span style="color:%s">Salt on the rail</span> and your name in my coat</div>' % (ia(.42), C['ink']))
    lines = COL([line('The ferry leaves at half past nine', .26, 1.6), line('I counted every light on the line', .4, .6), cur,
                 line('Somewhere the water keeps hold of the boat', .42), line('We said we would stay till the morning came', .3, 1)], gap=22, ex='padding:0 24px')
    if IOS():
        seek = '<div style="height:6px;border-radius:3px;background:%s;position:relative"><div style="position:absolute;left:0;top:0;width:38%%;height:6px;border-radius:3px;background:%s"></div></div>' % (C['track'], C['ink'])
    else:
        seek = wave_svg(342, .38, 20, 2.8)
    ctr = pad(COL([seek, FX([MONO('01:34', 12, C['ink2']), MONO('-02:07', 12, C['ink2'])], jc='space-between', ex='margin-top:6px')]), t=0, l=24, r=24)
    if IOS():
        play = '<div style="width:60px;height:60px;border-radius:50%%;background:%s;display:flex;align-items:center;justify-content:center">%s</div>' % (C['primary'], ic('pause', 28, C['onPrimary']))
    else:
        play = shape(68, C['primary'], ic('pause', 30, C['onPrimary']), 8, .05)
    trans = pad(FX([ic('prev', 32, C['ink']), play, ic('next', 32, C['ink'])], jc='center', gap=40), t=6)
    foot = pad(FX([FX([ic('quote', 18, C['ink2']), T('Synced lyrics · Tidal', 12.5, 500, C['ink2'])], gap=8), FX([ibtn('share', 40, 'Share'), ibtn('aa', 40, 'Text size')], gap=8)], jc='space-between'), t=10, l=24, r=24)
    bottom = '<div style="position:absolute;left:0;right:0;bottom:0;padding-bottom:26px">%s%s%s</div>' % (ctr, trans, foot)
    return root(bgg + '<div style="position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden">%s%s</div>' % (top, pad(lines, t=34, l=0, r=0)) + bottom)


# ---------------------------------------------------------------- Playlist
def s_playlist():
    tint = tinted(.9, '#9A7BFF', 520)
    top = ('<div style="position:absolute;left:20px;right:20px;top:%dpx;display:flex;justify-content:space-between">%s%s</div>'
           % (60 if IOS() else 52, ibtn('chev-left', 44, 'Back', href('Library')), ibtn('dots-h', 44, 'More', href('ContextMenu'))))
    r = rr(208, .1)
    coll = ('<div style="width:208px;height:208px;border-radius:%dpx;overflow:hidden;display:grid;grid-template-columns:1fr 1fr;gap:2px;background:%s;box-shadow:0 20px 50px rgba(0,0,0,.45)">%s%s%s%s</div>'
            % (r, C['bg'], cv(0, '100%', '100%'), cv(1, '100%', '100%'), cv(2, '100%', '100%'), cv(3, '100%', '100%')))
    art = pad(coll, ex='display:flex;justify-content:center')
    meta = COL([T('Night drive', 26, 800, ex='text-align:center;letter-spacing:-.6px'), T('farfromrefuge', 17, 600, C['primary'], 'text-align:center'),
                T('Playlist · 42 songs · 2 h 51 min · Private', 13, 500, C['ink2'], 'text-align:center'),
                FX([badges('TYL', 18), T('3 sources · mixed quality', 12, 500, C['ink2'])], gap=8, jc='center', ex='margin-top:4px')], gap=5, ex='margin-top:16px')
    left = FX([btn('Add songs', 't', 'plus', 44), ibtn('download', 44, 'Download'), ibtn('dots-h', 44, 'More')], gap=6) if IOS() else FX([btn('Add songs', 't', 'plus', 48), ibtn('download', 48, 'Download')], gap=8)
    if IOS():
        right = FX([ibtn('shuffle', 46, 'Shuffle'), '<div style="width:60px;height:60px;border-radius:50%%;background:%s;display:flex;align-items:center;justify-content:center">%s</div>' % (C['primary'], ic('play', 28, C['onPrimary']))], gap=8)
    else:
        right = FX([ibtn('shuffle', 52, 'Shuffle'), shape(68, C['primary'], ic('play', 30, C['onPrimary']), 8, .05)], gap=10)
    acts = pad(FX([left, right], jc='space-between'), t=16)
    unavailable = FX([cv(4, 48, r=rr(48, .2), ex='opacity:.4'), COL([T('Blue Lamp', 15.5, 600, C['ink3'], EL), T('Not on Tidal in your region. Play from YouTube?', 12.5, 500, C['ink2'], EL)], gap=3, ex='flex:1;min-width:0'),
                      FX([badge('T', False, 15), ic('arrow-up-right', 18, C['primary'], 2)], gap=6)], gap=12)
    rows = group([trow(0, 'Harbour Lights', 'Night Ferry · Harbour Lights', badges('Ty', 15), '3:41', trail='drag'),
                  trow(5, 'Night Ferry', 'Marlowe Vane · Slow Weather', badges('Y', 15), '4:05', style=2, trail='drag'),
                  trow(4, 'Last Ferry Home', 'Saffron Hill · Golden Hour', badges('L', 15), '3:12', trail='drag'),
                  unavailable], py=5)
    return root(tint + body(COL([pad(art, t=112), meta, acts, '<div style="height:12px"></div>', rows])) + top + chrome('Library'))


# ---------------------------------------------------------------- Artist about
def s_about():
    bar = pad(FX([ibtn('chev-left', 44, 'Back', href('Artist')), T('Night Ferry', 17, 700), ibtn('dots-h', 44, 'More', '#')], jc='space-between'), t=60 if IOS() else 52)
    fans = rail([COL([avatar(k, 92, st), T(n, 13, 600, ex=EL + 'text-align:center;width:92px'), badges(b, 14)], gap=6, ai='center', ex='flex-shrink:0')
                 for k, n, b, st in ((1, 'Marlowe Vane', 'TY', 2), (3, 'Saffron Hill', 'T', 5), (6, 'Low Tide Club', 'TYL', 1), (2, 'Mira Solano', 'Y', 6))])
    stat = lambda n, l: COL([MONO(n, 20, C['ink'], 'font-weight:500'), T(l, 12, 500, C['ink2'])], gap=3, ex='flex:1')
    rbio = 24 if IOS() else 28
    card = ('<div style="margin:0 %dpx;border-radius:%dpx;background:%s;overflow:hidden">%s<div style="padding:16px 18px 18px">%s</div></div>'
            % (20 if IOS() else 16, rbio, C['surface'] if IOS() else C['surface2'], cv(0, '100%', 150, style=5),
               COL([FX([stat('1.24M', 'monthly listeners'), stat('6', 'albums'), stat('38', 'on this device')]),
                    '<div style="font-size:15px;line-height:1.45;font-weight:500;color:%s;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden">Night Ferry is a four-piece from Lisbon who write slow, glassy electronic songs about transit, weather and the people left on the quay. Their second album, Harbour Lights, was recorded on a borrowed boat and mixed in a single week.</div>' % C['ink2'],
                    T('Read more', 14.5, 700, C['primary']),
                    FX([pill('Indie electronic'), pill('Dream pop'), pill('Ambient')], gap=8, ex='flex-wrap:wrap'),
                    T('Biography from Tidal · also on YouTube Music', 12, 500, C['ink3'])], gap=14)))
    return root(body(COL([bar, sec('Fans also like', top=18), fans, sec('About', top=24), card])) + chrome('Search'))


# ---------------------------------------------------------------- Context menu
def s_menu():
    base = s_album()
    row = ('<div style="position:absolute;left:12px;right:12px;top:%dpx;border-radius:%dpx;background:%s;padding:10px 14px;box-shadow:0 14px 40px rgba(0,0,0,.4)">%s</div>'
           % (300, 20 if IOS() else 24, C['surface2'], trow(0, 'Lantern Season', 'Night Ferry', badges('TY', 15), '3:27', num='4', more=False)))
    items = [('queue', 'Play next'), ('playlist', 'Add to queue'), ('plus', 'Add to playlist'), ('radio', 'Play from…'), ('person', 'Go to artist'), ('disc', 'Go to album'),
             ('download', 'Download'), ('share', 'Share')]
    if IOS():
        its = ''
        for k, (n, lab) in enumerate(items):
            sep = '' if k == len(items) - 1 else 'border-bottom:1px solid %s;' % C['hair']
            its += '<div style="height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;%s">%s%s</div>' % (sep, T(lab, 16.5, 500), ic(n, 20, C['ink']))
        its += '<div style="height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;border-top:1px solid %s">%s%s</div>' % (C['hair'], T('Remove from playlist', 16.5, 500, C['danger']), ic('x', 20, C['danger']))
        menu = '<div style="position:absolute;left:24px;width:270px;top:372px;border-radius:26px;overflow:hidden;%s">%s</div>' % (glass('background:%s;' % ('rgba(36,36,50,.78)' if THEME == 'dark' else 'rgba(255,255,255,.88)')), its)
        return over(base, dim(.38, True) + row + menu)
    its = ''
    for k, (n, lab) in enumerate(items):
        if k in (2, 4, 6):
            its += '<div style="height:1px;background:%s;margin:6px 12px"></div>' % C['hair']
        its += '<div style="height:48px;display:flex;align-items:center;gap:16px;padding:0 16px">%s%s</div>' % (ic(n, 22, C['ink2']), T(lab, 16, 500))
    menu = '<div style="position:absolute;right:16px;width:248px;top:372px;border-radius:24px;background:%s;padding:8px 0;box-shadow:0 12px 36px rgba(0,0,0,.45)">%s</div>' % (C['surface3'] if THEME == 'dark' else C['surface'], its)
    return over(base, dim(.4) + row + menu)


# ---------------------------------------------------------------- Add to playlist
def s_addpl():
    base = s_album()
    head = FX([T('Add to playlist', 21, 800, ex='letter-spacing:-.3px'), T('Done', 15, 700, C['primary'])], jc='space-between', ex='margin-bottom:12px')
    trk = FX([cv(0, 40, r=10), COL([T('Lantern Season', 14.5, 600), T('Night Ferry · Harbour Lights', 12.5, 500, C['ink2'])], gap=2, ex='flex:1')], gap=12, ex='padding:10px 12px;border-radius:16px;background:%s' % (C['hair'] if IOS() else C['surface2']))
    newr = FX([shape(48, C['primary'], ic('plus', 24, C['onPrimary'], 2)), T('New playlist', 16, 700, C['primary'])], gap=12)

    def pl(a, b, c_, d_, name, count, state):
        r = rr(48, .2)
        co = ('<div style="width:48px;height:48px;border-radius:%dpx;overflow:hidden;display:grid;grid-template-columns:1fr 1fr;gap:1px;flex-shrink:0;background:%s">%s%s%s%s</div>' % (r, C['bg'], cv(a, '100%', '100%'), cv(b, '100%', '100%'), cv(c_, '100%', '100%'), cv(d_, '100%', '100%')))
        st = (shape(30, C['primary'], ic('check', 16, C['onPrimary'], 3)) if state else '<div style="width:30px;height:30px;border-radius:50%%;border:2px solid %s;box-sizing:border-box;display:flex;align-items:center;justify-content:center">%s</div>' % (C['outline'], ic('plus', 16, C['ink2'], 2.2)))
        return prow(FX([co, COL([T(name, 15.5, 600), T(count, 12.5, 500, C['ink2'])], gap=3, ex='flex:1'), st], gap=12))
    rows = (prow(newr) + pl(0, 1, 2, 3, 'Night drive', '42 songs · already added', True) + pl(4, 5, 6, 7, 'Sunday morning', '28 songs', False) + pl(2, 6, 1, 4, 'Focus', '64 songs', False)
            + pl(5, 3, 7, 0, 'Gym', '31 songs', False) + pl(1, 4, 2, 6, 'Road trip', '57 songs', False))
    if IOS():
        toast = '<div style="position:absolute;left:50%%;transform:translateX(-50%%);bottom:34px;height:44px;padding:0 20px;border-radius:22px;display:flex;align-items:center;gap:10px;white-space:nowrap;%s">%s%s</div>' % (glass(), ic('check', 18, C['primary'], 2.6), T('Added to Night drive', 14.5, 600))
    else:
        toast = '<div style="position:absolute;left:16px;right:16px;bottom:24px;height:52px;border-radius:14px;background:%s;display:flex;align-items:center;justify-content:space-between;padding:0 16px">%s%s</div>' % (
            C['ink'], T('Added to Night drive', 14.5, 500, C['bg']), T('Undo', 14.5, 700, '#5B45D6' if THEME == 'dark' else '#B7A9FF'))
    return over(base, dim(.5) + sheet(head + trk + '<div style="height:10px"></div>' + rows, 150) + toast)


# ---------------------------------------------------------------- Sort and filter
def s_sort():
    base = s_library()
    head = FX([T('Sort and filter', 21, 800, ex='letter-spacing:-.3px'), T('Reset', 15, 700, C['primary'])], jc='space-between', ex='margin-bottom:6px')

    def rad(lab, sel):
        return FX([T(lab, 16, 500 if not sel else 700, C['ink'] if not sel else C['primary']), ic('check', 20, C['primary'], 2.4) if sel else '<div style="width:20px"></div>'], jc='space-between', ex='height:44px')
    sort_ = ''.join(rad(l, k == 0) for k, l in enumerate(['Recently added', 'Title', 'Artist', 'Release date', 'Most played']))
    chips = FX([pill('Tidal', None, True), pill('YouTube', None, True), pill('Local', None, True)], gap=8)

    def sw(lab, sub, on):
        return FX([COL([T(lab, 16, 600), T(sub, 12.5, 500, C['ink2'])], gap=2, ex='flex:1'), toggle(on)], gap=12, ex='height:54px')
    cta = '<div style="position:absolute;left:20px;right:20px;bottom:26px">%s</div>' % FX([T('Show 342 songs', 16, 700, C['onPrimary'])], jc='center', ex='height:54px;border-radius:%dpx;background:%s' % (27 if IOS() else 20, C['primary']))
    s = sheet(head + slab('Sort by', 8) + sort_ + slab('Sources', 16) + chips + slab('Show', 18) + sw('Downloaded only', 'Available offline', False) + sw('Lossless only', 'FLAC, ALAC and Atmos', True), 150)
    s = s[:-len('</div>')] + cta + '</div>'
    return over(base, dim(.5) + s)


# ---------------------------------------------------------------- Search start
def s_searchstart():
    if IOS():
        field = pad('<div style="height:48px;border-radius:24px;display:flex;align-items:center;gap:10px;padding:0 16px;box-sizing:border-box;%s">%s<div style="width:2px;height:22px;background:%s"></div>%s</div>'
                    % (glass(), ic('search', 20, C['ink2']), C['primary'], T('Songs, albums, artists', 17, 500, C['ink3'], 'margin-left:-6px')), t=62)
    else:
        field = pad('<div style="height:56px;border-radius:28px;background:%s;display:flex;align-items:center;gap:14px;padding:0 18px;box-sizing:border-box">%s<div style="width:2px;height:24px;background:%s"></div>%s<div style="flex:1"></div></div>'
                    % (C['surface2'], ic('search', 22, C['ink2']), C['primary'], T('Songs, albums, artists', 17, 500, C['ink3'], 'margin-left:-8px')), t=54, l=16, r=16)
    rec_head = pad(FX([T('Recent searches', 20 if not IOS() else 21, 700 if IOS() else 600), T('Clear', 14, 700, C['primary'])], jc='space-between'), t=22, b=6)

    def rec(av, name, kind, open_=None):
        r = FX([av, COL([T(name, 15.5, 600), T(kind, 12.5, 500, C['ink2'])], gap=3, ex='flex:1'), ic('x', 20, C['ink3'])], gap=14)
        return r
    rows = group([A(href('Search'), rec(avatar(0, 48, 5), 'Night Ferry', 'Artist'), 'Open Night Ferry', 'display:block'),
                  rec(avatar(1, 48, 2), 'Marlowe Vane', 'Artist'),
                  rec(cv(0, 48, r=rr(48, .2)), 'Harbour Lights', 'Album · Night Ferry'),
                  rec(cv(4, 48, r=rr(48, .2)), 'Last Ferry Home', 'Song · Saffron Hill')], py=4)
    tiles_data = [('Electronic', 0), ('Indie', 4), ('Hip-Hop', 1), ('Jazz', 3), ('Ambient', 2), ('Classical', 7)]

    def gt(name, k):
        bg = PALS[k][0]
        return ('<div style="position:relative;height:84px;border-radius:%dpx;background:%s;overflow:hidden"><div style="position:absolute;left:14px;top:12px;color:#fff;font-size:17px;font-weight:800;letter-spacing:-.3px">%s</div>'
                '<div style="position:absolute;right:-10px;bottom:-12px;transform:rotate(22deg)">%s</div></div>' % (16 if IOS() else 20, bg, name, cv(k, 62, r=10)))
    grid = pad('<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">%s</div>' % ''.join(gt(n, k) for n, k in tiles_data), t=0)
    return root(body(COL([field, scope('All'), rec_head, rows, sec('Browse all', top=18), grid])) + chrome('Search'))


# ---------------------------------------------------------------- Downloads
def wave_or_bar(pct, w=210):
    if IOS():
        return '<div style="height:4px;width:%dpx;border-radius:2px;background:%s"><div style="width:%d%%;height:4px;border-radius:2px;background:%s"></div></div>' % (w, C['track'], pct, C['primary'])
    return wave_svg(w, pct / 100.0, 14, 2.2)


def dlrow(ci, title, sub, pct=None, state=None, style=None):
    if pct is not None:
        mid = COL([T(title, 15.5, 600, ex=EL), T(sub, 12.5, 500, C['ink2'], EL), '<div style="margin-top:4px">%s</div>' % wave_or_bar(pct)], gap=3, ex='flex:1;min-width:0')
        right = MONO('%d%%' % pct, 12, C['ink2'])
    else:
        mid = COL([T(title, 15.5, 600, ex=EL), T(sub, 12.5, 500, C['danger'] if state == 'fail' else C['ink2'], EL)], gap=3, ex='flex:1;min-width:0')
        right = T('Retry', 13.5, 700, C['primary']) if state == 'fail' else MONO('Queued', 12, C['ink3'])
    return FX([cv(ci, 48, r=rr(48, .2), style=style), mid, right], gap=12)


def s_downloads():
    hd = push_header('Downloads', 'Library')
    seg = lambda w, o: '<div style="width:%d%%;height:8px;background:%s"></div>' % (w, rgba(C['primary'], o))
    storage = ('<div style="margin:16px %dpx 0;border-radius:%dpx;background:%s;padding:16px 18px">%s</div>'
               % (20 if IOS() else 16, 24 if IOS() else 28, C['surface'] if IOS() else C['surface2'],
                  COL([FX([T('1.8 GB', 28, 800, ex='letter-spacing:-.6px'), T('12.4 GB free', 13, 500, C['ink2'])], jc='space-between', ai='flex-end'),
                       '<div style="display:flex;gap:2px;height:8px;border-radius:4px;overflow:hidden;background:%s">%s%s%s</div>' % (C['track'], seg(46, 1), seg(26, .6), seg(8, .3)),
                       FX([MONO('FLAC 1.2 GB', 11.5, C['ink2']), MONO('Opus 0.5 GB', 11.5, C['ink2']), MONO('AAC 0.1 GB', 11.5, C['ink2'])], gap=14)], gap=12)))
    dlh = pad(FX([T('Downloading · 3', 20 if not IOS() else 21, 700 if IOS() else 600), T('Pause all', 14, 700, C['primary'])], jc='space-between'), t=22, b=6)
    dl = group([dlrow(0, 'Lantern Season', 'Harbour Lights · FLAC 24/96', 62), dlrow(0, 'Second Wind', 'Harbour Lights · FLAC 24/96', None, 'queued'),
                dlrow(5, 'Salt Lines', 'YouTube Music · Opus 160 · Failed', None, 'fail', 2)], py=6)
    comp = group([FX([cv(0, 48, r=rr(48, .2)), COL([T('Harbour Lights', 15.5, 600), FX([qp('FLAC 24/96'), T('12 songs · 412 MB', 12.5, 500, C['ink2'])], gap=8)], gap=4, ex='flex:1'), ic('downloaded', 22, C['primary'])], gap=12),
                  FX([cv(1, 48, r=rr(48, .2)), COL([T('Slow Weather', 15.5, 600), FX([qp('Opus 160'), T('10 songs · 96 MB', 12.5, 500, C['ink2'])], gap=8)], gap=4, ex='flex:1'), ic('downloaded', 22, C['primary'])], gap=12)], py=6)
    return root(body(COL([hd, storage, dlh, dl, sec('Completed', top=22), comp])) + chrome('Library'))


# ---------------------------------------------------------------- Audio and playback
def slider(pct):
    if IOS():
        return ('<div style="position:relative;height:28px"><div style="position:absolute;left:0;right:0;top:12px;height:4px;border-radius:2px;background:%s"></div>'
                '<div style="position:absolute;left:0;top:12px;height:4px;width:%d%%;border-radius:2px;background:%s"></div>'
                '<div style="position:absolute;left:calc(%d%% - 14px);top:0;width:28px;height:28px;border-radius:14px;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></div></div>' % (C['track'], pct, C['primary'], pct))
    return ('<div style="position:relative;height:32px"><div style="position:absolute;left:0;top:8px;height:16px;width:calc(%d%% - 6px);border-radius:8px 3px 3px 8px;background:%s"></div>'
            '<div style="position:absolute;right:0;top:8px;height:16px;width:calc(%d%% - 6px);border-radius:3px 8px 8px 3px;background:%s"></div>'
            '<div style="position:absolute;left:calc(%d%% - 2px);top:0;width:4px;height:32px;border-radius:2px;background:%s"></div></div>' % (pct, C['primary'], 100 - pct, C['tint'], pct, C['primary']))


def seg3(labels, active):
    if IOS():
        items = ''.join('<div style="flex:1;height:32px;border-radius:16px;display:flex;align-items:center;justify-content:center;%s">%s</div>' % (
            ('background:%s;box-shadow:0 1px 5px rgba(0,0,0,.2);' % C['seg']) if k == active else '', T(l, 13.5, 600 if k == active else 500, C['ink'] if k == active else C['ink2'])) for k, l in enumerate(labels))
        return '<div style="display:flex;padding:2px;border-radius:18px;background:%s">%s</div>' % (C['hair'], items)
    out = []
    for k, l in enumerate(labels):
        tl = 20 if k == 0 else 8
        br = 20 if k == len(labels) - 1 else 8
        on = k == active
        out.append('<div style="flex:1;height:40px;border-radius:%dpx %dpx %dpx %dpx;background:%s;display:flex;align-items:center;justify-content:center;gap:6px">%s%s</div>' % (
            tl, br, br, tl, C['tint'] if on else C['surface3'] if THEME == 'dark' else C['surface2'], ic('check', 16, C['onTint'], 2.4) if on else '', T(l, 13.5, 600, C['onTint'] if on else C['ink2'])))
    return '<div style="display:flex;gap:3px">%s</div>' % ''.join(out)


def s_audio():
    hd = push_header('Audio and playback', 'Settings')

    def vrow(s, name, val):
        return FX([badge(s, True, 28), COL([T(name, 16, 600), T(val, 12.5, 500, C['ink2'])], gap=2, ex='flex:1'), ic('chev-right', 20, C['ink3'])], gap=12)
    q = setgroup([vrow('T', 'Tidal · Wi-Fi', 'Max · FLAC up to 24/192'), vrow('T', 'Tidal · Mobile data', 'High · AAC 320'),
                  vrow('Y', 'YouTube Music · Wi-Fi', 'Best · Opus 160'), vrow('Y', 'YouTube Music · Mobile', 'Standard · AAC 128')])
    gap_ = setgroup([FX([COL([T('Gapless playback', 16, 600), T('Albums play without a pause', 12.5, 500, C['ink2'])], gap=2, ex='flex:1'), toggle(True)], gap=12),
                     COL([FX([T('Crossfade', 16, 600), MONO('4 s', 13, C['ink2'])], jc='space-between'), slider(33)], gap=8, ex='padding:2px 0'),
                     COL([T('Volume normalisation', 16, 600), seg3(['Off', 'Track', 'Album'], 1)], gap=10, ex='padding:2px 0')])
    return root(body(COL([hd, label('Streaming quality', 16), q, label('Playback', 20), gap_])) + chrome('Settings'))


# ---------------------------------------------------------------- Welcome
def s_welcome():
    skip = '<div style="position:absolute;right:24px;top:%dpx">%s</div>' % (62 if IOS() else 54, T('Skip', 15, 700, C['primary']))
    title = pad(COL([T('Your music,<br>in one place.', 38, 800, ex='letter-spacing:-1.1px;line-height:1.04'),
                     T('Connect what you have. Add or change sources any time in Settings.', 15.5, 500, C['ink2'], 'line-height:1.4;max-width:310px')], gap=12), t=118 if IOS() else 110, l=24, r=24)

    def card(s, name, desc, action):
        return ('<div style="border-radius:%dpx;background:%s;padding:16px 18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;gap:14px;align-items:center">%s%s</div>%s</div>'
                % (24 if IOS() else 28, C['surface'] if IOS() else C['surface2'], badge(s, True, 40), COL([T(name, 17, 700), T(desc, 13, 500, C['ink2'], 'line-height:1.35')], gap=3, ex='flex:1'), action))
    done = FX([ic('check', 18, C['primary'], 2.6), T('2,418 songs found', 13.5, 600, C['primary'])], gap=8)
    cards = pad(COL([card('L', 'Local files', 'Songs on this device. Nothing leaves your phone.', done),
                     card('T', 'Tidal', 'Lossless streaming, your playlists and favourites.', FX([btn('Sign in to Tidal', 'p', None, 44, 'flex:1')])),
                     card('Y', 'YouTube Music', 'Works without an account. Sign in for your library.', FX([btn('Sign in', 't', None, 44), btn('Not now', 'x', None, 44)], gap=8))], gap=12), t=26, l=20, r=20)
    foot = ('<div style="position:absolute;left:20px;right:20px;bottom:%dpx;display:flex;flex-direction:column;gap:12px;align-items:center">%s%s</div>'
            % (34 if IOS() else 28, FX([T('Continue', 16.5, 700, C['onPrimary'])], jc='center', ex='height:56px;width:100%%;border-radius:%dpx;background:%s' % (28 if IOS() else 20, C['primary'])),
               T('Local files are connected. Add Tidal or YouTube Music now, or later.', 12.5, 500, C['ink2'], 'text-align:center')))
    return root(body(title + cards) + skip + foot)


# ---------------------------------------------------------------- Text input patterns
ICONS['eye'] = '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>'
ICONS['clipboard'] = '<rect x="6" y="5" width="12" height="16" rx="2.500"/><path d="M9 5.200V4.500A1.500 1.500 0 0 1 10.500 3h3A1.500 1.500 0 0 1 15 4.500v.7M9.500 11h5M9.500 15h5"/>'
ICONS['warning'] = '<path d="M12 4.500l8.500 15h-17z"/><path d="M12 10v4.500M12 17.200v.01"/>'
ICONS['circle-check'] = '<circle cx="12" cy="12" r="9"/><path d="M8 12.500l2.800 2.800L16.200 9.500"/>'
ICONS['key'] = '<circle cx="8" cy="15" r="4"/><path d="M11 12l8.500-8.500M16 7l2.500 2.500M14 9l2 2"/>'
ICONS['globe'] = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.800 2.600 2.800 15.400 0 18M12 3c-2.800 2.600-2.800 15.400 0 18"/>'


def spinner(col, size=18):
    return ('<svg width="%d" height="%d" viewBox="0 0 24 24" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round" style="flex-shrink:0"><circle cx="12" cy="12" r="9" opacity=".28"/><path d="M12 3a9 9 0 0 1 9 9"/></svg>' % (size, size, col))


def keyboard(secure=True):
    h = 291 if IOS() else 276
    return ('<div style="position:absolute;left:0;right:0;bottom:0;height:%dpx;background:%s;border-top:1px solid %s;display:flex;align-items:center;justify-content:center;%s">%s</div>'
            % (h, C['surface2'] if not IOS() else 'rgba(60,60,80,.55)', C['hair'], '' if not IOS() else 'backdrop-filter:blur(30px);-webkit-backdrop-filter:blur(30px);', T('System keyboard · %s' % (('iOS, secure entry, no suggestions' if IOS() else 'Gboard, password type, no suggestions') if secure else ('iOS, default, capitalise words' if IOS() else 'Gboard, text, capitalise words')), 12.5, 600, C['ink3'])))


def tfield(value, label_txt, state='idle', masked=True, placeholder=''):
    """secret text field. state: idle | focus | busy | error"""
    border = {'error': C['danger'], 'focus': C['primary'], 'idle': C['outline'], 'busy': C['outline']}[state]
    txt = ('•' * 26) if (masked and value) else value
    if value:
        val = (MONO(txt, 16, C['ink'] if state != 'busy' else C['ink2'], 'letter-spacing:2px;white-space:nowrap;overflow:hidden;flex:1;min-width:0') if masked
               else T(txt, 16, 500, C['ink'], 'flex:1;min-width:0'))
    else:
        val = T(placeholder, 16, 500, C['ink3'], 'flex:1')
    trail = []
    if value and state != 'busy' and masked:
        trail.append(ic('eye', 22, C['ink2']))
    if not value:
        trail.append(FX([ic('clipboard', 18, C['onTint'], 2), T('Paste', 13.5, 700, C['onTint'])], gap=6, ex='height:34px;padding:0 12px;border-radius:17px;background:%s' % C['tint']))
    elif state in ('error', 'focus'):
        trail.append(ic('x', 20, C['ink3']))
    if IOS():
        return (T(label_txt, 12, 700, C['ink3'], 'letter-spacing:.06em;text-transform:uppercase;padding:0 4px 8px')
                + FX([ic('key', 20, C['ink3'])] + [val] + trail, gap=10, ex='height:54px;padding:0 14px 0 16px;border-radius:18px;background:%s;box-sizing:border-box;border:%spx solid %s' % (C['hair'], 2 if state in ('error', 'focus') else 1, border if state in ('error', 'focus') else 'transparent')))
    lab = T(label_txt, 12, 600, C['danger'] if state == 'error' else (C['primary'] if state == 'focus' else C['ink2']), 'position:absolute;left:12px;top:-8px;padding:0 4px;background:%s' % C['surface'])
    return ('<div style="position:relative;margin-top:8px">%s%s</div>' % (lab, FX([val] + trail, gap=10, ex='height:56px;padding:0 16px;border-radius:12px;box-sizing:border-box;border:%spx solid %s' % (2 if state in ('error', 'focus') else 1, border))))


def token_sheet(state):
    base = s_sourcedetail()
    head = FX([FX([badge('T', True, 28), T('Tidal API token', 21, 800, ex='letter-spacing:-.3px')], gap=10), T('Cancel', 15, 700, C['primary'])], jc='space-between', ex='margin-bottom:12px')
    why = T('Paste a token from your Tidal developer dashboard. It replaces the built-in client and stays on this device, in the %s.' % ('Keychain' if IOS() else 'Android Keystore'), 14, 500, C['ink2'], 'line-height:1.4')
    link = FX([T('Where do I find this?', 14, 700, C['primary']), ic('arrow-up-right', 16, C['primary'], 2.2)], gap=4, ex='margin:10px 0 18px')
    if state == 'empty':
        fld = tfield('', 'API token', 'focus', True, 'Paste your token')
        helper = T('Looks like eyJ… and is 100+ characters long.', 12.5, 500, C['ink3'], 'padding:8px 4px 0')
        save = FX([T('Save', 15.5, 700, C['ink3'])], jc='center', ex='height:52px;border-radius:%dpx;background:%s;margin-top:22px' % (26 if IOS() else 16, C['surface3']))
        extra = keyboard()
    elif state == 'busy':
        fld = tfield('x', 'API token', 'busy', True)
        helper = FX([spinner(C['primary'], 14), T('Checking with Tidal…', 12.5, 600, C['ink2'])], gap=8, ex='padding:10px 4px 0')
        save = FX([spinner(C['onPrimary']), T('Checking…', 15.5, 700, C['onPrimary'])], gap=10, jc='center', ex='height:52px;border-radius:%dpx;background:%s;margin-top:22px;opacity:.9' % (26 if IOS() else 16, C['primary']))
        extra = ''
    else:
        fld = tfield('x', 'API token', 'error', True)
        helper = FX([ic('warning', 16, C['danger'], 2.2), T('Tidal rejected this token (401). Check that it has the playback scope, then paste it again.', 12.5, 600, C['danger'], 'line-height:1.35;flex:1')], gap=8, ai='flex-start', ex='padding:10px 4px 0')
        save = FX([T('Try again', 15.5, 700, C['onPrimary'])], jc='center', ex='height:52px;border-radius:%dpx;background:%s;margin-top:22px' % (26 if IOS() else 16, C['primary']))
        extra = keyboard()
    top = 330 if state == 'busy' else 96
    return over(base, dim(.55, IOS()) + sheet(head + why + link + fld + helper + save, top) + extra)


def s_sourcedetail():
    hd = push_header('Tidal', 'Settings')
    acct = pad(FX([shape(56, C['primary'], T('F', 24, 800, C['onPrimary']), 9, 0.06),
                   COL([T('farfromrefuge', 17, 700), T('HiFi Plus · France', 13, 500, C['ink2'])], gap=3, ex='flex:1'),
                   FX([ic('circle-check', 16, C['onTint'], 2.2), T('Connected', 12.5, 700, C['onTint'])], gap=5, ex='height:28px;padding:0 10px;border-radius:14px;background:%s' % C['tint'])], gap=14,
                  ex='background:%s;border-radius:%dpx;padding:14px 16px' % (C['surface'] if IOS() else C['surface2'], 24 if IOS() else 28)), t=16)

    def row(icon, title, sub, trail=None, col=None, link=None):
        inner = FX([shape(36, C['tint'], ic(icon, 20, C['onTint'])), COL([T(title, 16, 600, col), T(sub, 12.5, 500, C['ink2'])] if sub else [T(title, 16, 600, col)], gap=2, ex='flex:1;min-width:0'),
                    trail or ic('chev-right', 20, C['ink3'])], gap=14, ex='width:100%')
        return A(link, inner, title, 'display:block') if link else inner
    acc = setgroup([row('wave', 'Streaming quality', 'Wi-Fi: Max · Mobile: High', link=href('AudioQuality'))])
    adv = setgroup([row('key', 'API token', '•••• 4f2a · checked 2 min ago', link=href('TokenEmpty')), row('lock', 'Client ID', 'Built-in'),
                    row('circle-check', 'Test connection', None, trail=T('Run', 14.5, 700, C['primary']))])
    hint = pad(T('A custom token replaces the built-in client. Remove it to go back to the default.', 12.5, 500, C['ink2'], 'line-height:1.4'), t=10, l=28 if IOS() else 24, r=28)
    out = '<div style="margin:22px %dpx 0">%s</div>' % (20 if IOS() else 16, FX([T('Sign out of Tidal', 16, 700, C['danger'])], jc='center', ex='height:52px;border-radius:%dpx;background:%s' % (24 if IOS() else 24, C['surface'])))
    return root(body(COL([hd, acct, label('Account'), acc, label('Advanced'), adv, hint, out])) + chrome('Settings', False))


def s_tokenempty():
    return token_sheet('empty')


def s_tokenbusy():
    return token_sheet('busy')


def s_tokenerror():
    return token_sheet('error')


def s_textprompt():
    base = s_playlist()
    if IOS():
        field = FX([T('Night drive', 16, 500)], ex='height:38px;padding:0 12px;border-radius:10px;background:%s;border:1.5px solid %s;box-sizing:border-box;margin:14px 0 0;width:100%%' % (C['hair'], C['primary']))
        box = ('<div style="position:absolute;left:50%%;top:250px;transform:translateX(-50%%);width:284px;border-radius:34px;overflow:hidden;%s">%s%s</div>'
               % (glass('background:%s;' % ('rgba(44,44,60,.78)' if THEME == 'dark' else 'rgba(255,255,255,.88)')),
                  '<div style="padding:22px 20px 16px;display:flex;flex-direction:column;align-items:center">%s%s%s</div>' % (T('Rename playlist', 17, 700), T('Pick a name you will recognise in your library.', 13, 500, C['ink2'], 'text-align:center;margin-top:4px;line-height:1.35'), field),
                  '<div style="display:flex;border-top:1px solid %s;height:48px">%s<div style="width:1px;background:%s"></div>%s</div>' % (C['hair'], FX([T('Cancel', 17, 500, C['primary'])], jc='center', ex='flex:1'), C['hair'], FX([T('Rename', 17, 700, C['primary'])], jc='center', ex='flex:1'))))
    else:
        field = tfield('Night drive', 'Playlist name', 'focus', False)
        box = ('<div style="position:absolute;left:30px;right:30px;top:230px;border-radius:28px;background:%s;padding:24px 24px 18px;box-sizing:border-box">%s%s<div style="margin-top:20px"></div>%s%s</div>'
               % (C['surface3'], ic('playlist', 24, C['primary']), T('Rename playlist', 24, 600, ex='margin-top:14px'),
                  field.replace(C['surface'], C['surface3']), FX([T('Cancel', 14.5, 700, C['primary']), T('Rename', 14.5, 700, C['primary'])], gap=24, jc='flex-end', ex='margin-top:24px')))
    return over(base, dim(.5, IOS()) + box + keyboard(False))


SCREENS = [('Home', s_home), ('Search', s_search), ('Artist', s_artist), ('Album', s_album), ('NowPlaying', s_now), ('Library', s_library), ('Settings', s_settings), ('TrackMenu', s_trackmenu)]
LIGHT_SET = ('Home', 'NowPlaying', 'Library', 'Settings')
EXTRA = [('SearchStart', s_searchstart, 'Search start'), ('Playlist', s_playlist, 'Playlist'), ('ArtistAbout', s_about, 'Artist about'), ('Lyrics', s_lyrics, 'Lyrics'),
         ('Queue', s_queue, 'Queue'), ('ContextMenu', s_menu, 'Context menu'), ('AddToPlaylist', s_addpl, 'Add to playlist'), ('SortFilter', s_sort, 'Sort and filter'),
         ('Downloads', s_downloads, 'Downloads'), ('AudioQuality', s_audio, 'Audio and playback'), ('Welcome', s_welcome, 'Welcome')]
EXTRA2 = [('SourceDetail', s_sourcedetail, 'Source detail'), ('TokenEmpty', s_tokenempty, 'Token sheet · empty'), ('TokenBusy', s_tokenbusy, 'Token sheet · checking'), ('TokenError', s_tokenerror, 'Token sheet · error'), ('TextPrompt', s_textprompt, 'Text prompt')]
LABELS = {'Home': 'Home', 'Search': 'Search', 'Artist': 'Artist', 'Album': 'Album', 'NowPlaying': 'Now playing', 'Library': 'Library', 'Settings': 'Settings', 'TrackMenu': 'Play from sheet'}
LABELS.update(dict((n, l) for n, f, l in EXTRA + EXTRA2))

TEMPLATE = '''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>@@TITLE@@</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
body{margin:0}
a{text-decoration:none;color:inherit}
</style>
</helmet>
@@BODY@@
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":390,"height":844}}'>
class Component extends DCLogic {
  renderVals() { return {}; }
}
</script>
</body>
</html>
'''


# ---------------------------------------------------------------- Brand: name, icon, splash
BR = dict(bg='#0E0E14', ink='#E8E6F2', ink2='#BDBACB', ink3='#8C899C', surface='#17171F', hair='rgba(255,255,255,.08)',
          s1='#8C7BFF', s2='#B7A9FF', s3='#E3DEFF', deep1='#2D2187', deep2='#150E3A',
          l_bg='#F7F6FB', l_s1='#5B45D6', l_s2='#8470F0', l_s3='#C9BEFF', l_ink='#14131C', l_ink2='#4A485C')
_gid = [0]
STONES = [  # bottom, middle, top   (108 x 108 grid, safe circle r=33 around 54,54)
    (54, 72, 24, 12, -2), (56, 49, 15, 8, 3), (52, 32, 9, 6, -4)]


def stones_g(cols, op=1):
    out = ''
    for (cx, cy, rx, ry, rot), col in zip(STONES, cols):
        out += '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" transform="rotate(%s %s %s)" fill="%s" opacity="%s"/>' % (cx, cy, rx, ry, rot, cx, cy, col, op)
    return out


def svg_mark(px, cols):
    h = px * 62 / 52
    return '<svg width="%s" height="%s" viewBox="28 24 52 62" style="display:block;flex-shrink:0" aria-hidden="true">%s</svg>' % (round(px, 1), round(h, 1), stones_g(cols))


def svg_icon(px, bgc=('#2D2187', '#150E3A'), cols=None, scale=1.12, mask=True, glow=True, flat=None, shape='ios'):
    _gid[0] += 1
    g = 'g%d' % _gid[0]
    cols = cols or (BR['s1'], BR['s2'], BR['s3'])
    rx = {'ios': 24.2, 'circle': 54, 'squircle': 38, 'round': 24, 'none': 0, 'drop': 54}[shape]
    bgfill = ('<rect width="108" height="108" rx="%s" fill="%s"/>' % (rx, flat)) if flat else (
        '<defs><linearGradient id="%sa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>'
        '<radialGradient id="%sb" cx=".5" cy=".42" r=".55"><stop offset="0" stop-color="#8C7BFF" stop-opacity=".30"/><stop offset="1" stop-color="#8C7BFF" stop-opacity="0"/></radialGradient></defs>'
        '<rect width="108" height="108" rx="%s" fill="url(#%sa)"/>%s' % (g, bgc[0], bgc[1], g, rx, g, ('<rect width="108" height="108" rx="%s" fill="url(#%sb)"/>' % (rx, g)) if glow else ''))
    drop = ' style="border-radius:50%% 50%% 50%% 8%%"' if shape == 'drop' else ''
    return ('<svg width="%s" height="%s" viewBox="0 0 108 108" style="display:block;flex-shrink:0"%s aria-hidden="true">%s<g transform="translate(54 54) scale(%s) translate(-54 -54)">%s</g></svg>'
            % (px, px, drop, bgfill, scale, stones_g(cols)))


def wordmark(size, col, ex=''):
    return '<div style="font-size:%spx;font-weight:800;letter-spacing:-.045em;line-height:1;color:%s;%s">overtone</div>' % (size, col, ex)


def tx(s, size=14, w=500, col=None, ex=''):
    return '<div style="font-size:%spx;font-weight:%s;color:%s;line-height:1.45;%s">%s</div>' % (size, w, col or BR['ink2'], ex, s)


def cap(s, col=None):
    return '<div style="font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:%s">%s</div>' % (col or BR['ink3'], s)


def bwrap(w, h, inner, bg=None, pad=64):
    return '<div style="position:relative;width:%spx;height:%spx;overflow:hidden;background:%s;color:%s;font-family:\'Figtree\',system-ui,sans-serif;padding:%spx;box-sizing:border-box">%s</div>' % (w, h, bg or BR['bg'], BR['ink'], pad, inner)


def col_(items, gap=14, ex=''):
    return '<div style="display:flex;flex-direction:column;gap:%spx;%s">%s</div>' % (gap, ex, ''.join(items))


def row_(items, gap=14, ex=''):
    return '<div style="display:flex;flex-direction:row;gap:%spx;%s">%s</div>' % (gap, ex, ''.join(items))


def swatch(hexv, name, dark_text=False):
    return row_(['<div style="width:44px;height:44px;border-radius:12px;background:%s;border:1px solid rgba(255,255,255,.12);flex-shrink:0"></div>' % hexv,
                 col_([tx(name, 13.5, 700, BR['ink']), tx(hexv, 12, 500, BR['ink3'], 'font-family:IBM Plex Mono,monospace')], 2)], 12, 'align-items:center')


def frame_tile(t, label, offs):
    # offs: dy for (bottom, middle, top) and opacity
    s = ''
    for (cx, cy, rx, ry, rot), col, (dy, op) in zip(STONES, (BR['s1'], BR['s2'], BR['s3']), offs):
        s += '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" transform="translate(0 %s) rotate(%s %s %s)" fill="%s" opacity="%s"/>' % (cx, cy, rx, ry, dy, rot, cx, cy, col, op)
    return col_(['<div style="width:150px;height:150px;border-radius:24px;background:%s;display:flex;align-items:center;justify-content:center"><svg width="104" height="124" viewBox="28 -6 52 92" style="display:block">%s</svg></div>' % (BR['surface'], s),
                 tx(t, 12, 700, BR['ink'], 'font-family:IBM Plex Mono,monospace'), tx(label, 12, 500, BR['ink3'])], 6)


def b_brand():
    dk = (BR['s1'], BR['s2'], BR['s3'])
    lt = (BR['l_s1'], BR['l_s2'], BR['l_s3'])
    left = col_([svg_icon(300, shape='ios'), wordmark(100, BR['ink'], 'margin-top:26px'),
                 tx('Every source, one sound.', 24, 600, BR['ink'], 'margin-top:4px'),
                 tx('Local files, Tidal and YouTube Music in one library, one queue, one search.', 15, 500, BR['ink2'], 'max-width:430px')], 8, 'width:520px')
    why = col_([cap('The name'), tx('An <b style="color:#E8E6F2">overtone</b> is a higher tone that sounds above a note and gives it its colour. The mark is that picture: a large fundamental with two smaller tones stacked above it, which also reads as three noteheads. Three tones, three sources (Local, Tidal, YouTube Music), heard as one sound. Eight letters, lower case, easy to say and to type into a search bar.', 15, 500),
                cap('Name choice', None), tx('<b style="color:#E8E6F2">Overtone</b> is the pick. Alternates if it is taken: <b style="color:#E8E6F2">Timbre</b> and <b style="color:#E8E6F2">Tutti</b>. A quick search found no music player or streaming app called Overtone, only a practice app, tuner apps and a meditation app, but I could not check store listings or trademarks: verify the App Store and Play names, the <span style="font-family:IBM Plex Mono,monospace">overtone.*</span> domains and the GitHub org before committing.', 14, 500),
                cap('Where the name goes'), tx('Display name only: <span style="font-family:IBM Plex Mono,monospace">CFBundleDisplayName</span> and <span style="font-family:IBM Plex Mono,monospace">android:label</span>. The bundle id and the repo name do not change.', 14, 500)], 10, 'width:470px')
    sw = col_([cap('Mark colours'), swatch(BR['s1'], 'Tone 1, fundamental'), swatch(BR['s2'], 'Tone 2, overtone'), swatch(BR['s3'], 'Tone 3, overtone'), swatch(BR['deep1'], 'Icon background, top'), swatch(BR['deep2'], 'Icon background, bottom'),
               cap('Light mark', None), swatch(BR['l_s1'], 'Tone 1, light'), swatch(BR['l_s2'], 'Tone 2, light'), swatch(BR['l_s3'], 'Tone 3, light')], 10, 'width:300px')
    lock = row_([col_([cap('Lockups'), row_([svg_mark(56, dk), wordmark(64, BR['ink'])], 18, 'align-items:center'),
                       '<div style="margin-top:10px;display:flex;flex-direction:row;align-items:center;gap:18px;background:%s;border-radius:24px;padding:22px 26px">%s%s</div>' % (BR['l_bg'], svg_mark(56, lt), wordmark(64, BR['l_ink']))], 14),
                 col_([cap('Size ladder'), row_([svg_icon(120), svg_icon(87), svg_icon(60), svg_icon(40), svg_icon(29)], 18, 'align-items:flex-end'),
                       tx('180, 120, 87, 60, 40 and 29 px: the three tones stay separate down to 29 px because the gaps are 3 units wide on a 108 unit grid.', 12.5, 500, BR['ink3'], 'max-width:420px')], 14)], 56)
    anim = col_([cap('Launch animation (Android splash and the first app screen)'), row_([
        frame_tile('0 ms', 'tones above, hidden', [(-26, 0), (-34, 0), (-42, 0)]),
        frame_tile('180 ms', 'base lands', [(0, 1), (-18, .7), (-30, .3)]),
        frame_tile('360 ms', 'middle lands', [(0, 1), (0, 1), (-16, .7)]),
        frame_tile('560 ms', 'top lands, settles', [(0, 1), (0, 1), (0, 1)]),
        col_([tx('Spring (stiffness 380, damping .65), 90 ms between tones, the fundamental never moves. Total 650 ms, then the home screen cross-fades in. Skipped when the system asks for reduced motion: the final frame is shown at once.', 13, 500, BR['ink2'], 'max-width:340px')], 4, 'padding-left:16px')], 18, 'align-items:flex-start')], 12)
    body = row_([left, col_([row_([why, sw], 60), lock, anim], 40)], 70)
    return bwrap(1880, 1180, body)


def b_icons():
    dk = (BR['s1'], BR['s2'], BR['s3'])
    mono = ('#FFFFFF',) * 3

    def lab(t, s=None):
        return col_([cap(t, BR['ink']), tx(s, 12.5, 500, BR['ink3'], 'max-width:300px') if s else ''], 3)

    ios = row_([col_([svg_icon(260), lab('Default', 'Brand colours on the violet gradient.')], 12),
                col_([svg_icon(260, bgc=('#2A2A38', '#12121A'), glow=False), lab('Dark', 'Near black, same tones (the tones carry the colour).')], 12),
                col_([svg_icon(260, flat='#000000', cols=('#FFFFFF', '#CFCFCF', '#9A9A9A'), glow=False), lab('Tinted / mono', 'Grey ramp on black: the system tints it. Keep three distinct lightness steps.')], 12),
                col_([lab('iOS 26 layered (Icon Composer)', 'Export the background and each tone as its own layer so Liquid Glass can give depth. Specular and blur are applied by the system, do not paint them.'),
                      row_([svg_icon(110, bgc=('#2D2187', '#150E3A')), '<div style="width:110px;height:110px;border-radius:26px;background:#1a1a22;display:flex;align-items:center;justify-content:center">%s</div>' % svg_mark(60, (BR['s1'], 'none', 'none')),
                            '<div style="width:110px;height:110px;border-radius:26px;background:#1a1a22;display:flex;align-items:center;justify-content:center">%s</div>' % svg_mark(60, ('none', BR['s2'], 'none')),
                            '<div style="width:110px;height:110px;border-radius:26px;background:#1a1a22;display:flex;align-items:center;justify-content:center">%s</div>' % svg_mark(60, ('none', 'none', BR['s3']))], 10)], 12, 'width:490px')], 40)
    layers = row_([col_([svg_icon(200, shape='none', scale=1, glow=True, cols=('none', 'none', 'none')), lab('Background layer', 'Solid gradient, full bleed 108 x 108 dp.')], 10),
                   col_(['<div style="width:200px;height:200px;background:repeating-conic-gradient(#222 0 25%%, #1a1a1a 0 50%%) 50%% / 16px 16px;position:relative"><svg width="200" height="200" viewBox="0 0 108 108" style="position:absolute;left:0;top:0">%s<circle cx="54" cy="54" r="33" fill="none" stroke="#ff7a59" stroke-width=".5" stroke-dasharray="2 2"/></svg></div>' % stones_g(dk), lab('Foreground layer', 'Tones inside the 66 dp safe circle (dashed).')], 10),
                   col_(['<div style="width:200px;height:200px;background:repeating-conic-gradient(#222 0 25%%, #1a1a1a 0 50%%) 50%% / 16px 16px"><svg width="200" height="200" viewBox="0 0 108 108">%s</svg></div>' % stones_g(('#fff',) * 3), lab('Monochrome layer', 'Alpha only. Used for the themed icon.')], 10)], 28)
    masks = row_([col_([svg_icon(110, shape=s), tx(n, 12, 600, BR['ink3'])], 8, 'align-items:center') for s, n in (('circle', 'Circle'), ('squircle', 'Squircle'), ('round', 'Rounded square'))], 22)
    themed = row_([col_([svg_icon(110, flat='#E3DEFF', cols=('#5B45D6',) * 3, scale=1.12, shape='circle'), tx('Themed, light', 12, 600, BR['ink3'])], 8, 'align-items:center'),
                   col_([svg_icon(110, flat='#3A2C94', cols=('#E3DEFF',) * 3, scale=1.12, shape='circle'), tx('Themed, dark', 12, 600, BR['ink3'])], 8, 'align-items:center'),
                   col_(['<div style="display:flex;align-items:center;gap:10px;height:40px;padding:0 16px;border-radius:20px;background:#000;border:1px solid rgba(255,255,255,.1)">%s%s</div>' % (svg_mark(18, mono), tx('Notification', 12.5, 600, '#fff')), tx('Small icon, white, 24 dp', 12, 600, BR['ink3'])], 8, 'align-items:center;justify-content:center')], 30)
    store = row_([col_([svg_icon(150, shape='round'), tx('Play Store 512 px, full square, no mask baked in', 12, 500, BR['ink3'], 'max-width:170px')], 8),
                  col_([tx('Sizes to export', 13, 700, BR['ink']), tx('iOS: 1024 px master (Default, Dark, Tinted), Icon Composer layers.<br>Android: adaptive foreground, background and monochrome vector drawables (108 dp), Play Store 512 px, notification small icon vector.', 13, 500, BR['ink2'], 'max-width:460px')], 6)], 26)
    body = col_([cap('iOS 26 · Liquid Glass icon (system applies the mask and the glass)'), ios, '<div style="height:10px"></div>', cap('Android · Adaptive icon, 108 dp, safe zone 66 dp'), layers,
                 row_([col_([cap('Launcher masks'), masks], 14), col_([cap('Material You themed icon and notification'), themed], 14), col_([cap('Play Store'), store], 14)], 64)], 18)
    return bwrap(1880, 1180, body, pad=56)


def b_splash(plat, light):
    bg = BR['l_bg'] if light else BR['bg']
    cols = (BR['l_s1'], BR['l_s2'], BR['l_s3']) if light else (BR['s1'], BR['s2'], BR['s3'])
    ink = BR['l_ink'] if light else BR['ink']
    if plat == 'ios':
        mid = col_([svg_mark(104, cols), wordmark(44, ink, 'margin-top:26px')], 0, 'align-items:center')
        note = 'Launch screen (static)'
    else:
        circ = '<div style="width:192px;height:192px;border-radius:96px;background:%s;display:flex;align-items:center;justify-content:center;overflow:hidden">%s</div>' % ('#E3DEFF' if light else BR['deep1'], svg_mark(78, cols))
        mid = circ
        note = 'Android 12 splash (icon + background colour)'
    foot = '<div style="position:absolute;left:0;right:0;bottom:40px;text-align:center;font-size:11.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:%s;opacity:.5">%s</div>' % (ink, note)
    return '<div style="position:relative;width:390px;height:844px;overflow:hidden;background:%s;font-family:\'Figtree\',system-ui,sans-serif;display:flex;align-items:center;justify-content:center">%s%s</div>' % (bg, mid, foot)


def brand_boards(out):
    files = {'Brand': (b_brand(), 'Overtone · Name and mark', 1880, 1180), 'AppIcon': (b_icons(), 'Overtone · App icon', 1880, 1180)}
    for plat, pn in (('ios', 'iOS'), ('and', 'Android')):
        for light in (False, True):
            files['Splash%s%s' % (pn, 'Light' if light else '')] = (b_splash(plat, light), '%s · Splash%s' % (pn, ' · light' if light else ''), 390, 844)
    ent = {}
    for k, (body, title, w, h) in files.items():
        html = TEMPLATE.replace('@@TITLE@@', title).replace('@@BODY@@', body)
        assert '{{' not in html, k
        with open(os.path.join(out, k + '.dc.html'), 'w') as f:
            f.write(html)
        ent[k + '.dc.html'] = {'title': title, 'w': w, 'h': h}
    xs = {'Brand': (0, 10400), 'AppIcon': (1960, 10400), 'SplashiOS': (3920, 10400), 'SplashiOSLight': (4390, 10400), 'SplashAndroid': (4860, 10400), 'SplashAndroidLight': (5330, 10400)}
    for k, (x, y) in xs.items():
        ent[k + '.dc.html'].update({'x': x, 'y': y})
    return ent


def build():
    global PLAT, C, THEME, PRE, UID
    os.makedirs(OUT, exist_ok=True)
    boards = {}
    order = []
    jobs = []
    for plat, pre, y in (('ios', 'Ios', 1580), ('and', 'Android', 2810)):
        for k, (name, fn) in enumerate(SCREENS):
            jobs.append((plat, pre, name, fn, 'dark', k * 470, y))
    lx = 0
    for plat, pre in (('ios', 'Ios'), ('and', 'Android')):
        for name, fn in SCREENS:
            if name in LIGHT_SET:
                jobs.append((plat, pre, name, fn, 'light', lx * 470, 4040))
                lx += 1
    for plat, pre, y in (('ios', 'Ios', 5380), ('and', 'Android', 6600)):
        for k, (name, fn, lab) in enumerate(EXTRA):
            jobs.append((plat, pre, name, fn, 'dark', k * 470, y))
    for plat, pre, y in (('ios', 'Ios', 7900), ('and', 'Android', 9120)):
        for k, (name, fn, lab) in enumerate(EXTRA2):
            jobs.append((plat, pre, name, fn, 'dark', k * 470, y))
    for plat, pre, name, fn, theme, x, y in jobs:
        PLAT, PRE, THEME = plat, pre, theme
        C = DARK if theme == 'dark' else LIGHT
        UID = 0
        fname = '%s%s%s.dc.html' % (pre, name, 'Light' if theme == 'light' else '')
        label = LABELS[name]
        title = '%s · %s%s' % ('iOS' if plat == 'ios' else 'Android', label, ' · light' if theme == 'light' else '')
        html = TEMPLATE.replace('@@TITLE@@', title).replace('@@BODY@@', fn())
        assert '{{' not in html, fname
        with open(os.path.join(OUT, fname), 'w') as f:
            f.write(html)
        entry = {'x': x, 'y': y, 'w': 390, 'h': 844, 'title': title}
        if theme == 'dark':
            entry['is_interactive'] = True
        boards[fname] = entry
        order.append(fname)
    bent = brand_boards(OUT)
    cj = {
        'v': 3, 'createdOnFiles': {'v': 1, 'at': '2026-12-30T14:05:00Z'}, 'title': 'Musicplayer app design', 'launch': {'view': 'canvas'}, 'pages': [],
        'boards': dict([('Main.dc.html', {'x': 0, 'y': 0, 'w': 1880, 'h': 1180, 'title': 'Design direction'})] + list(boards.items()) + list(bent.items())),
        'order': ['Main.dc.html'] + order + list(bent.keys()),
        'notes': {
            't_ios': {'x': 0, 'y': 1330, 'text': 'iOS 26 · Liquid Glass', 'kind': 'title1', 'maxW': 3760},
            't_and': {'x': 0, 'y': 2560, 'text': 'Android · Material 3 Expressive', 'kind': 'title1', 'maxW': 3760},
            't_light': {'x': 0, 'y': 3790, 'text': 'Light theme · iOS then Android', 'kind': 'title1', 'maxW': 3760},
            't_ios2': {'x': 0, 'y': 5130, 'text': 'iOS 26 · Search start, playlist, artist bio, lyrics, queue, menus, downloads, audio, welcome', 'kind': 'title1', 'maxW': 5170},
            't_ios3': {'x': 0, 'y': 7650, 'text': 'iOS 26 · Text input: source detail, API token sheet (empty, checking, error), short text prompt', 'kind': 'title1', 'maxW': 3000},
            't_and3': {'x': 0, 'y': 8870, 'text': 'Android · Text input: source detail, API token sheet (empty, checking, error), short text prompt', 'kind': 'title1', 'maxW': 3000},
            't_brand': {'x': 0, 'y': 10150, 'text': 'Brand · Name, app icon, splash screens', 'kind': 'title1', 'maxW': 5170},
            't_and2': {'x': 0, 'y': 6350, 'text': 'Android · Search start, playlist, artist bio, lyrics, queue, menus, downloads, audio, welcome', 'kind': 'title1', 'maxW': 5170},
        },
        'designSystems': [],
    }
    with open(os.path.join(OUT, 'canvas.json'), 'w') as f:
        json.dump(cj, f, indent=1)
    print(len(order), 'boards')
    for fn_ in order[:3]:
        print(fn_, os.path.getsize(os.path.join(OUT, fn_)))


build()
