# Holly city as a LiDAR point cloud, Blender 5.1 headless:
#   blender -b --factory-startup -P build_lidar.py -- <data_dir> <out_blend> [preview_dir]
# Points are sampled in Python (numpy) so facades carry readable detail: window bays and floors,
# ground-floor doors and lit shopfronts, tower setbacks, bright corner and roof edges.
# A scan front sweeps out from the centre so the street "appears" as if being scanned.
import bpy, json, math, os, sys
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DATA = argv[0] if argv else 'blender-data'
OUT = argv[1] if len(argv) > 1 else os.path.join(DATA, 'lidar.blend')
PREVIEW = argv[2] if len(argv) > 2 else None
geo = json.load(open(os.path.join(DATA, 'geo.json'), encoding='utf8'))
view = json.load(open(os.path.join(DATA, 'view.json'), encoding='utf8'))
rng = np.random.default_rng(11)
FPS, FRAMES = 30, 600

pts = [p for b in view['blocks'] for p in b['polygon']]
LON0 = sum(p[0] for p in pts) / len(pts)
LAT0 = sum(p[1] for p in pts) / len(pts)
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110540
def P(c):
    return ((c[0] - LON0) * KX, (c[1] - LAT0) * KY)

def srgb(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

C_CYAN, C_ICE, C_DEEP = srgb('#38d6ff'), srgb('#c8f6ff'), srgb('#1a5cff')
C_WARM, C_RED, C_AMBER = srgb('#ff7a3d'), srgb('#ff3b5c'), srgb('#ffc24b')
C_ROSE, C_MINT, C_GREEN = srgb('#ff4d8d'), srgb('#46f5b4'), srgb('#2fd08a')

P_POS, P_COL, P_RAD = [], [], []
def add(xyz, col, rad):
    n = len(xyz)
    if not n:
        return
    P_POS.append(np.asarray(xyz, dtype=np.float32))
    col = np.broadcast_to(np.asarray(col, dtype=np.float32), (n, 3)).copy()
    # sparkle: per-point brightness jitter
    col *= rng.uniform(0.55, 1.25, (n, 1)).astype(np.float32)
    P_COL.append(col)
    P_RAD.append(np.full(n, rad, dtype=np.float32) * rng.uniform(0.7, 1.3, n).astype(np.float32))

def hash01(*a):
    return (math.sin(sum((i + 1) * 12.9898 * v for i, v in enumerate(a))) * 43758.5453) % 1.0

# ---------- buildings ----------
BAY, FLOOR = 2.6, 3.2
def facade(p0, p1, z0, z1, density, ground_floor, seed):
    L = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    if L < 0.5 or z1 <= z0:
        return
    n = int(L * (z1 - z0) * density)
    u = rng.uniform(0, L, n); z = rng.uniform(z0, z1, n)
    du = u % BAY; dz = z % FLOOR
    glass = (du > 0.55) & (du < BAY - 0.55) & (dz > 0.95) & (dz < FLOOR - 0.45)
    bay_id = np.floor(u / BAY); floor_id = np.floor(z / FLOOR)
    lit = np.vectorize(lambda b, f: hash01(seed, b, f) < 0.22)(bay_id, floor_id) & glass
    gf = z < 3.6
    shop = ground_floor and hash01(seed, 99) < 0.65
    door = gf & (np.abs(u - L * (0.3 + 0.4 * hash01(seed, 7))) < 0.9) & (z < 2.4)
    keep = np.ones(n, bool)
    keep &= ~(glass & ~lit & (rng.random(n) > 0.18))   # dark glass: sparse
    keep &= ~(door & (rng.random(n) > 0.05))            # doors: openings
    if shop:
        shopglass = gf & ~door & (z > 0.4) & (z < 3.0)
        keep &= ~(shopglass & (rng.random(n) > 0.55))
    u, z, glass, lit, gf, door = u[keep], z[keep], glass[keep], lit[keep], gf[keep], door[keep]
    t = u / L
    x = p0[0] + (p1[0] - p0[0]) * t; y = p0[1] + (p1[1] - p0[1]) * t
    xyz = np.stack([x, y, z], 1)
    col = np.tile(C_CYAN, (len(z), 1))
    hfac = np.clip(z / 60, 0, 1)[:, None]
    col = col * (1 - hfac) + C_ICE * hfac * 0.9           # brighter toward the top
    col[lit] = C_WARM * 1.6
    if shop:
        col[gf & ~door] = (C_RED if hash01(seed, 3) < 0.4 else C_WARM) * 1.2
    add(xyz, col, 0.075)
    # bright vertical corner at p0
    zc = np.arange(z0, z1, 0.22)
    add(np.stack([np.full_like(zc, p0[0]), np.full_like(zc, p0[1]), zc], 1), C_ICE * 1.1, 0.08)
    # sign band on some shopfronts
    if shop and hash01(seed, 5) < 0.35:
        su = rng.uniform(0.1 * L, 0.9 * L, int(L * 18)); sz = rng.uniform(3.7, 4.6, len(su))
        add(np.stack([p0[0] + (p1[0] - p0[0]) * su / L, p0[1] + (p1[1] - p0[1]) * su / L, sz], 1), C_RED * 2.4 if hash01(seed, 6) < 0.5 else C_AMBER * 2.2, 0.1)

def roof(ring, z, density):
    xs = np.array([p[0] for p in ring]); ys = np.array([p[1] for p in ring])
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    n = int((x1 - x0) * (y1 - y0) * density)
    if n <= 0:
        return
    qx = rng.uniform(x0, x1, n); qy = rng.uniform(y0, y1, n)
    inside = pip(qx, qy, ring)
    add(np.stack([qx[inside], qy[inside], np.full(inside.sum(), z)], 1), C_DEEP * 0.9, 0.1)
    # roof outline
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        L = math.hypot(b[0] - a[0], b[1] - a[1]); k = max(int(L / 0.25), 2)
        t = np.linspace(0, 1, k)
        add(np.stack([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, np.full(k, z + 0.05)], 1), C_ICE * 0.8, 0.08)

def pip(x, y, ring):
    inside = np.zeros(len(x), bool)
    n = len(ring)
    for i in range(n):
        xi, yi = ring[i]; xj, yj = ring[i - 1]
        cond = ((yi > y) != (yj > y)) & (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi)
        inside ^= cond
    return inside

def inset(ring, f):
    cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
    return [(cx + (x - cx) * f, cy + (y - cy) * f) for x, y in ring]

RADIUS = 650
street_pts = [P(c) for s in geo['streets'] for c in s['c']]
blds = []
for bi, bd in enumerate(geo['buildings']):
    ring = [P(c) for c in bd['c']]
    if ring[0] == ring[-1]:
        ring = ring[:-1]
    if len(ring) < 3:
        continue
    cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
    if math.hypot(cx, cy) > RADIUS:
        continue
    lv = bd['l'] or int(2 + hash01(bi, 1) * 5)
    h = lv * FLOOR
    blds.append((ring, h, bi))

for ring, h, bi in blds:
    dens = 6.0 if h < 40 else 4.0
    if h > 22:  # podium + set-back tower + crown
        zp = round(h * 0.35 / FLOOR) * FLOOR
        rt = inset(ring, 0.78)
        for i in range(len(ring)):
            facade(ring[i], ring[(i + 1) % len(ring)], 0, zp, dens, True, bi * 100 + i)
            facade(rt[i], rt[(i + 1) % len(rt)], zp, h, dens, False, bi * 100 + i + 50)
        roof(ring, zp, 0.5); roof(rt, h, 0.6)
    else:
        for i in range(len(ring)):
            facade(ring[i], ring[(i + 1) % len(ring)], 0, h, dens, True, bi * 100 + i)
        roof(ring, h, 0.6)

# ---------- ground, streets, data plates ----------
n = int(math.pi * RADIUS ** 2 * 0.7)
r = RADIUS * np.sqrt(rng.random(n)); a = rng.uniform(0, 2 * math.pi, n)
gx, gy = r * np.cos(a), r * np.sin(a)
gcol = np.tile(C_DEEP * 0.35, (n, 1))
fade = np.clip(1 - (r / RADIUS) ** 4, 0, 1)[:, None]
for blk in view['blocks']:
    ring = [P(c) for c in blk['polygon']]
    m = pip(gx, gy, ring)
    c = C_ROSE if blk['risk'] else C_MINT if blk['cared'] else C_CYAN
    k = 0.35 + 0.5 * min(blk['open'], 5) / 5 if not (blk['risk'] or blk['cared']) else 1.0
    gcol[m] = c * k * 1.3
add(np.stack([gx, gy, np.zeros(n)], 1), gcol * fade, 0.07)

for s in geo['streets']:
    line = [P(c) for c in s['c']]
    w = [3, 5, 8, 12][s['r']]
    for i in range(len(line) - 1):
        (x0, y0), (x1, y1) = line[i], line[i + 1]
        L = math.hypot(x1 - x0, y1 - y0)
        if L < 0.1 or math.hypot(x0, y0) > RADIUS:
            continue
        nx, ny = -(y1 - y0) / L, (x1 - x0) / L
        k = int(L * w * 2.2)
        t = rng.random(k); o = rng.uniform(-w / 2, w / 2, k)
        add(np.stack([x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o, np.full(k, 0.04)], 1), C_CYAN * 0.35, 0.065)
        if s['r'] >= 1:  # dashed centre line
            tt = np.arange(0, L, 0.35) / L
            dash = ((tt * L) % 6) < 3
            tt = tt[dash]
            add(np.stack([x0 + (x1 - x0) * tt, y0 + (y1 - y0) * tt, np.full(len(tt), 0.06)], 1), C_ICE * 1.1, 0.08)

# ---------- assets ----------
for a_ in view['assets']:
    x, y = P(a_['lonlat'])
    t = a_['type']
    rep = a_['repeat']
    if t == 'Streetlight':
        z = np.arange(0, 6, 0.15)
        add(np.stack([np.full_like(z, x), np.full_like(z, y), z], 1), C_ICE, 0.09)
        b = rng.normal(0, 0.35, (60, 3)); b[:, 2] += 6.1; b[:, 0] += x; b[:, 1] += y
        add(b, C_AMBER * 3.5, 0.1)
    elif t == 'Tree':
        b = rng.normal(0, 1.5, (520, 3)); b[:, 2] = np.abs(b[:, 2]) * 1.2 + 2.5; b[:, 0] += x; b[:, 1] += y
        add(b, C_GREEN * 1.2, 0.1)
        z = np.arange(0, 2.6, 0.15)
        add(np.stack([np.full_like(z, x), np.full_like(z, y), z], 1), C_GREEN * 0.8, 0.09)
    elif t == 'Plaza Zone':
        rr = 9 * np.sqrt(rng.random(900)); aa = rng.uniform(0, 2 * math.pi, 900)
        add(np.stack([x + rr * np.cos(aa), y + rr * np.sin(aa), np.full(900, 0.12)], 1), srgb('#9b8cff') * 1.6, 0.11)
    else:
        b = rng.uniform([-0.9, -0.3, 0], [0.9, 0.3, 0.9], (140, 3)) if t == 'Bench' else rng.uniform([-0.35, -0.35, 0], [0.35, 0.35, 1.1], (110, 3))
        b[:, 0] += x; b[:, 1] += y
        add(b, (C_ROSE * 3.2) if rep else (C_AMBER * 2.4 if t == 'Bench' else C_MINT * 2.2), 0.09)

pos = np.concatenate(P_POS); col = np.concatenate(P_COL); rad = np.concatenate(P_RAD)
print('points', len(pos))

# ---------- scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 1, FRAMES

me = bpy.data.meshes.new('cloud')
me.vertices.add(len(pos))
me.vertices.foreach_set('co', pos.ravel())
ca = me.attributes.new('col', 'FLOAT_COLOR', 'POINT')
ca.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1), np.float32)], 1).ravel())
ra = me.attributes.new('prad', 'FLOAT', 'POINT')
ra.data.foreach_set('value', rad)
me.update()
cloud = bpy.data.objects.new('Cloud', me)
scene.collection.objects.link(cloud)

