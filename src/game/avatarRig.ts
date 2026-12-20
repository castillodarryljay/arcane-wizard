import * as THREE from 'three';
import { HAND_BONES } from './gestureRecognizer';
import type { Landmark } from './types';

interface HandView {
  group: THREE.Group;
  joints: THREE.Mesh[];
  geo: THREE.BufferGeometry;
  jointGeo: THREE.SphereGeometry;
  jointMat: THREE.MeshBasicMaterial;
  lineMat: THREE.LineBasicMaterial;
}

const _handPoints: THREE.Vector3[] = Array.from({ length: 21 }, () => new THREE.Vector3());

export class AvatarRig {
  private readonly cam: THREE.PerspectiveCamera;
  private readonly moveHand: HandView;
  private readonly castHand: HandView;
  private readonly shieldMesh: THREE.Mesh;
  private readonly shieldGeo: THREE.SphereGeometry;
  private readonly shieldMat: THREE.MeshBasicMaterial;
  private readonly shieldRing: THREE.Mesh;
  private readonly shieldRingGeo: THREE.TorusGeometry;
  private readonly shieldRingMat: THREE.MeshBasicMaterial;

  // Composite enemy monolith (8-part THREE.Group)
  public readonly enemyGroup: THREE.Group;
  private readonly enemyCore: THREE.Mesh;
  private readonly enemyCoreMat: THREE.MeshStandardMaterial;
  private readonly enemyRingOuter: THREE.Mesh;
  private readonly enemyRingInner: THREE.Mesh;
  private readonly enemyCrown: THREE.Group;
  private readonly enemyShadow: THREE.Mesh;
  private readonly telegraphRing: THREE.Mesh;
  private readonly telegraphMat: THREE.MeshBasicMaterial;
  private readonly enemyGeos: THREE.BufferGeometry[] = [];
  private readonly enemyMats: THREE.Material[] = [];

  private enemyFlashTimer = 0;
  private enemySquash = 0;
  private enemyKoTimer = 0;

  constructor(scene: THREE.Scene, cam: THREE.PerspectiveCamera, moveColor = 0xe9c46a, castColor = 0x9ad1ff) {
    this.cam = cam;
    this.moveHand = this.createHand(moveColor);
    this.castHand = this.createHand(castColor);

    // Shield dome + subtle forward arcane ward ring (kept out of eye-line)
    this.shieldGeo = new THREE.SphereGeometry(1.18, 24, 16);
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: 0x66ffcc,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shieldMesh = new THREE.Mesh(this.shieldGeo, this.shieldMat);
    this.shieldMesh.visible = false;
    scene.add(this.shieldMesh);

    this.shieldRingGeo = new THREE.TorusGeometry(0.95, 0.022, 8, 48);
    this.shieldRingMat = new THREE.MeshBasicMaterial({
      color: 0x8effdc,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    this.shieldRing = new THREE.Mesh(this.shieldRingGeo, this.shieldRingMat);
    this.shieldRing.position.set(0, -0.55, -0.75);
    this.shieldRing.rotation.x = Math.PI * 0.42;
    this.shieldMesh.add(this.shieldRing);

    // Composite Arcane Sentinel Enemy (8 distinct parts, varied roughness/metalness)
    this.enemyGroup = new THREE.Group();
    this.enemyGroup.position.set(0, 1.65, -6);

    const coreGeo = new THREE.IcosahedronGeometry(0.62, 1);
    this.enemyCoreMat = new THREE.MeshStandardMaterial({
      color: 0x8c3fd9,
      emissive: 0x3b1270,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.35,
    });
    this.enemyCore = new THREE.Mesh(coreGeo, this.enemyCoreMat);
    this.enemyCore.castShadow = true;
    this.enemyGroup.add(this.enemyCore);
    this.enemyGeos.push(coreGeo);
    this.enemyMats.push(this.enemyCoreMat);

    // Obsidian armor trim
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x261d38,
      roughness: 0.32,
      metalness: 0.88,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xe9c46a,
      emissive: 0x5c3e08,
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.92,
    });
    this.enemyMats.push(metalMat, goldTrimMat);

    const ringOuterGeo = new THREE.TorusGeometry(0.95, 0.045, 10, 40);
    this.enemyRingOuter = new THREE.Mesh(ringOuterGeo, goldTrimMat);
    this.enemyRingOuter.rotation.x = Math.PI * 0.32;
    this.enemyGroup.add(this.enemyRingOuter);
    this.enemyGeos.push(ringOuterGeo);

    const ringInnerGeo = new THREE.TorusGeometry(0.78, 0.035, 8, 32);
    this.enemyRingInner = new THREE.Mesh(ringInnerGeo, metalMat);
    this.enemyRingInner.rotation.y = Math.PI * 0.25;
    this.enemyGroup.add(this.enemyRingInner);
    this.enemyGeos.push(ringInnerGeo);

    // Crown of 4 floating obsidian shards
    this.enemyCrown = new THREE.Group();
    const shardGeo = new THREE.OctahedronGeometry(0.16, 0);
    this.enemyGeos.push(shardGeo);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const shard = new THREE.Mesh(shardGeo, i % 2 === 0 ? goldTrimMat : metalMat);
      shard.scale.set(0.7, 1.85, 0.7);
      shard.position.set(Math.cos(a) * 0.88, 0.55, Math.sin(a) * 0.88);
      this.enemyCrown.add(shard);
    }
    this.enemyGroup.add(this.enemyCrown);

