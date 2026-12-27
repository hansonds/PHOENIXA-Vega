#!/usr/bin/env python3
"""
Draws the festival pictures of src/season/seasons.json into PNG files (src/season/sprites/) and writes
src/season/sprites.ts, so PHOENIXA needs no SVG library on the TV. Run again after changing seasons.json.
Needs rsvg-convert (librsvg).
"""
import json, math, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src', 'season')
OUT = os.path.join(SRC, 'sprites')
PX_PER_DP = 2  # a 1080p TV screen
MAX_PX = 640

data = json.load(open(os.path.join(SRC, 'seasons.json')))
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    os.remove(os.path.join(OUT, f))

def box(n):
    return data['box'].get(n, [100, 100])

# Every picture with every colour it is used in, and the largest size it is shown at
combos = {}
def use(n, c, size):
    k = (n, c.lower())
    combos[k] = max(combos.get(k, 0), size)
for ls in data['scenes'].values():
    for l in ls:
        k = l['k']
        if k == 'fall':
            for s in l['s']:
                for c in l['c']: use(s, c, l['size'][1])
        elif k == 'gar':
            for c in l['c']: use(l['s'], c, l['size'])
            if 'leaf' in l: use('leafbud', '#ffffff', 7)
        elif k == 'fix': use(l['s'], l['c'], l['size'])
        elif k in ('bob', 'hang'):
            for e in l['items']: use(e['s'], e['c'], e['size'])
            if 'flame' in l: use('flame', '#ffffff', 40)
        elif k == 'fly':
            for c in l['c']: use(l['s'], c, l['size'][1])

def svg_of(n, color):
    bw, bh = box(n)
    parts = []
    for s in data['sprites'][n]:
        c = color if s['f'] == '$' else s['f']
        o = s.get('o', 1)
        if 'c' in s:
            cx, cy, r = s['c']
            parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}" fill-opacity="{o}"/>')
        elif s.get('s', 0) > 0:
            parts.append(f'<path d="{s["d"]}" fill="none" stroke="{c}" stroke-opacity="{o}" stroke-width="{s["s"]}" stroke-linecap="round" stroke-linejoin="round"/>')
        else:
            parts.append(f'<path d="{s["d"]}" fill="{c}" fill-opacity="{o}"/>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {bw} {bh}" width="{bw}" height="{bh}">{"".join(parts)}</svg>'

def render(svg, name, width):
    path = os.path.join(OUT, name + '.png')
    subprocess.run(['rsvg-convert', '-w', str(int(width)), '-o', path], input=svg.encode(), check=True)
    return name

entries = []
for (n, c), size in sorted(combos.items()):
    px = min(MAX_PX, max(16, int(math.ceil(size * PX_PER_DP))))
    name = f'{n}_{c.lstrip("#")}'
    render(svg_of(n, c), name, px)
    entries.append((f'{n}|{c}', name))

# Shapes the drawing code tints with a colour of its own (white pictures)
extra = {
    'star4': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 0Q56.5 43.5 100 50Q56.5 56.5 50 100Q43.5 56.5 0 50Q43.5 43.5 50 0Z" fill="#fff"/></svg>',
    'glow': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#g)"/></svg>',
    'dot': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#fff"/></svg>',
    # One swag of a garland: 400 x 100 for a dip of 100 (stretched to each garland's own)
    'swag': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 104"><path d="M0 2Q200 202 400 2" fill="none" stroke="#fff" stroke-width="6"/></svg>',
}
for n, s in extra.items():
    render(s, '_' + n, 400 if n == 'swag' else 96)

# Onam: the flower carpet, one picture for each of the ten days
def pookkalam(day, r0=100.0):
    tones = ['#fff8e6', '#d9304f', '#ffd21f', '#ff8a00', '#7a3fb0', '#fff4d6', '#3f9a4a', '#ff5c86', '#ffb800', '#c22a3a']
    side = 2.1 * r0
    p = []
    for q in range(max(2, day), 0, -1):
        r = r0 * q / 10
        pr = r0 / 10 * (0.92 if q % 2 == 1 else 0.8)
        col = tones[(q - 1) % 10]
        p.append(f'<circle cx="0" cy="0" r="{r - pr * 0.35:.2f}" fill="{col}"/>')
        k = 6 + q * 3
        for i in range(k):
            a = i / k * 2 * math.pi + q * 0.3
            p.append(f'<circle cx="{math.cos(a) * (r - pr * 0.35):.2f}" cy="{math.sin(a) * (r - pr * 0.35):.2f}" r="{pr * 0.62:.2f}" fill="{col}"/>')
    if day >= 5:
        r = r0 * min(day, 10) / 10
        petal = f'M0 {-r * 0.28:.2f}Q{r * 0.13:.2f} {-r * 0.45:.2f} 0 {-r * 0.68:.2f}Q{-r * 0.13:.2f} {-r * 0.45:.2f} 0 {-r * 0.28:.2f}Z'
        for i in range(8):
            p.append(f'<path d="{petal}" fill="#fff8e6" transform="rotate({i * 45})"/>')
        p.append(f'<circle cx="0" cy="0" r="{r0 * 0.13:.2f}" fill="#d9304f"/>')
        p.append(f'<circle cx="0" cy="0" r="{r0 * 0.08:.2f}" fill="#ffd21f"/>')
    h = side / 2
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-h} {-h} {side} {side}">{"".join(p)}</svg>'

for day in range(1, 11):
    render(pookkalam(day), f'_pook{day}', 500)

# The gold border of a Kerala saree: one repeating piece, 14 wide and 21 high (in dp, drawn at 4 px a dp)
kasavu = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 21">'
          '<rect x="0" y="0" width="14" height="15" fill="#f6edd8"/>'
          '<rect x="0" y="10" width="14" height="5" fill="#d8a62c"/><rect x="0" y="2" width="14" height="1.4" fill="#d8a62c"/>'
          '<path d="M0 15L7 21L14 15Z" fill="#d8a62c"/>'
          '<path d="M7 10.6L9.4 12.5L7 14.4L4.6 12.5Z" fill="#f6e2a0"/></svg>')
render(kasavu, '_kasavu', 56)

with open(os.path.join(SRC, 'sprites.ts'), 'w') as f:
    f.write('/* Made by tools/make-season-sprites.py from seasons.json: do not change by hand */\n')
    f.write('/* eslint-disable */\n')
    f.write('export const SPRITES: Record<string, any> = {\n')
    for key, name in entries:
        f.write(f"  '{key}': require('./sprites/{name}.png'),\n")
    f.write('};\n\n')
    f.write('export const SHAPES = {\n')
    for n in extra:
        f.write(f"  {n}: require('./sprites/_{n}.png'),\n")
    f.write(f"  kasavu: require('./sprites/_kasavu.png'),\n")
    f.write('};\n\n')
    f.write('export const POOKKALAM: any[] = [\n')
    for day in range(1, 11):
        f.write(f"  require('./sprites/_pook{day}.png'),\n")
    f.write('];\n')
print(len(entries), 'pictures')
