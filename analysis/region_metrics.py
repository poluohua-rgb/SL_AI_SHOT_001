"""PSNR / SSIM of recreation frames against the reference, split into a "terrain" region and "everything else".

The split is defined on the reference frame only, with the same dynamic-object masks the terrain bake uses
(terrain_bake.frame_mask): building boxes with their shadows, the boulder, the king, saturated red / blue / yellow /
white pixels (units, coins, effects, pad outlines), the coin counter and the caption. Pixels outside those masks show
only sand, rock, cliffs and dust: that is the "terrain" region. Night frames (>= 1680) use the box masks only, because
the colour thresholds do not separate units from the blue night grade.

  python3 analysis/region_metrics.py REF_FRAMES OLD_FRAMES NEW_FRAMES [step]     (run from the folder that holds tools/ or analysis/)
"""
import sys, os, cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from terrain_bake import frame_mask

def ssim_map(a, b):
    a = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY).astype(np.float64); b = cv2.cvtColor(b, cv2.COLOR_BGR2GRAY).astype(np.float64)
    c1, c2 = 6.5025, 58.5225; k = (11, 11)
    ma, mb = cv2.GaussianBlur(a, k, 1.5), cv2.GaussianBlur(b, k, 1.5)
    va = cv2.GaussianBlur(a * a, k, 1.5) - ma ** 2; vb = cv2.GaussianBlur(b * b, k, 1.5) - mb ** 2
    cab = cv2.GaussianBlur(a * b, k, 1.5) - ma * mb
    return ((2 * ma * mb + c1) * (2 * cab + c2)) / ((ma ** 2 + mb ** 2 + c1) * (va + vb + c2))

def main():
    ref, dirs = sys.argv[1], sys.argv[2:4]
    step = int(sys.argv[4]) if len(sys.argv) > 4 else 10
    res = {d: {k: [] for k in ('all_p', 'all_s', 'ter_p', 'ter_s', 'oth_p', 'oth_s')} for d in dirs}
    share = []
    psnr = lambda e: 10 * np.log10(255 ** 2 / max(float(e.mean()), 1e-9))
    for n in range(1, 1801, step):
        r = cv2.imread('%s/%04d.jpg' % (ref, n))
        t = frame_mask(n, r, night=n >= 1680) == 0
        share.append(t.mean())
        for d in dirs:
            m = cv2.imread('%s/%04d.jpg' % (d, n))
            e = ((r.astype(np.float64) - m.astype(np.float64)) ** 2).mean(2); s = ssim_map(r, m)
            R = res[d]
            R['all_p'].append(psnr(e)); R['all_s'].append(s.mean())
            R['ter_p'].append(psnr(e[t])); R['ter_s'].append(s[t].mean())
            R['oth_p'].append(psnr(e[~t])); R['oth_s'].append(s[~t].mean())
    print('frames: %d (every %d); terrain region = %.1f%% of the pixels on average' % (len(share), step, 100 * np.mean(share)))
    for d in dirs:
        R = res[d]
        print('%-24s whole frame PSNR %.2f dB SSIM %.3f | terrain PSNR %.2f dB SSIM %.3f | other PSNR %.2f dB SSIM %.3f' % (
            d, np.mean(R['all_p']), np.mean(R['all_s']), np.mean(R['ter_p']), np.mean(R['ter_s']), np.mean(R['oth_p']), np.mean(R['oth_s'])))
    seg = [(1, 600), (601, 1200), (1201, 1588), (1589, 1640), (1641, 1679), (1680, 1800)]
    idx = np.arange(1, 1801, step)
    for a, b in seg:
        sel = (idx >= a) & (idx <= b)
        print('  frames %4d-%4d: ' % (a, b) + ' | '.join('%s PSNR %.2f SSIM %.3f' % (os.path.basename(d.rstrip('/')), np.mean(np.array(res[d]['all_p'])[sel]), np.mean(np.array(res[d]['all_s'])[sel])) for d in dirs))

if __name__ == '__main__':
    main()
