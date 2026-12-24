"""Build lightweight railway assets in the connected Blender and export GLBs.

Run from Blender with: exec(compile(open(path, encoding='utf-8').read(), path, 'exec'))
The script only replaces its own TLL_AssetBuild collection.
"""
import bpy
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "models")
os.makedirs(OUT, exist_ok=True)

old = bpy.data.collections.get("TLL_AssetBuild")
if old:
    for obj in list(old.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(old)
kit = bpy.data.collections.new("TLL_AssetBuild")
bpy.context.scene.collection.children.link(kit)

def mat(name, color, metal=0, rough=0.7, emission=None):
    m = bpy.data.materials.get("TLL_" + name) or bpy.data.materials.new("TLL_" + name)
    m.use_nodes = True
    m.diffuse_color = (*color, 1)
    node = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    node.inputs['Base Color'].default_value = (*color, 1)
    node.inputs['Metallic'].default_value = metal
    node.inputs['Roughness'].default_value = rough
    if emission:
        node.inputs['Emission Color'].default_value = (*emission, 1)
        node.inputs['Emission Strength'].default_value = 0.45
    return m

def noise_bump(material, scale, strength, distance):
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    for node in list(nodes):
        if node.type in {'TEX_NOISE', 'BUMP'}:
            nodes.remove(node)
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 3
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = distance
    links.new(noise.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], shader.inputs['Normal'])

cream = mat('weathered_cream', (0.72, 0.72, 0.68), 0.18, 0.79)
orange = mat('orange_waistline', (0.65, 0.19, 0.045), 0.1, 0.62)
purple = mat('western_line_purple', (0.50, 0.26, 0.56), 0.08, 0.72)
blue = mat('seat_blue', (0.035, 0.13, 0.39), 0.05, 0.66)
floor_rubber = mat('scuffed_rubber_floor', (0.21, 0.23, 0.24), 0.04, 0.88)
wall_upper = mat('interior_wall_upper', (0.67, 0.72, 0.69), 0.04, 0.8)
wall_lower = mat('interior_wall_lower', (0.32, 0.39, 0.43), 0.08, 0.83)
light_strip = mat('ceiling_light_strip', (0.72, 0.89, 0.86), 0, 0.4, (0.7, 0.9, 0.85))
yellow = mat('cab_yellow', (0.83, 0.53, 0.055), 0.12, 0.58)
steel = mat('aged_steel', (0.11, 0.13, 0.14), 0.75, 0.48)
dark = mat('recesses', (0.013, 0.022, 0.028), 0.1, 0.85)
glass = mat('window_glow', (0.20, 0.36, 0.34), 0.08, 0.3, (0.16, 0.37, 0.32))
night_glass = mat('night_window_glass', (0.045, 0.075, 0.095), 0.05, 0.42)
night_glass.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = 0.28
night_glass.surface_render_method = 'BLENDED'
night_glass.blend_method = 'BLEND'
rubber = mat('rubber', (0.025, 0.028, 0.03), 0, 0.93)
wood = mat('sleeper_wood', (0.16, 0.11, 0.085), 0, 0.9)
ballast = mat('ballast', (0.18, 0.19, 0.19), 0, 1)
noise_bump(blue, 180, 0.22, 0.004)
noise_bump(floor_rubber, 75, 0.30, 0.006)
noise_bump(wall_lower, 55, 0.12, 0.004)

def relink(obj):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    kit.objects.link(obj)
    return obj

