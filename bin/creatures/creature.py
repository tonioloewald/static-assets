"""
Creature cages for tosijs-3d's non-biped rigs: a body lofted through cross-section rings,
limbs grown from 2 x 2 holes in it, quad caps, then one level of subdivision.

Run a creature script in a background Blender (from this folder):
  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
    --python-exit-code 1 --python rat.py [-- <out dir>]
It writes <name>.glb to assets/tosijs-3d/creatures/ (or <out dir>) and a contact sheet of
four Workbench views, <name>.png, beside it (not published; it is for looking).

Frame: Blender's, nose toward -Y, up +Z, x = 0 the centre line, standing on z = 0, metres.
The whole mesh is built symmetric by construction (no Mirror modifier), all quads.

Body rings have 12 points, corners on the centre line: point k is at 90 - 30k degrees
round the body (0 top, 3 the right side, 6 the bottom, 9 the left side). Column k is the
face between points k and k + 1. A limb takes a 2 x 2 patch: two segments by two columns,
so its hole has 8 edges and its rings 8 points.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

SIDES = 12
X = Vector((1, 0, 0))


def se(t, a, b, n=2.0):
    """A point on a superellipse at angle t: a across, b up."""
    c, s = math.cos(t), math.sin(t)
    return a * math.copysign(abs(c) ** (2 / n), c), b * math.copysign(abs(s) ** (2 / n), s)


def reset():
    bpy.ops.wm.read_homefile(use_empty=True)


class Body:
    """stations: dicts with y, z (centre), w (half width), up and down (height above and
    below the centre), n (squareness, default 2.2), and optionally x_shift (none: symmetric).
    Listed nose first."""

    def __init__(self, name, stations):
        self.name = name
        self.mesh = bpy.data.meshes.new(name)
        self.obj = bpy.data.objects.new(name, self.mesh)
        bpy.context.collection.objects.link(self.obj)
        self.bm = bmesh.new()
        self.rings = []
        for s in stations:
            ring = []
            for k in range(SIDES):
                t = math.radians(90 - 30 * k)
                h = s['up'] if math.sin(t) >= 0 else s['down']
                x, z = se(t, s['w'], h, s.get('n', 2.2))
                ring.append(self.bm.verts.new((x, s['y'], s['z'] + z)))
            self.rings.append(ring)
        for i in range(len(self.rings) - 1):
            a, b = self.rings[i], self.rings[i + 1]
            for k in range(SIDES):
                k1 = (k + 1) % SIDES
                self.bm.faces.new((a[k], a[k1], b[k1], b[k]))
        cap(self.bm, self.rings[0], Vector((0, -1, 0)), dome=0.3)
        cap(self.bm, self.rings[-1], Vector((0, 1, 0)), dome=0.3)

    def face(self, seg, col):
        a, b = self.rings[seg], self.rings[seg + 1]
        k, k1 = col % SIDES, (col + 1) % SIDES
        want = {a[k], a[k1], b[k1], b[k]}
        for f in a[k].link_faces:
            if set(f.verts) == want:
                return f
        raise ValueError(f'no face at segment {seg}, column {col}')

    def hole(self, seg, col):
        """Delete the 2 x 2 patch at segments seg, seg+1 and columns col, col+1 and return
        its boundary as an ordered loop of 8 points."""
        r0, r1, r2 = self.rings[seg], self.rings[seg + 1], self.rings[seg + 2]
        c = [(col + i) % SIDES for i in range(3)]
        bmesh.ops.delete(self.bm, geom=[r1[c[1]]], context='VERTS')
        return [r0[c[0]], r0[c[1]], r0[c[2]], r1[c[2]], r2[c[2]], r2[c[1]], r2[c[0]], r1[c[0]]]

    def limb(self, seg, col, rings, ref=X, end_dome=0.4):
        """Grow a limb out of the 2 x 2 patch at (seg, col). rings: (centre, axis, r1, r2[, n])
        from the body outward; axis is the way the limb runs there, r1 is the half width
        along ref (carried round the bends), r2 square to it. Ends in a quad cap."""
        loop = self.hole(seg, col)
        grow(self.bm, loop, rings, ref, end_dome)

    def bump(self, seg, col, rings, ref=X, end_dome=0.4):
        """Grow a part (an ear, a fin) out of the single face at (seg, col): 4-point rings."""
        f = self.face(seg, col)
        loop = list(f.verts)
        bmesh.ops.delete(self.bm, geom=[f], context='FACES_ONLY')
        grow(self.bm, loop, rings, ref, end_dome)

    def finish(self, subdivide=1):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(self.mesh)
        self.bm.free()
        for p in self.mesh.polygons:
            p.use_smooth = True
        print(report(self.obj))
        if subdivide:
            m = self.obj.modifiers.new('Subdivision', 'SUBSURF')
            m.levels = m.render_levels = subdivide
        return self.obj


def frames(rings, ref):
    """Carry a reference direction along a limb's axes so its rings don't twist."""
    out = []
    e1 = None
    prev = None
    for r in rings:
        a = Vector(r[1]).normalized()
        if e1 is None:
            e1 = (Vector(ref) - Vector(ref).dot(a) * a).normalized()
        else:
            e1 = prev.rotation_difference(a) @ e1
            e1 = (e1 - e1.dot(a) * a).normalized()
        out.append((a, e1, a.cross(e1)))
        prev = a
    return out


def grow(bm, loop, rings, ref, end_dome):
    fr = frames(rings, ref)
    a0, e1, e2 = fr[0]
    centre = sum((v.co for v in loop), Vector()) / len(loop)
    phi = [math.atan2((v.co - centre).dot(e2), (v.co - centre).dot(e1)) for v in loop]
    turn = sum(((phi[(j + 1) % len(loop)] - phi[j] + math.pi) % (2 * math.pi)) - math.pi for j in range(len(loop)))
    sign = 1 if turn > 0 else -1
    step = 2 * math.pi / len(loop)
    start = math.atan2(sum(math.sin(phi[j] - sign * step * j) for j in range(len(loop))),
                       sum(math.cos(phi[j] - sign * step * j) for j in range(len(loop))))
    prev = loop
    for r, (a, e1, e2) in zip(rings, fr):
        c = Vector(r[0])
        n = r[4] if len(r) > 4 else 2.0
        ring = []
        for j in range(len(loop)):
            t = start + sign * step * j
            x, y = se(t, r[2], r[3], n)
            ring.append(bm.verts.new(c + e1 * x + e2 * y))
        for j in range(len(loop)):
            j1 = (j + 1) % len(loop)
            bm.faces.new((prev[j], prev[j1], ring[j1], ring[j]))
        prev = ring
    cap(bm, prev, fr[-1][0], dome=end_dome)


def cap(bm, ring, normal, dome=0.3):
    """Close a ring of 4m points with an m x m grid of quads (a Coons patch), domed out
    along normal by dome x the ring's mean radius."""
    m = len(ring) // 4
    if m == 1:
        bm.faces.new(ring)
        return
    B = ring + [ring[0]]

    def edge(side, t):  # point t (0..m) along side 0..3 of the square, as a vert
        return B[side * m + t]

    grid = {}
    for i in range(m + 1):
        grid[(i, 0)] = edge(0, i)
        grid[(m, i)] = edge(1, i)
        grid[(m - i, m)] = edge(2, i)
        grid[(0, m - i)] = edge(3, i)
    centre = sum((v.co for v in ring), Vector()) / len(ring)
    radius = sum((v.co - centre).length for v in ring) / len(ring)
    nrm = Vector(normal).normalized()
    for i in range(1, m):
        for j in range(1, m):
            u, v = i / m, j / m
            p = ((1 - v) * grid[(i, 0)].co + v * grid[(i, m)].co
                 + (1 - u) * grid[(0, j)].co + u * grid[(m, j)].co
                 - ((1 - u) * (1 - v) * grid[(0, 0)].co + u * (1 - v) * grid[(m, 0)].co
                    + (1 - u) * v * grid[(0, m)].co + u * v * grid[(m, m)].co))
            bulge = (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2)
            grid[(i, j)] = bm.verts.new(p + nrm * radius * dome * bulge)
    for i in range(m):
        for j in range(m):
            bm.faces.new((grid[(i, j)], grid[(i + 1, j)], grid[(i + 1, j + 1)], grid[(i, j + 1)]))


