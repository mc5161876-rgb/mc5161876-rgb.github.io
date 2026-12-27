"""Rebuild assets/jets/lod.bin from the five credited models after run.py.
Requires NumPy, meshoptimizer (tested with 0.2.30a0) and zopfli (0.4.3).
Pass --repack to losslessly optimize the five full-size files too.
"""
import json, struct, sys, zlib
import zopfli.zlib
from pathlib import Path
import meshoptimizer as meshopt
import numpy as np

def pack(path, data):
    packed = zopfli.zlib.compress(data, numiterations=20)
    assert zlib.decompress(packed) == data
    if not path.exists() or path.read_bytes() != packed:
        path.write_bytes(packed)

jets = Path(__file__).resolve().parents[2] / 'assets' / 'jets'
fleet, groups, vertices, indices = {}, [], [], []
nv = ni = 0
for path in sorted(jets.glob('*.bin')):
    if path.stem == 'lod':
        continue
    raw = zlib.decompress(path.read_bytes())
    if '--repack' in sys.argv:
        pack(path, raw)
    h, = struct.unpack_from('<I', raw)
    m = json.loads(raw[4:4+h])
    n = m['nv']
    d = np.frombuffer(raw, np.uint8, offset=4+h).astype(int)
    q = d[:15*n].reshape(-1, n)
    v = np.cumsum(q[:10:2] + q[1:10:2]*256, axis=1).T.astype(np.int16)
    a = np.cumsum(q[10:], axis=1).T.astype(np.uint8)
    d = d[15*n:].reshape(3, -1).T @ [1, 256, 65536]
    ix = (np.cumsum(d == 0) - (d == 0) - d).astype(np.uint32)
    p = v[:, :3] * (16/32767)
    # Use the same attachment point for wingtip vapour at both levels of detail.
    wing = p[ix[:m['groups'][0][-1]]]
    tips = wing[wing[:, 0] > wing[:, 0].max() - .06]
    m['tip'] = [tips[:, 0].mean(), tips[:, 1].mean(), tips[:, 2].max() - .1]
    fleet[m['name']] = {k: m[k] for k in ('name','parts','exits','box','pilot','noz','tip')}

    # Stretch the thin vertical axis while welding to preserve tails and wing edges.
    shape = np.ascontiguousarray(p * [1, 1.8, 1], np.float32)
    # Keep the Tomcat's two moving wings separate when simplifying its body.
    part = np.where((m['name'] == 'tomcat') & (a[:, 4] <= 2), a[:, 4], 0)
    start = ni
    v[:, 3:5] = 0  # No atlas needed at long range.
    a[:, :] = [0, 127, 0, 230, 0]
    a[:, 4] = part
    for k in np.unique(part):
        faces = ix.reshape(-1, 3)
        faces = faces[part[faces[:, 0]] == k].flatten()
        idx = np.empty_like(faces)
        count = meshopt.simplify_sloppy(idx, faces, shape, target_index_count=3*(240 if k else 1300), target_error=1.)
        src, first, out = np.unique(idx[:count], return_index=True, return_inverse=True)
        order = first.argsort()  # High-water index coding requires first-use vertex order.
        src, out = src[order], order.argsort()[out]
        vertices.append(np.column_stack((v[src], a[src])))
        indices.append(out.reshape(-1) + nv)
        nv += len(src)
        ni += count
    groups.append([m['name'], 0, 0, start, ni-start])

delta = np.diff(np.vstack(vertices).astype(int), axis=0, prepend=0).T
ix = np.concatenate(indices)
code = np.maximum.accumulate(np.r_[0, ix[:-1]+1]) - ix
planes = [q >> s for q in delta[:5] for s in (0,8)] + list(delta[5:]) + [code >> s for s in (0,8,16)]
header = json.dumps(dict(nv=nv, ni=ni, groups=groups, fleet=fleet), separators=(',',':')).encode()
data = struct.pack('<I', len(header)) + header + b''.join(x.astype(np.uint8).tobytes() for x in planes)
pack(jets / 'lod.bin', data)
