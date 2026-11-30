import sys, struct, collections, json, random
fn = sys.argv[1]
d = open(fn, 'rb').read()
print('magic', d[:12])
assert d[:7] == b'BLENDER', d[:12]
psz = 8 if d[7:8] == b'-' else 4
en = '<' if d[8:9] == b'v' else '>'
print('version', d[9:12].decode(), 'ptr', psz)
pos = 12
blocks = []
addr = {}
hfmt = en + '4si' + ('Q' if psz == 8 else 'I') + 'ii'
hs = struct.calcsize(hfmt)
while pos < len(d):
    code, ln, old, sdna, nr = struct.unpack_from(hfmt, d, pos)
    pos += hs
    b = (code.rstrip(b'\0'), ln, old, sdna, nr, pos)
    blocks.append(b)
    addr[old] = b
    if code[:4] == b'ENDB':
        break
    pos += ln
dna = [b for b in blocks if b[0] == b'DNA1'][0]
p = dna[5]
base = p


def al(p):
    return base + ((p - base + 3) & ~3)


assert d[p:p + 8] == b'SDNANAME'
p += 8
n = struct.unpack_from(en + 'i', d, p)[0]
p += 4
names = []
for _ in range(n):
    e = d.index(b'\0', p)
    names.append(d[p:e].decode())
    p = e + 1
p = al(p)
assert d[p:p + 4] == b'TYPE', d[p:p + 4]
p += 4
n = struct.unpack_from(en + 'i', d, p)[0]
p += 4
types = []
for _ in range(n):
    e = d.index(b'\0', p)
    types.append(d[p:e].decode())
    p = e + 1
p = al(p)
assert d[p:p + 4] == b'TLEN'
p += 4
tlen = struct.unpack_from(en + '%dh' % len(types), d, p)
p += 2 * len(types)
p = al(p)
assert d[p:p + 4] == b'STRC'
p += 4
n = struct.unpack_from(en + 'i', d, p)[0]
p += 4
structs = []
sidx = {}
tindex = {t: i for i, t in enumerate(types)}
for i in range(n):
    t, nf = struct.unpack_from(en + 'hh', d, p)
    p += 4
    fl = []
    for _ in range(nf):
        ft, fnm = struct.unpack_from(en + 'hh', d, p)
        p += 4
        fl.append((types[ft], names[fnm]))
    structs.append((types[t], fl))
    sidx[types[t]] = i


def fsize(ft, fnm):
    dims = 1
    if '[' in fnm:
        for part in fnm.split('[')[1:]:
            dims *= int(part.rstrip(']'))
    if fnm.startswith('*') or fnm.startswith('(*'):
        return psz * dims
    return tlen[tindex[ft]] * dims


def clean(fnm):
    return fnm.lstrip('*').split('[')[0]


def off(sname, path):
    o = 0
    for part in path.split('.'):
        cur = 0
        found = False
        for ft, fnm in structs[sidx[sname]][1]:
            if clean(fnm) == part and not fnm.startswith('(*'):
                o += cur
                sname = ft
                found = True
                break
            cur += fsize(ft, fnm)
        if not found:
            raise KeyError(path + ' in ' + sname)
    return o


def has(sname, f):
    return any(clean(n) == f for t, n in structs[sidx[sname]][1])


def rp(p):
    return struct.unpack_from(en + ('Q' if psz == 8 else 'I'), d, p)[0]


def cstr(p, mx=1024):
    e = d.find(b'\0', p, p + mx)
    if e < 0:
        e = p + mx
    return d[p:e].decode('utf8', 'replace')


o_name = off('Object', 'id.name')
o_type = off('Object', 'type')
o_loc = off('Object', 'loc')
o_par = off('Object', 'parent')
o_data = off('Object', 'data')
o_prop = off('Object', 'id.properties')
mat = 'obmat' if has('Object', 'obmat') else 'object_to_world'
o_mat = off('Object', mat)
obs = {}
for b in blocks:
    if b[0] == b'OB':
        p = b[5]
        obs[b[2]] = dict(name=cstr(p + o_name, 66)[2:], type=struct.unpack_from(en + 'h', d, p + o_type)[0],
                         loc=struct.unpack_from(en + '3f', d, p + o_loc), parent=rp(p + o_par), data=rp(p + o_data),
                         prop=rp(p + o_prop), world=struct.unpack_from(en + '16f', d, p + o_mat)[12:15])