# geometry nodes: mesh vertices -> point cloud with per-point radius
gn = bpy.data.node_groups.new('ToPoints', 'GeometryNodeTree')
gn.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
gn.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
gi = gn.nodes.new('NodeGroupInput'); go = gn.nodes.new('NodeGroupOutput')
m2p = gn.nodes.new('GeometryNodeMeshToPoints')
na = gn.nodes.new('GeometryNodeInputNamedAttribute'); na.data_type = 'FLOAT'; na.inputs['Name'].default_value = 'prad'
sm = gn.nodes.new('GeometryNodeSetMaterial')
gn.links.new(gi.outputs[0], m2p.inputs['Mesh'])
gn.links.new(na.outputs['Attribute'], m2p.inputs['Radius'])
gn.links.new(m2p.outputs['Points'], sm.inputs['Geometry'])
gn.links.new(sm.outputs['Geometry'], go.inputs[0])
mod = cloud.modifiers.new('points', 'NODES'); mod.node_group = gn

# point material: attribute colour, revealed by an expanding scan front
mt = bpy.data.materials.new('Lidar')
nt = mt.node_tree
for n_ in list(nt.nodes):
    nt.nodes.remove(n_)
out = nt.nodes.new('ShaderNodeOutputMaterial')
attr = nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name = 'col'; attr.attribute_type = 'GEOMETRY'
geo_n = nt.nodes.new('ShaderNodeNewGeometry')
sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo_n.outputs['Position'], sep.inputs[0])
comb = nt.nodes.new('ShaderNodeCombineXYZ')
nt.links.new(sep.outputs['X'], comb.inputs['X']); nt.links.new(sep.outputs['Y'], comb.inputs['Y'])
dist = nt.nodes.new('ShaderNodeVectorMath'); dist.operation = 'LENGTH'
nt.links.new(comb.outputs[0], dist.inputs[0])
R = nt.nodes.new('ShaderNodeValue'); R.label = 'scan radius'
fc = R.outputs[0].driver_add('default_value')
fc.driver.expression = 'min(max((frame - 8) * 6.5, 0), 2000)'
diff = nt.nodes.new('ShaderNodeMath'); diff.operation = 'SUBTRACT'
nt.links.new(R.outputs[0], diff.inputs[0]); nt.links.new(dist.outputs['Value'], diff.inputs[1])  # >0 = revealed
vis = nt.nodes.new('ShaderNodeMath'); vis.operation = 'GREATER_THAN'; vis.inputs[1].default_value = 0
nt.links.new(diff.outputs[0], vis.inputs[0])
front = nt.nodes.new('ShaderNodeMapRange')  # bright ring just behind the front
front.inputs['From Min'].default_value = 0; front.inputs['From Max'].default_value = 28
front.inputs['To Min'].default_value = 5.0; front.inputs['To Max'].default_value = 1.0
nt.links.new(diff.outputs[0], front.inputs['Value'])
strength = nt.nodes.new('ShaderNodeMath'); strength.operation = 'MULTIPLY'
nt.links.new(vis.outputs[0], strength.inputs[0]); nt.links.new(front.outputs['Result'], strength.inputs[1])
k = nt.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = 2.2
nt.links.new(strength.outputs[0], k.inputs[0])
em = nt.nodes.new('ShaderNodeEmission')
nt.links.new(attr.outputs['Color'], em.inputs['Color']); nt.links.new(k.outputs[0], em.inputs['Strength'])
tr = nt.nodes.new('ShaderNodeBsdfTransparent')
mix = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(vis.outputs[0], mix.inputs['Fac']); nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
nt.links.new(mix.outputs[0], out.inputs['Surface'])
if hasattr(mt, 'surface_render_method'):
    mt.surface_render_method = 'DITHERED'
