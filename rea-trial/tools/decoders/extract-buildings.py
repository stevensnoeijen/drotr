"""Castle/building placements per county (FUN_00414790 -> FUN_00448997 -> FUN_0040f1b0). Output JSON list."""
import re, json, sys, os
sys.path.insert(0, os.path.dirname(__file__)); from pe import PE
p = PE('/home/steven/drotr/rea-trial/cd/DRACULA.EXE')
src = open('/home/steven/drotr/rea-trial/work/decomp/functions/0x414790.c').read()
b = lambda va: p.d[p.off(va)]
out = []
for c, k, s, pos, _ in re.findall(r'FUN_00448997\(([^,]+),([^,]+),([^,]+),([^,]+),([^)]+)\)', src):
    c, k, s, pos = (int(v, 0) for v in (c, k, s, pos))
    i = pos + (s + (k + c * 4) * 0x2a) * 0x1e; j = k * 0x2a + s
    out.append({'county': c, 'kind': k, 'style': s, 'pos': pos, 'x': b(0x4710e0 + i), 'y': b(0x47fd20 + i),
                'srcX': b(0x46b1a0 + j), 'srcY': b(0x46b248 + j), 'w': b(0x46b2f0 + j), 'h': b(0x46b398 + j)})
json.dump(out, open(sys.argv[1], 'w'), indent=0)
for o in out:
    if o['county'] == 3: print(o)
print(len(out))