def box(name, loc, size, material, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = relink(bpy.context.object)
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    if bevel:
        mod = obj.modifiers.new('soft edges', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj

def softened(obj, subdivide=False):
    bevel = obj.modifiers.new('0.02 m soft edges', 'BEVEL')
    bevel.width = 0.02
    bevel.segments = 3
    bevel.limit_method = 'ANGLE'
    bevel.angle_limit = math.radians(30)
    if subdivide:
        # The bevel rings support the subdivision surface around each cushion.
        sub = obj.modifiers.new('cushion subdivision', 'SUBSURF')
        sub.levels = 1
        sub.render_levels = 1
    return obj

def cyl(name, loc, radius, depth, material, rotation=(0, 0, 0), vertices=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rotation)
    obj = relink(bpy.context.object)
    obj.name = name
    obj.data.materials.append(material)
    return obj

def torus(name, loc, major, minor, material):
    bpy.ops.mesh.primitive_torus_add(major_segments=10, minor_segments=4, location=loc, rotation=(math.pi / 2, 0, 0), major_radius=major, minor_radius=minor)
    obj = relink(bpy.context.object)
    obj.name = name
    obj.data.materials.append(material)
    return obj

def export(objects, filename):
    # Export evaluated copies; keep the editable bevel/subdivision modifiers in Blender.
    batches = {}
    for obj in objects:
        copy = obj.copy()
        copy.data = obj.data.copy()
        kit.objects.link(copy)
        bpy.ops.object.select_all(action='DESELECT')
        copy.select_set(True)
        bpy.context.view_layer.objects.active = copy
        for modifier in list(copy.modifiers):
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        batches.setdefault(copy.data.materials[0].name, []).append(copy)
    merged = []
    for material_name, batch in batches.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in batch:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = batch[0]
        bpy.ops.object.join()
        batch[0].name = material_name
        merged.append(batch[0])
    bpy.ops.object.select_all(action='DESELECT')
    for obj in merged:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = merged[0]
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, filename), export_format='GLB', use_selection=True, export_apply=True)
    for obj in merged:
        obj.hide_set(True)
        obj.hide_render = True
    print(filename, os.path.getsize(os.path.join(OUT, filename)), 'bytes', len(merged), 'meshes')

# Exterior train car. Blender Z is up; glTF exporter converts it to Three.js Y up.
train = []
def tbox(*args, **kwargs):
    obj = box(*args, **kwargs)
    train.append(obj)
    return obj
def tcyl(*args, **kwargs):
    obj = cyl(*args, **kwargs)
    train.append(obj)
    return obj

tbox('car floor', (0, 0, 1.0), (22, 3.75, 0.20), steel)
tbox('scuffed rubber aisle', (0, 0, 1.112), (20.6, 3.48, 0.024), floor_rubber)
tbox('roof', (0, 0, 4.23), (22.1, 3.92, 0.36), cream, 0.14)
tbox('underframe', (0, 0, 0.76), (21.5, 2.95, 0.35), dark)
for sign in (-1, 1):
    x = sign * 10.92
    tbox('driving cab front', (x, 0, 2.65), (0.14, 3.75, 3.1), yellow)
    tbox('cab purple band', (sign * 11.01, 0, 1.62), (0.03, 3.75, 0.73), purple)
    for side in (-1, 1):
        tbox('cab windscreen', (sign * 11.02, side * 0.92, 3.28), (0.025, 1.30, 0.93), dark)
        tbox('cab windscreen glass', (sign * 11.04, side * 0.92, 3.28), (0.015, 1.19, 0.82), glass)
        tbox('cab interior window', (sign * 10.78, side * 0.92, 3.28), (0.025, 1.19, 0.82), night_glass)
        for edge_y in (side * 0.92 - 0.62, side * 0.92 + 0.62):
            tbox('cab interior window upright', (sign * 10.75, edge_y, 3.28), (0.035, 0.04, 0.91), steel)
        for edge_z in (2.84, 3.72):
            tbox('cab interior window sill', (sign * 10.75, side * 0.92, edge_z), (0.035, 1.28, 0.04), steel)
        tcyl('cab headlamp', (sign * 11.06, side * 1.18, 2.08), 0.16, 0.08, glass, (0, math.pi / 2, 0), 12)
    tbox('cab destination board', (sign * 11.035, 0, 3.93), (0.025, 1.25, 0.19), dark)
