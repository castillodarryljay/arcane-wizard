import * as THREE from 'three';
import { CLASSES } from './customization';
import { SPELL_SPECS, type SpellId } from './spellRules';
import type { MageClassId } from './types';

interface ActiveShot {
  active: boolean;
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  own: boolean;
  dmg: number;
  home: boolean;
  life: number;
  speed: number;
  radius: number;
}

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const MAX_SHOTS = 64;
const MAX_PARTICLES = 180;

const _dir = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _targetDir = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

export interface HitEvents {
  enemyHits: { damage: number; heavy: boolean; pos: THREE.Vector3 }[];
  playerHits: { damage: number; pos: THREE.Vector3 }[];
}

export class SpellSystem {
  private readonly scene: THREE.Scene;
  private readonly shotGeo: THREE.SphereGeometry;
  private readonly playerMatCache: Map<MageClassId, THREE.MeshBasicMaterial> = new Map();
  private readonly enemyMat: THREE.MeshBasicMaterial;
  private readonly shots: ActiveShot[] = [];

  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particleGeo: THREE.OctahedronGeometry;
  private readonly particleMat: THREE.MeshBasicMaterial;
  private readonly particles: Particle[] = [];
  private particleCursor = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.shotGeo = new THREE.SphereGeometry(1, 12, 10);
    this.enemyMat = new THREE.MeshBasicMaterial({ color: 0xc864ff });

    (Object.keys(CLASSES) as MageClassId[]).forEach((cls) => {
      this.playerMatCache.set(cls, new THREE.MeshBasicMaterial({ color: CLASSES[cls].color }));
    });

