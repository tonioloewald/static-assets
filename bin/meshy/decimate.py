# Shrink a textured GLB to about N triangles with Blender's Decimate (collapse), keeping
# its UVs and texture. blender -b --factory-startup --python decimate.py -- in.glb out.glb N
import sys

import bpy

src, out, target = sys.argv[sys.argv.index('--') + 1:][:3]
target = int(target)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']


def tris():
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)


before = tris()
for o in meshes:
    m = o.modifiers.new('decimate', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = min(1.0, target / before)
    m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='decimate')
print(f'decimate: {before} -> {tris()} triangles')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')
