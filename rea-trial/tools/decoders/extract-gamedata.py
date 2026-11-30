"""Build game/public/assets/gamedata.json from DRACULA.EXE static data and REA/Ghidra pseudocode.
Every table cites its source address/function; see work/FORMATS.md section "Game data"."""
import json, re, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from pe import PE
EXE = '/home/steven/drotr/rea-trial/cd/DRACULA.EXE'
DECOMP = '/home/steven/drotr/rea-trial/work/decomp/functions'
p = PE(EXE)

def literals(fn):
    """Literal global assignments (_DAT_x = n;) in one pseudocode file."""
    src = open(f'{DECOMP}/{fn}.c').read()
    return {int(a, 16): int(v, 0) for a, v in re.findall(r'DAT_([0-9a-f]+) = (0x[0-9a-f]+|\d+);', src)}

def table(base, n=9):  # [type*8 + level*4] tables, 2 upgrade levels
    return [[p.i32(base + t * 8), p.i32(base + t * 8 + 4)] for t in range(n)]

NAMES = ['Braila', 'Brasov', 'Cuerta', 'Fagaras', 'Giurgiu', 'Hirsova', 'Ostrov', 'Pitesti', 'Rasova', 'Sibiu', 'Snagov', 'Tirgo']
income = {k: [p.i32(a + i * 4) for i in range(12)] for k, a in
          [('gold', 0x46ffc8), ('material', 0x46fff8), ('men', 0x470028), ('food', 0x470058)]}  # FUN_0043ebfb

# Army entry points per (county, neighbour): FUN_00424e61, bases 0x74fc28 / 0x74fe68, index county*12+neighbour.
ent = literals('0x424e61'); A, Bb = 0x74fc28, 0x74fe68
entries = {}
for a, v in ent.items():
    base = A if a < Bb else Bb
    k = (a - base) // 4
    if 0 <= k < 144: entries.setdefault(k, [None, None])[0 if base == A else 1] = v
