# Writes per-frame screen positions of story anchors (fix-first beams, key blocks, streets) for the HTML overlay.
import bpy, json, sys, os
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
out = argv[0]
s = bpy.context.scene
cam = s.camera
anchors = {}
for o in bpy.data.objects:
    if o.name.startswith('Beam_'):
        code = o.name[5:]
        anchors[f'beam_{code}'] = (o.location.x, o.location.y, 34.0)
        anchors[f'base_{code}'] = (o.location.x, o.location.y, 1.0)
res = {}
for f in range(s.frame_start, s.frame_end + 1):
    s.frame_set(f)
    row = {}
    for k, (x, y, z) in anchors.items():
        v = world_to_camera_view(s, cam, Vector((x, y, z)))
        row[k] = [round(v.x * 1920, 1), round((1 - v.y) * 1080, 1), 1 if (0 < v.x < 1 and 0 < v.y < 1 and v.z > 0) else 0]
    res[f] = row
json.dump({'fps': s.render.fps, 'frames': res}, open(out, 'w'))
print('anchors', len(anchors), 'frames', len(res))
