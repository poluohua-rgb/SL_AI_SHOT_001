"""Heights of the far rocks behind the plateau.

The analytic ground model stops at the back row of rock mesas; whatever stands behind or above them used to be
painted onto the dust-sea plane 8 units below, so it slid sideways whenever the camera travelled (frames 1376-1500).
Here those heights are measured by a plane sweep: for every 40 px block of the resting pose in front of the enemy
base (frame 1540) the height is taken at which the block agrees best with five frames from before and during the
travel. The result only raises the height field where the model had nothing (terrain_bake.build_height), and only
behind the right-hand mesas (XMIN): the rocks behind the back row came out too wide and are left on the plane.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, cv2
import terrain_bake as T
import ground as G
from fitrot_lib import proj

REST, OTHERS = 1540, [1300, 1400, 1430, 1460, 1480]
B, S, YMAXPX = 40, 20, 420
HS = np.arange(-8, 5.01, 0.25)
F = T.F

XMIN = 7.0

def main(out=T.FAR):
    H0 = T.build_height(far=False)
    fr = {f: cv2.GaussianBlur(cv2.imread('%s/%04d.jpg' % (T.REF, f)), (0, 0), 1.2).astype(np.float32) for f in OTHERS + [REST]}
    pos, r, u, fw = T.camera(REST)
    hud = lambda x, y: (x > 520) & (y < 104)
    ys = np.arange(0, YMAXPX - B + 1, S); xs = np.arange(0, 720 - B + 1, S)
    best = np.full((len(ys), len(xs)), np.nan, np.float32)
    for iy, y0 in enumerate(ys):
        for ix, x0 in enumerate(xs):
            px, py = np.meshgrid(np.arange(x0 + 2, x0 + B, 4), np.arange(y0 + 2, y0 + B, 4)); px = px.ravel().astype(np.float64); py = py.ravel().astype(np.float64)
            if hud(px, py).mean() > 0.3: continue
            d = fw[None] * F + (px - 360)[:, None] * r[None] - (py - 640)[:, None] * u[None]
            ref = cv2.remap(fr[REST], px.astype(np.float32).reshape(-1, 1), py.astype(np.float32).reshape(-1, 1), cv2.INTER_LINEAR).reshape(-1, 3)
            if ref.std(0).mean() < 4: continue  # featureless dust: no height can be read from it
            costs = []
            for h in HS:
                P = pos[None] + d * ((h - pos[1]) / d[:, 1])[:, None]
                tot = 0; cnt = 0
                for f in OTHERS:
                    q = proj(T.camera(f), F, P); x = q[:, 0].astype(np.float32); y = q[:, 1].astype(np.float32)
                    ok = (x > 3) & (x < 717) & (y > 3) & (y < 1277) & ~hud(x, y)
                    if ok.sum() < 20: continue
                    c = cv2.remap(fr[f], x.reshape(-1, 1), y.reshape(-1, 1), cv2.INTER_LINEAR).reshape(-1, 3)
                    tot += np.abs(c - ref)[ok].mean(1).sum(); cnt += ok.sum()
                costs.append(tot / cnt if cnt > 60 else np.nan)
            costs = np.array(costs)
            if np.all(np.isnan(costs)): continue
            i = np.nanargmin(costs)
            if costs[i] < 7 and costs[0] - costs[i] > 2.5 and HS[i] > -3: best[iy, ix] = HS[i]
    # outliers and enclosed holes
    pad = np.pad(best, 1, constant_values=np.nan)
    nb = np.stack([pad[1 + dy:1 + dy + best.shape[0], 1 + dx:1 + dx + best.shape[1]] for dy in (-1, 0, 1) for dx in (-1, 0, 1)])
    cnt = np.isfinite(nb).sum(0); med = np.nanmedian(np.where(cnt[None] > 0, nb, 0), 0); med[cnt == 0] = np.nan
    best = np.where(np.isfinite(best) & (cnt >= 3), med, np.where(cnt >= 6, med, np.nan)).astype(np.float32)
    # every second pixel of the resting frame whose ray misses the model takes the height of its block
    px, py = np.meshgrid(np.arange(0.5, 720, 1.0), np.arange(0.5, YMAXPX, 1.0)); px = px.ravel(); py = py.ravel()
    d = fw[None] * F + (px - 360)[:, None] * r[None] - (py - 640)[:, None] * u[None]
    t0 = (T.YMAX + 2 - pos[1]) / d[:, 1]; t1 = (T.YMIN - pos[1]) / d[:, 1]; miss = np.ones(len(px), bool)
    for k in np.linspace(0, 1, 900):
        Q = pos[None] + d * (t0 + (t1 - t0) * k)[:, None]
        hh = T.sample_h(H0, Q[:, 0].astype(np.float32).reshape(YMAXPX, 720), Q[:, 2].astype(np.float32).reshape(YMAXPX, 720)).ravel()
        miss &= (Q[:, 1] > hh) | (hh < T.YMIN + 0.02)
    # only the low-frequency shape is reliable: blend the block heights into a smooth field over the frame
    ok = np.isfinite(best).astype(np.float32); bl = lambda a: cv2.GaussianBlur(a, (0, 0), 1.0)
    wsum = bl(ok); sm = bl(np.where(ok > 0, best, 0).astype(np.float32)) / np.maximum(wsum, 1e-3)
    mx = ((px - B / 2) / S).astype(np.float32).reshape(YMAXPX, 720); my = ((py - B / 2) / S).astype(np.float32).reshape(YMAXPX, 720)
    h = cv2.remap(sm, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).ravel()
    cover = cv2.remap(wsum, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).ravel()
    use = miss & (cover > 0.5) & ~hud(px, py)
    P = pos[None] + d[use] * ((h[use] - pos[1]) / d[use][:, 1])[:, None]
    col = np.floor((P[:, 0] - G.X0) / G.RES).astype(int); row = np.floor((P[:, 2] - G.Z0) / G.RES).astype(int)
    ok = (col >= 0) & (col < H0.shape[1]) & (row >= 0) & (row < H0.shape[0])
    far = np.full(H0.shape, -99, np.float32)
    np.maximum.at(far, (row[ok], col[ok]), h[use][ok].astype(np.float32))
    far = cv2.dilate(far, np.ones((3, 3), np.uint8))  # pinholes between neighbouring rays
    m = (far > -50).astype(np.float32); g = lambda a: cv2.GaussianBlur(a, (0, 0), 2.0)
    far = np.where(m > 0, g(np.where(m > 0, far, 0)) / np.maximum(g(m), 1e-3), -99).astype(np.float32)
    far = np.where(far > H0 + 0.05, far, np.nan).astype(np.float32)
    # Only the rocks behind the right-hand mesas are kept. The ones behind the back row (x < 7) are above the frame in
    # most of the travel frames; their heights came out too wide and drew fragments in the sky during the travel.
    far[:, :int((XMIN - G.X0) / G.RES)] = np.nan
    np.save(out, far.astype(np.float16))
    print('blocks with a height: %d of %d; raised cells: %d (%.1f sq units), heights %.2f..%.2f' % (np.isfinite(best).sum(), best.size, np.isfinite(far).sum(), np.isfinite(far).sum() * G.RES ** 2, np.nanmin(far), np.nanmax(far)))
    np.set_printoptions(precision=1, suppress=True, linewidth=250, nanstr=' . ')
    print(best[::2, ::2])

if __name__ == '__main__':
    main()
