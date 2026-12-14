import bpy, sys, os
scene = bpy.context.scene
scene.frame_set(600)
b = max((o for o in bpy.data.objects if o.name.startswith('B')), key=lambda o: o.dimensions.z)
cam = scene.camera
cam.constraints.clear()
x, y, z = b.location
h = b.dimensions.z
cam.location = (x + 60, y - 60, h * 0.6)
import mathutils
d = mathutils.Vector((x, y, h * 0.5)) - cam.location
cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
scene.render.resolution_percentage = 50
scene.eevee.taa_render_samples = 16
scene.render.filepath = os.path.abspath('blender-data/preview/close.png')
bpy.ops.render.render(write_still=True)
n = bpy.data.materials['Building'].node_tree.nodes
br = [x for x in n if x.type == 'TEX_BRICK'][0]
print('brick inputs', [i.name for i in br.inputs], 'outputs', [o.name for o in br.outputs])
print('bld', b.name, h)
