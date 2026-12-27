"""Rigid seated rig review only. Original GLB and game source are read-only inputs."""
import bpy, bmesh, math, os, json
from mathutils import Vector, Matrix, Quaternion

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(os.path.join(ROOT, 'review'), exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='C:/Users/Harsh/Downloads/indian_character_smartphone.glb')
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']

def components(me):
    links = [[] for _ in me.vertices]
    for e in me.edges:
        a,b = e.vertices
        links[a].append(b); links[b].append(a)
    unseen = set(range(len(links))); result=[]
    while unseen:
        stack=[unseen.pop()]; ids=[]
        while stack:
            i=stack.pop(); ids.append(i)
            for j in links[i]:
                if j in unseen: unseen.remove(j); stack.append(j)
        result.append(ids)
    return result

# Joint planes only: bmesh bisect preserves the existing surface and interpolates UVs.
for o in meshes:
    if o.name == 'Dark_Pants':
        bm=bmesh.new(); bm.from_mesh(o.data)
        for z in (0.55, 0.79):
            bmesh.ops.bisect_plane(bm, geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
                plane_co=(0,0,z), plane_no=(0,0,1), dist=0.000001,
                clear_inner=False, clear_outer=False)
        bm.to_mesh(o.data); bm.free(); o.data.update()
    if o.name == 'Skin_Body':
        bm=bmesh.new(); bm.from_mesh(o.data)
        # Only the exposed right forearm is continuous into the hand.
        geom=[v for v in bm.verts if v.co.x > 0.2]
        edges=[e for e in bm.edges if all(v in geom for v in e.verts)]
        faces=[f for f in bm.faces if all(v in geom for v in f.verts)]
        bmesh.ops.bisect_plane(bm,geom=geom+edges+faces,plane_co=(0,0,1.18),plane_no=(0,0,1),dist=0.000001,clear_inner=False,clear_outer=False)
        bm.to_mesh(o.data);bm.free();o.data.update()

armdata=bpy.data.armatures.new('Rohan_Skeleton')
rig=bpy.data.objects.new('Rohan_Rig',armdata); bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
rest={}
def bone(name,head,tail,parent=None):
    b=armdata.edit_bones.new(name);b.head=head;b.tail=tail
    if parent: b.parent=armdata.edit_bones[parent]
    rest[name]=(Vector(head),Vector(tail))
bone('root',(0,0,0),(0,0,0.15))
bone('pelvis',(0,0,0.84),(0,0,1.0),'root')
bone('spine_01',(0,0,1.0),(0,0,1.20),'pelvis')
bone('chest',(0,0,1.20),(0,0,1.44),'spine_01')
bone('neck',(0,0,1.44),(0,0,1.53),'chest')
bone('head',(0,0,1.53),(0,0,1.75),'neck')
for side,s in [('L',1),('R',-1)]:
    bone('clavicle.'+side,(0,0,1.40),(s*0.18,0,1.40),'chest')
    elbow=(0.30,0.005,1.23) if s==1 else (-0.29,-0.005,1.23)
    wrist=(0.391,-0.005,0.93) if s==1 else (-0.215,-0.29,1.16)
    handtip=(0.408,-0.012,0.82) if s==1 else (-0.197,-0.345,1.15)
    bone('upper_arm.'+side,(s*0.18,0,1.40),elbow,'clavicle.'+side)
    bone('forearm.'+side,elbow,wrist,'upper_arm.'+side)
    bone('hand.'+side,wrist,handtip,'forearm.'+side)
    bone('thigh.'+side,(s*0.086,0,0.86),(s*0.086,0,0.55),'pelvis')
    bone('shin.'+side,(s*0.086,0,0.55),(s*0.112,0,0.10),'thigh.'+side)
    bone('foot.'+side,(s*0.112,0,0.10),(s*0.112,-0.12,0.04),'shin.'+side)
bpy.ops.object.mode_set(mode='OBJECT')

