"""Bakes the terrain of the recreation from the reference frames.

Geometry: analytic ground model (plateau + path ramp) + coarse rock mesas + cliff drop -> height field.
Textures: for a view direction (the gameplay view psi=0 and the final rotated view) every texel of an
orthographic "oblique" map is traced onto the height field, the hit point is projected into the calibrated
reference frames and the temporal median of the unmasked samples is stored. Dynamic things (units, buildings,
boulder, HUD, coins ...) are masked per frame so only static terrain ends up in the maps.
"""
import sys, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, cv2
from fitrot_lib import cam, proj
import ground as G

TH = np.radians(47.5); F = 3890 / np.tan(TH)
CAM = json.load(open('src/data/camera.json'))['cam']
LAY = json.load(open('src/data/layout.json'))
TRK = json.load(open('src/data/tracks.json'))
YMIN, YMAX = -8.0, 3.2
SUN = np.array([-0.62, 0.5])  # ground shadow offset per unit of height

def camera(f):
    psi, gx, gz, d = CAM[f - 1]
    return cam(TH, np.radians(psi), (gx, gz), d * F / 100, F)

ROCKS = [  # cx, cz, rx, rz, top
    (-5.7, -3.6, 1.0, 2.4, 1.4), (-5.6, -7.3, 1.3, 2.0, 1.4), (-3.2, -10.9, 2.8, 1.3, 1.5), (0.6, -11.6, 2.8, 1.3, 1.5),
    (3.1, -9.4, 1.4, 1.7, 1.3), (3.35, -7.0, 0.9, 1.4, 1.3), (3.5, -5.2, 0.7, 1.0, 1.0), (3.8, -4.15, 0.35, 0.35, 0.5),
    (6.4, -11.3, 3.0, 1.5, 0.75), (10.4, -9.3, 1.5, 2.2, 0.7), (11.3, -5.2, 1.1, 2.6, 0.5), (10.2, -2.2, 0.9, 0.9, -0.2),
    (8.5, -0.95, 0.7, 0.4, -0.5), (-6.4, 0.3, 1.0, 1.2, -0.2),
]

def build_height():
    g, isl, dpath = G.ground()
    xs, zs = G.grid()
    bump = np.zeros(g.shape, np.float32); isl2 = isl.copy(); low = np.full(g.shape, YMIN, np.float32)
    for cx, cz, rx, rz, top in ROCKS:
        r = np.sqrt(((xs - cx) / rx) ** 2 + ((zs - cz) / rz) ** 2)
        s = np.clip((1.12 - r) / 0.22, 0, 1); s = s * s * (3 - 2 * s)
        bump = np.maximum(bump, np.where(isl, (top - g) * s, 0) if top > -0.1 else 0)
        isl2 |= r < 1.0
        low = np.where((r < 1.0) & ~isl, top, low)
    # only the low-frequency shape of the rock groups is known: keep the bumps smooth so the projected
    # textures never tear along edges that do not exist in the reference
    bump = cv2.GaussianBlur(bump.astype(np.float32), (0, 0), 0.6 / G.RES)
    bump *= np.clip((dpath - 0.9) / 0.7, 0, 1)  # keep the walkable path corridor exact
    Hh = np.where(isl, g + bump, np.where(isl2, low, YMIN)).astype(np.float32)
    return Hh

def sample_h(Hh, x, z):
    mx = ((x - G.X0) / G.RES - 0.5).astype(np.float32); my = ((z - G.Z0) / G.RES - 0.5).astype(np.float32)
    return cv2.remap(Hh, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=YMIN)

