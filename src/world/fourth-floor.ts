import * as THREE from 'three';
import type { Physics } from '../core/physics';
import { G } from '../core/physics';
import type { Materials } from '../core/textures';
import { createWatchman } from './characters';
import { mkBox } from './util';

export const Y4 = 11.8;
/** The roof becomes an open construction slab; all old rooms remain below it. */
export class FourthFloor {
  group = new THREE.Group();
  dressing = new THREE.Group();
  private tube = new THREE.PointLight(0xa6c4df, 26, 12, 2);
  private figure = createWatchman();
  private rim = new THREE.PointLight(0x7e9fc7, 1.2, 2.5, 2);
  private seen = false;
  private vanished = false;
  private direction = new THREE.Vector3();
  private toward = new THREE.Vector3();
  private dollyUsed = false;
  private dollyTime = -1;
  reset(): void { this.seen=false; this.vanished=false; this.dollyUsed=false; this.dollyTime=-1; }
  update(dt:number,t:number,camera:THREE.PerspectiveCamera,feet:THREE.Vector3,reduced:boolean,shake:boolean,active:boolean): void {
    this.dressing.visible=feet.y>8.8;
    this.tube.intensity=reduced?26:26*(0.88+0.12*Math.sin(t*2))*(Math.sin(t*13)>0.985?0.3:1);
    camera.getWorldDirection(this.direction);
    this.toward.copy(this.figure.position); this.toward.y+=1; this.toward.sub(camera.position).normalize();
    const looking=this.direction.dot(this.toward)>0.94;
    if(active&&feet.y>Y4-0.2) {
      if(this.seen&&!looking) this.vanished=true;
      if(looking) this.seen=true;
    }
    this.figure.visible=this.rim.visible=!this.vanished;
    if(active&&!this.dollyUsed&&feet.y>9.5&&feet.y<11.7&&feet.x<-.6&&feet.z<-10) {
      this.dollyUsed=true; if(shake) this.dollyTime=0;
    }
    if(this.dollyTime>=0) {
      if(!active||!shake){this.dollyTime=-1;return;}
      this.dollyTime+=dt;
      const offset=Math.sin(Math.min(1,this.dollyTime/2.8)*Math.PI)*0.24;
      // Backward dolly plus compensating focal length, anchored on the landing.
      camera.position.addScaledVector(this.direction,-offset);
      camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(68/2))*5/(5+offset)));
      camera.updateProjectionMatrix();
      if(this.dollyTime>=2.8)this.dollyTime=-1;
    }
  }
  constructor(phys: Physics, mats: Materials) {
    const g = this.group; g.name = 'fourth-floor';
    const col = { phys, group: G.BLDG };
    // Same roof footprint and underside, with a west stairwell cut out.
    for (const [x0,x1,z0,z1] of [[-10.8,-3.3,-21.2,6],[-0.5,11.4,-21.2,6],[-3.3,-0.5,-21.2,-14],[-3.3,-0.5,-7,6]]) {
      mkBox(g,x1-x0,0.4,z1-z0,mats.concrete,(x0+x1)/2,11.6,(z0+z1)/2,{collide:col,cast:false,tile:3});
    }
    const rise=Y4-7.6, slope=Math.atan2(rise,7), thick=0.2;
    const steps=new THREE.InstancedMesh(new THREE.BoxGeometry(2.8,1,0.5),mats.concrete,14);
    const transform=new THREE.Object3D();
    for(let i=0;i<14;i++) {const h=(i+1)*rise/14;transform.position.set(-1.9,7.6+h/2,-7.25-i*0.5);transform.scale.set(1,h,1);transform.updateMatrix();steps.setMatrixAt(i,transform.matrix);}
    g.add(steps);
    phys.addRamp(-1.9,7.6+rise/2-Math.cos(slope)*thick/2,-10.5-Math.sin(slope)*thick/2,2.8,thick,Math.hypot(7,rise),slope,G.BLDG);
    // Thin sides protect the open stairwell without filling the old stairs below.
    for(const x of [-3.35,-0.45]) phys.addBox(x,11,-10.5,0.1,5,7,G.BLDG);
    const pillars=new THREE.InstancedMesh(new THREE.BoxGeometry(0.42,2.7,0.42),mats.concrete,12);
    const rods=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018,0.018,0.85,5),mats.rust,48);
    let n=0;
    for(const x of [-9,-3.8,3.8,9]) for(const z of [-19,-6,4]) {
      transform.scale.set(1,1,1);transform.position.set(x,Y4+1.35,z);transform.updateMatrix();pillars.setMatrixAt(n,transform.matrix);
      phys.addBox(x,Y4+1.35,z,0.42,2.7,0.42,G.BLDG);
      for(let j=0;j<4;j++){transform.position.set(x+(j%2?0.13:-0.13),Y4+3,z+(j<2?0.13:-0.13));transform.updateMatrix();rods.setMatrixAt(n*4+j,transform.matrix);}n++;
    }
    this.dressing.add(pillars,rods);
    g.add(this.dressing);
    const d=this.dressing;
    // Broad overhead construction spill keeps slab, pillars and stair exit legible.
    for (const [x,z] of [[-5,-12],[5,-12],[-5,0],[5,0]]) {
      const fill = new THREE.PointLight(0x91abc5, 90, 21, 2);
      fill.position.set(x,Y4+4,z); d.add(fill);
    }
    const damp=mats.concrete.clone(); damp.roughness=0.36; damp.color.setHex(0x5b6268);
    const patches=new THREE.InstancedMesh(new THREE.BoxGeometry(1,0.008,1),damp,8);
    for(let i=0;i<8;i++){transform.position.set(-7+(i%4)*4,Y4+.006,-17+Math.floor(i/4)*12);transform.scale.set(1.5+(i%3),1,.7+(i%2));transform.updateMatrix();patches.setMatrixAt(i,transform.matrix);}d.add(patches);
    // A chair faces the blank concrete pillar: no enclosing walls on this slab.
    mkBox(d,.48,.06,.48,mats.wood,-3.8,Y4+.46,-17.9,{cast:false});
    mkBox(d,.48,.5,.045,mats.wood,-3.8,Y4+.73,-17.67,{cast:false});
    const legs=new THREE.InstancedMesh(new THREE.BoxGeometry(.045,.45,.045),mats.wood,4);
    for(let i=0;i<4;i++){transform.scale.set(1,1,1);transform.position.set(-3.8+(i%2?.2:-.2),Y4+.225,-17.9+(i<2?.2:-.2));transform.updateMatrix();legs.setMatrixAt(i,transform.matrix);}d.add(legs);
    phys.addBox(-3.8,Y4+.5,-17.9,.55,1,.55,G.BLDG);
    const rubber=new THREE.MeshStandardMaterial({color:0x292623,roughness:.92});
    const shoes=new THREE.InstancedMesh(new THREE.CapsuleGeometry(.085,.16,3,6),rubber,10);
    for(let i=0;i<10;i++){const pair=Math.floor(i/2);transform.position.set(pair===4?2.5:-6+pair*.55,Y4+.08,pair===4?-15:-18.6);transform.position.x+=(i%2)*.21;transform.rotation.x=Math.PI/2;transform.scale.set(1,1,.55);transform.updateMatrix();shoes.setMatrixAt(i,transform.matrix);}d.add(shoes);
    const chalk=new THREE.InstancedMesh(new THREE.BoxGeometry(.025,.006,.28),new THREE.MeshStandardMaterial({color:0xa5aaa4,roughness:1}),15);
    for(let i=0;i<15;i++){transform.rotation.set(0,i%5===4?1.1:.06,0);transform.scale.set(1,1,1);transform.position.set(-2.8+(i%5)*.11,Y4+.012,-15.2-Math.floor(i/5)*.4);transform.updateMatrix();chalk.setMatrixAt(i,transform.matrix);}d.add(chalk);
    const glow=new THREE.MeshStandardMaterial({color:0x91b0c3,emissive:0x91b0c3,emissiveIntensity:.8,roughness:.7});
    mkBox(d,1.1,.065,.08,glow,-3.8,Y4+2.1,-18.75,{cast:false});
    this.tube.position.set(-3.8,Y4+2,-18.5);d.add(this.tube);
    this.figure.position.set(3.8,Y4,-19);d.add(this.figure);
    this.rim.position.set(3.9,Y4+1.4,-19.5);d.add(this.rim);
    for(const x of [-9,9])mkBox(d,.08,.08,.08,glow,x,Y4+.6,4,{cast:false});
    // Temporary construction cable barriers; no fall ending in this slice.
    for(const [x,z,w,d] of [[-10.8,-7.6,0.08,27.2],[11.4,-7.6,0.08,27.2],[0.3,-21.2,22.2,0.08],[0.3,6,22.2,0.08]]) {
      phys.addBox(x,Y4+1,z,w,2,d,G.BLDG);
      mkBox(g,w,0.025,d,mats.rust,x,Y4+0.9,z,{cast:false});
    }
  }
}
