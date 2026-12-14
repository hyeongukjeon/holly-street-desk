# Holly city scene for Blender 5.1 (run headless):
#   blender -b --factory-startup -P build_scene.py -- <data_dir> <out_blend> [preview_dir]
# Builds Seongsu-dong from OSM-derived JSON: extruded buildings with lit windows, glowing streets with
# moving light, data-coloured block plates, street assets, and light beams on this week's fix-first blocks.
import bpy, json, math, os, random, sys

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DATA = argv[0] if argv else os.path.join(os.path.dirname(__file__), '..', 'blender-data')
OUT = argv[1] if len(argv) > 1 else os.path.join(DATA, 'city.blend')
PREVIEW = argv[2] if len(argv) > 2 else None

geo = json.load(open(os.path.join(DATA, 'geo.json'), encoding='utf8'))
view = json.load(open(os.path.join(DATA, 'view.json'), encoding='utf8'))
random.seed(7)

FPS = 30
FRAMES = 600  # 20 s

# ---------- projection: lon/lat -> local metres ----------
pts = [p for b in view['blocks'] for p in b['polygon']]
LON0 = sum(p[0] for p in pts) / len(pts)
LAT0 = sum(p[1] for p in pts) / len(pts)
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110540
def P(c):
    return ((c[0] - LON0) * KX, (c[1] - LAT0) * KY)

# ---------- reset ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 1, FRAMES

def hexrgb(h, a=1.0):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)

CYAN, ROSE, MINT, AMBER, VIOLET = hexrgb('#3fe3ff'), hexrgb('#ff4d8d'), hexrgb('#46f5b4'), hexrgb('#ffc24b'), hexrgb('#9b8cff')

def mat(name):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    return m, nt, out

def emission_mat(name, color, strength):
    m, nt, out = mat(name)
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = color
    e.inputs['Strength'].default_value = strength
    nt.links.new(e.outputs[0], out.inputs['Surface'])
    return m, e

def link_obj(obj, coll=None):
    (coll or scene.collection).objects.link(obj)
    return obj

