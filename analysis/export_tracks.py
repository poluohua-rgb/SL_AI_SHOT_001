"""Export smoothed boulder / hero world tracks for the app."""
import json, numpy as np, sys
sys.path.insert(0, '/agent/work/tools')
from tracks import camf, ray_plane, project, PATH, CUM
from scipy.signal import medfilt
from scipy.ndimage import gaussian_filter1d
B = json.load(open('/agent/work/ref/boulder.json'))
R = 0.75
N = 1506
x = np.full(N, np.nan); z = np.full(N, np.nan)
for b in B:
    if b is None or b['i'] > N: continue
    if b['r'] * json.load(open('/agent/work/app/src/data/camera.json'))['cam'][b['i'] - 1][3] / 100 < 0.6 and b['i'] > 1380: continue
    c = camf(b['i']); y = -0.6 + R
    for _ in range(4):
        P = ray_plane(c, (b['cx'], b['cy']), y)
        d2, s, py = project(P[0], P[2]); y = py + R
    x[b['i'] - 1] = P[0]; z[b['i'] - 1] = P[2]
# end of the run: roll into the enemy main building
x[N - 1] = 6.3; z[N - 1] = -3.6
idx = np.arange(N); ok = ~np.isnan(x)
x = np.interp(idx, idx[ok], x[ok]); z = np.interp(idx, idx[ok], z[ok])
x = gaussian_filter1d(medfilt(x, 7), 1.6, mode='nearest'); z = gaussian_filter1d(medfilt(z, 7), 1.6, mode='nearest')
x[1400:] = gaussian_filter1d(x, 5, mode='nearest')[1400:]; z[1400:] = gaussian_filter1d(z, 5, mode='nearest')[1400:]
s = np.array([project(a, b)[1] for a, b in zip(x, z)])
s[1400:] = np.minimum.accumulate(s[1400:])
boulder = [[round(float(a), 3), round(float(b), 3), round(float(c), 3)] for a, b, c in zip(x, z, s)]
H = json.load(open('/agent/work/ref/hero_s.json'))
hx = np.array(H['x']); hz = np.array(H['z'])
# f916-1040: the colour tracker locked onto the tower turret; the king actually stands left of tower 1
for i in range(905, 1052):
    hx[i] = np.nan
hx[916:1040] = -1.85; hz[916:1040] = -0.42
ii = np.arange(len(hx)); okk = ~np.isnan(hx)
hz = np.interp(ii, ii[okk], hz[okk]); hx = np.interp(ii, ii[okk], hx[okk])
for i in range(1620, 1800):
    u = min(1, (i - 1620) / 80); u = u * u * (3 - 2 * u)
    hx[i] = hx[1620] + (1.98 - hx[1620]) * u; hz[i] = hz[1620] + (-2.13 - hz[1620]) * u
hx = gaussian_filter1d(hx, 1.5, mode='nearest'); hz = gaussian_filter1d(hz, 1.5, mode='nearest')
hero = [[round(float(a), 3), round(float(b), 3)] for a, b in zip(hx, hz)]
json.dump({'boulder': boulder, 'hero': hero}, open('/agent/work/app/src/data/tracks.json', 'w'), separators=(',', ':'))
print(len(boulder), len(hero), boulder[0], boulder[-1], 'path len', CUM[-1])
print([round(v, 2) for v in s[::60]])