class View:
    def __init__(self, psi_deg, ppu):
        _, self.r, self.u, self.f = cam(TH, np.radians(psi_deg), (0, 0), 1, F)
        self.psi = psi_deg; self.ppu = ppu
    def trace(self, Hh, a0, a1, b0, b1):
        """World hit point of every texel (a right, b up) when looking along f."""
        W = int(round((a1 - a0) * self.ppu)); Ht = int(round((b1 - b0) * self.ppu))
        a, b = np.meshgrid(a0 + (np.arange(W) + 0.5) / self.ppu, b1 - (np.arange(Ht) + 0.5) / self.ppu)
        base = a[..., None] * self.r + b[..., None] * self.u
        hit = np.full(a.shape, YMIN, np.float32); done = np.zeros(a.shape, bool)
        step = 0.02
        prev_gap = None
        for y in np.arange(YMAX, YMIN - 1e-6, -step):
            s = (y - base[..., 1]) / self.f[1]
            x = base[..., 0] + s * self.f[0]; z = base[..., 2] + s * self.f[2]
            gap = y - sample_h(Hh, x.astype(np.float32), z.astype(np.float32))
            newly = (~done) & (gap <= 0)
            if prev_gap is not None:
                t = np.clip(prev_gap / np.maximum(prev_gap - gap, 1e-6), 0, 1)
                hit[newly] = (y + step - t * step)[newly]
            else:
                hit[newly] = y
            done |= newly; prev_gap = gap
        s = (hit - base[..., 1]) / self.f[1]
        P = base + s[..., None] * self.f
        return P.astype(np.float32)
    def meta(self, a0, b1, W, Ht):
        return dict(psi=self.psi, r=self.r.tolist(), u=self.u.tolist(), a0=a0, b1=b1, ppu=self.ppu, w=W, h=Ht)

# ---------------------------------------------------------------- per-frame masks of everything that is not terrain
def path_point(s):
    P = G.PATH; cum = np.r_[0, np.cumsum(np.hypot(np.diff(P[:, 0]), np.diff(P[:, 2])))]
    i = int(np.clip(np.searchsorted(cum, s), 1, len(P) - 1)); u = (s - cum[i - 1]) / (cum[i] - cum[i - 1])
    return P[i - 1] + (P[i] - P[i - 1]) * u

GATE = path_point(4.15)
BOX = []  # (x, y0, z, w, d, h, f_from, f_to)
def box(p, w, d, h, f0, f1, y0=0.0): BOX.append((p[0], y0, p[1], w, d, h, f0, f1))
box(LAY['house'], 2.1, 1.9, 2.2, 1, 1627); box(LAY['house'], 0.4, 0.4, 3.1, 1, 1627)
box(LAY['house'], 2.1, 1.9, 2.3, 1620, 9999); box(LAY['house'], 0.5, 0.5, 3.0, 1620, 9999)
for v_ in [[-1.25, -6.6], [-2.7, -5.9], [0.55, -6.25], [1.55, -4.65], [1.15, -3.05], [-3.3, -3.3]]: box(v_, 0.9, 0.85, 0.6, 1627, 9999)
box(LAY['barracks1'], 1.3, 0.9, 0.05, 1, 145); box(LAY['barracks1'], 1.2, 1.1, 1.1, 138, 9999)
box(LAY['tower1'], 1.3, 0.9, 0.05, 146, 552); box(LAY['tower1'], 0.9, 0.9, 1.8, 545, 9999)
box(LAY['barracks2'], 1.3, 0.9, 0.05, 554, 862); box(LAY['barracks2'], 1.2, 1.1, 1.1, 855, 9999)
box(LAY['tower2'], 1.3, 0.9, 0.05, 864, 1190); box(LAY['tower2'], 0.9, 0.9, 1.8, 1183, 9999)
box(LAY['tower1'], 0.85, 0.85, 1.9, 1620, 9999); box(LAY['tower2'], 0.85, 0.85, 1.9, 1620, 9999)
box(LAY['enemyMain'], 1.8, 1.7, 2.2, 1, 9999, -1.05)
for h_ in LAY['enemyHuts']: box(h_, 1.1, 1.1, 1.0, 1, 9999, -1.05)
box((GATE[0], GATE[2]), 2.6, 1.0, 2.0, 1620, 9999, GATE[1])

def sun_dir(c, psi):
    # the key light follows the camera yaw: shadows keep falling to the lower left of the screen
    r = np.array([c[1][0], c[1][2]]); dn = -np.array([c[3][0], c[3][2]]); dn /= np.linalg.norm(dn)
    k = min(1.0, abs(psi) / 57.0)
    return (-0.62 + 0.04 * k) * r + (0.5 + 0.1 * k) * dn