door_centres = (-7.8, -2.6, 2.6, 7.8)
door_width = 1.65
edges = [-11] + [edge for x in door_centres for edge in (x - door_width / 2, x + door_width / 2)] + [11]
window_centres = (-9.55, -6.1, -4.3, -0.85, 0.85, 4.3, 6.1, 9.55)
for side in (-1, 1):
    y = side * 1.96
    tbox('orange upper stripe', (0, y, 3.99), (22, 0.025, 0.09), orange)
    for index in range(0, len(edges) - 1, 2):
        left, right = edges[index], edges[index + 1]
        mid, width = (left + right) / 2, right - left
        # Leave real openings so the player can see the night scenery through the windows.
        tbox('side wall below windows', (mid, side * 1.89, 1.84), (width, 0.10, 1.48), cream)
        tbox('side wall above windows', (mid, side * 1.89, 3.765), (width, 0.10, 0.47), cream)
        tbox('upper interior wall below windows', (mid, side * 1.83, 2.48), (width, 0.018, 0.22), wall_upper)
        tbox('upper interior wall above windows', (mid, side * 1.83, 3.74), (width, 0.018, 0.42), wall_upper)
        clear = left
        for window_x in (x for x in window_centres if left < x < right):
            edge_l, edge_r = window_x - 0.60, window_x + 0.60
            if edge_l > clear:
                tbox('side wall window pier', ((clear + edge_l) / 2, side * 1.89, 3.055), (edge_l - clear, 0.10, 0.95), cream)
                tbox('interior window pier', ((clear + edge_l) / 2, side * 1.83, 3.055), (edge_l - clear, 0.018, 0.95), wall_upper)
            clear = edge_r
        if right > clear:
            tbox('side wall window pier', ((clear + right) / 2, side * 1.89, 3.055), (right - clear, 0.10, 0.95), cream)
            tbox('interior window pier', ((clear + right) / 2, side * 1.83, 3.055), (right - clear, 0.018, 0.95), wall_upper)
        tbox('lower interior wall', (mid, side * 1.83, 1.75), (width, 0.018, 1.25), wall_lower)
        tbox('purple lower panel', (mid, y, 1.64), (width, 0.025, 1.1), purple)
        tbox('orange waistline', (mid, y, 3.86), (width, 0.025, 0.12), orange)
    for x in door_centres:
        tbox('open door lintel', (x, side * 1.89, 3.98), (door_width, 0.10, 0.22), cream)
        for jamb in (x - door_width / 2, x + door_width / 2):
            tbox('open door edge', (jamb, side * 1.95, 2.48), (0.07, 0.07, 2.74), steel)
        tcyl('door centre pole', (x, side * 1.87, 2.42), 0.027, 2.65, steel)
        tbox('open door step', (x, side * 1.98, 1.04), (door_width, 0.23, 0.09), steel)
    for x in window_centres:
        tbox('transparent passenger window', (x, side * 1.89, 3.05), (1.11, 0.018, 0.82), night_glass)
        for edge_x in (x - 0.60, x + 0.60):
            tbox('passenger window side frame', (edge_x, side * 2.02, 3.05), (0.045, 0.035, 0.96), steel)
            tbox('interior window side frame', (edge_x, side * 1.76, 3.05), (0.045, 0.035, 0.96), steel)
        for edge_z in (2.57, 3.53):
            tbox('passenger window top and sill', (x, side * 2.02, edge_z), (1.25, 0.035, 0.045), steel)
            tbox('interior window top and sill', (x, side * 1.76, edge_z), (1.25, 0.035, 0.045), steel)
        for j in (-2, -1, 0, 1, 2):
            tbox('passenger window bars', (x, side * 2.04, 3.05 + j * 0.16), (1.18, 0.02, 0.018), steel)
            tbox('interior window bars', (x, side * 1.74, 3.05 + j * 0.16), (1.18, 0.02, 0.018), steel)
    for x in (-10.1, -5.2, 0, 5.2, 10.1):
        tbox('side vertical rib', (x, side * 2.01, 2.6), (0.055, 0.04, 2.75), steel)

