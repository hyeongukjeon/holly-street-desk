import bpy, os, sys
argv = sys.argv[sys.argv.index('--') + 1:]
out = os.path.abspath(argv[0]); os.makedirs(out, exist_ok=True)
s = bpy.context.scene
s.render.resolution_percentage = 100
s.eevee.taa_render_samples = 32
s.render.filepath = os.path.join(out, 'f')
s.render.image_settings.file_format = 'PNG'
s.render.use_overwrite = False
s.render.use_placeholder = True
bpy.ops.render.render(animation=True)
