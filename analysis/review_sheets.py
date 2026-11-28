"""Review sheets of a capture: whole frames (every `step` frames) and full-width top bands at half resolution."""
import cv2, numpy as np, sys, os
src, dst, step = sys.argv[1], sys.argv[2], int(sys.argv[3])
os.makedirs(dst, exist_ok=True)
def tile(f, w, h, crop=None):
    im = cv2.imread('%s/%04d.jpg' % (src, f))
    if crop: im = im[crop[0]:crop[1]]
    im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA)
    cv2.rectangle(im, (0, h - 13), (34, h), (0, 0, 0), -1)
    cv2.putText(im, str(f), (2, h - 3), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1, cv2.LINE_AA)
    return im
def sheets(frames, cols, rows, w, h, tag, crop=None):
    n = cols * rows
    for i in range(0, len(frames), n):
        fs = frames[i:i + n]; canvas = np.zeros((rows * h, cols * w, 3), np.uint8)
        for k, f in enumerate(fs):
            canvas[(k // cols) * h:(k // cols + 1) * h, (k % cols) * w:(k % cols + 1) * w] = tile(f, w, h, crop)
        cv2.imwrite('%s/%s_%04d-%04d.jpg' % (dst, tag, fs[0], fs[-1]), canvas, [cv2.IMWRITE_JPEG_QUALITY, 88])
sheets(list(range(1, 1801, step)), 8, 3, 192, 341, 'full')
sheets(list(range(1, 1370, 2 * step)) + list(range(1370, 1801, step)), 4, 8, 360, 120, 'top', (0, 240))
sheets(list(range(1, 1370, 4 * step)) + list(range(1370, 1801, 2 * step)), 4, 8, 360, 120, 'bottom', (1040, 1280))
