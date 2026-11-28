"""Clean up baked maps: inside the given world-space spots, drop the colours that came from fallback frame sets
(they carry remnants of buildings that the masks missed) and re-fill them from the surrounding sand. In the two
gameplay maps the open dust sea in front of and beside the island is smoothed as well: there the median comes from
a different set of frames from one texel to the next (wherever the edge of some frame ran), which leaves faint
straight seams and rectangles in what should be featureless dust; the dust-buried low rock west of the plateau is
softened for the same reason."""
import cv2, json, numpy as np, sys, glob, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from terrain_bake import fill, LAY, YMIN

def smooth_dust(img, m, name, sigma=30.0):
    """Blur the dust sea plane (not the island, not the far rocks behind it, which lie at z < -6)."""
    d = cv2.imread('out/bake/%s_d.png' % name, 0).astype(np.float32) / 255 * (m['d1'] - m['d0']) + m['d0']
    r, u, f = (np.array(m[k], np.float32) for k in 'ruf')
    xx, yy = np.meshgrid(np.arange(m['w'], dtype=np.float32), np.arange(m['h'], dtype=np.float32))
    a = m['a0'] + (xx + 0.5) / m['ppu']; b = m['b1'] - (yy + 0.5) / m['ppu']
    x, y, z = (a * r[i] + b * u[i] + d * f[i] for i in range(3))
    sea = (y < YMIN + 0.15).astype(np.uint8)
    w = sea.astype(np.float32); blur = lambda x, s: cv2.GaussianBlur(x, (0, 0), s)
    soft = blur(img * w[..., None], sigma) / np.maximum(blur(w, sigma), 1e-3)[..., None]
    k = np.clip((cv2.distanceTransform(sea, cv2.DIST_L2, 5) - 10) / 30, 0, 1) * np.clip((z + 6) / 2, 0, 1)
    k = blur(k.astype(np.float32), 4)[..., None]
    img = img * (1 - k) + soft * k
    # The low rock west of the plateau is buried in dust in the reference; its modelled faces pick up hard-edged
    # light bands (the median mixes poses with different parallax), seen as streaks along the left frame edge.
    k = np.clip((-4.9 - x) / 0.4, 0, 1) * np.clip((-1.2 - y) / 1.8, 0, 1)
    k = blur(k.astype(np.float32), 4)[..., None]
    return img * (1 - k) + blur(img, 22) * k

SPOTS = {  # map name prefix -> [(x, y, z, radius)]
    'front': [(LAY['house'][0], 1.0, LAY['house'][1], 3.2), (LAY['house'][0] + 0.95, 0.0, LAY['house'][1] - 0.1, 0.5, True)],
    'base': [(LAY['house'][0], 1.0, LAY['house'][1], 3.2), (LAY['house'][0] + 0.95, 0.0, LAY['house'][1] - 0.1, 0.5, True)],
    'key': [(LAY['house'][0], 1.0, LAY['house'][1], 3.2)],
}
for path in sorted(glob.glob('out/bake/*.json')):
    name = os.path.basename(path)[:-5]
    spots = next((v for k, v in SPOTS.items() if name.startswith(k)), None)
    if not spots: continue
    m = json.load(open(path)); r = np.array(m['r']); u = np.array(m['u'])
    raw = 'out/bake/%s_raw.png' % name
    if not os.path.exists(raw): cv2.imwrite(raw, cv2.imread('out/bake/%s.png' % name))
    img = cv2.imread(raw).astype(np.float32); src = cv2.imread('out/bake/%s_src.png' % name, 0)
    bad = np.zeros(src.shape, np.uint8)
    yy, xx = np.mgrid[:src.shape[0], :src.shape[1]]
    for x, y, z, rad, *force in spots:
        P = np.array([x, y, z]); cx = (P @ r - m['a0']) * m['ppu']; cy = (m['b1'] - P @ u) * m['ppu']
        near = (xx - cx) ** 2 + ((yy - cy) / 0.74) ** 2 < (rad * m['ppu']) ** 2
        bad |= (near & (((src != 60) & (src != 120)) | bool(force))).astype(np.uint8)  # a 5th element drops primary colours too
    bad = cv2.dilate(bad, np.ones((9, 9), np.uint8))
    out = fill(img, bad == 0)
    k = cv2.GaussianBlur(bad.astype(np.float32), (0, 0), 3)[..., None]
    out = img * (1 - k) + out * k
    if name in ('front', 'base'): out = smooth_dust(out, m, name)
    cv2.imwrite('out/bake/%s.png' % name, np.clip(out, 0, 255).astype(np.uint8))
    print(name, int(bad.sum()))
