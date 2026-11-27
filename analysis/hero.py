"""Track the hero (gold crown next to blue cape) through the reference frames."""
import cv2, numpy as np, json, sys
sys.path.insert(0, '/agent/work/tools')
from tracks import camf, ray_plane

def cands(i):
    im = cv2.imread('/agent/work/ref/all/%04d.jpg' % i)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    blue = ((H > 100) & (H < 125) & (S > 140) & (V > 110)).astype(np.uint8)
    gold = ((H > 14) & (H < 32) & (S > 150) & (V > 190)).astype(np.uint8)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))
    near = cv2.dilate(blue, k) & cv2.dilate(gold, k)
    near = cv2.morphologyEx(near, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(near)
    out = []
    for j in range(1, n):
        if st[j, 4] < 40: continue
        m = lab == j
        b = int((blue.astype(bool) & m).sum()); g = int((gold.astype(bool) & m).sum())
        if b < 12 or g < 8: continue
        out.append((cen[j][0], cen[j][1], st[j, 4], b, g))
    return out, im


def cands2(i):
    im = cv2.imread('/agent/work/ref/all/%04d.jpg' % i)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    blue = ((H > 98) & (H < 126) & (S > 120) & (V > 90)).astype(np.float32)
    gold = ((H >= 18) & (H <= 27) & (S > 70) & (V > 222)).astype(np.uint8)
    gold = cv2.dilate(gold, np.ones((3, 3), np.uint8))
    bl = cv2.boxFilter(blue, -1, (41, 41), normalize=False)
    n, lab, st, cen = cv2.connectedComponentsWithStats(gold)
    out = []
    for j in range(1, n):
        a = st[j, 4]
        if a < 12 or a > 400: continue
        x, y = cen[j]
        b = bl[int(y), int(x)]
        if b < 30 or b > 900: continue
        out.append((x, y + 14, a, b))
    return out, im

if __name__ == '__main__':
    prev = np.array([422., 641.]); res = []; tiles = []
    lost = 0; pw = None
    for i in range(1, 1801):
        c, im = cands2(i)
        cam_ = camf(i)
        best = None
        if c:
            W = [ray_plane(cam_, (x, y), 0.0) for x, y, *_ in c]
            if pw is None: pw = ray_plane(cam_, prev, 0.0)
            d = [np.hypot(w[0] - pw[0], w[2] - pw[2]) for w in W]
            j = int(np.argmin(d))
            if d[j] < 0.35 + 0.12 * min(lost, 30):
                best = c[j]; pw = W[j]
        if best is not None:
            prev = np.array(best[:2]); lost = 0
            res.append((i, float(pw[0]), float(pw[2]), float(best[0]), float(best[1])))
        else:
            lost += 1; res.append((i, None, None, None, None))
        if i % 30 == 1:
            x, y = int(prev[0]), int(prev[1])
            pad = cv2.copyMakeBorder(im, 75, 75, 75, 75, cv2.BORDER_CONSTANT)
            t = pad[y:y + 150, x:x + 150].copy()
            cv2.circle(t, (75, 75), 3, (0, 255, 0) if best is not None else (0, 0, 255), -1)
            cv2.putText(t, '%d' % i, (3, 22), 0, 0.7, (0, 0, 0), 3)
            cv2.putText(t, '%d' % i, (3, 22), 0, 0.7, (255, 255, 255), 1)
            tiles.append(t)
    json.dump(res, open('/agent/work/ref/hero_w.json', 'w'))
    rows = [np.hstack(tiles[k:k + 10]) for k in range(0, len(tiles), 10)]
    cv2.imwrite('/agent/work/ref/hero_sheet.jpg', np.vstack(rows))
    print('found', sum(1 for r in res if r[1] is not None))
