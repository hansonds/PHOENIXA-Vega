#!/usr/bin/env python3
"""
Paints the pieces of the Live TV group tiles (as Android PHOENIXA's GroupArt) into assets/live/:
the coloured light (white, tinted in the app), the rings and glass shine, and each emblem: a letter of a language
or a subject's picture. Needs rsvg-convert, Noto fonts for the scripts, and the Material icons (outlined).
"""
import math, os, subprocess, sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'live')
ICONS = sys.argv[1] if len(sys.argv) > 1 else '/tmp/mi/package/outlined'
os.makedirs(OUT, exist_ok=True)
W, H = 384, 216
x, y = W - H * 0.33, H * 0.34

def render(svg, name, w=None):
    args = ['rsvg-convert', '-o', os.path.join(OUT, name + '.png')]
    if w: args[1:1] = ['-w', str(w)]
    subprocess.run(args, input=svg.encode(), check=True)

# The group's light: tinted with its colour in the app
render(f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}">
<defs>
<radialGradient id="a" cx="0" cy="{H*1.05}" r="{H*0.9}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.26"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="b" cx="{x}" cy="{y}" r="{H*0.95}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.62"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.20"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="c" cx="0" cy="0" r="{H*0.34}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>
<rect width="{W}" height="{H}" fill="url(#a)"/><rect width="{W}" height="{H}" fill="url(#b)"/>
<g transform="translate({x} {y + H*0.224}) scale(1 0.22)"><circle r="{H*0.34}" fill="url(#c)"/></g>
</svg>''', 'light')

# Rings and glass, white, three places for the shine
def arc(r, a0, sweep):
    a1 = math.radians(a0); a2 = math.radians(a0 + sweep)
    return f'M{x + r*math.cos(a1):.1f} {y + r*math.sin(a1):.1f}A{r} {r} 0 0 1 {x + r*math.cos(a2):.1f} {y + r*math.sin(a2):.1f}'
r = H * 0.36
for turn in range(3):
    m = W * (0.18 + 0.2 * turn)
    render(f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}">
<defs><linearGradient id="s" x1="{m - H*0.55}" y1="0" x2="{m + H*0.55}" y2="{H*0.5}" gradientUnits="userSpaceOnUse">
<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.42" stop-color="#fff" stop-opacity="0.03"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.15"/>
<stop offset="0.53" stop-color="#fff" stop-opacity="0.05"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<circle cx="{x}" cy="{y}" r="{r}" fill="none" stroke="#fff" stroke-opacity="0.10" stroke-width="2"/>
<circle cx="{x}" cy="{y}" r="{H*0.5}" fill="none" stroke="#fff" stroke-opacity="0.05" stroke-width="2"/>
<path d="{arc(r, 195, 62)}" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>
<path d="{arc(r, 20, 34)}" fill="none" stroke="#fff" stroke-opacity="0.30" stroke-width="3" stroke-linecap="round"/>
<rect width="{W}" height="{H}" fill="url(#s)"/>
</svg>''', f'rings{turn}')

# Emblems: white, square
ICON_NAMES = ['radio', 'newspaper', 'music_note', 'auto_awesome', 'child_care', 'sports_cricket', 'sports_soccer', 'movie',
              'travel_explore', 'pets', 'checkroom', 'self_improvement', 'restaurant', 'sentiment_very_satisfied', 'trending_up',
              'flight', 'wb_sunny', 'school', 'shopping_bag', 'directions_car', 'sports_esports', 'theater_comedy', 'favorite', 'live_tv']
for n in ICON_NAMES:
    svg = open(os.path.join(ICONS, n + '.svg')).read().replace('<svg ', '<svg fill="#ffffff" ', 1)
    render(svg, 'i_' + n, 128)

LETTERS = {'ml': 'മ', 'ta': 'த', 'te': 'తె', 'kn': 'ಕ', 'hi': 'हि', 'bn': 'অ', 'mr': 'म', 'gu': 'ગ', 'pa': 'ਪ', 'or': 'ଓ', 'ar': 'ع',
           'en': 'En', 'de': 'De', 'fr': 'Fr', 'es': 'Es', 'it': 'It', 'pt': 'Pt', 'ru': 'Я', 'zh': '中', 'ja': 'あ', 'ko': '한'}
for k, l in LETTERS.items():
    size = 80 if len(l) > 1 and l.isascii() else 104
    render(f'''<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
<text x="64" y="64" dominant-baseline="central" text-anchor="middle" font-family="Noto Sans, Noto Sans Malayalam, Noto Sans Tamil, Noto Sans Telugu, Noto Sans Kannada, Noto Sans Devanagari, Noto Sans Bengali, Noto Sans Gujarati, Noto Sans Gurmukhi, Noto Sans Oriya, Noto Sans Arabic, Noto Sans CJK JP, Noto Sans CJK KR, DejaVu Sans" font-weight="bold" font-size="{size}" fill="#ffffff">{l}</text>
</svg>''', 'l_' + k)
print('done')
