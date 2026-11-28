"""Python port of the analytic ground model used by the recreation (plateau polygon + path ramp)."""
import json, os, numpy as np, cv2
L = json.load(open('src/data/layout.json'))
def chaikin(p, it=2):
    p = [list(q) for q in p]
    for _ in range(it):
        q = [p[0]]
        for a, b in zip(p[:-1], p[1:]):
            q.append([x * 0.75 + y * 0.25 for x, y in zip(a, b)]); q.append([x * 0.25 + y * 0.75 for x, y in zip(a, b)])
        q.append(p[-1]); p = q
    return p
PATH = np.array(chaikin(L['path'], 3))
WALL = [[p[0], p[2]] for p in chaikin([[x, 0, z] for x, z in L['wall']], 2)]
P_UP = WALL + [[4.15, -3.9], [3.8, -4.6], [3.8, -14.5], [-10, -14.5], [-10, -1.4], [-2.3, -1.4]]
RIM = [[p[0], p[2]] for p in chaikin([[x, 0, z] for x, z, *_ in L['rim']], 2)]
ISLAND = RIM + [[9.0, -0.55], [10.3, -1.6], [11.6, -3.2], [12.4, -6], [11.6, -9.6], [9.6, -12.2], [6, -13.2], [2, -13.0], [-2, -12.4], [-5, -10.6], [-6.9, -7.6], [-7.3, -4.6], [-6.7, -2.7]]
X0, X1, Z0, Z1, RES = -10.0, 16.0, -16.0, 9.0, 0.05
W = int(round((X1 - X0) / RES)); H = int(round((Z1 - Z0) / RES))
def raster(poly):
    m = np.zeros((H, W), np.uint8)
    pts = np.array([[(x - X0) / RES, (z - Z0) / RES] for x, z in poly], np.float64)
    cv2.fillPoly(m, [np.round(pts).astype(np.int32)], 1)
    return m > 0
def path_height(xs, zs):
    cum = np.r_[0, np.cumsum(np.hypot(np.diff(PATH[:, 0]), np.diff(PATH[:, 2])))]
    best = np.full(xs.shape, 1e9); y = np.zeros(xs.shape)
    for i in range(1, len(PATH)):
        a, b = PATH[i - 1], PATH[i]
        dx, dz = b[0] - a[0], b[2] - a[2]
        u = np.clip(((xs - a[0]) * dx + (zs - a[2]) * dz) / (dx * dx + dz * dz), 0, 1)
        d = (a[0] + dx * u - xs) ** 2 + (a[2] + dz * u - zs) ** 2
        m = d < best
        best[m] = d[m]; y[m] = (a[1] + (b[1] - a[1]) * u)[m]
    return y, np.sqrt(best)
def grid():
    return np.meshgrid(X0 + (np.arange(W) + 0.5) * RES, Z0 + (np.arange(H) + 0.5) * RES)
def ground():
    xs, zs = grid()
    y, d = path_height(xs, zs)
    up = raster(P_UP)
    g = np.where(up, 0.0, y).astype(np.float32)
    return g, raster(ISLAND), d
if __name__ == '__main__':
    g, isl, d = ground()
    np.save('ref/ground_prior.npy', g); np.save('ref/island_v1.npy', isl)
    print(g.shape, g.min(), g.max(), isl.mean())