# Two-person transverse benches face each other in bays on both sides of the aisle.
for side in (-1, 1):
    for bay in (-9.65, -5.2, 0, 5.2, 9.65):
        for facing in (-1, 1):
            x = bay + facing * 0.53
            cushion = tbox('blue vinyl seat cushion', (x, side * 1.25, 1.62), (0.54, 1.28, 0.12), blue)
            softened(cushion, subdivide=True)
            backrest = tbox('blue vinyl tilted backrest', (x + facing * 0.30, side * 1.25, 2.05), (0.10, 1.28, 0.86), blue)
            backrest.rotation_euler[1] = facing * math.radians(8)
            softened(backrest)
            for leg_x in (x - 0.22, x + 0.22):
                for depth in (0.68, 1.82):
                    leg = tbox('thin seat frame leg', (leg_x, side * depth, 1.31), (0.035, 0.035, 0.56), steel)
                    softened(leg)
                beam = tbox('seat frame crossbeam', (leg_x, side * 1.25, 1.54), (0.035, 1.14, 0.035), steel)
                softened(beam)
            beam = tbox('seat frame front beam', (x, side * 0.68, 1.54), (0.5, 0.035, 0.035), steel)
            softened(beam)
    tbox('luggage rack beam', (0, side * 1.46, 3.55), (20.5, 0.45, 0.04), steel)
    softened(train[-1])
for x in (-6.5, 0, 6.5):
    tcyl('ceiling fan hub', (x, 0, 4.0), 0.17, 0.10, steel)
    for direction in (-1, 1):
        tbox('ceiling fan blade', (x, direction * 0.36, 3.97), (0.12, 0.55, 0.025), steel)
for x in (-7.0, -2.3, 2.3, 7.0):
    tbox('ceiling light strip', (x, 0, 4.015), (3.1, 0.18, 0.025), light_strip)
    lamp = bpy.data.lights.new('TLL strip area light', 'AREA')
    lamp.shape = 'RECTANGLE'
    lamp.size = 3.1
    lamp.size_y = 0.18
    lamp.energy = 135
    lamp_obj = bpy.data.objects.new('TLL strip area light', lamp)
    kit.objects.link(lamp_obj)
    lamp_obj.location = (x, 0, 3.98)
try:
    bpy.context.scene.render.engine = 'BLENDER_EEVEE'
    bpy.context.scene.eevee.use_raytracing = True
    print('EEVEE raytracing enabled')
except (TypeError, AttributeError) as exc:
    print('EEVEE raytracing unavailable:', exc)

# Two interior overhead bars with hanging grab handles, visible through the open doors.
for y in (-0.68, 0.68):
    tbox('overhead grab bar', (0, y, 3.82), (20.8, 0.045, 0.045), steel)
    softened(train[-1])
    for i in range(22):
        x = -10 + i * 0.95
        tcyl('handle stem', (x, y, 3.63), 0.012, 0.36, steel, vertices=6)
        train.append(torus('hanging handle', (x, y, 3.38), 0.09, 0.015, steel))

for bogie_x in (-7.4, 7.4):
    tbox('bogie chassis', (bogie_x, 0, 0.52), (3.1, 2.6, 0.33), steel)
    for axle_x in (bogie_x - 0.86, bogie_x + 0.86):
        for y in (-1.05, 1.05):
            tcyl('wheel', (axle_x, y, 0.40), 0.39, 0.13, rubber, (math.pi / 2, 0, 0), 14)
            tcyl('wheel hub', (axle_x, y + (0.08 if y > 0 else -0.08), 0.40), 0.18, 0.015, steel, (math.pi / 2, 0, 0), 12)

for x in (-8.7, 0, 8.7):
    tbox('roof vent', (x, 0, 4.5), (1.45, 1.35, 0.24), steel, 0.04)
export(train, 'mumbai_local_exterior.glb')

# A reusable ten metre rail section for future track layout work.
track = []
track.append(box('ballast bed', (0, 0, 0.13), (10, 3.0, 0.26), ballast))
for x in [i * 0.625 - 4.6875 for i in range(16)]:
    track.append(box('timber sleeper', (x, 0, 0.33), (0.27, 2.58, 0.17), wood))
for y in (-0.838, 0.838):
    track.append(box('rail foot', (0, y, 0.44), (10, 0.13, 0.05), steel))
    track.append(box('rail web', (0, y, 0.52), (10, 0.045, 0.12), steel))
    track.append(box('rail head', (0, y, 0.60), (10, 0.075, 0.045), steel))
export(track, 'rail_track_10m.glb')
