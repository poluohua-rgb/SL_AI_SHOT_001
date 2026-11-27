#!/usr/bin/env python3
"""Frame-by-frame comparison of the recreation against the reference video.

  python3 tools/compare.py sheet  --ref REF_FRAMES --out OUT.jpg --frames 1,300,900 [--mine FRAMES_DIR]
  python3 tools/compare.py metrics --ref REF_FRAMES --mine FRAMES_DIR [--step 15]

REF_FRAMES / FRAMES_DIR are folders of 0001.jpg … 1800.jpg (ffmpeg -i video.mp4 -q:v 2 dir/%04d.jpg).
Every sheet tile is reference (left) | recreation (right).
"""
import argparse, os, sys
import cv2, numpy as np


def load(d, n):
    im = cv2.imread(os.path.join(d, '%04d.jpg' % n))
    if im is None:
        sys.exit('missing frame %s/%04d.jpg' % (d, n))
    return im


def ssim(a, b):
    a = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY).astype(np.float64)
    b = cv2.cvtColor(b, cv2.COLOR_BGR2GRAY).astype(np.float64)
    c1, c2 = 6.5025, 58.5225
    k = (11, 11)
    mu_a, mu_b = cv2.GaussianBlur(a, k, 1.5), cv2.GaussianBlur(b, k, 1.5)
    va = cv2.GaussianBlur(a * a, k, 1.5) - mu_a ** 2
    vb = cv2.GaussianBlur(b * b, k, 1.5) - mu_b ** 2
    cab = cv2.GaussianBlur(a * b, k, 1.5) - mu_a * mu_b
    s = ((2 * mu_a * mu_b + c1) * (2 * cab + c2)) / ((mu_a ** 2 + mu_b ** 2 + c1) * (va + vb + c2))
    return float(s.mean())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['sheet', 'metrics'])
    ap.add_argument('--ref', required=True)
    ap.add_argument('--mine', default='out/frames')
    ap.add_argument('--out', default='out/compare.jpg')
    ap.add_argument('--frames', default='1,300,600,900,1200,1500,1650,1790')
    ap.add_argument('--cols', type=int, default=4)
    ap.add_argument('--scale', type=float, default=0.5)
    ap.add_argument('--step', type=int, default=15)
    a = ap.parse_args()
    if a.mode == 'sheet':
        tiles = []
        for n in [int(v) for v in a.frames.split(',')]:
            r, m = load(a.ref, n), load(a.mine, n)
            t = np.hstack([r, m])
            t = cv2.resize(t, None, fx=a.scale, fy=a.scale, interpolation=cv2.INTER_AREA)
            lab = 'f%d  t=%.2fs   reference | recreation' % (n, (n - 1) / 30)
            cv2.putText(t, lab, (8, t.shape[0] - 10), 0, 0.5, (0, 0, 0), 3, cv2.LINE_AA)
            cv2.putText(t, lab, (8, t.shape[0] - 10), 0, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
            cv2.line(t, (t.shape[1] // 2, 0), (t.shape[1] // 2, t.shape[0]), (255, 255, 255), 1)
            tiles.append(cv2.copyMakeBorder(t, 3, 3, 3, 3, cv2.BORDER_CONSTANT, value=(20, 20, 20)))
        while len(tiles) % a.cols:
            tiles.append(np.full_like(tiles[0], 20))
        rows = [np.hstack(tiles[i:i + a.cols]) for i in range(0, len(tiles), a.cols)]
        os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
        cv2.imwrite(a.out, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 90])
        print('wrote', a.out)
    else:
        ps, ss, dc = [], [], []
        for n in range(1, 1801, a.step):
            r, m = load(a.ref, n), load(a.mine, n)
            mse = np.mean((r.astype(np.float64) - m.astype(np.float64)) ** 2)
            ps.append(10 * np.log10(255 ** 2 / max(mse, 1e-9)))
            ss.append(ssim(r, m))
            dc.append(np.abs(r.reshape(-1, 3).mean(0) - m.reshape(-1, 3).mean(0)).mean())
        print('frames compared: %d (every %d)' % (len(ps), a.step))
        print('PSNR  mean %.2f dB  min %.2f  max %.2f' % (np.mean(ps), np.min(ps), np.max(ps)))
        print('SSIM  mean %.3f  min %.3f  max %.3f' % (np.mean(ss), np.min(ss), np.max(ss)))
        print('mean colour difference (0-255): %.1f' % np.mean(dc))


if __name__ == '__main__':
    main()
