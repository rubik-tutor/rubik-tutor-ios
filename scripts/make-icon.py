# Draws the app icon (a 3x3 cube in the app's default view) and writes it as an RGB PNG:
# the App Store refuses icons with an alpha channel. Needs Python Playwright (Chromium).
#   python3 scripts/make-icon.py
import base64, math, os, struct, zlib
from playwright.sync_api import sync_playwright
N = 1024
# Isometric cube: U white on top, F green left, R red right (the app's default view).
C = {"U": "#ffffff", "F": "#009b48", "R": "#b71234"}
cx, cy, s = N / 2, N / 2, N * 0.185         # centre, half-size of a cube edge in px
ang = math.radians(30)
ex = (math.cos(ang) * s, math.sin(ang) * s)   # +x axis (to the right/down)
ez = (-math.cos(ang) * s, math.sin(ang) * s)  # +z axis (to the left/down)
ey = (0, -s)                                  # up
def P(x, y, z):  # cube coords in [-1, 1]
    return (cx + x * ex[0] + z * ez[0] + y * ey[0], cy + x * ex[1] + z * ez[1] + y * ey[1])
def quad(pts, fill):
    return f'<polygon points="{" ".join(f"{a:.1f},{b:.1f}" for a, b in pts)}" fill="{fill}"/>'
g, body = 0.045, []   # gap between tiles (in cube units)
body.append(quad([P(1,1,1), P(1,1,-1), P(-1,1,-1), P(-1,1,1)], "#11141a"))
body.append(quad([P(-1,1,1), P(1,1,1), P(1,-1,1), P(-1,-1,1)], "#11141a"))
body.append(quad([P(1,1,1), P(1,1,-1), P(1,-1,-1), P(1,-1,1)], "#11141a"))
t = 2 / 3
for i in range(3):
    for j in range(3):
        a0, a1 = -1 + i * t + g, -1 + (i + 1) * t - g
        b0, b1 = -1 + j * t + g, -1 + (j + 1) * t - g
        body.append(quad([P(a0, 1, b0), P(a1, 1, b0), P(a1, 1, b1), P(a0, 1, b1)], C["U"]))        # top
        body.append(quad([P(a0, 1 - j*t - g, 1), P(a1, 1 - j*t - g, 1), P(a1, 1 - (j+1)*t + g, 1), P(a0, 1 - (j+1)*t + g, 1)], C["F"]))
        body.append(quad([P(1, 1 - j*t - g, -a0), P(1, 1 - j*t - g, -a1), P(1, 1 - (j+1)*t + g, -a1), P(1, 1 - (j+1)*t + g, -a0)], C["R"]))
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="0 0 {N} {N}">
<defs><radialGradient id="bg" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="#34405a"/><stop offset="1" stop-color="#151b26"/></radialGradient>
<linearGradient id="shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".10"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<rect width="{N}" height="{N}" fill="url(#bg)"/>
<g stroke="#0b0d12" stroke-width="3" stroke-linejoin="round">{"".join(body)}</g>
<polygon points="{" ".join(f"{a:.1f},{b:.1f}" for a, b in [P(1,1,1), P(1,1,-1), P(-1,1,-1), P(-1,1,1)])}" fill="url(#shine)"/>
</svg>'''

with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page(viewport={"width": N, "height": N})
    page.set_content(f'<body style="margin:0">{svg}</body>')
    raw = page.evaluate(f"""async () => {{
      const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(document.querySelector('svg').outerHTML); await img.decode();
      const c = document.createElement('canvas'); c.width = c.height = {N}; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, {N}, {N}).data; let s = ''; for (let i = 0; i < d.length; i += 4) s += String.fromCharCode(d[i], d[i+1], d[i+2]);
      return btoa(s); }}""")
    b.close()
rgb = base64.b64decode(raw)
def chunk(kind, data): return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)
rows = b"".join(b"\x00" + rgb[y * N * 3:(y + 1) * N * 3] for y in range(N))
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", N, N, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")
out = os.path.join(os.path.dirname(__file__), "..", "RubikTutor/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png")
os.makedirs(os.path.dirname(out), exist_ok=True); open(out, "wb").write(png)
print("wrote", out, len(png), "bytes, colour type 2 (RGB, no alpha)")