    for (let i = 0; i < MAX_SHOTS; i++) {
      const mesh = new THREE.Mesh(this.shotGeo, this.enemyMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shots.push({
        active: false,
        mesh,
        vel: new THREE.Vector3(),
        own: true,
        dmg: 0,
        home: false,
        life: 0,
        speed: 0,
        radius: 0.16,
      });
    }

    // Pooled InstancedMesh particle ring buffer (zero GC per frame)
    this.particleGeo = new THREE.OctahedronGeometry(0.08, 0);
    this.particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(this.particleGeo, this.particleMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
        scale: 0,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _tmpColor);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);
  }

  private acquireShot(): ActiveShot | null {
    for (let i = 0; i < this.shots.length; i++) {
      if (!this.shots[i].active) return this.shots[i];
    }
    return this.shots[0];
  }

  public spawnProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    own: boolean,
    dmg: number,
    speed: number,
    mageClass: MageClassId,
    opts: { size?: number; home?: boolean; life?: number } = {},
  ): void {
    const slot = this.acquireShot();
    if (!slot) return;

    _dir.copy(dir);
    if (_dir.lengthSq() < 1e-6) _dir.set(0, 0, -1);
    _dir.normalize();

    const size = opts.size ?? 0.16;
    slot.active = true;
    slot.own = own;
    slot.dmg = dmg;
    slot.home = Boolean(opts.home);
    slot.life = opts.life ?? 4.0;
    slot.speed = speed;
    slot.radius = size;

    slot.mesh.material = own
      ? (this.playerMatCache.get(mageClass) ?? this.enemyMat)
      : this.enemyMat;
    slot.mesh.scale.setScalar(size);
    slot.mesh.position.copy(origin);
    if (own) {
      slot.mesh.position.addScaledVector(_dir, 0.8);
    }
    slot.mesh.visible = true;
    slot.vel.copy(_dir).multiplyScalar(speed);
  }

  public castPlayerSpell(
    spellId: SpellId,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    mageClass: MageClassId,
  ): void {
    const spec = SPELL_SPECS[spellId];
    if (spec.id === 'shield') {
      _targetDir.copy(origin).add(new THREE.Vector3(0, -0.35, -1.75));
      this.spawnBurst(_targetDir, 0x66ffcc, 12, 2.2, 0.4);
      return;
    }

    if (spec.id === 'twin') {
      _dir.copy(dir);
      if (_dir.lengthSq() < 1e-6) _dir.set(0, 0, -1);
      _dir.normalize();
      _side.crossVectors(_dir, _up);
      if (_side.lengthSq() < 1e-6) _side.set(1, 0, 0);
      _side.normalize().multiplyScalar(0.08);

      _targetDir.copy(_dir).add(_side).normalize();
      this.spawnProjectile(origin, _targetDir, true, spec.damage, spec.speed, mageClass, {
        size: spec.size,
      });
      _targetDir.copy(_dir).sub(_side).normalize();
      this.spawnProjectile(origin, _targetDir, true, spec.damage, spec.speed, mageClass, {
        size: spec.size,
      });
    } else {
      this.spawnProjectile(origin, dir, true, spec.damage, spec.speed, mageClass, {
        size: spec.size,
        home: spec.homing,
      });
    }

    const burstCount = spec.id === 'big' ? 10 : spec.id === 'blast' ? 6 : 3;
    _targetDir.copy(origin).addScaledVector(dir, 1.45);
    this.spawnBurst(_targetDir, CLASSES[mageClass].color, burstCount, 1.8, 0.22);
  }

  public spawnBurst(
    origin: THREE.Vector3,
    colorHex: number,
    count: number,
    speed: number,
    life = 0.45,
  ): void {
    _tmpColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.4 + Math.random() * 0.8);

      p.active = true;
      p.pos.copy(origin);
      p.vel.set(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd + 0.6,
        Math.sin(phi) * Math.sin(theta) * spd,
      );
      p.life = life * (0.65 + Math.random() * 0.55);
      p.maxLife = p.life;
      p.scale = 0.7 + Math.random() * 0.9;
      p.color.copy(_tmpColor);
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    enemyPos: THREE.Vector3,
    mageClass: MageClassId,
  ): HitEvents {
    const events: HitEvents = { enemyHits: [], playerHits: [] };
    const hitColor = CLASSES[mageClass].color;

    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i];
      if (!s.active) continue;

      if (s.home && s.own) {
        _targetDir.subVectors(enemyPos, s.mesh.position);
        // Guard against zero-length vector normalize() -> NaN bug
        if (_targetDir.lengthSq() > 1e-6) {
          _targetDir.normalize().multiplyScalar(s.speed);
          const lerpAlpha = 1 - Math.exp(-5.0 * dt);
          s.vel.lerp(_targetDir, lerpAlpha);
        }
      }

      s.mesh.position.addScaledVector(s.vel, dt);
      s.life -= dt;

      let dead = s.life <= 0;
      if (!dead && s.own && s.mesh.position.distanceTo(enemyPos) < 0.95 + s.radius * 0.5) {
        const heavy = s.dmg >= 16;
        events.enemyHits.push({ damage: s.dmg, heavy, pos: s.mesh.position.clone() });
        this.spawnBurst(s.mesh.position, hitColor, heavy ? 22 : 10, heavy ? 6.2 : 4.2, heavy ? 0.55 : 0.35);
        dead = true;
      } else if (!dead && !s.own && s.mesh.position.distanceTo(playerPos) < 0.95) {
        events.playerHits.push({ damage: s.dmg, pos: s.mesh.position.clone() });
        this.spawnBurst(s.mesh.position, 0xff5a80, 12, 4.0, 0.35);
        dead = true;
      }

      if (dead) {
        s.active = false;
        s.mesh.visible = false;
      }
    }

    // Update pooled particles
    let anyDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vel.y -= 5.2 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = Math.max(0, p.life / p.maxLife);
      _dummy.position.copy(p.pos);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.setScalar(p.scale * t);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }

    if (anyDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    return events;
  }

  public clearShots(): void {
    for (let i = 0; i < this.shots.length; i++) {
      this.shots[i].active = false;
      this.shots[i].mesh.visible = false;
    }
  }

  public dispose(): void {
    this.shots.forEach((s) => this.scene.remove(s.mesh));
    this.scene.remove(this.particleMesh);
    this.shotGeo.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.enemyMat.dispose();
    this.playerMatCache.forEach((m) => m.dispose());
  }
}
