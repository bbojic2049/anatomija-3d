import sys, collections, random, struct, io, contextlib, json
sys.argv = [sys.argv[0], sys.argv[1], sys.argv[2]]
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    exec(open(sys.argv[3] if len(sys.argv) > 3 else __file__.replace('blend2', 'blend'), encoding='utf8').read())

# custom property keys
ip_name = off('IDProperty', 'name')
ip_type = off('IDProperty', 'type')
ip_group = off('IDProperty', 'data.group')
ip_ptr = off('IDProperty', 'data.pointer')
ip_val = off('IDProperty', 'data.val')
keyc = collections.Counter()
examples = {}
for o in obs.values():
    if o['prop'] in addr:
        g = addr[o['prop']][5]
        for child in lb(rp(g + ip_group)):
            k = cstr(child + ip_name, 64)
            t = d[child + ip_type]
            keyc[(k, t)] += 1
            if (k, t) not in examples:
                v = None
                if t == 0:
                    pp = rp(child + ip_ptr)
                    v = cstr(addr[pp][5], 200) if pp in addr else None
                elif t == 1:
                    v = struct.unpack_from(en + 'i', d, child + ip_val)[0]
                examples[(k, t)] = (o['name'], v)
print('CUSTOM PROP KEYS (key, idprop type): count / example')
for k, v in keyc.most_common(30):
    print('  ', k, v, examples[k])

# text datablocks
t_name = off('Text', 'id.name')
tn = [cstr(b[5] + t_name, 66)[2:] for b in blocks if b[0] == b'TX']
random.seed(2)
print('TX samples', random.sample(tn, 40))
print('TX suffix counter', collections.Counter(x.rsplit('.', 1)[1] if '.' in x else '(none)' for x in tn).most_common(20))
# first text content
t_lines = off('Text', 'lines')
tl_line = off('TextLine', 'line')
shown = 0
for b in blocks:
    if b[0] == b'TX' and shown < 3:
        nm_ = cstr(b[5] + t_name, 66)[2:]
        if nm_.startswith('Humerus') or nm_.startswith('Femur') or nm_.startswith('Greater tubercle'):
            ls = lb(rp(b[5] + t_lines))
            txt = ' / '.join(cstr(addr[rp(x + tl_line)][5], 400) for x in ls[:6] if rp(x + tl_line) in addr)
            print('TX', nm_, '=>', txt[:900])
            shown += 1

# scale / mirror, shared mesh data
o_scale = off('Object', 'scale') if has('Object', 'scale') else off('Object', 'size')
o_mod = off('Object', 'modifiers')
md_type = off('ModifierData', 'type')
neg = collections.Counter()
modc = collections.Counter()
datause = collections.defaultdict(list)
for a, b in ((b[2], b) for b in blocks if b[0] == b'OB'):
    p = b[5]
    o = obs[a]
    sc = struct.unpack_from(en + '3f', d, p + o_scale)
    m = struct.unpack_from(en + '16f', d, p + o_mat)
    det = (m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]))
    if o['type'] == 1:
        neg[('negdet' if det < 0 else 'posdet', suf(o['name']) if suf(o['name']) in ('.l', '.r') else 'other')] += 1
        datause[o['data']].append(o['name'])
    for mdp in lb(rp(p + o_mod)):
        modc[(TN.get(o['type']), struct.unpack_from(en + 'i', d, mdp + md_type)[0])] += 1
print('mesh world-matrix determinant sign by side', dict(neg))
shared = [v for v in datause.values() if len(v) > 1]
print('mesh datablocks shared by >1 object:', len(shared), 'examples', shared[:6])
print('modifiers (objtype, modifier type id): count', dict(modc))

# bone labels in Skeletal system collection
J = json.load(open(sys.argv[2], encoding='utf8'))
ob_by = {o['name']: o for o in J['obs']}
for c_ in J['cols']:
    if c_['name'] in ('1: Skeletal system', '3: Joints', '4: Muscular system'):
        f = [ob_by[n] for n in c_['obs'] if ob_by[n]['type'] == 'FONT']
        print(c_['name'], 'FONT by suffix', collections.Counter(suf(o['name']) for o in f))
        uniq = set(o['name'].rsplit('.', 1)[0] for o in f)
        print('   unique label names ignoring suffix', len(uniq))
        par = collections.Counter(o['parent'] for o in f)
        print('   top parents', par.most_common(12))
        kw = collections.Counter()
        for u in uniq:
            for w in ('process', 'foramen', 'fossa', 'tubercle', 'tuberosity', 'condyle', 'crest', 'spine', 'groove', 'notch', 'line', 'surface', 'border', 'head', 'neck', 'canal', 'facet', 'angle', 'margin'):
                if w in u.lower():
                    kw[w] += 1
        print('   keyword counts', dict(kw))
hum = [(o['name'], [round(x, 4) for x in o['world']]) for o in J['obs'] if o['type'] == 'FONT' and o['parent'] == 'Humerus.l']
print('Humerus.l labels', len(hum), hum)
print('Humerus.l origin', [o['world'] for o in J['obs'] if o['name'] == 'Humerus.l'])
ms = [o['name'] for o in J['obs'] if o['type'] == 'MESH']
random.seed(3)
print('mesh name samples', random.sample(ms, 60))
print('curve name samples', random.sample([o['name'] for o in J['obs'] if o['type'] == 'CURVE'], 20))
print('.j samples', random.sample([n for n in ms if n.endswith('.j')], 15))
print('.i samples', random.sample([n for n in ms if n.endswith('.i')], 15))
print('.g mesh', [n for n in ms if n.endswith('.g')])
print('materials', len([b for b in blocks if b[0] == b'MA']), 'images', len([b for b in blocks if b[0] == b'IM']))
big = sorted(((meshstats[o['data']][2] - 2 * meshstats[o['data']][1], o['name']) for o in obs.values() if o['type'] == 1 and o['data'] in meshstats), reverse=True)[:12]
print('largest meshes by tris', big)
