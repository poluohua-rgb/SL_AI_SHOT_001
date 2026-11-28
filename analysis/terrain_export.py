"""Converts the baked terrain (out/bake) into the assets the web app loads (src/assets/terrain)."""
import sys, json, os, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, cv2
import ground as G
dst = 'src/assets/terrain'
os.makedirs(dst, exist_ok=True)
for f in glob.glob(dst + '/*'): os.remove(f)
names = ['front'] + sorted(n[:-5] for n in map(os.path.basename, glob.glob('out/bake/key*.json'))) + ['final']
views = []
for n in names:
    m = json.load(open('out/bake/%s.json' % n))
    cv2.imwrite('%s/%s.jpg' % (dst, n), cv2.imread('out/bake/%s.png' % n), [cv2.IMWRITE_JPEG_QUALITY, 88])
    views.append(dict(name=n, psi=round(m['psi'], 4), r=[round(v, 6) for v in m['r']], u=[round(v, 6) for v in m['u']], a0=round(m['a0'], 5), b1=round(m['b1'], 5), ppu=m['ppu'], w=m['w'], h=m['h']))
cv2.imwrite('%s/final_night.jpg' % dst, cv2.imread('out/bake/final_night.png'), [cv2.IMWRITE_JPEG_QUALITY, 88])
H = np.load('out/bake/H.npy')[::2, ::2].astype('<f4')
H.tofile(dst + '/heights.bin')
json.dump(dict(grid=dict(x0=G.X0 + G.RES / 2, z0=G.Z0 + G.RES / 2, step=G.RES * 2, nx=H.shape[1], nz=H.shape[0], ymin=float(H.min())), views=views), open(dst + '/terrain.json', 'w'))
print({os.path.basename(f): os.path.getsize(f) // 1024 for f in sorted(glob.glob(dst + '/*'))})