    // Glowing arcane eye facing player
    const eyeGeo = new THREE.SphereGeometry(0.15, 12, 12);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffc8ff });
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(0, 0.06, 0.56);
    this.enemyGroup.add(eye);
    this.enemyGeos.push(eyeGeo);
    this.enemyMats.push(eyeMat);

    // Windup telegraph ring around enemy
    const teleGeo = new THREE.RingGeometry(1.05, 1.18, 32);
    this.telegraphMat = new THREE.MeshBasicMaterial({
      color: 0xff5599,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.telegraphRing = new THREE.Mesh(teleGeo, this.telegraphMat);
    this.telegraphRing.position.z = 0.25;
    this.enemyGroup.add(this.telegraphRing);
    this.enemyGeos.push(teleGeo);
    this.enemyMats.push(this.telegraphMat);

    scene.add(this.enemyGroup);

    // Ground contact shadow disc directly beneath enemy
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 64;
    shadowCanvas.height = 64;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(0,0,0,0.6)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 64, 64);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowGeo = new THREE.CircleGeometry(1.35, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    this.enemyShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.enemyShadow.rotation.x = -Math.PI / 2;
    this.enemyShadow.position.set(0, 0.02, -6);
    scene.add(this.enemyShadow);
    this.enemyGeos.push(shadowGeo);
    this.enemyMats.push(shadowMat);
  }

  private createHand(color: number): HandView {
    const group = new THREE.Group();
    const jointGeo = new THREE.SphereGeometry(0.018, 8, 8);
    const jointMat = new THREE.MeshBasicMaterial({ color });
    const joints: THREE.Mesh[] = [];
    for (let i = 0; i < 21; i++) {
      const m = new THREE.Mesh(jointGeo, jointMat);
      if (i === 4 || i === 8 || i === 12 || i === 16 || i === 20) {
        m.scale.setScalar(1.25);
      }
      group.add(m);
      joints.push(m);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(HAND_BONES.length * 6), 3));
    const lineMat = new THREE.LineBasicMaterial({ color });
    const lines = new THREE.LineSegments(geo, lineMat);
    lines.frustumCulled = false;
    group.add(lines);
    group.visible = false;
    this.cam.add(group);
    return { group, joints, geo, jointGeo, jointMat, lineMat };
  }

  public hideHands(): void {
    this.moveHand.group.visible = false;
    this.castHand.group.visible = false;
  }

  public poseHand(slot: 'move' | 'cast', lm: Landmark[]): void {
    const view = slot === 'move' ? this.moveHand : this.castHand;
    const h = 0.62;
    const w = h * this.cam.aspect;
    for (let i = 0; i < 21; i++) {
      const p = lm[i];
      _handPoints[i].set(
        (0.5 - p.x) * w * 1.6,
        (0.5 - p.y) * h * 1.6 - 0.05,
        -0.9 - p.z * 2,
      );
      view.joints[i].position.copy(_handPoints[i]);
    }
    const attr = view.geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < HAND_BONES.length; i++) {
      const [s, e] = HAND_BONES[i];
      attr.setXYZ(i * 2, _handPoints[s].x, _handPoints[s].y, _handPoints[s].z);
      attr.setXYZ(i * 2 + 1, _handPoints[e].x, _handPoints[e].y, _handPoints[e].z);
    }
    attr.needsUpdate = true;
    view.group.visible = true;
  }

  public setShield(active: boolean, timeSec: number): void {
    this.shieldMesh.visible = active;
    if (active) {
      this.shieldMesh.position.copy(this.cam.position);
      this.shieldRing.rotation.z = timeSec * 1.4;
      this.shieldMat.opacity = 0.06 + Math.sin(timeSec * 6) * 0.02;
      this.shieldRingMat.opacity = 0.28 + Math.sin(timeSec * 6) * 0.08;
    }
  }

  public triggerEnemyHitFlash(heavy: boolean): void {
    this.enemyFlashTimer = heavy ? 0.095 : 0.06;
    this.enemySquash = heavy ? 0.24 : 0.12;
  }

  public triggerEnemyKo(): void {
    this.enemyKoTimer = 0.42;
  }

  public setOpponentTint(colorHex: number): void {
    this.enemyCoreMat.color.setHex(colorHex);
  }

  public resetOpponentTint(): void {
    this.enemyCoreMat.color.setHex(0x8c3fd9);
  }

  public updateRemoteOpponent(
    dt: number,
    nowSec: number,
    targetX: number,
    targetZ: number,
    shieldActive: boolean,
    burnActive: boolean,
    slowActive: boolean,
  ): void {
    const x = THREE.MathUtils.damp(this.enemyGroup.position.x, targetX, 10, dt);
    const z = THREE.MathUtils.damp(this.enemyGroup.position.z, targetZ, 10, dt);
    const y = 1.65 + Math.sin(nowSec * 2.4) * 0.14;
    this.enemyGroup.position.set(x, y, z);
    this.enemyShadow.position.set(x, 0.02, z);

    this.enemyCore.rotation.y += dt * 1.1;
    this.enemyRingOuter.rotation.z += dt * (shieldActive ? 3.2 : 1.1);
    this.enemyRingInner.rotation.x -= dt * 1.4;
    this.enemyCrown.rotation.y -= dt * 0.9;

    this.enemySquash = THREE.MathUtils.damp(this.enemySquash, 0, 12, dt);
    const sx = 1 + this.enemySquash;
    const sy = 1 - this.enemySquash * 0.65;
    this.enemyGroup.scale.set(sx, sy, sx);

    if (this.enemyFlashTimer > 0) {
      this.enemyFlashTimer = Math.max(0, this.enemyFlashTimer - dt);
      this.enemyCoreMat.emissive.setHex(0xffffff);
      this.enemyCoreMat.emissiveIntensity = 2.0;
    } else if (shieldActive) {
      this.enemyCoreMat.emissive.setHex(0x66ffcc);
      this.enemyCoreMat.emissiveIntensity = 1.25;
    } else if (burnActive) {
      this.enemyCoreMat.emissive.setHex(0xff5a22);
      this.enemyCoreMat.emissiveIntensity = 1.05;
    } else if (slowActive) {
      this.enemyCoreMat.emissive.setHex(0x46b8ff);
      this.enemyCoreMat.emissiveIntensity = 0.95;
    } else {
      this.enemyCoreMat.emissive.setHex(0x2a1450);
      this.enemyCoreMat.emissiveIntensity = 0.7;
    }
    this.telegraphMat.opacity = shieldActive ? 0.5 : 0;
    if (shieldActive) {
      this.telegraphMat.color.setHex(0x66ffcc);
      this.telegraphRing.scale.setScalar(1.22);
      this.telegraphRing.lookAt(this.cam.position);
    } else {
      this.telegraphMat.color.setHex(0xff5599);
    }
  }

  public updateEnemy(
    dt: number,
    nowSec: number,
    speedMul: number,
    burnActive: boolean,
    slowActive: boolean,
    windupRatio: number,
    orbitRadius = 6,
  ): void {
    const x = Math.sin(nowSec * 0.8 * speedMul) * orbitRadius;
    const y = 1.68 + Math.sin(nowSec * 2.0) * 0.28;
    const z = -6;
    this.enemyGroup.position.set(x, y, z);
    this.enemyShadow.position.set(x, 0.02, z);

    // Orient enemy gently toward player camera
    this.enemyCore.rotation.y += dt * (0.9 * speedMul);
    this.enemyCore.rotation.x = Math.sin(nowSec * 1.1) * 0.12;
    this.enemyRingOuter.rotation.z += dt * (1.25 * speedMul);
    this.enemyRingInner.rotation.x -= dt * (1.6 * speedMul);
    this.enemyCrown.rotation.y -= dt * (0.8 * speedMul);

    // Squash & stretch recovery (damped)
    this.enemySquash = THREE.MathUtils.damp(this.enemySquash, 0, 12, dt);
    const sx = 1 + this.enemySquash;
    const sy = 1 - this.enemySquash * 0.65;

    if (this.enemyKoTimer > 0) {
      this.enemyKoTimer = Math.max(0, this.enemyKoTimer - dt);
      const t = this.enemyKoTimer / 0.42;
      this.enemyGroup.scale.set(sx * (0.7 + 0.3 * t), sy * (0.7 + 0.3 * t), sx * (0.7 + 0.3 * t));
      this.enemyCoreMat.emissive.setHex(0xffe7a8);
      this.enemyCoreMat.emissiveIntensity = 1.5 * t;
    } else {
      this.enemyGroup.scale.set(sx, sy, sx);
      if (this.enemyFlashTimer > 0) {
        this.enemyFlashTimer = Math.max(0, this.enemyFlashTimer - dt);
        this.enemyCoreMat.emissive.setHex(0xffffff);
        this.enemyCoreMat.emissiveIntensity = 2.0;
      } else if (burnActive) {
        this.enemyCoreMat.emissive.setHex(0xff5a22);
        this.enemyCoreMat.emissiveIntensity = 1.05;
      } else if (slowActive) {
        this.enemyCoreMat.emissive.setHex(0x46b8ff);
        this.enemyCoreMat.emissiveIntensity = 0.95;
      } else {
        this.enemyCoreMat.emissive.setHex(0x3b1270);
        this.enemyCoreMat.emissiveIntensity = 0.85;
      }
    }

    // Attack telegraph ring scales down tightly before enemy fires
    if (windupRatio > 0) {
      this.telegraphMat.color.setHex(0xff5599);
      this.telegraphMat.opacity = 0.25 + windupRatio * 0.65;
      const scale = 1.35 - windupRatio * 0.55;
      this.telegraphRing.scale.setScalar(scale);
      this.telegraphRing.lookAt(this.cam.position);
    } else {
      this.telegraphMat.opacity = 0;
    }
  }

  public dispose(): void {
    [this.moveHand, this.castHand].forEach((h) => {
      this.cam.remove(h.group);
      h.geo.dispose();
      h.jointGeo.dispose();
      h.jointMat.dispose();
      h.lineMat.dispose();
    });
    this.shieldGeo.dispose();
    this.shieldMat.dispose();
    this.shieldRingGeo.dispose();
    this.shieldRingMat.dispose();
    this.enemyGeos.forEach((g) => g.dispose());
    this.enemyMats.forEach((m) => m.dispose());
  }
}