def mesh_obj(name, verts, faces, coll=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    return link_obj(bpy.data.objects.new(name, me), coll)

def coll(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

# ---------- materials ----------
# ground: dark, slightly wet
m_ground, nt, out = mat('Ground')
b = nt.nodes.new('ShaderNodeBsdfPrincipled')
b.inputs['Base Color'].default_value = hexrgb('#05070f')
b.inputs['Roughness'].default_value = 0.32
b.inputs['Metallic'].default_value = 0.2
nt.links.new(b.outputs[0], out.inputs['Surface'])

# buildings: dark glass body + lit windows from a brick pattern in object space
m_bld, nt, out = mat('Building')
bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
bsdf.inputs['Base Color'].default_value = hexrgb('#18224d')
bsdf.inputs['Roughness'].default_value = 0.18
bsdf.inputs['Metallic'].default_value = 0.45
tc = nt.nodes.new('ShaderNodeTexCoord')
brick = nt.nodes.new('ShaderNodeTexBrick')  # one "brick" = one window bay, one row = one floor
brick.inputs['Scale'].default_value = 0.3
brick.inputs['Mortar Size'].default_value = 0.32
brick.inputs['Brick Width'].default_value = 0.6
brick.inputs['Row Height'].default_value = 0.96
brick.offset = 0.0
brick.inputs['Color1'].default_value = (0, 0, 0, 1)
brick.inputs['Color2'].default_value = (1, 1, 1, 1)
brick.inputs['Mortar'].default_value = (0, 0, 0, 1)
# brick textures are 2D: feed (x + y, z) so facades in any direction get window bays and floors
sxyz = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(tc.outputs['Object'], sxyz.inputs[0])
hsum = nt.nodes.new('ShaderNodeMath'); hsum.operation = 'ADD'
nt.links.new(sxyz.outputs['X'], hsum.inputs[0]); nt.links.new(sxyz.outputs['Y'], hsum.inputs[1])
cxyz = nt.nodes.new('ShaderNodeCombineXYZ')
nt.links.new(hsum.outputs[0], cxyz.inputs['X']); nt.links.new(sxyz.outputs['Z'], cxyz.inputs['Y'])
nt.links.new(cxyz.outputs[0], brick.inputs['Vector'])
# brick Color varies per brick between Color1/Color2 -> pick ~30% of bays as lit
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position = 0.62
ramp.color_ramp.elements[1].position = 0.64
nt.links.new(brick.outputs['Color'], ramp.inputs['Fac'])
# mortar takes the (black) Mortar colour, so the ramp output is already 0 between window bays
mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
mul.inputs[0].default_value = 1.0; nt.links.new(ramp.outputs['Color'], mul.inputs[1])
geom = nt.nodes.new('ShaderNodeNewGeometry')  # no windows on roofs
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(geom.outputs['Normal'], sep.inputs[0])
absz = nt.nodes.new('ShaderNodeMath'); absz.operation = 'ABSOLUTE'
nt.links.new(sep.outputs['Z'], absz.inputs[0])
wall = nt.nodes.new('ShaderNodeMath'); wall.operation = 'LESS_THAN'; wall.inputs[1].default_value = 0.5
nt.links.new(absz.outputs[0], wall.inputs[0])
mul2 = nt.nodes.new('ShaderNodeMath'); mul2.operation = 'MULTIPLY'
nt.links.new(mul.outputs[0], mul2.inputs[0]); nt.links.new(wall.outputs[0], mul2.inputs[1])
win_strength = nt.nodes.new('ShaderNodeMath'); win_strength.operation = 'MULTIPLY'; win_strength.inputs[1].default_value = 3.5
nt.links.new(mul2.outputs[0], win_strength.inputs[0])
nt.links.new(win_strength.outputs[0], bsdf.inputs['Emission Strength'])
bsdf.inputs['Emission Color'].default_value = hexrgb('#ffd9a0')
nt.links.new(bsdf.outputs[0], out.inputs['Surface'])

m_edge, _ = emission_mat('BuildingEdge', hexrgb('#5a7dff'), 1.6)

# streets: base glow + moving light bands (wave texture phase driven by frame)
m_st, nt, out = mat('Street')
tc = nt.nodes.new('ShaderNodeTexCoord')
wave = nt.nodes.new('ShaderNodeTexWave')
wave.wave_type = 'BANDS'; wave.bands_direction = 'DIAGONAL'
wave.inputs['Scale'].default_value = 0.035
wave.inputs['Distortion'].default_value = 0.0
nt.links.new(tc.outputs['Object'], wave.inputs['Vector'])
phase = wave.inputs['Phase Offset']
fc = phase.driver_add('default_value')
fc.driver.expression = 'frame * 0.08'
r2 = nt.nodes.new('ShaderNodeValToRGB')
r2.color_ramp.elements[0].position = 0.88
r2.color_ramp.elements[0].color = (0, 0, 0, 1)
r2.color_ramp.elements[1].position = 1.0
r2.color_ramp.elements[1].color = (1, 1, 1, 1)
nt.links.new(wave.outputs['Fac'], r2.inputs['Fac'])
add = nt.nodes.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'
add.inputs[1].default_value = 16.0; add.inputs[2].default_value = 2.2
nt.links.new(r2.outputs['Color'], add.inputs[0])
em = nt.nodes.new('ShaderNodeEmission')
em.inputs['Color'].default_value = CYAN
nt.links.new(add.outputs[0], em.inputs['Strength'])
nt.links.new(em.outputs[0], out.inputs['Surface'])

# ---------- ground ----------
cg = coll('Ground')
S = 2600
g = mesh_obj('Ground', [(-S, -S, 0), (S, -S, 0), (S, S, 0), (-S, S, 0)], [(0, 1, 2, 3)], cg)
g.data.materials.append(m_ground)

# ---------- streets as flat ribbons ----------
cs = coll('Streets')
def ribbon(coords, width, z):
    verts, faces = [], []
    pts2 = [P(c) for c in coords]
    for i, (x, y) in enumerate(pts2):
        a = pts2[max(i - 1, 0)]; b2 = pts2[min(i + 1, len(pts2) - 1)]
        dx, dy = b2[0] - a[0], b2[1] - a[1]
        l = math.hypot(dx, dy) or 1
        nx, ny = -dy / l * width / 2, dx / l * width / 2
        verts += [(x + nx, y + ny, z), (x - nx, y - ny, z)]
        if i:
            k = 2 * i
            faces.append((k - 2, k - 1, k + 1, k))
    return verts, faces
allv, allf = [], []
for s_ in geo['streets']:
    w = [0.9, 1.6, 2.4, 3.4][s_['r']]
    v, f = ribbon(s_['c'], w, 0.06)
    off = len(allv)
    allv += v
    allf += [tuple(i + off for i in face) for face in f]
st = mesh_obj('StreetLights', allv, allf, cs)
st.data.materials.append(m_st)

# ---------- buildings ----------
cb = coll('Buildings')
centre = (0.0, 0.0)
bverts, bfaces, heights = [], [], []
blds = []
for bd in geo['buildings']:
    ring = [P(c) for c in bd['c']]
    if ring[0] == ring[-1]:
        ring = ring[:-1]
    if len(ring) < 3:
        continue
    area = 0.5 * sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring)))
    if abs(area) < 12:
        continue
    if area < 0:
        ring = ring[::-1]
    lv = bd['l'] or random.choice([2, 3, 3, 4, 4, 5, 6, 8])
    h = lv * 3.2
    blds.append((ring, h))

