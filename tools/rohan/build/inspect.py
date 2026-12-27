import bpy, json
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='C:/Users/Harsh/Downloads/indian_character_smartphone.glb')
for o in bpy.context.scene.objects:
    if o.type != 'MESH' or o.name not in ['Skin_Body', 'Red_TShirt', 'Dark_Pants', 'Shoes_Upper', 'Shoes_Sole']:
        continue
    adj = [[] for v in o.data.vertices]
    for e in o.data.edges:
        a, b = e.vertices
        adj[a].append(b)
        adj[b].append(a)
    unseen = set(range(len(adj)))
    parts = []
    while unseen:
        stack = [unseen.pop()]
        ids = []
        while stack:
            i = stack.pop()
            ids.append(i)
            for j in adj[i]:
                if j in unseen:
                    unseen.remove(j)
                    stack.append(j)
        pts = [o.matrix_world @ o.data.vertices[i].co for i in ids]
        parts.append({'vertices': len(ids), 'min': [round(min(p[k] for p in pts), 4) for k in range(3)], 'max': [round(max(p[k] for p in pts), 4) for k in range(3)]})
    print(o.name, json.dumps(parts))
