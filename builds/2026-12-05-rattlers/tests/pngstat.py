"""Tiny PNG inspector (stdlib only): stats + coarse ASCII view, to sanity-check screenshots without an image viewer.
usage: python tests/pngstat.py shot.png [cols]
"""
import sys, zlib, struct

def load(path):
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    pos, idat, w = 8, b'', 0
    while pos < len(data):
        ln, = struct.unpack('>I', data[pos:pos+4]); typ = data[pos+4:pos+8]; body = data[pos+8:pos+8+ln]
        if typ == b'IHDR':
            w, h, bd, ct = struct.unpack('>IIBB', body[:10])
            assert bd == 8 and ct in (2, 6), (bd, ct)
            bpp = 3 if ct == 2 else 4
        elif typ == b'IDAT': idat += body
        pos += 12 + ln
    raw = zlib.decompress(idat)
    stride = w * bpp
    rows, prev, i = [], bytearray(stride), 0
    for y in range(h):
        f = raw[i]; line = bytearray(raw[i+1:i+1+stride]); i += 1 + stride
        for x in range(stride):
            a = line[x-bpp] if x >= bpp else 0; b = prev[x]; c = prev[x-bpp] if x >= bpp else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + b) & 255
            elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c; pa, pb, pc = abs(p-a), abs(p-b), abs(p-c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(line); prev = line
    return w, h, bpp, rows

w, h, bpp, rows = load(sys.argv[1])
cols = int(sys.argv[2]) if len(sys.argv) > 2 else 100
sat = bright = 0
hues = [0]*6
for y in range(0, h, 2):
    r_ = rows[y]
    for x in range(0, w, 2):
        r, g, b = r_[x*bpp], r_[x*bpp+1], r_[x*bpp+2]
        mx, mn = max(r, g, b), min(r, g, b)
        if mx > 60: bright += 1
        if mx > 80 and mx - mn > 60:
            sat += 1
            hues[[r, g, b].index(mx) * 2 + (1 if mn == b or mn == r else 0) if False else [r, g, b].index(mx)] += 1
tot = (h//2) * (w//2)
print(f'{w}x{h} bright {100*bright/tot:.1f}%  colourful {100*sat/tot:.1f}%  dominant R/G/B among colourful: {hues[:3]}')
chars = ' .:-=+*#%@'
rh = max(1, int(h / (cols * h / w / 2)))
cw = max(1, w // cols)
for y in range(0, h, rh * 1):
    line = ''
    for x in range(0, w, cw):
        r, g, b = rows[y][x*bpp:x*bpp+3]
        mx, mn = max(r, g, b), min(r, g, b)
        if mx > 80 and mx - mn > 60: line += 'RGB'[[r, g, b].index(mx)].lower() if mx < 170 else 'RGB'[[r, g, b].index(mx)]
        else: line += chars[min(9, (r + g + b) // 77)]
    print(line)