for i, (ring, h) in enumerate(blds):
    n = len(ring)
    verts = [(x, y, 0) for x, y in ring] + [(x, y, h) for x, y in ring]
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    faces += [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    cx = sum(x for x, _ in ring) / n; cy = sum(y for _, y in ring) / n
    ob = mesh_obj(f'B{i:03d}', [(x - cx, y - cy, z) for x, y, z in verts], faces, cb)
    ob.location = (cx, cy, 0)
    ob.data.materials.append(m_bld)
    # rise: staggered by distance from centre, frames 20..170
    dist = math.hypot(cx, cy)
    start = 20 + min(dist / 6.0, 130) + random.uniform(0, 10)
    ob.scale = (1, 1, 0.001)
    ob.keyframe_insert('scale', index=2, frame=int(start))
    ob.scale = (1, 1, 1)
    ob.keyframe_insert('scale', index=2, frame=int(start + 28))
    # glowing roof outline
    edge_v = [(x - cx, y - cy, h + 0.05) for x, y in ring]
    e_faces = []
    eo = mesh_obj(f'E{i:03d}', edge_v, [tuple(range(n))], cb)
    eo.parent = ob
    eo.location = (0, 0, 0)
    wf = eo.modifiers.new('wire', 'WIREFRAME'); wf.thickness = 0.35; wf.use_replace = True
    eo.data.materials.append(m_edge)
    eo.scale = (1, 1, 1)

# ---------- block plates (data) ----------
cp = coll('Blocks')
def block_mat(name, color, peak):
    m, e = emission_mat(name, color, 0.0)
    m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    s_ = e.inputs['Strength']
    s_.default_value = 0.0; s_.keyframe_insert('default_value', frame=150)
    s_.default_value = peak; s_.keyframe_insert('default_value', frame=210)
    return m

risk_m = block_mat('BlockRisk', ROSE, 1.4)
care_m = block_mat('BlockCare', MINT, 0.9)
open_ms = [block_mat(f'BlockOpen{k}', CYAN, 0.06 + k * 0.16) for k in range(6)]
edge_risk = emission_mat('EdgeRisk', ROSE, 9)[0]
edge_care = emission_mat('EdgeCare', MINT, 6)[0]
edge_open = emission_mat('EdgeOpen', CYAN, 4)[0]
for blk in view['blocks']:
    ring = [P(c) for c in blk['polygon']]
    if ring[0] == ring[-1]:
        ring = ring[:-1]
    n = len(ring)
    ob = mesh_obj(f'Block_{blk["code"]}', [(x, y, 0.12) for x, y in ring], [tuple(range(n))], cp)
    m_ = risk_m if blk['risk'] else care_m if blk['cared'] else open_ms[min(blk['open'], 5)]
    ob.data.materials.append(m_)
    # outline
    oo = mesh_obj(f'BlockEdge_{blk["code"]}', [(x, y, 0.2) for x, y in ring], [tuple(range(n))], cp)
    wf = oo.modifiers.new('wire', 'WIREFRAME'); wf.thickness = 0.6; wf.use_replace = True
    oo.data.materials.append(edge_risk if blk['risk'] else edge_care if blk['cared'] else edge_open)

# ---------- street assets ----------
ca = coll('Assets')
amats = {
    'Bench': emission_mat('Bench', AMBER, 6)[0],
    'Streetlight': emission_mat('Lamp', hexrgb('#fff1c2'), 22)[0],
    'Trash Bin': emission_mat('Bin', MINT, 6)[0],
    'Tree': emission_mat('Tree', hexrgb('#2fd08a'), 2.5)[0],
    'Plaza Zone': emission_mat('Plaza', VIOLET, 5)[0],
}
m_repeat, e_repeat = emission_mat('Repeat', ROSE, 10)
s_ = e_repeat.inputs['Strength']
for f in range(1, FRAMES + 1, 15):  # pulse
    s_.default_value = 14 if (f // 15) % 2 else 3
    s_.keyframe_insert('default_value', frame=f)
for a in view['assets']:
    x, y = P(a['lonlat'])
    t = a['type']
    if t == 'Streetlight':
        bpy.ops.mesh.primitive_cylinder_add(radius=0.12, depth=6, location=(x, y, 3))
        pole = bpy.context.active_object
        pole.data.materials.append(m_edge)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.45, location=(x, y, 6.1), segments=12, ring_count=8)
    elif t == 'Tree':
        bpy.ops.mesh.primitive_ico_sphere_add(radius=2.2, location=(x, y, 3.6), subdivisions=2)
    elif t == 'Plaza Zone':
        bpy.ops.mesh.primitive_cylinder_add(radius=9, depth=0.1, location=(x, y, 0.25), vertices=48)
    elif t == 'Trash Bin':
        bpy.ops.mesh.primitive_cylinder_add(radius=0.4, depth=1.1, location=(x, y, 0.6), vertices=16)
    else:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 0.5), scale=(1.8, 0.5, 0.5))
    o = bpy.context.active_object
    for c in o.users_collection:
        c.objects.unlink(o)
    ca.objects.link(o)
    o.data.materials.append(m_repeat if a['repeat'] else amats[t])

