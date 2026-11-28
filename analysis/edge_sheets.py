"""Edge review: left and right 150 px columns of every `step`-th frame (denser while the camera travels or turns)."""
import cv2, numpy as np, sys, os
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
frames = list(range(1, 1380, 12)) + list(range(1380, 1700, 4)) + list(range(1700, 1801, 12))
n = 9
for i in range(0, len(frames), n):
    fs = frames[i:i + n]; tiles = []
    for f in fs:
        im = cv2.imread('%s/%04d.jpg' % (src, f))
        t = cv2.resize(np.hstack([im[:, :150], np.full((1280, 6, 3), 255, np.uint8), im[:, 570:]]), (153, 640), interpolation=cv2.INTER_AREA)
        cv2.rectangle(t, (0, 627), (34, 640), (0, 0, 0), -1); cv2.putText(t, str(f), (2, 637), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1, cv2.LINE_AA)
        tiles.append(t); tiles.append(np.zeros((640, 8, 3), np.uint8))
    cv2.imwrite('%s/edge_%04d-%04d.jpg' % (dst, fs[0], fs[-1]), np.hstack(tiles), [cv2.IMWRITE_JPEG_QUALITY, 88])