# Council movement arrows: FUN_004316e4, y 0x7500e0, x 0x750320, dir 0x751468, index from*12+to.
arr = literals('0x4316e4'); arrows = []
for k in range(144):
    y = arr.get(0x7500e0 + k * 4); x = arr.get(0x750320 + k * 4); d = arr.get(0x751468 + k * 4)
    if x is not None and y is not None: arrows.append({'from': k // 12, 'to': k % 12, 'x': x, 'y': y, 'dir': d})
adj = {i: set() for i in range(12)}
for k in entries: i, j = divmod(k, 12); adj[i].add(j); adj[j].add(i)
for a in arrows: adj[a['from']].add(a['to']); adj[a['to']].add(a['from'])

# Council map pieces: FUN_00415550 calls FUN_00421c60(1,0,dx,dy, 0,y0,w,y1); variants at x+0x89/+0x112/+0x19b.
src = open(f'{DECOMP}/0x415550.c').read()
pieces = [list(map(lambda s: int(s, 0), m)) for m in re.findall(r'FUN_00421c60\(1,0,([^,]+),([^,]+),0,([^,]+),([^,]+),([^)]+)\)', src)]

# Garrison camp spots per county: FUN_00414db0, records of 0x150 bytes at 0x5e7740; four groups with counts at +0..+0xc,
# x at +0x10+g*0x28+i*4 and y at +0xb0+g*0x28+i*4 (256-cell grid; every spot checked passable on its county map).
camp = literals('0x414db0'); CB = 0x5e7740
def camps(c):
    r = CB + c * 0x150; out = []
    for g in range(4):
        for i in range(camp.get(r + 4 * g, 0)):
            out.append([camp[r + 0x10 + g * 0x28 + i * 4], camp[r + 0xb0 + g * 0x28 + i * 4]])
    return out

counties = []
for i, n in enumerate(NAMES):
    e = {str(j): entries[i * 12 + j] for j in range(12) if i * 12 + j in entries}
    dx, dy, y0, w, y1 = pieces[i]
    counties.append({'id': i, 'name': n, 'map': n.lower(), 'income': {k: v[i] for k, v in income.items()},
                     'neighbours': sorted(adj[i]), 'entries': e, 'camps': camps(i), 'piece': {'dx': dx, 'dy': dy, 'y': y0, 'w': w, 'h': y1 - y0}})

# Unit tables (index = unit type, [level0, level1]); semantics partly inferred, see FORMATS.md.
units = {
    'buildTime': table(0x492368), 'attack': table(0x4923b0), 'accuracy': table(0x4923f8), 'speed': table(0x492440),
    'hp': table(0x492488), 'defence': table(0x4924d0), 'statA': table(0x492518), 'statB': table(0x492560),
    'range': table(0x4925a8), 'costGold': table(0x4925f0), 'costMen': table(0x492638), 'costMaterial': table(0x492680),
    'upkeep': table(0x4926c8),
}
# Main menu (FUN_00420230): hover image rects 0x46fd30 (+16/item), disabled 0x46fda0, positions 0x46fef0/0x46ff10.
menu = [{'x': p.i32(0x46fef0 + i * 4), 'y': p.i32(0x46ff10 + i * 4),
         'hover': [p.i32(0x46fd30 + i * 16 + k * 4) for k in range(4)],
         'disabled': [p.i32(0x46fda0 + i * 16 + k * 4) for k in range(4)]} for i in range(7)]
strings = json.load(open('/home/steven/drotr/rea-trial/work/strings.json'))
def rng(a, b): return [s['s'] for s in strings if a <= int(s['va'], 16) < b]
bsrc = open(f'{DECOMP}/0x414790.c').read(); byte = lambda va: p.d[p.off(va)]
buildings = []
for bc, bk, bs, bp, _ in re.findall(r'FUN_00448997\(([^,]+),([^,]+),([^,]+),([^,]+),([^)]+)\)', bsrc):
    bc, bk, bs, bp = (int(v, 0) for v in (bc, bk, bs, bp)); i = bp + (bs + (bk + bc * 4) * 0x2a) * 0x1e; j = bk * 0x2a + bs
    buildings.append({'county': bc, 'kind': bk, 'style': bs, 'x': byte(0x4710e0 + i), 'y': byte(0x47fd20 + i),
                      'src': [byte(0x46b1a0 + j), byte(0x46b248 + j), byte(0x46b2f0 + j), byte(0x46b398 + j)]})
# Every architecture the EXE can place (same tables): kind 0 bridges (wooden and stone, 42 lengths), 1 towers,
# 2 strongholds, 3 fortifications; src is the template rect in BUILDING.MAP tiles.
styles = []
for bk in range(4):
    for bs in range(0x2a):
        j = bk * 0x2a + bs; r = [byte(0x46b1a0 + j), byte(0x46b248 + j), byte(0x46b2f0 + j), byte(0x46b398 + j)]
        if r[2] > r[0]: styles.append({'kind': bk, 'style': bs, 'src': r})
# Credits (FUN_0041b14a): 0xc2 line pointers at 0x46b978 (null = blank line), Windows-1252 text.
def cstr(va):
    o = p.off(va); return p.d[o:p.d.index(b'\0', o)].decode('cp1252')
credits = []
for i in range(0xc2):
    va = p.i32(0x46b978 + 4 * i)
    try: credits.append(cstr(va) if va else '')
    except Exception: credits.append('')
out = {'startYear': 1456, 'buildings': buildings, 'styles': styles, 'counties': counties, 'arrows': arrows, 'units': units, 'menu': menu,
       'text': {'help': rng(0x46d800, 0x46f000), 'events': rng(0x48ee00, 0x491200), 'credits': credits}}
json.dump(out, open(sys.argv[1], 'w'), indent=1)
print('counties', len(counties), 'arrows', len(arrows), 'entries', len(entries), 'pieces', len(pieces))
for c in counties: print(c['name'], c['neighbours'], c['piece'])