# ---------- fix-first beams ----------
cbm = coll('Beams')
m_beam, nt, out = mat('Beam')
e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = ROSE
tr = nt.nodes.new('ShaderNodeBsdfTransparent')
mix = nt.nodes.new('ShaderNodeMixShader')
lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.35
nt.links.new(lw.outputs['Facing'], mix.inputs['Fac'])
nt.links.new(e.outputs[0], mix.inputs[1]); nt.links.new(tr.outputs[0], mix.inputs[2])
nt.links.new(mix.outputs[0], out.inputs['Surface'])
es = e.inputs['Strength']
es.default_value = 0; es.keyframe_insert('default_value', frame=300)
es.default_value = 9; es.keyframe_insert('default_value', frame=360)
if hasattr(m_beam, 'surface_render_method'):
    m_beam.surface_render_method = 'BLENDED'
top_blocks = []
for it in view['order']['items']:
    if it['block'] not in top_blocks:
        top_blocks.append(it['block'])
    if len(top_blocks) == 4:
        break
beam_objs = []
for rank, code in enumerate(top_blocks):
    blk = next(b for b in view['blocks'] if b['code'] == code)
    x, y = P(blk['centroid'])
    bpy.ops.mesh.primitive_cylinder_add(radius=3.2 - rank * 0.4, depth=1, location=(x, y, 0), vertices=48)
    o = bpy.context.active_object
    for c in o.users_collection:
        c.objects.unlink(o)
    cbm.objects.link(o)
    o.data.materials.append(m_beam)
    o.scale = (1, 1, 0.01); o.keyframe_insert('scale', frame=300 + rank * 12)
    o.scale = (1, 1, 260 - rank * 40); o.keyframe_insert('scale', frame=360 + rank * 12)
    o.location.z = 0; o.keyframe_insert('location', index=2, frame=300)
    beam_objs.append((code, x, y))

# ---------- world ----------
world = bpy.data.worlds.new('Night')
scene.world = world
nt = world.node_tree
for n in list(nt.nodes):
    nt.nodes.remove(n)
wo = nt.nodes.new('ShaderNodeOutputWorld')
bg = nt.nodes.new('ShaderNodeBackground')
bg.inputs['Color'].default_value = hexrgb('#060a1c')
bg.inputs['Strength'].default_value = 1.0
nt.links.new(bg.outputs[0], wo.inputs['Surface'])
vol = nt.nodes.new('ShaderNodeVolumePrincipled')
vol.inputs['Density'].default_value = 0.0016
vol.inputs['Color'].default_value = hexrgb('#9fb6ff')
nt.links.new(vol.outputs[0], wo.inputs['Volume'])

