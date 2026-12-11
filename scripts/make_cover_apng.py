# 把靜態封面加上循環特效，輸出 APNG（預設圖＝原本的靜態封面，不支援 APNG 的地方會顯示它）
# 用法：python -I make_cover_apng.py <cover.png> <out.png> [frames_dir]
import io, math, struct, sys, zlib, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
FRAMES_DIR = sys.argv[3] if len(sys.argv) > 3 else None
N = 30            # 影格數
DELAY = (1, 15)   # 每格 1/15 秒，一輪 2 秒
SS = 2            # 超取樣倍率（特效抗鋸齒）

base = Image.open(SRC).convert('RGB')
W, H = base.size
base_np = np.asarray(base).astype(np.float32)

def rnd(seed):
    # 固定亂數，確保每次產生的動畫一樣
    return np.random.default_rng(seed)

def smooth_pulse(x):
    # 0..1 循環 → 0..1..0 的平滑脈衝
    return 0.5 - 0.5 * math.cos(2 * math.pi * (x % 1.0))

# ---------- 特效設定 ----------
FIREWORKS = [  # (cx, cy, 半徑, 相位, 主色)
    (827, 60, 46, 0.00, (255, 236, 150)),
    (964, 72, 40, 0.38, (255, 170, 210)),
    (784, 97, 24, 0.70, (190, 235, 255)),
]
SPARKLES = [  # (x, y, 大小, 相位, 顏色)
    (452, 50, 11, 0.05, (255, 255, 255)),
    (55, 92, 9, 0.55, (255, 250, 220)),
    (300, 36, 7, 0.30, (255, 255, 255)),
    (196, 288, 9, 0.80, (255, 240, 170)),
    (754, 100, 10, 0.20, (255, 255, 255)),
    (805, 192, 9, 0.65, (220, 250, 255)),
    (745, 280, 10, 0.42, (255, 225, 240)),
    (690, 330, 7, 0.90, (255, 255, 255)),
    (936, 70, 8, 0.12, (255, 245, 200)),
    (585, 62, 8, 0.72, (255, 255, 255)),
]
CONF_COLORS = [(255, 150, 190), (255, 214, 102), (130, 220, 190), (130, 190, 255), (200, 160, 255), (255, 180, 120)]
r = rnd(7)
CONFETTI = []
for i in range(30):
    CONFETTI.append(dict(
        x=float(r.uniform(760, 1020)), y0=float(r.uniform(0, 1)), sway=float(r.uniform(3, 8)),
        ph=float(r.uniform(0, 1)), flip=int(r.choice([1, 2])), rot=float(r.uniform(0, math.pi)),
        w=float(r.uniform(6, 9)), h=float(r.uniform(3, 4.5)), c=CONF_COLORS[i % len(CONF_COLORS)]))
CONF_TOP, CONF_SPAN = -15, 300  # 紙花從 y=-15 落到 y=285，一輪落一次後接回頂端

SPARKS = []
r = rnd(11)
for i in range(18):
    SPARKS.append(dict(ph=i / 18, ang=float(r.uniform(math.radians(150), math.radians(205))),
                       spd=float(r.uniform(70, 120)), c=[(255, 200, 90), (255, 140, 60), (120, 230, 255), (255, 240, 160)][i % 4],
                       sz=float(r.uniform(2.8, 4.6))))
SHOE = (626, 446)

