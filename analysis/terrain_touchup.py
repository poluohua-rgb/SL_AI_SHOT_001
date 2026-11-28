"""Clean up baked maps: inside the given world-space spots, drop the colours that came from fallback frame sets
(they carry remnants of buildings that the masks missed) and re-fill them from the surrounding sand."""
import cv2, json, numpy as np, sys, glob, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from terrain_bake import fill, LAY

SPOTS = {  # map name prefix -> [(x, y, z, radius)]
    'front': [(LAY['house'][0], 1.0, LAY['house'][1], 3.2), (LAY['house'][0] + 0.95, 0.0, LAY['house'][1] - 0.1, 0.5, True)],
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
        bad |= (near & ((src != 60) | bool(force))).astype(np.uint8)  # a 5th element drops primary colours too
    bad = cv2.dilate(bad, np.ones((9, 9), np.uint8))
    out = fill(img, bad == 0)
    k = cv2.GaussianBlur(bad.astype(np.float32), (0, 0), 3)[..., None]
    cv2.imwrite('out/bake/%s.png' % name, np.clip(img * (1 - k) + out * k, 0, 255).astype(np.uint8))
    print(name, int(bad.sum()))