assignments={}
for o in meshes:
    groups={}
    for ids in components(o.data):
        points=[o.data.vertices[i].co for i in ids]
        center=sum(points,Vector())/len(points)
        for i in ids:
            p=o.data.vertices[i].co; side='L' if p.x>0 else 'R'
            name=o.name
            if name.startswith('Smartphone'): target='hand.R'
            elif name.startswith('Shoes'): target='foot.'+side
            elif name.startswith('Belt'): target='pelvis'
            elif name=='Dark_Pants':
                target='pelvis' if center.z>0.78 else ('thigh.'+side if p.z>=0.55 else 'shin.'+side)
            elif name=='Red_TShirt':
                target='upper_arm.'+('L' if center.x>0 else 'R') if abs(center.x)>.12 else 'chest'
            elif name=='Skin_Body':
                if center.z>1.40: target='head'
                elif center.x>0:
                    target='upper_arm.L' if p.z>1.23 else ('forearm.L' if p.z>0.93 else 'hand.L')
                else:
                    target='hand.R' if p.y < -0.28 else ('upper_arm.R' if p.z>1.23 else 'forearm.R')
            else: target='head'
            groups.setdefault(target,[]).append(i)
    for name,ids in groups.items():
        vg=o.vertex_groups.new(name=name);vg.add(ids,1.0,'REPLACE')
    mod=o.modifiers.new('Rigid bone weights','ARMATURE');mod.object=rig
    o.parent=rig
    assignments[o.name]={k:len(v) for k,v in groups.items()}

# A real camera-lens attachment; the review pose carries it with the phone hand.
lens=bpy.data.objects['Smartphone_Camera']
lc=sum((lens.matrix_world@Vector(c) for c in lens.bound_box),Vector())/8
socket=bpy.data.objects.new('SOCKET_torch',None);bpy.context.collection.objects.link(socket)
socket.empty_display_type='ARROWS';socket.empty_display_size=0.06
socket.parent=rig;socket.parent_type='BONE';socket.parent_bone='hand.R'
bpy.context.view_layer.update()
socket.matrix_world=Matrix.Translation(lc+Vector((0,0.012,0)))

targets={}
def set_transform(name,q,head):
    h,_=rest[name]
    targets[name]=Matrix.Translation(Vector(head)) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ armdata.bones[name].matrix_local

identity=Quaternion((1,0,0,0))
# Inferred seated pivots, constrained by the 0.56 cushion top and original leg length.
hipz=0.64
hipy=-0.075
bodyshift=Vector((0,hipy,-0.22))
lean=Quaternion(Vector((1,0,0)),math.radians(-8))
bodypivot=Vector((0,0,0.84))
def bodypoint(p): return bodypivot+bodyshift+lean@(Vector(p)-bodypivot)
def pose(frame):
    for pb in rig.pose.bones:pb.matrix_basis=Matrix.Identity(4)
    bpy.context.view_layer.update()
    set_transform('root',identity,(0,0,0))
    set_transform('pelvis',identity,Vector(rest['pelvis'][0])+bodyshift)
    sway=math.sin((frame-1)/120*math.tau)*math.radians(0.5)
    torsoq=Quaternion(Vector((0,1,0)),sway)@lean
    for n in ['spine_01','chest','neck','head','clavicle.L','clavicle.R']:
        set_transform(n,torsoq,bodypoint(rest[n][0]))
    for side,s in [('L',1),('R',-1)]:
        # Feet/shins are fixed in every sample; knee angle follows the existing proportions.
        knee=Vector((s*.086, hipy-math.sqrt(.31**2-(hipz-.55)**2), .55))
        hip=Vector((s*.086,hipy,hipz))
        q=(rest['thigh.'+side][1]-rest['thigh.'+side][0]).rotation_difference(knee-hip)
        set_transform('thigh.'+side,q,hip)
        set_transform('shin.'+side,identity,knee)
        foot=Vector((s*.112,knee.y,.10))
        set_transform('foot.'+side,identity,foot)
        shoulder=bodypoint(rest['upper_arm.'+side][0])
        elbow=Vector((s*.225,hipy-.035,.90))
        # Preserve upper-arm and forearm lengths; aim both hands toward the lap.
        upperlen=(rest['upper_arm.'+side][1]-rest['upper_arm.'+side][0]).length
        elbow=shoulder+(elbow-shoulder).normalized()*upperlen
        wristaim=Vector((s*.14,-.29,.77))
        forelen=(rest['forearm.'+side][1]-rest['forearm.'+side][0]).length
        wrist=elbow+(wristaim-elbow).normalized()*forelen
        aq=(rest['upper_arm.'+side][1]-rest['upper_arm.'+side][0]).rotation_difference(elbow-shoulder)
        fq=(rest['forearm.'+side][1]-rest['forearm.'+side][0]).rotation_difference(wrist-elbow)
        set_transform('upper_arm.'+side,aq,shoulder)
        set_transform('forearm.'+side,fq,elbow)
        set_transform('hand.'+side,fq,wrist)
    for pb in rig.pose.bones:
        pb.rotation_mode='QUATERNION'
        rb=armdata.bones[pb.name]
        if rb.parent:
            localrest=rb.parent.matrix_local.inverted() @ rb.matrix_local
            pb.matrix_basis=localrest.inverted() @ targets[rb.parent.name].inverted() @ targets[pb.name]
        else:
            pb.matrix_basis=rb.matrix_local.inverted() @ targets[pb.name]
        pb.keyframe_insert('location',frame=frame)
        pb.keyframe_insert('rotation_quaternion',frame=frame)
        pb.keyframe_insert('scale',frame=frame)