# 標題掃光：只打在彩色字面上（灰階背景飽和度低，不會被照亮）
TB = (40, 36, 458, 172)
tcrop = np.asarray(base.crop(TB).convert('HSV')).astype(np.float32) / 255.0
title_mask = ((tcrop[..., 1] > 0.32) & (tcrop[..., 2] > 0.45)).astype(np.float32)
title_mask = np.asarray(Image.fromarray((title_mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255.0

def star(d, x, y, s, col, a):
    # 四角星（超取樣座標）
    if s <= 0.3 or a <= 0.01:
        return
    A = int(255 * min(1, a))
    k = s * 0.22
    d.polygon([(x, y - s), (x + k, y - k), (x + s, y), (x + k, y + k), (x, y + s), (x - k, y + k), (x - s, y), (x - k, y - k)], fill=col + (A,))
    rr = s * 0.28
    d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=(255, 255, 255, A))

def render(t):
    ov = Image.new('RGBA', (W * SS, H * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    S = SS
    # 1) 煙火：外擴的光點環，逐漸淡出
    for cx, cy, R, ph, col in FIREWORKS:
        p = (t + ph) % 1.0
        e = 1 - (1 - p) ** 2.2
        alpha = (1 - p) ** 1.3 * min(1, p / 0.12) * 0.95
        rays = 22 if R >= 30 else 12  # 小煙火光線少一點，避免擠成一圈
        rad = R * (0.45 + 0.55 * e)
        tail = rad * (0.42 - 0.22 * p)  # 光線長度：剛爆開時較長，之後縮短
        drop = 6 * p * p                # 微微下墜
        for k in range(rays):
            a = 2 * math.pi * k / rays + ph * 3
            ca, sa = math.cos(a), math.sin(a)
            x1, y1 = (cx + ca * rad) * S, (cy + sa * rad + drop) * S
            x0, y0 = (cx + ca * (rad - tail)) * S, (cy + sa * (rad - tail) + drop) * S
            A = int(255 * alpha)
            d.line([(x0, y0), (x1, y1)], fill=col + (int(A * 0.8),), width=max(1, int(1.6 * S)))
            tr = 1.3 * min(1, R / 40) * (1 - 0.4 * p) * S
            d.ellipse([x1 - tr, y1 - tr, x1 + tr, y1 + tr], fill=(255, 255, 255, A))
    # 2) 紙花：往下飄、左右擺、翻面
    for c in CONFETTI:
        prog = (c['y0'] + t) % 1.0
        y = CONF_TOP + prog * CONF_SPAN
        x = c['x'] + c['sway'] * math.sin(2 * math.pi * (t + c['ph']))
        fade = min(1, prog / 0.08, (1 - prog) / 0.12)
        sx = abs(math.cos(2 * math.pi * (c['flip'] * t + c['ph']))) * 0.85 + 0.15
        ang = c['rot'] + 0.5 * math.sin(2 * math.pi * (t + c['ph']))
        hw, hh = c['w'] / 2 * sx, c['h'] / 2
        pts = []
        for px, py in ((-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)):
            pts.append(((x + px * math.cos(ang) - py * math.sin(ang)) * S, (y + px * math.sin(ang) + py * math.cos(ang)) * S))
        shade = 0.82 + 0.18 * sx
        col = tuple(int(v * shade) for v in c['c'])
        d.polygon(pts, fill=col + (int(235 * fade),))
    # 3) 閃爍星星
    for x, y, s, ph, col in SPARKLES:
        v = smooth_pulse(t + ph) ** 3
        star(d, x * S, y * S, s * v * S, col, v)
    # 4) 跑鞋火花：從右腳往後噴，帶重力
    for sp in SPARKS:
        p = (t + sp['ph']) % 1.0
        def pos(q):
            dist = sp['spd'] * q * 1.05
            return (SHOE[0] + math.cos(sp['ang']) * dist, SHOE[1] + math.sin(sp['ang']) * dist - 26 * q + 60 * q * q)
        x, y = pos(p)
        xt, yt = pos(max(0.0, p - 0.07))
        a = (1 - p) ** 0.9 * min(1, p / 0.06)
        sz = sp['sz'] * (1 - 0.5 * p) * S
        d.line([(xt * S, yt * S), (x * S, y * S)], fill=sp['c'] + (int(170 * a),), width=max(1, int(sz * 0.9)))
        if sp['sz'] > 3.9:
            star(d, x * S, y * S, sz * 1.7, sp['c'], a)
        else:
            d.ellipse([x * S - sz * 0.6, y * S - sz * 0.6, x * S + sz * 0.6, y * S + sz * 0.6], fill=(255, 255, 240, int(255 * a)))
    ov = ov.resize((W, H), Image.LANCZOS)
    ov_np = np.asarray(ov).astype(np.float32)
    a = ov_np[..., 3:4] / 255.0
    out = base_np * (1 - a) + ov_np[..., :3] * a
    # 5) 標題掃光：每輪掃過一次（佔 45% 時間），其餘時間不動
    p = t / 0.45
    if p < 1:
        x0, y0, x1, y1 = TB
        th, tw = y1 - y0, x1 - x0
        ty, tx = np.mgrid[0:th, 0:tw]
        center = -80 + p * (tw + 160)
        dd = (tx + ty * 0.45) - center
        band = np.clip(1 - np.abs(dd) / 34, 0, 1) ** 1.3 * 0.88 + np.clip(1 - np.abs(dd + 46) / 9, 0, 1) * 0.6
        k = (band * title_mask)[..., None]
        reg = out[y0:y1, x0:x1]
        out[y0:y1, x0:x1] = reg + (255 - reg) * k
    return Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8), 'RGB')

frames = [render(i / N) for i in range(N)]
if FRAMES_DIR:
    os.makedirs(FRAMES_DIR, exist_ok=True)
    for i, f in enumerate(frames):
        f.save(os.path.join(FRAMES_DIR, f'f{i:02d}.png'))

# ---------- 組 APNG ----------
def chunk(typ, data):
    c = struct.pack('>I', len(data)) + typ + data
    return c + struct.pack('>I', zlib.crc32(typ + data) & 0xffffffff)

def idat_of(img):
    # 用 Pillow 編碼（自動挑選 filter），再取出 IDAT 的壓縮資料
    buf = io.BytesIO()
    img.save(buf, 'PNG', optimize=True, compress_level=9)
    b = buf.getvalue()
    pos, data = 8, b''
    while pos < len(b):
        ln = struct.unpack('>I', b[pos:pos + 4])[0]
        typ = b[pos + 4:pos + 8]
        if typ == b'IDAT':
            data += b[pos + 8:pos + 8 + ln]
        pos += 12 + ln
    return data

# 色鍵：挑一個封面和所有影格都沒用到的顏色，沒變的像素填它就會被當成透明
used = set()
for arr in [np.asarray(base)] + [np.asarray(f) for f in frames]:
    v = arr.reshape(-1, 3).astype(np.uint32)
    used.update(np.unique((v[:, 0] << 16) | (v[:, 1] << 8) | v[:, 2]).tolist())
KEY = next((r_, g_, b_) for r_ in range(256) for g_ in range(256) for b_ in range(256) if (r_ << 16 | g_ << 8 | b_) not in used)
seq = 0
out = [b'\x89PNG\r\n\x1a\n', chunk(b'IHDR', struct.pack('>IIBBBBB', W, H, 8, 2, 0, 0, 0)),
       chunk(b'sRGB', b'\x00'),
       chunk(b'tRNS', struct.pack('>HHH', *KEY)),
       chunk(b'acTL', struct.pack('>II', N, 0))]
# 預設圖（不屬於動畫）＝原本的靜態封面
out.append(chunk(b'IDAT', idat_of(base)))
prev = None
for i, f in enumerate(frames):
    fa = np.asarray(f)
    if prev is None:
        x0, y0, x1, y1 = 0, 0, W, H
        crop = f
        blend = 0  # SOURCE
    else:
        diff = np.any(fa != prev, axis=2)
        ys, xs = np.nonzero(diff)
        if len(xs) == 0:
            ys, xs = np.array([0]), np.array([0])
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        sub = fa[y0:y1, x0:x1]
        m = diff[y0:y1, x0:x1]
        rgb = np.empty((y1 - y0, x1 - x0, 3), np.uint8)
        rgb[:] = KEY
        rgb[m] = sub[m]
        crop = Image.fromarray(rgb, 'RGB')
        blend = 1  # OVER：沒變的像素透明，保留上一格
    out.append(chunk(b'fcTL', struct.pack('>IIIIIHHBB', seq, x1 - x0, y1 - y0, x0, y0, DELAY[0], DELAY[1], 0, blend)))
    seq += 1
    data = idat_of(crop)
    out.append(chunk(b'fdAT', struct.pack('>I', seq) + data))
    seq += 1
    prev = fa
out.append(chunk(b'IEND', b''))
with open(OUT, 'wb') as fh:
    fh.write(b''.join(out))
print('frames', N, 'key', KEY, 'bytes', os.path.getsize(OUT))
