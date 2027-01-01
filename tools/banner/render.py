import bpy, numpy as np, sys, math, time
from mathutils import Vector
out,wpx,samples=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); ASP=3
D=np.load('mesh.npz'); W=float(D['W']); K=.1
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
def obj(name,v,f,mat):
    me=bpy.data.meshes.new(name); p=np.c_[(v[:,0]-W/2)*K,-v[:,2]*K,v[:,1]*K].astype(np.float32)
    me.vertices.add(len(p)); me.vertices.foreach_set('co',p.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index',f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start',np.arange(0,f.size,3)); me.update(calc_edges=True); me.validate()
    me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool)); me.materials.append(mat)
    o=bpy.data.objects.new(name,me); sc.collection.objects.link(o); return o
def mat(name,vol=None,**kw):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    for k,v in kw.items(): b.inputs[k.replace('_',' ')].default_value=v
    if vol:
        n=m.node_tree.nodes.new('ShaderNodeVolumeAbsorption'); n.inputs['Color'].default_value=vol[0]; n.inputs['Density'].default_value=vol[1]
        o=next(n for n in m.node_tree.nodes if n.type=='OUTPUT_MATERIAL'); m.node_tree.links.new(n.outputs[0],o.inputs['Volume'])
    return m
white=mat('letters',Base_Color=(.86,.85,.83,1),Roughness=.22,Coat_Weight=.5,Coat_Roughness=.06)
blood=mat('blood',Base_Color=(.14,.0006,.0016,1),Roughness=.05,IOR=1.42,Subsurface_Weight=.15,Subsurface_Radius=(.25,.01,.01),Subsurface_Scale=.3,Coat_Weight=1,Coat_Roughness=.02)
ground=mat('floor',Base_Color=(.012,.011,.013,1),Roughness=.17)
obj('letters',D['lv'],D['lf'],white); obj('blood',D['bv'],D['bf'],blood); obj('puddle',D['pv'],D['pf'],blood)
prof=[(-200,0),(8,0)]+[(8+22*math.sin(q),22-22*math.cos(q)) for q in np.linspace(0,math.pi/2,40)]+[(30,150)]
me=bpy.data.meshes.new('floor'); n=len(prof); me.from_pydata([(x,y,z) for x in (-200,200) for y,z in prof],[],[(i,n+i,n+i+1,i+1) for i in range(n-1)])
me.polygons.foreach_set('use_smooth',[True]*(n-1)); me.materials.append(ground); sc.collection.objects.link(bpy.data.objects.new('floor',me))
def area(loc,at,size,sy,power,col):
    l=bpy.data.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size=size; l.size_y=sy; l.energy=power; l.color=col
    o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector(at)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o); return o
area((-9,-14,17),(0,0,3),18,7,4600,(1,.97,.93))      # key, upper left
area((17,-9,9),(3,0,3),4,12,1700,(.80,.88,1))         # cool side
area((0,-30,11),(0,0,3),30,10,3000,(1,.98,.96))      # soft front light
area((0,7,15),(0,0,4),36,3,2200,(1,.9,.88))          # from behind and above, edges
area((0,9,16),(0,24,5),34,4,15000,(1,.03,.03))      # red glow on the back wall
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.02,.02,.024,1)
cam=bpy.data.cameras.new('c'); cam.lens=85; cam.sensor_width=36; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
dist=W*K*1.13*85/36; co.location=(0,-dist*math.cos(.25),2.2+dist*math.sin(.25)); tgt=Vector((0,-.6,2.1)); co.rotation_euler=(tgt-co.location).to_track_quat('-Z','Y').to_euler()
r=sc.render; r.engine='CYCLES'; c=sc.cycles; c.device='CPU'; c.samples=samples; c.use_adaptive_sampling=True; c.adaptive_threshold=.02; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'
c.max_bounces=8; c.sample_clamp_indirect=6; c.caustics_reflective=False
r.resolution_x=wpx; r.resolution_y=round(wpx/ASP/2)*2; r.filepath=out; r.image_settings.file_format='PNG'; r.threads_mode='FIXED'; r.threads=4
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.38
t=time.time(); bpy.ops.render.render(write_still=True); print('render',round(time.time()-t),'s')