def box_mask(f, c, shadow=True, shape=(1280, 720)):
    m = np.zeros(shape, np.uint8)
    SUN = sun_dir(c, CAM[f - 1][0])
    for x, y0, z, w, d, h, f0, f1 in BOX:
        if not (f0 <= f < f1): continue
        if not shadow: w, d, h = w * 0.85, d * 0.85, h * 0.9
        pts = []
        for sx in (-0.5, 0.5):
            for sz in (-0.5, 0.5):
                pts.append([x + sx * w, y0, z + sz * d]); pts.append([x + sx * w, y0 + h, z + sz * d])
                if shadow: pts.append([x + sx * w + SUN[0] * h * 0.85, y0, z + sz * d + SUN[1] * h * 0.85])
        p = proj(c, F, np.array(pts))
        hull = cv2.convexHull(np.round(p).astype(np.int32))
        cv2.fillConvexPoly(m, hull, 1)
    return m

def circle(m, c, P, r_px):
    p = proj(c, F, np.array([P]))[0]
    if -200 < p[0] < 920 and -200 < p[1] < 1480: cv2.circle(m, (int(p[0]), int(p[1])), int(r_px), 1, -1)

def frame_mask(f, im, night=False):
    c = camera(f); d = CAM[f - 1][3]; ppu = 100 / d
    m = box_mask(f, c, shadow=not night)
    if f <= len(TRK['boulder']):
        bx, bz, bs = TRK['boulder'][f - 1]
        by = float(path_point(bs)[1]) if bs is not None else 0
        circle(m, c, [bx, by + 0.75, bz], 1.25 * ppu); circle(m, c, [bx + SUN[0] * 0.8, by, bz + SUN[1] * 0.8], 1.2 * ppu)
    hx, hz = TRK['hero'][f - 1]
    circle(m, c, [hx, 0.3, hz], 0.6 * ppu)
    if not night:
        hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV); h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
        red = ((h < 5) | (h > 172)) & (s > 150) & (v > 120)
        blue = (h > 95) & (h < 132) & (s > 80)
        yel = (h > 17) & (h < 33) & (s > 165) & (v > 215)
        white = (s < 45) & (v > 225)
        cm = (red | blue | yel | white).astype(np.uint8)
        k = int(round(13 / d)) * 2 + 1
        m |= cv2.dilate(cm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    else:
        m = cv2.dilate(m, np.ones((3, 3), np.uint8))
    m[8:98, 520:716] = 1  # coin counter
    if f >= 1630: m[622:660, 0:150] = 1  # caption
    return m

def bake(P, frames, night=False, chunk=128):
    Ht, W = P.shape[:2]
    out = np.full((Ht, W, 3), np.nan, np.float32); cnt = np.zeros((Ht, W), np.int32)
    data = []
    for f in frames:
        im = cv2.imread(os.path.join(os.environ.get('REF', 'ref/all'), '%04d.jpg' % f))
        data.append((camera(f), im, frame_mask(f, im, night)))
    for y0 in range(0, Ht, chunk):
        Pc = P[y0:y0 + chunk].reshape(-1, 3).astype(np.float64)
        stack = np.full((len(frames), Pc.shape[0], 3), np.nan, np.float32)
        for i, (c, im, m) in enumerate(data):
            p = proj(c, F, Pc).astype(np.float32)
            mx = p[:, 0].reshape(-1, W); my = p[:, 1].reshape(-1, W)
            ok = (mx > 1) & (mx < 718) & (my > 1) & (my < 1278)
            if not ok.any(): continue
            w = cv2.remap(im, mx, my, cv2.INTER_LINEAR).astype(np.float32)
            ok &= cv2.remap(m, mx, my, cv2.INTER_NEAREST) == 0
            w[~ok] = np.nan
            stack[i] = w.reshape(-1, 3)
        n = (~np.isnan(stack[..., 0])).sum(0)
        with np.errstate(all='ignore'):
            med = np.nanmedian(stack, 0)
        out[y0:y0 + chunk] = med.reshape(-1, W, 3); cnt[y0:y0 + chunk] = n.reshape(-1, W)
    return out, cnt

def fill(img, valid):
    """Fill invalid texels from their surroundings, coarse to fine (push-pull)."""
    out = img.astype(np.float32).copy(); w = valid.astype(np.float32)
    out[~valid] = 0
    for sigma in (1.5, 3, 6, 12, 24, 48, 96, 192):
        if w.min() > 0: break
        num = cv2.GaussianBlur(out * w[..., None], (0, 0), sigma); den = cv2.GaussianBlur(w, (0, 0), sigma)
        new = (w == 0) & (den > 0.02)
        out[new] = (num / np.maximum(den, 1e-6)[..., None])[new]
        w[new] = 1
    return out

def bake_pts(Pn, frames, night=False):
    """bake() for an unordered list of points."""
    N = len(Pn); Wd = 1024; rows = (N + Wd - 1) // Wd
    Pp = np.full((rows * Wd, 3), 1e6, np.float32); Pp[:N] = Pn
    c, n = bake(Pp.reshape(rows, Wd, 3), frames, night, chunk=128)
    return c.reshape(-1, 3)[:N], n.reshape(-1)[:N]

def make_map(Hh, psi, ppu, frames, min_n, fallbacks, name, night_frames=None, centre=(3.0, 0.0, -4.0), half=(13.0, 17.0), seen=None):
    V = View(psi, ppu)
    ac = float(np.dot(centre, V.r)); bc = float(np.dot(centre, V.u))
    a0, a1, b0, b1 = ac - half[0], ac + half[0], bc - half[1], bc + half[1]
    P = V.trace(Hh, a0, a1, b0, b1)
    c, n = bake(P, frames)
    ys, xs = np.nonzero(n > 0)
    pad = 12
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, P.shape[0]); x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, P.shape[1])
    P, c, n = np.ascontiguousarray(P[y0:y1, x0:x1]), np.ascontiguousarray(c[y0:y1, x0:x1]), np.ascontiguousarray(n[y0:y1, x0:x1])
    valid = n >= min_n
    src = np.where(valid, 1, 0).astype(np.uint8)
    inview = np.zeros(valid.shape, bool)
    if seen:  # what this frame sees but the masks hide is filled from its surroundings, not from other views
        q = proj(camera(seen), F, P.reshape(-1, 3).astype(np.float64)).reshape(P.shape[0], P.shape[1], 2)
        inview = (q[..., 0] > 0) & (q[..., 0] < 720) & (q[..., 1] > 0) & (q[..., 1] < 1280)
    for k, fb in enumerate(fallbacks):
        need = ~valid & ~inview
        if not need.any(): break
        cf, nf = bake_pts(P[need], fb)
        okf = nf >= 2
        idx = np.flatnonzero(need.ravel())[okf]
        c.reshape(-1, 3)[idx] = cf[okf]; valid.ravel()[idx] = True; src.ravel()[idx] = 2 + k
    out = fill(np.nan_to_num(c), valid)
    meta = V.meta(a0 + x0 / ppu, b1 - y0 / ppu, out.shape[1], out.shape[0])
    cv2.imwrite('out/bake/%s.png' % name, np.clip(out, 0, 255).astype(np.uint8))
    cv2.imwrite('out/bake/%s_src.png' % name, src * 60)
    res = dict(meta=meta, P=P, valid=valid)
    if night_frames:
        cn, nn = bake(P, night_frames, night=True)
        outn = fill(np.nan_to_num(cn), nn >= 2)
        cv2.imwrite('out/bake/%s_night.png' % name, np.clip(outn, 0, 255).astype(np.uint8))
    json.dump(meta, open('out/bake/%s.json' % name, 'w'))
    print(name, out.shape, 'primary %.2f fallback %.2f filled %.2f' % ((src == 1).mean(), (src >= 2).mean(), (~valid).mean()), flush=True)
    return res

G0 = list(range(1, 1589, 7)); G0s = list(range(4, 1589, 21)); G1 = list(range(1641, 1680)); G1N = list(range(1746, 1801, 3))
KEYS = [1596, 1602, 1608, 1614, 1620, 1626, 1632, 1638]

if __name__ == '__main__':
    os.makedirs('out/bake', exist_ok=True)
    Hh = build_height(); np.save('out/bake/H.npy', Hh)
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what in ('all', 'front'):
        make_map(Hh, 0.0, 80, G0, 3, [G1], 'front', centre=(2.25, 0.0, -0.4), half=(10.4, 11.2))
    if what in ('all', 'final'):
        make_map(Hh, CAM[1700][0], 56, G1, 2, [G0s], 'final', night_frames=G1N, seen=1660)
    if what in ('all', 'keys') or what.startswith('key'):
        for f in KEYS:
            if what.startswith('key') and what not in ('keys', 'key%d' % f): continue
            make_map(Hh, CAM[f - 1][0], 64, [f - 1, f, f + 1], 1, [G0s, G1], 'key%d' % f)