def report(obj):
    """One line: counts, poles, and whatever is wrong (a cage should be all quads and closed)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    poles = {}
    for v in bm.verts:
        n = len(v.link_edges)
        if n != 4:
            poles[n] = poles.get(n, 0) + 1
    problems = []
    tris = sum(1 for f in bm.faces if len(f.verts) == 3)
    ngons = sum(1 for f in bm.faces if len(f.verts) > 4)
    if tris or ngons:
        problems.append(f'{tris} tris, {ngons} n-gons')
    open_edges = sum(1 for e in bm.edges if e.is_boundary)
    if open_edges:
        problems.append(f'{open_edges} open edges')
    bad = sum(1 for e in bm.edges if not e.is_manifold and not e.is_boundary)
    if bad:
        problems.append(f'{bad} non-manifold edges')
    if any(n >= 6 for n in poles):
        problems.append('poles of 6+ edges')
    if not open_edges and bm.calc_volume(signed=True) < 0:
        problems.append('normals point inward')
    line = f'{obj.name}: {len(bm.verts)} verts, {len(bm.faces)} faces, poles {poles}'
    bm.free()
    return line + (' -- ' + '; '.join(problems) if problems else ' -- clean: all quads, closed')


def cube_sphere(bm, radius, at, cuts=1):
    """A ball of quads with no poles, added to bm: a cube, subdivided, pushed out to a sphere."""
    ball = bmesh.new()
    bmesh.ops.create_cube(ball, size=2)
    bmesh.ops.subdivide_edges(ball, edges=list(ball.edges), cuts=cuts, use_grid_fill=True)
    for v in ball.verts:
        v.co = Vector(at) + v.co.normalized() * radius
    tmp = bpy.data.meshes.new('ball')
    ball.to_mesh(tmp)
    ball.free()
    bm.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)


def eyes(name, at, radius):
    """A pair of eyeballs, at = (x, y, z) of the right eye."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    for side in (1, -1):
        cube_sphere(bm, radius, (at[0] * side, at[1], at[2]))
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    m = obj.modifiers.new('Subdivision', 'SUBSURF')
    m.levels = m.render_levels = 1
    return obj