sm.inputs['Material'].default_value = mt

# fix-first beams: columns of rose points rising
top = []
for it in view['order']['items']:
    if it['block'] not in top:
        top.append(it['block'])
    if len(top) == 4:
        break
bm = bpy.data.materials.new('Beam')
nt = bm.node_tree
for n_ in list(nt.nodes):
    nt.nodes.remove(n_)
o2 = nt.nodes.new('ShaderNodeOutputMaterial'); e2 = nt.nodes.new('ShaderNodeEmission')
e2.inputs['Color'].default_value = (*srgb('#ff4d8d'), 1)
s2 = e2.inputs['Strength']; s2.default_value = 0; s2.keyframe_insert('default_value', frame=330)
s2.default_value = 5; s2.keyframe_insert('default_value', frame=372)
bgeo = nt.nodes.new('ShaderNodeNewGeometry'); bsep = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(bgeo.outputs['Position'], bsep.inputs[0])
H = nt.nodes.new('ShaderNodeValue'); hfc = H.outputs[0].driver_add('default_value')
hfc.driver.expression = 'min(max((frame - 330) * 4.5, 0), 260)'
lt = nt.nodes.new('ShaderNodeMath'); lt.operation = 'LESS_THAN'
nt.links.new(bsep.outputs['Z'], lt.inputs[0]); nt.links.new(H.outputs[0], lt.inputs[1])
btr = nt.nodes.new('ShaderNodeBsdfTransparent'); bmix = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(lt.outputs[0], bmix.inputs['Fac']); nt.links.new(btr.outputs[0], bmix.inputs[1]); nt.links.new(e2.outputs[0], bmix.inputs[2])
nt.links.new(bmix.outputs[0], o2.inputs['Surface'])
if hasattr(bm, 'surface_render_method'):
    bm.surface_render_method = 'DITHERED'
