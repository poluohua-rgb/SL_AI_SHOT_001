"""Derive world-space tracks (boulder arc length, hero position) from the reference frames."""
import cv2, numpy as np, json, sys
sys.path.insert(0, '/agent/work/tools')
from fitrot_lib import cam
TH = np.radians(47.5); F = 3890 / np.tan(TH)
CF = json.load(open('/agent/work/app/src/data/camera.json'))['cam']
L = json.load(open('/agent/work/app/src/data/layout.json'))

def camf(i):
    psi, gx, gz, d = CF[i - 1]
    return cam(TH, np.radians(psi), (gx, gz), d * F / 100, F)

def ray_plane(c, p, y):
    pos, r, u, f = c
    d = ((p[0] - 360) / F) * r + (-(p[1] - 640) / F) * u + f
    t = (y - pos[1]) / d[1]
    return pos + d * t

def chaikin(p, n=3):
    p = np.array(p, float)
    for _ in range(n):
        q = [p[0]]
        for a, b in zip(p[:-1], p[1:]):
            q.append(a * .75 + b * .25); q.append(a * .25 + b * .75)
        q.append(p[-1]); p = np.array(q)
    return p

PATH = chaikin(L['path'])
seg = np.hypot(np.diff(PATH[:, 0]), np.diff(PATH[:, 2]))
CUM = np.concatenate([[0], np.cumsum(seg)])

def project(x, z):
    best = (1e9, 0, 0)
    for i in range(len(PATH) - 1):
        a = PATH[i]; b = PATH[i + 1]
        dx, dz = b[0] - a[0], b[2] - a[2]
        u = np.clip(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz), 0, 1)
        px, pz = a[0] + dx * u, a[2] + dz * u
        d = (px - x) ** 2 + (pz - z) ** 2
        if d < best[0]:
            best = (d, CUM[i] + u * seg[i], a[1] + (b[1] - a[1]) * u)
    return best

if __name__ == '__main__':
    B = json.load(open('/agent/work/ref/boulder.json'))
    R = 0.72
    out = []
    for b in B:
        if b is None: continue
        c = camf(b['i']); y = -0.6 + R
        for _ in range(4):
            P = ray_plane(c, (b['cx'], b['cy']), y)
            d2, s, py = project(P[0], P[2])
            y = py + R
        out.append((b['i'], s, np.sqrt(d2), b['r'] * CF[b['i'] - 1][3] / 100))
    out = np.array(out)
    print('path length', CUM[-1])
    for row in out[::15]:
        print('%4d s=%.2f off=%.2f R=%.2f' % tuple(row))
    json.dump(out.tolist(), open('/agent/work/ref/boulder_s.json', 'w'))
