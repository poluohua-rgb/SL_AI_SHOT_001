"""Mean abs error against the reference inside the four 100 px border bands, per frame (dynamic objects not masked).

  REF=/path/to/ref_frames python3 analysis/band_scan.py NEW_FRAMES OLD_FRAMES step
"""
import cv2, numpy as np, sys, os
REF = os.environ.get('REF', 'ref/all')
a, b, step = sys.argv[1], sys.argv[2], int(sys.argv[3])
rows = []
for f in range(1, 1801, step):
    r = cv2.imread('%s/%04d.jpg' % (REF, f)).astype(np.float32); m = cv2.imread('%s/%04d.jpg' % (a, f)).astype(np.float32); o = cv2.imread('%s/%04d.jpg' % (b, f)).astype(np.float32)
    e = lambda x: [float(np.abs(x - r)[sl].mean()) for sl in (np.s_[:100, :520], np.s_[1180:], np.s_[100:1180, :100], np.s_[100:1180, 620:])]
    rows.append([f] + e(m) + e(o))
R = np.array(rows)
print('frame  new: top bottom left right | old: top bottom left right')
for lo in range(0, 1800, 100):
    s = R[(R[:, 0] > lo) & (R[:, 0] <= lo + 100)]
    print('%4d-%4d ' % (lo + 1, lo + 100), ' '.join('%5.1f' % v for v in s[:, 1:5].mean(0)), '|', ' '.join('%5.1f' % v for v in s[:, 5:9].mean(0)), '| max new', ' '.join('%5.1f' % v for v in s[:, 1:5].max(0)))