for i, code in enumerate(top):
    blk = next(b for b in view['blocks'] if b['code'] == code)
    x, y = P(blk['centroid'])
    k_ = 3200
    rr = 1.1 * np.sqrt(rng.random(k_)); aa = rng.uniform(0, 2 * math.pi, k_); zz = (rng.random(k_) ** 1.4) * (240 - i * 40)
    bme = bpy.data.meshes.new(f'beam{i}')
    bme.vertices.add(k_)
    bme.vertices.foreach_set('co', np.stack([rr * np.cos(aa), rr * np.sin(aa), zz], 1).astype(np.float32).ravel())
    ra2 = bme.attributes.new('prad', 'FLOAT', 'POINT'); ra2.data.foreach_set('value', np.full(k_, 0.09, np.float32))
    bo = bpy.data.objects.new(f'Beam_{code}', bme); scene.collection.objects.link(bo)
    bo.location = (x, y, 0)
    md = bo.modifiers.new('points', 'NODES'); md.node_group = gn
    bo.data.materials.append(bm)
    # beams use their own material: override Set Material via a copy of the group
    g2 = gn.copy(); md.node_group = g2
    [n_ for n_ in g2.nodes if n_.bl_idname == 'GeometryNodeSetMaterial'][0].inputs['Material'].default_value = bm
    rk = 900
    ang = rng.uniform(0, 2 * math.pi, rk)
    rad_ = np.repeat([6.0, 11.0, 16.0], rk // 3)
    rme = bpy.data.meshes.new(f'ring{i}')
    rme.vertices.add(len(ang))
    rme.vertices.foreach_set('co', np.stack([rad_ * np.cos(ang), rad_ * np.sin(ang), np.full(len(ang), 0.3)], 1).astype(np.float32).ravel())
    rra = rme.attributes.new('prad', 'FLOAT', 'POINT'); rra.data.foreach_set('value', np.full(len(ang), 0.12, np.float32))
    ro = bpy.data.objects.new(f'Ring_{code}', rme); scene.collection.objects.link(ro); ro.location = (x, y, 0)
    rmd = ro.modifiers.new('points', 'NODES'); rmd.node_group = g2
    ro.scale = (0.01, 0.01, 1); ro.keyframe_insert('scale', frame=330 + i * 10)
    ro.scale = (1, 1, 1); ro.keyframe_insert('scale', frame=360 + i * 10)

# world
world = bpy.data.worlds.new('Night'); scene.world = world
nt = world.node_tree
for n_ in list(nt.nodes):
    nt.nodes.remove(n_)
wo = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground')
bg.inputs['Color'].default_value = (*srgb('#030612'), 1); bg.inputs['Strength'].default_value = 1
nt.links.new(bg.outputs[0], wo.inputs['Surface'])

# camera: aerial scan -> descend -> street-level glide along the main street toward the top fix
cam_d = bpy.data.cameras.new('Cam'); cam_d.lens = 26; cam_d.clip_end = 6000; cam_d.clip_start = 0.3
cam = bpy.data.objects.new('Cam', cam_d); scene.collection.objects.link(cam); scene.camera = cam
tgt = bpy.data.objects.new('Target', None); scene.collection.objects.link(tgt)
tc = cam.constraints.new('TRACK_TO'); tc.target = tgt; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'
goal = next(b for b in view['blocks'] if b['code'] == (top[1] if len(top) > 1 else top[0]))
gx_, gy_ = P(goal['centroid'])
# nearest street segment to the goal block, approach along it
best = None
for s in geo['streets']:
    if s['r'] < 1:
        continue
    line = [P(c) for c in s['c']]
    for i in range(len(line) - 1):
        (x0, y0), (x1, y1) = line[i], line[i + 1]
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        d = math.hypot(mx - gx_, my - gy_)
        if best is None or d < best[0]:
            best = (d, (x0, y0), (x1, y1))
_, A, B = best
dx, dy = B[0] - A[0], B[1] - A[1]; L = math.hypot(dx, dy) or 1; dx, dy = dx / L, dy / L
S0 = (gx_ - dx * 230, gy_ - dy * 230)   # street-level start, 230 m before the goal
S1 = (gx_ - dx * 75, gy_ - dy * 75)
def key(f, loc, look):
    cam.location = loc; cam.keyframe_insert('location', frame=f)
    tgt.location = look; tgt.keyframe_insert('location', frame=f)
key(1, (-520, -760, 620), (0, 0, 0))
key(170, (-260, -620, 420), (0, 0, 0))
key(300, (S0[0] - dx * 140, S0[1] - dy * 140, 120), (gx_, gy_, 10))
key(400, (S0[0], S0[1], 9), (gx_, gy_, 22))
key(600, (S1[0], S1[1], 7), (gx_ + dx * 40, gy_ + dy * 40, 26))
cam_d.dof.use_dof = True; cam_d.dof.focus_object = tgt; cam_d.dof.aperture_fstop = 4.0

scene.render.engine = 'BLENDER_EEVEE'
ee = scene.eevee
for k_, v in dict(taa_render_samples=32, use_raytracing=False, use_shadows=False).items():
    if hasattr(ee, k_):
        try:
            setattr(ee, k_, v)
        except Exception as ex:
            print('skip', k_, ex)
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Punchy'
except Exception:
    pass
try:
    tree = bpy.data.node_groups.new('Comp', 'CompositorNodeTree'); scene.compositing_node_group = tree
    rl = tree.nodes.new('CompositorNodeRLayers'); gl = tree.nodes.new('CompositorNodeGlare')
    ins = {s.name: s for s in gl.inputs}
    ins['Type'].default_value = 'Bloom'
    for k_, v in (('Threshold', 0.9), ('Strength', 0.8), ('Size', 0.6)):
        ins[k_].default_value = v
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    go2 = tree.nodes.new('NodeGroupOutput')
    tree.links.new(rl.outputs['Image'], gl.inputs['Image']); tree.links.new(gl.outputs['Image'], go2.inputs[0])
except Exception as ex:
    print('compositor skipped', ex)

bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT))
print('saved', OUT)
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    scene.render.resolution_percentage = 50
    ee.taa_render_samples = 12
    for f in (80, 170, 300, 420, 520, 600):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(os.path.abspath(PREVIEW), f'l{f:04d}.png')
        bpy.ops.render.render(write_still=True)
        print('preview', f)
