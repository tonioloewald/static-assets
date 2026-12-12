# Render a GLB two ways: textured (EEVEE) and as a wireframe over grey (Workbench).
# blender -b --factory-startup --python render.py -- in.glb out_prefix "label"
import math
import sys

import bpy
from mathutils import Vector

src, prefix, label = sys.argv[sys.argv.index('--') + 1:][:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == 'MESH']
bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
centre, size = (lo + hi) / 2, (hi - lo).length

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.lens = 60
direction = Vector((-0.75, -1.0, 0.35)).normalized()
cam.location = centre + direction * size * 1.55
cam.rotation_euler = (centre - cam.location).to_track_quat('-Z', 'Y').to_euler()

sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = 3
sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
scene.collection.objects.link(sun)
world = bpy.data.worlds.new('w')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.6, 0.62, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = 0.8
scene.world = world

scene.render.resolution_x, scene.render.resolution_y = 640, 520
scene.render.film_transparent = False
scene.view_settings.view_transform = 'Standard'

# textured
scene.render.engine = 'BLENDER_EEVEE'
scene.render.filepath = f'{prefix}-tex.png'
bpy.ops.render.render(write_still=True)

# wireframe over flat grey
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'SINGLE'
scene.display.shading.single_color = (0.75, 0.75, 0.75)
dark = bpy.data.materials.new('wire')
dark.diffuse_color = (0.05, 0.05, 0.05, 1)
for o in meshes:
    w = o.copy()
    w.data = o.data.copy()
    scene.collection.objects.link(w)
    w.data.materials.clear()
    w.data.materials.append(dark)
    mod = w.modifiers.new('wire', 'WIREFRAME')
    mod.thickness = size * 0.0012
mat_shading = scene.display.shading
mat_shading.color_type = 'MATERIAL'
for o in meshes:
    grey = bpy.data.materials.new('grey')
    grey.diffuse_color = (0.75, 0.75, 0.75, 1)
    o.data.materials.clear()
    o.data.materials.append(grey)
scene.render.filepath = f'{prefix}-wire.png'
bpy.ops.render.render(write_still=True)
print('rendered', label)
