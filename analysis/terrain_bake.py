"""Bakes the terrain of the recreation from the reference frames.

Geometry: analytic ground model (plateau + path ramp) + coarse rock mesas + cliff drop, plus the heights of the far
rocks behind the right-hand mesas measured from reference frames (terrain_far.py, far_heights.npy) -> height field.
Textures: for a view direction (the gameplay view psi=0 before and after the camera travels to the enemy base,
fifteen steps of the final camera turn, the final rotated view) every texel of an orthographic "oblique" map is
traced onto the height field, the hit point is projected into the calibrated reference frames and the temporal
median of the unmasked samples is stored. Dynamic things (units, buildings, boulder, HUD, coins ...) are masked
per frame so only static terrain ends up in the maps. Each map covers everything the frames that use it can see
(footprint) and comes with a depth map (write_depth) for the depth-aware lookup in src/world/terrain.js.

Usage: python3 terrain_bake.py [front base final key1596 ...]   (default: all maps, into out/bake)
       python3 terrain_bake.py depth NAME ...                    (only rewrite the depth map of existing maps)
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
YMIN, YMAX = -8.0, 5.2
REF = os.environ.get('REF', 'ref/all')
FAR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'far_heights.npy')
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

def build_height(far=True):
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
    if far and os.path.exists(FAR):  # far rocks measured by terrain_far.py
        Hh = np.fmax(Hh, np.load(FAR).astype(np.float32))
    return Hh

def raised(P):
    """True where a point lies on the far rocks added by terrain_far.py (their heights are only approximate)."""
    if not os.path.exists(FAR): return np.zeros(P.shape[:-1], bool)
    m = np.isfinite(np.load(FAR).astype(np.float32)).astype(np.float32)
    m = cv2.dilate(m, np.ones((5, 5), np.uint8))
    mx = ((P[..., 0] - G.X0) / G.RES - 0.5).astype(np.float32); my = ((P[..., 2] - G.Z0) / G.RES - 0.5).astype(np.float32)
    return cv2.remap(m, mx, my, cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT, borderValue=0) > 0.5

def sample_h(Hh, x, z):
    """Height of the surface the renderer draws: every second sample of Hh, each cell split into the same two
    triangles as in src/world/terrain.js. Baking against exactly that surface matters at the rock silhouettes."""
    Hc = np.ascontiguousarray(Hh[::2, ::2])
    u = (x - G.X0) / (2 * G.RES) - 0.25; v = (z - G.Z0) / (2 * G.RES) - 0.25
    i = np.floor(u); j = np.floor(v); fu = u - i; fv = v - j
    i = i.astype(np.float32); j = j.astype(np.float32)
    out = (i < 0) | (j < 0) | (i > Hc.shape[1] - 2) | (j > Hc.shape[0] - 2)
    g = lambda di, dj: cv2.remap(Hc, i + di, j + dj, cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT, borderValue=YMIN)
    h00, h10, h01, h11 = g(0, 0), g(1, 0), g(0, 1), g(1, 1)
    h = np.where(fu + fv <= 1, h00 + fu * (h10 - h00) + fv * (h01 - h00), h11 + (1 - fu) * (h01 - h11) + (1 - fv) * (h10 - h11))
    return np.where(out, YMIN, h).astype(np.float32)

def facing(Hh, P, back):
    """Cosine between the normal of the rendered triangle under each point of P and the direction `back`."""
    Hc = np.ascontiguousarray(Hh[::2, ::2]); st = 2 * G.RES
    u = (P[..., 0] - G.X0) / st - 0.25; v = (P[..., 2] - G.Z0) / st - 0.25
    i = np.floor(u); j = np.floor(v); fu = u - i; fv = v - j
    i = i.astype(np.float32); j = j.astype(np.float32)
    g = lambda di, dj: cv2.remap(Hc, i + di, j + dj, cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT, borderValue=YMIN)
    h00, h10, h01, h11 = g(0, 0), g(1, 0), g(0, 1), g(1, 1)
    low = fu + fv <= 1
    hx = np.where(low, h10 - h00, h11 - h01) / st; hz = np.where(low, h01 - h00, h11 - h10) / st
    return (-hx * back[0] + back[1] - hz * back[2]) / np.sqrt(hx * hx + 1 + hz * hz)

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
# in the last shot the stone towers and the gate do not stand exactly on the gameplay layout
box((LAY['tower1'][0] + 0.22, LAY['tower1'][1] + 0.34), 1.0, 1.0, 2.0, 1630, 9999)
box((LAY['tower2'][0] - 0.49, LAY['tower2'][1] + 0.68), 1.0, 1.0, 2.0, 1630, 9999)
box((GATE[0] - 0.5, GATE[2] + 0.7), 2.6, 2.2, 1.9, 1630, 9999, GATE[1])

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
        coin = (h > 8) & (h < 32) & (s > 185) & (v > 140) if f >= 1505 else np.zeros_like(red)  # coin piles after the impact
        cm = (red | blue | yel | white | coin).astype(np.uint8)
        k = int(round(13 / d)) * 2 + 1
        m |= cv2.dilate(cm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    else:
        m = cv2.dilate(m, np.ones((3, 3), np.uint8))
    m[14:96, 528:714] = 1  # coin counter
    if f >= 1630: m[622:660, 0:150] = 1  # caption
    return m

def bake(P, frames, night=False, chunk=128):
    Ht, W = P.shape[:2]
    out = np.full((Ht, W, 3), np.nan, np.float32); cnt = np.zeros((Ht, W), np.int32)
    data = []
    for f in frames:
        im = cv2.imread('%s/%04d.jpg' % (REF, f))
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

def footprint(V, Hh, frames, margin=0.5):
    """(a0, a1, b0, b1) of everything the given frames see, in the map coordinates of view V."""
    px, py = np.meshgrid(np.linspace(0, 720, 19), np.linspace(0, 1280, 33)); px = px.ravel(); py = py.ravel()
    lo = np.array([np.inf, np.inf]); hi = -lo
    for f in frames:
        pos, r, u, fw = camera(f)
        d = fw[None] * F + (px - 360)[:, None] * r[None] - (py - 640)[:, None] * u[None]
        d /= np.linalg.norm(d, axis=1)[:, None]
        t0 = (YMAX - pos[1]) / d[:, 1]; t1 = (YMIN - pos[1]) / d[:, 1]
        hit = pos[None] + d * t1[:, None]; done = np.zeros(len(px), bool)
        for k in np.linspace(0, 1, 260):
            Q = pos[None] + d * (t0 + (t1 - t0) * k)[:, None]
            below = (~done) & (Q[:, 1] <= sample_h(Hh, Q[:, 0:1].astype(np.float32), Q[:, 2:3].astype(np.float32))[:, 0])
            hit[below] = Q[below]; done |= below
        ab = np.stack([hit @ V.r, hit @ V.u], 1)
        lo = np.minimum(lo, ab.min(0)); hi = np.maximum(hi, ab.max(0))
    return lo[0] - margin, hi[0] + margin, lo[1] - margin, hi[1] + margin

def seal_edges(img, P, f, radius=3, jump=0.6):
    """Along every rock silhouette the map jumps from the rock to whatever lies far behind it, and bilinear
    filtering lets the colour from behind bleed onto the rock's edge as a dark hairline. The first texels behind
    such an edge (they are hidden from the camera or already replaced by the rock) take the rock's colour instead."""
    s = (P @ f.astype(np.float32)).astype(np.float32)
    k = 2 * radius + 1
    near = cv2.erode(s, np.ones((k, k), np.uint8))
    out = img.copy(); todo = (s - near) > jump
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            M = np.float32([[1, 0, dx], [0, 1, dy]])
            ss = cv2.warpAffine(s, M, (s.shape[1], s.shape[0]), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
            ii = cv2.warpAffine(img, M, (s.shape[1], s.shape[0]), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
            hit = todo & (ss <= near + 1e-4)
            out[hit] = ii[hit]; todo &= ~hit
    return out

def write_depth(P, f, name, meta):
    """Depth of every texel along the map direction, 8 bit. The shader compares it with the depth of the fragment it
    is shading and ignores texels that belong to another surface, so colours cannot bleed across a rock silhouette."""
    s = P @ f.astype(np.float32)
    d0 = float(np.floor(s.min())); d1 = float(np.ceil(s.max()))
    cv2.imwrite('out/bake/%s_d.png' % name, np.clip(np.round((s - d0) / (d1 - d0) * 255), 0, 255).astype(np.uint8))
    meta.update(f=f.tolist(), d0=d0, d1=d1)

def depth_only(Hh, name):
    m = json.load(open('out/bake/%s.json' % name))
    V = View(m['psi'], m['ppu'])
    P = V.trace(Hh, m['a0'], m['a0'] + m['w'] / m['ppu'], m['b1'] - m['h'] / m['ppu'], m['b1'])
    assert P.shape[:2] == (m['h'], m['w'])
    write_depth(P, V.f, name, m)
    json.dump(m, open('out/bake/%s.json' % name, 'w'))
    print(name, 'depth', m['d0'], m['d1'], flush=True)

def make_map(Hh, psi, ppu, frames, min_n, fallbacks, name, used, night_frames=None, seen=None, tiers=(), solid_frames=None, seal=3, edges=True):
    """`used`: every frame during which the renderer samples this map; the map covers all of them, so the
    shader never reads outside the texture (that would smear the border texels across the screen)."""
    V = View(psi, ppu)
    a0, a1, b0, b1 = footprint(V, Hh, used)
    P = V.trace(Hh, a0, a1, b0, b1)
    c, n = bake(P, frames)
    # Texels that land on a face seen edge-on from the map direction (the side wall of a rock) would hold a squeezed
    # sweep of unrelated colours and show as dark hairlines along rock edges; they are filled from their neighbours.
    land = P[..., 1] > YMIN + 0.02
    solid = land & ~raised(P)  # exact geometry: plateau, path, modelled mesas
    if solid_frames:  # the modelled island may use more frames than the dust sea plane, where parallax matters
        cs, ns = bake_pts(P[solid], solid_frames)
        c[solid] = cs; n[solid] = ns
    edge = (facing(Hh, P, -V.f) < 0.1) & land & edges
    valid = (n >= min_n) & ~edge
    src = np.where(valid, 1, 0).astype(np.uint8)
    inview = np.zeros(valid.shape, bool)
    if seen:  # what this frame sees but the masks hide is filled from its surroundings, not from other views
        q = proj(camera(seen), F, P.reshape(-1, 3).astype(np.float64)).reshape(P.shape[0], P.shape[1], 2)
        inview = (q[..., 0] > 0) & (q[..., 0] < 720) & (q[..., 1] > 0) & (q[..., 1] < 1280)
    def take(need, fb, fb_n, tag):
        need = need & ~edge
        if not need.any(): return
        cf, nf = bake_pts(P[need], fb)
        okf = nf >= fb_n
        idx = np.flatnonzero(need.ravel())[okf]
        c.reshape(-1, 3)[idx] = cf[okf]; valid.ravel()[idx] = True; src.ravel()[idx] = tag
    part = {'all': np.ones(valid.shape, bool), 'solid': solid, 'sea': ~solid}
    # Extra sources from the same view direction, in order. ('median', frames, n, part) is a temporal median;
    # ('single', frames, part) takes one frame at a time in the given order: sharp where a median over a moving
    # camera would smear (the far rocks are not in the height model: they are painted onto the dust sea plane).
    for t in tiers:
        if t[0] == 'median': take(~valid & part[t[3]], t[1], t[2], 1)
        else:
            for f in t[1]: take(~valid & part[t[2]], [f], 1, 1)
    for k, (fb, fb_n) in enumerate(fallbacks):  # other view directions: never for the dust sea, which is view dependent
        take(~valid & ~inview & solid, fb, fb_n, 2 + k)
    sealed = (lambda im: seal_edges(im, P, V.f, radius=seal)) if seal else (lambda im: im)
    def fill2(img, ok):
        # the dust sea is filled from the dust sea only: the dark side of a rock next to it must not smear into it
        return np.where((land | ok)[..., None], fill(img, ok), fill(img, ok & ~land))
    out = sealed(fill2(np.nan_to_num(c), valid))
    meta = V.meta(a0, b1, out.shape[1], out.shape[0])
    write_depth(P, V.f, name, meta)
    cv2.imwrite('out/bake/%s.png' % name, np.clip(out, 0, 255).astype(np.uint8))
    cv2.imwrite('out/bake/%s_src.png' % name, np.minimum(src, 4) * 60)
    if os.path.exists('out/bake/%s_raw.png' % name): os.remove('out/bake/%s_raw.png' % name)
    if night_frames:
        cn, nn = bake(P, night_frames, night=True)
        outn = sealed(fill2(np.nan_to_num(cn), (nn >= 2) & ~edge))
        cv2.imwrite('out/bake/%s_night.png' % name, np.clip(outn, 0, 255).astype(np.uint8))
    json.dump(meta, open('out/bake/%s.json' % name, 'w'))
    print(name, out.shape, 'primary %.2f fallback %.2f filled %.2f' % ((src == 1).mean(), (src >= 2).mean(), (~valid).mean()), flush=True)

G0 = list(range(1, 1589, 7)); G0s = list(range(4, 1589, 21)); G1 = list(range(1641, 1680)); G1N = list(range(1746, 1801, 3))
KEYS = list(range(1596, 1639, 3))
PSI_FINAL = CAM[1700][0]
PAN = (1388, 1468)  # frames over which the renderer cross-fades from the 'front' map to the 'base' map
PAN_SEA = (1388, 1412)  # the same for the dust sea plane (the far rocks painted on it are only right near their own pose)
PAN0, PAN1 = 1376, 1500  # the camera travels to the enemy base between these frames, then rests until 1588

def usage():
    """Frames during which the renderer samples each map (same selection as src/world/terrain.js)."""
    views = [('base', 0.0)] + [('key%d' % f, CAM[f - 1][0]) for f in KEYS] + [('final', PSI_FINAL)]
    use = {n: [] for n, _ in [('front', 0)] + views}
    for f in range(1, 1801):
        psi = CAM[f - 1][0]
        if psi >= 0:
            if f < PAN[1]: use['front'].append(f)
            if f > PAN[0]: use['base'].append(f)
            continue
        i = 0
        while i < len(views) - 2 and psi < views[i + 1][1]: i += 1
        a, b = views[i][1], views[i + 1][1]
        u = min(1.0, max(0.0, (a - psi) / (a - b)))
        if u < 1: use[views[i][0]].append(f)
        if u > 0: use[views[i + 1][0]].append(f)
    return use

if __name__ == '__main__':
    os.makedirs('out/bake', exist_ok=True)
    Hh = build_height(); np.save('out/bake/H.npy', Hh)
    if sys.argv[1:2] == ['depth']:
        for n in sys.argv[2:]: depth_only(Hh, n)
        sys.exit()
    what = sys.argv[1:] or ['front', 'base', 'final'] + ['key%d' % f for f in KEYS]
    use = usage()
    # Two maps for the gameplay view direction. The travel to the enemy base uncovers far rocks the height model was
    # never fitted to, so one median over all gameplay frames smears them along the travel. 'front' holds the island
    # as seen before the travel, 'base' as seen from the resting pose after it; the renderer cross-fades in between.
    # The modelled island (exact geometry) borrows colours from the other pose. The dust sea and the far rocks
    # painted on it are view dependent. In 'front', what its own frames never saw of them stays plain dust: the
    # renderer shows the sea from 'front' only until the travel has just begun (PAN_SEA). In 'base', what the resting
    # pose does not see comes from single frames of the travel, the one nearest to the resting pose first, so every
    # texel shows the sea as it looked just before it left the picture, and finally from the gameplay frames.
    G0a = [f for f in G0 if f < PAN0] + list(range(PAN0, PAN[0] + 1, 2)); rest = list(range(PAN1, 1589, 2)); travel = list(range(PAN[0], PAN1))
    if 'front' in what:
        make_map(Hh, 0.0, 80, G0a, 3, [(list(range(1589, 1596)), 2), (G1, 2)], 'front', use['front'], solid_frames=G0,
                 tiers=[('median', rest, 3, 'solid')])
    if 'base' in what:
        make_map(Hh, 0.0, 80, rest, 3, [(list(range(1589, 1596)), 2), (G1, 2)], 'base', use['base'],
                 tiers=[('median', G0, 3, 'solid'), ('single', travel[::-1], 'sea'), ('median', G0a, 3, 'sea')])
    if 'final' in what:
        make_map(Hh, PSI_FINAL, 56, G1, 2, [(list(range(1632, 1641)), 2), (G0s, 2)], 'final', use['final'], night_frames=G1N, seen=1660, seal=0, edges=False)
    for f in KEYS:
        if 'key%d' % f in what:
            near = [g for g in (f - 3, f - 2, f + 2, f + 3)]
            make_map(Hh, CAM[f - 1][0], 64 if f < 1611 else 56, [f - 1, f, f + 1], 1, [(near, 1), (G0s, 2), (G1, 2)], 'key%d' % f, use['key%d' % f], seal=0, edges=False)