TN = {0: 'EMPTY', 1: 'MESH', 2: 'CURVE', 3: 'SURF', 4: 'FONT', 5: 'MBALL', 10: 'LAMP', 11: 'CAMERA', 25: 'ARMATURE',
      26: 'GPENCIL'}
c = collections.Counter(TN.get(o['type'], o['type']) for o in obs.values())
print('OBJECTS total', len(obs), dict(c))
print('objects with custom props', sum(1 for o in obs.values() if o['prop']))
tv = tp = tl = 0
nm = 0
ov = off('Mesh', 'totvert')
op = off('Mesh', 'totpoly')
ol = off('Mesh', 'totloop')
meshstats = {}
for b in blocks:
    if b[0] == b'ME':
        p = b[5]
        nm += 1
        v, pl, lp = [struct.unpack_from(en + 'i', d, p + x)[0] for x in (ov, op, ol)]
        meshstats[b[2]] = (v, pl, lp)
        tv += v
        tp += pl
        tl += lp
print('MESH datablocks', nm, 'verts', tv, 'polys', tp, 'loops', tl, 'approx tris', tl - 2 * tp)
uv = up = ut = 0
for o in obs.values():
    if o['type'] == 1 and o['data'] in meshstats:
        v, pl, lp = meshstats[o['data']]
        uv += v
        up += pl
        ut += lp - 2 * pl
print('per mesh-object sums verts', uv, 'polys', up, 'tris', ut)


def suf(nm):
    if '.' in nm:
        s = nm.rsplit('.', 1)[1]
        if len(s) <= 3:
            return '.' + s
    return '(none)'


for T in (1, 4, 0, 2):
    cc = collections.Counter(suf(o['name']) for o in obs.values() if o['type'] == T)
    print('suffixes', TN[T], dict(cc.most_common(25)))
c_name = off('Collection', 'id.name')
c_gob = off('Collection', 'gobject')
c_ch = off('Collection', 'children')
cols = {}


def lb(first):
    out = []
    q = first
    while q and q in addr and len(out) < 200000:
        out.append(addr[q][5])
        q = rp(addr[q][5])
    return out


for b in blocks:
    if b[0] == b'GR':
        p = b[5]
        cols[b[2]] = dict(name=cstr(p + c_name, 66)[2:], obs=[rp(x + 2 * psz) for x in lb(rp(p + c_gob))],
                          ch=[rp(x + 2 * psz) for x in lb(rp(p + c_ch))])
print('COLLECTIONS', len(cols))
children = set(x for c in cols.values() for x in c['ch'])


def total(a):
    c = cols[a]
    return len(c['obs']) + sum(total(x) for x in c['ch'] if x in cols)


def show(a, depth, mx):
    c = cols[a]
    tc = collections.Counter(TN.get(obs[x]['type'], '?') for x in c['obs'] if x in obs)
    print('  ' * depth + c['name'], '| direct', len(c['obs']), dict(tc), '| total', total(a))
    if depth < mx:
        for x in c['ch']:
            if x in cols:
                show(x, depth + 1, mx)


for a in cols:
    if a not in children:
        show(a, 0, 2)
json.dump({'obs': [dict(name=o['name'], type=TN.get(o['type'], o['type']), loc=o['loc'], world=o['world'],
                        parent=obs[o['parent']]['name'] if o['parent'] in obs else None, prop=bool(o['prop'])) for o in
                   obs.values()],
           'cols': [dict(name=c['name'], obs=[obs[x]['name'] for x in c['obs'] if x in obs],
                         ch=[cols[x]['name'] for x in c['ch'] if x in cols]) for c in cols.values()]},
          open(sys.argv[2], 'w', encoding='utf8'))
c_str = off('Curve', 'str')
cu = {b[2]: b for b in blocks if b[0] == b'CU'}
samples = []
for o in obs.values():
    if o['type'] == 4 and o['data'] in cu:
        sp = rp(cu[o['data']][5] + c_str)
        if sp in addr:
            samples.append((o['name'], cstr(addr[sp][5], 200), obs[o['parent']]['name'] if o['parent'] in obs else None,
                            [round(x, 4) for x in o['loc']], [round(x, 4) for x in o['world']]))
random.seed(1)
for s in random.sample(samples, min(25, len(samples))):
    print('FONT', s)
print('TEXT datablocks', len([b for b in blocks if b[0] == b'TX']))
codes = collections.Counter(b[0] for b in blocks if b[0] != b'DATA')
print('block codes', dict(codes))