def material(obj, name, rgb, roughness=0.7):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    mat.diffuse_color = (*rgb, 1)
    obj.data.materials.append(mat)


def export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_apply=True, export_materials='EXPORT')
    print('wrote', path, os.path.getsize(path), 'bytes')


def size(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    for o in objs:
        ev = o.evaluated_get(dg)
        for v in ev.to_mesh().vertices:
            p = o.matrix_world @ v.co
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
        ev.to_mesh_clear()
    return lo, hi


def render(path, objs, wire=None, views=('side', 'front', 'top', 'three'), focus=None):
    """Workbench renders, one per view, tiled into one image with ffmpeg."""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    scene.display.shading.show_cavity = True
    scene.render.resolution_x = scene.render.resolution_y = 700
    scene.render.film_transparent = False
    world = bpy.data.worlds.new('W') if not scene.world else scene.world
    scene.world = world
    lo, hi = size(objs)
    if focus:  # (lo, hi) corners of the part to frame, when a tail or a neck would dwarf it
        lo, hi = Vector(focus[0]), Vector(focus[1])
    centre = (lo + hi) / 2
    ext = hi - lo
    span = max(ext) * 1.15
    fit = {'side': max(ext.y, ext.z), 'front': max(ext.x, ext.z), 'top': max(ext.x, ext.y)}
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    shown = []
    if wire:
        w = wire.copy()
        w.data = wire.data.copy()
        for m in list(w.modifiers):
            w.modifiers.remove(m)
        wm = w.modifiers.new('Wire', 'WIREFRAME')
        wm.thickness = span * 0.002
        wm.use_replace = True
        black = bpy.data.materials.new('Wire')
        black.diffuse_color = (0.05, 0.05, 0.05, 1)
        w.data.materials.clear()
        w.data.materials.append(black)
        scene.collection.objects.link(w)
        shown.append(w)
    files = []
    for view in views:
        d = span * 3
        if view == 'side':
            cam.location = centre + Vector((d, 0, 0)); rot = (90, 0, 90)
        elif view == 'front':
            cam.location = centre + Vector((0, -d, 0)); rot = (90, 0, 0)
        elif view == 'top':
            cam.location = centre + Vector((0, 0, d)); rot = (0, 0, 0)
        else:
            cam.location = centre + Vector((d * 0.6, -d * 0.75, d * 0.45)); rot = None
        if rot:
            cam.rotation_euler = [math.radians(a) for a in rot]
            cam.data.type = 'ORTHO'
            cam.data.ortho_scale = fit[view] * 1.1
        else:
            cam.data.type = 'PERSP'
            cam.data.lens = 50
            direction = centre - cam.location
            cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
            cam.data.lens = 50 * (cam.location - centre).length / (span * 1.6)
        f = f'{path}-{view}.png'
        scene.render.filepath = f
        bpy.ops.render.render(write_still=True)
        files.append(f)
    for o in shown:
        bpy.data.objects.remove(o)
    if len(files) == 4:
        os.system(f'ffmpeg -y -loglevel error -i {files[0]} -i {files[1]} -i {files[2]} -i {files[3]} '
                  f'-filter_complex "[0][1][2][3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0" {path}.png')
        for f in files:
            os.remove(f)
    print('rendered', path + '.png')


def out_dir():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    here = os.path.dirname(os.path.abspath(__file__))
    return argv[0] if argv else os.path.join(here, '..', '..', 'assets', 'tosijs-3d', 'creatures')
