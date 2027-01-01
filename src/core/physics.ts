// Rapier physics: static level colliders, a kinematic capsule character controller
// (autostep for stairs, gravity, slopes) and a handful of dynamic props (falling debris).
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

/** Collision groups – one per environment so overlapping coordinate spaces don't interfere. */
export const G = { EXT: 0x0001, TRAIN: 0x0002, BLDG: 0x0004 } as const;
export type Group = (typeof G)[keyof typeof G];

const groups = (membership: number, filter: number) => ((membership & 0xffff) << 16) | (filter & 0xffff);

export const PLAYER_RADIUS = 0.3;
export const PLAYER_HEIGHT = 1.6; // capsule height
export const EYE_HEIGHT = 1.58;   // eye above feet

export interface DynamicProp {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
}

export class Physics {
  world: RAPIER.World;
  private environmentColliders = new Map<Group, RAPIER.Collider[]>();
  private playerBody: RAPIER.RigidBody;
  private playerCollider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;
  private queryGroup: number = groups(0xffff, G.EXT);
  private dynamics: DynamicProp[] = [];
  vy = 0;
  grounded = false;

  static async create(): Promise<Physics> {
    await RAPIER.init();
    return new Physics();
  }

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.playerBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 100, 0));
    const half = (PLAYER_HEIGHT - 2 * PLAYER_RADIUS) / 2;
    this.playerCollider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(half, PLAYER_RADIUS).setCollisionGroups(groups(0, 0)),
      this.playerBody,
    );
    this.controller = this.world.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.enableAutostep(0.28, 0.1, false);
    this.controller.enableSnapToGround(0.45);
    this.controller.setMaxSlopeClimbAngle((55 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    this.controller.setSlideEnabled(true);
  }

  /** Select which environment's colliders the player collides with. */
  setEnvironment(g: Group): void {
    this.queryGroup = groups(0xffff, g);
  }

  /** Axis-aligned static box from centre + full extents. */
  addBox(cx: number, cy: number, cz: number, w: number, h: number, d: number, group: Group): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
      .setTranslation(cx, cy, cz)
      .setCollisionGroups(groups(group, 0xffff));
    const collider = this.world.createCollider(desc);
    this.trackEnvironmentCollider(group, collider);
    return collider;
  }

  addBoxMinMax(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, group: Group): RAPIER.Collider {
    return this.addBox((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, group);
  }

  addCylinder(cx: number, cy: number, cz: number, radius: number, height: number, group: Group): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(cx, cy, cz).setCollisionGroups(groups(group, 0xffff));
    const collider = this.world.createCollider(desc);
    this.trackEnvironmentCollider(group, collider);
    return collider;
  }

  /** Rotated box collider around the X axis (smooth ramp for stairs). */
  addRamp(cx: number, cy: number, cz: number, w: number, thick: number, len: number, rotX: number, group: Group): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(w / 2, thick / 2, len / 2)
      .setTranslation(cx, cy, cz)
      .setRotation({ x: Math.sin(rotX / 2), y: 0, z: 0, w: Math.cos(rotX / 2) })
      .setCollisionGroups(groups(group, 0xffff));
    const collider = this.world.createCollider(desc);
    this.trackEnvironmentCollider(group, collider);
    return collider;
  }

  /** Solid volume below a stair ramp, closing its otherwise passable sides. */
  addStairWedge(x0: number, x1: number, z0: number, z1: number, top0: number, top1: number, group: Group): void {
    const points = new Float32Array([x0,0,z0, x1,0,z0, x0,0,z1, x1,0,z1,
      x0,top0,z0, x1,top0,z0, x0,top1,z1, x1,top1,z1]);
    const desc = RAPIER.ColliderDesc.convexHull(points)!;
    desc.setCollisionGroups(groups(group, 0xffff));
    this.trackEnvironmentCollider(group, this.world.createCollider(desc));
  }

  private trackEnvironmentCollider(group: Group, collider: RAPIER.Collider): void {
    const list = this.environmentColliders.get(group) ?? [];
    list.push(collider);
    this.environmentColliders.set(group, list);
  }

  /** Replace the static colliders for one environment after loading its authored model. */
  clearEnvironmentColliders(group: Group): void {
    for (const collider of this.environmentColliders.get(group) ?? []) this.world.removeCollider(collider, true);
    this.environmentColliders.delete(group);
  }

  removeCollider(c: RAPIER.Collider | null | undefined): void {
    if (c) this.world.removeCollider(c, true);
  }

  /** Dynamic box that tumbles under gravity; collides with the building group. */
  spawnDynamicBox(mesh: THREE.Object3D, size: THREE.Vector3, group: Group, impulse?: THREE.Vector3): DynamicProp {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(mesh.position.x, mesh.position.y, mesh.position.z).setLinearDamping(0.1).setAngularDamping(0.4),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setRestitution(0.25).setFriction(0.7).setCollisionGroups(groups(group, group)),
      body,
    );
    if (impulse) body.applyImpulse({ x: impulse.x, y: impulse.y, z: impulse.z }, true);
    const prop = { body, mesh };
    this.dynamics.push(prop);
    return prop;
  }

  clearDynamics(): void {
    for (const d of this.dynamics) this.world.removeRigidBody(d.body);
    this.dynamics = [];
  }

  /** Teleport the player capsule (feet position). */
  teleport(x: number, y: number, z: number): void {
    this.playerBody.setTranslation({ x, y: y + PLAYER_HEIGHT / 2 + 0.03, z }, true);
    this.playerBody.setNextKinematicTranslation({ x, y: y + PLAYER_HEIGHT / 2 + 0.03, z });
    this.vy = 0;
    this.world.step();
  }

  /** Move the player by a horizontal delta, applying gravity. Returns the new feet position. */
  movePlayer(feet: THREE.Vector3, dx: number, dz: number, dt: number): void {
    this.vy = this.grounded ? -0.1 : Math.max(-20, this.vy - 9.81 * dt);
    this.controller.computeColliderMovement(
      this.playerCollider,
      { x: dx, y: this.vy * dt, z: dz },
      undefined,
      this.queryGroup,
    );
    const m = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();
    const t = this.playerBody.translation();
    const nx = t.x + m.x, ny = t.y + m.y, nz = t.z + m.z;
    this.playerBody.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    feet.set(nx, ny - PLAYER_HEIGHT / 2 - 0.03, nz);
  }

  step(dt: number): void {
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();
    for (const d of this.dynamics) {
      const t = d.body.translation();
      const r = d.body.rotation();
      d.mesh.position.set(t.x, t.y, t.z);
      d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
}