rig.animation_data_create();action=bpy.data.actions.new('sit_idle');rig.animation_data.action=action
for frame in range(1,122,10):pose(frame)
action['loop']=True
scene=bpy.context.scene;scene.render.fps=30;scene.frame_start=1;scene.frame_end=121;scene.frame_set(1)

# Review-only dimensions from build_rail_assets.py, transformed by train.ts (-1.12 floor offset).
review=bpy.data.collections.new('REVIEW_ONLY');scene.collection.children.link(review)
def review_obj(o):
    for c in list(o.users_collection):c.objects.unlink(o)
    review.objects.link(o)
def material(name,color):
    m=bpy.data.materials.new(name);m.diffuse_color=(*color,1)
    p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Roughness'].default_value=.8
    return m
seatmat=material('Review seat',(.035,.12,.25));floormat=material('Review floor',(.12,.14,.17));proxymat=material('Neighbor clearance',(.18,.24,.22))
def box(name,location,scale,mat):
    bpy.ops.mesh.primitive_cube_add(size=1,location=location);o=bpy.context.object;o.name=name;o.dimensions=scale;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(mat);review_obj(o);return o
box('Seat 1.28 x 0.54; top 0.56',(.28,0,.50),(1.28,.54,.12),seatmat)
back=box('Backrest 1.28 x 0.10 x 0.86',(.28,.30,.93),(1.28,.10,.86),seatmat);back.rotation_euler.x=math.radians(-8)
box('Floor',(0,0,-.025),(3,2.8,.05),floormat)
box('Kabir torso clearance; center +0.56',(.56,.025,1.04),(.40,.24,.76),proxymat)

scene.render.engine='CYCLES';scene.cycles.samples=16;scene.cycles.use_denoising=True
scene.render.resolution_x=720;scene.render.resolution_y=800;scene.render.resolution_percentage=100
scene.world.color=(.18,.18,.18)
scene.view_settings.view_transform='Standard'
for loc,power,size in [((1,-3,4),450,4),((-3,-1,2),220,3),((0,3,3),300,3)]:
    bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(Vector((0,0,.9))-o.location).to_track_quat('-Z','Y').to_euler();review_obj(o)
bpy.ops.object.camera_add();cam=bpy.context.object;review_obj(cam);scene.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=1.95
for name,loc,target in [('front',(0,-4,1.05),(0,0,.84)),('side',(-4,0,1.05),(0,-.10,.84))]:
    cam.location=loc;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=os.path.join(ROOT,'review','sit_idle_'+name+'.png');bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT,'rohan_seated_review.blend'))
print('RIG_REVIEW',json.dumps({'assignments':assignments,'seat_top':.56,'root_game':[-1.53,0,-.53],'seat_facing':'+Z','bone_count':len(armdata.bones)}))
