"""usage: python crop.py shot.png x0 y0 x1 y1 [step]  - coarse ASCII of a region (brightness + colour letters)."""
import sys, os
src = open(os.path.join(os.path.dirname(__file__), '..', '..', '2026-12-05-rattlers', 'tests', 'pngstat.py')).read().split('w, h, bpp, rows = load')[0]
exec(src)
w, h, bpp, rows = load(sys.argv[1]); x0, y0, x1, y1 = map(int, sys.argv[2:6]); st = int(sys.argv[6]) if len(sys.argv) > 6 else 4
for y in range(y0, min(y1, h), st * 2):
    line = ''
    for x in range(x0, min(x1, w), st):
        r, g, b = rows[y][x * bpp:x * bpp + 3]; m = max(r, g, b)
        if m < 25: c = ' '
        elif m < 70: c = '.'
        elif r > 200 and g > 200 and b > 150: c = '@'
        elif r > g + 60 and r > b + 60: c = 'R'
        elif g > r + 60: c = 'G'
        elif m < 140: c = ':'
        else: c = '#'
        line += c
    print(line)