# moonlight for building shapes
sun_d = bpy.data.lights.new('Moon', 'SUN'); sun_d.energy = 0.9; sun_d.color = hexrgb('#8fa8ff')[:3]
sun = link_obj(bpy.data.objects.new('Moon', sun_d))
sun.rotation_euler = (math.radians(55), 0, math.radians(35))

# ---------- camera ----------
cam_d = bpy.data.cameras.new('Cam'); cam_d.lens = 32; cam_d.clip_end = 8000
cam = link_obj(bpy.data.objects.new('Cam', cam_d))
scene.camera = cam
target = link_obj(bpy.data.objects.new('Target', None))
c3 = next(b for b in view['blocks'] if b['code'] == top_blocks[1 if len(top_blocks) > 1 else 0])
fx, fy = P(c3['centroid'])
tc_ = cam.constraints.new('TRACK_TO'); tc_.target = target; tc_.track_axis = 'TRACK_NEGATIVE_Z'; tc_.up_axis = 'UP_Y'

def key_cam(frame, angle_deg, radius, height, tx, ty, tz=0):
    a = math.radians(angle_deg)
    cam.location = (tx + radius * math.cos(a), ty + radius * math.sin(a), height)
    cam.keyframe_insert('location', frame=frame)
    target.location = (tx, ty, tz)
    target.keyframe_insert('location', frame=frame)

key_cam(1, -120, 1150, 900, 0, 0)       # high wide establishing
key_cam(180, -95, 820, 560, 0, 0)        # orbiting as the city rises
key_cam(330, -65, 560, 330, fx * 0.5, fy * 0.5)   # beams appear
key_cam(470, -40, 380, 230, fx, fy, 10)   # push toward the fix-first block
key_cam(600, -28, 260, 150, fx, fy, 12)    # close, above the roofs
for fc_ in (cam.animation_data.action.fcurves if cam.animation_data and hasattr(cam.animation_data.action, 'fcurves') else []):
    for kp in fc_.keyframe_points:
        kp.interpolation = 'BEZIER'; kp.easing = 'EASE_IN_OUT'
cam_d.dof.use_dof = True
cam_d.dof.focus_object = target
cam_d.dof.aperture_fstop = 2.8

# ---------- render settings ----------
scene.render.engine = 'BLENDER_EEVEE'
ee = scene.eevee
for k, v in dict(taa_render_samples=48, use_raytracing=True, volumetric_tile_size='8', volumetric_samples=48, use_shadows=True).items():
    if hasattr(ee, k):
        try:
            setattr(ee, k, v)
        except Exception as ex:
            print('skip eevee', k, ex)
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Punchy'
except Exception:
    pass
scene.render.film_transparent = False

# ---------- compositor bloom (Blender 5.x API, best effort) ----------
try:
    tree = bpy.data.node_groups.new('Comp', 'CompositorNodeTree')
    scene.compositing_node_group = tree
    rl = tree.nodes.new('CompositorNodeRLayers')
    gl = tree.nodes.new('CompositorNodeGlare')
    ins = {s.name: s for s in gl.inputs}
    if 'Type' in ins:
        ins['Type'].default_value = 'Bloom'
    for k, v in (('Threshold', 0.8), ('Strength', 0.9), ('Size', 0.6)):
        if k in ins:
            try:
                ins[k].default_value = v
            except Exception:
                pass
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    go = tree.nodes.new('NodeGroupOutput')
    tree.links.new(rl.outputs['Image'], gl.inputs['Image'])
    tree.links.new(gl.outputs['Image'], go.inputs[0])
    print('compositor: bloom ok', [s.name for s in gl.inputs])
except Exception as ex:
    print('compositor skipped:', ex)

bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT))
print('saved', OUT, 'buildings', len(blds))

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    scene.render.resolution_percentage = 50
    ee.taa_render_samples = 16
    for f in (90, 200, 330, 460, 600):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(os.path.abspath(PREVIEW), f'f{f:04d}.png')
        bpy.ops.render.render(write_still=True)
        print('preview', f)
