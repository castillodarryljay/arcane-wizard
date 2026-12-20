import * as THREE from 'three';

type SigilKind = 'cast' | 'charge' | 'shield';

interface ActiveCircle {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  baseScale: number;
  expandScale: number;
  spinSpeed: number;
}

const MAX_CIRCLES = 18;

const _dir = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();

function createSigilTexture(kind: SigilKind): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Subtle glowing radial halo
    const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 122);
    glow.addColorStop(0, 'rgba(255,255,255,0.28)');
    glow.addColorStop(0.55, 'rgba(255,255,255,0.08)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';

    // Outer double ring
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 114, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.stroke();

    // Inner ring
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.stroke();

    // Tick marks & rune notches between outer rings
    const ticks = kind === 'shield' ? 12 : 24;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      const r1 = i % 3 === 0 ? 96 : 103;
      const r2 = 114;
      ctx.lineWidth = i % 3 === 0 ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // Sacred geometry polygons by sigil kind
    const drawPolygon = (sides: number, radius: number, rotOffset = 0, lw = 2.8) => {
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2 + rotOffset;
        const x = cx + Math.cos(a) * radius;
        const y = cy + Math.sin(a) * radius;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    if (kind === 'cast') {
      drawPolygon(3, 95, -Math.PI / 2, 3);
      drawPolygon(3, 95, Math.PI / 2, 3);
      drawPolygon(6, 56, 0, 2);
    } else if (kind === 'charge') {
      drawPolygon(4, 96, 0, 3);
      drawPolygon(4, 96, Math.PI / 4, 3);
      drawPolygon(8, 56, Math.PI / 8, 2);
      // Four cardinal diamond nodes
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * 106, cy + Math.sin(a) * 106);
        ctx.rotate(a);
        ctx.fillRect(-5, -5, 10, 10);
        ctx.restore();
      }
    } else {
      drawPolygon(6, 98, 0, 3.2);
      drawPolygon(6, 82, Math.PI / 6, 2);
      drawPolygon(3, 56, -Math.PI / 2, 2.2);
      drawPolygon(3, 56, Math.PI / 2, 2.2);
    }

    // Center star core
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class MagicCircleSystem {
  private readonly scene: THREE.Scene;
  private readonly planeGeo: THREE.PlaneGeometry;
  private readonly castTex: THREE.CanvasTexture;
  private readonly chargeTex: THREE.CanvasTexture;
  private readonly shieldTex: THREE.CanvasTexture;
  private readonly pool: ActiveCircle[] = [];
  private cursor = 0;

  private readonly chargeMesh: THREE.Mesh;
  private readonly chargeMat: THREE.MeshBasicMaterial;
  private readonly shieldFloorMesh: THREE.Mesh;
  private readonly shieldFloorMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.planeGeo = new THREE.PlaneGeometry(1, 1);
    this.castTex = createSigilTexture('cast');
    this.chargeTex = createSigilTexture('charge');
    this.shieldTex = createSigilTexture('shield');

    for (let i = 0; i < MAX_CIRCLES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.castTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.planeGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.pool.push({
        active: false,
        mesh,
        mat,
        life: 0,
        maxLife: 0.45,
        baseScale: 1,
        expandScale: 1.6,
        spinSpeed: 2.2,
      });
    }

    // Dedicated continuous charging circle
    this.chargeMat = new THREE.MeshBasicMaterial({
      map: this.chargeTex,
      color: 0xe9c46a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.chargeMesh = new THREE.Mesh(this.planeGeo, this.chargeMat);
    this.chargeMesh.visible = false;
    this.scene.add(this.chargeMesh);

    // Dedicated rotating floor ward circle while Shield is active
    this.shieldFloorMat = new THREE.MeshBasicMaterial({
      map: this.shieldTex,
      color: 0x66ffcc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shieldFloorMesh = new THREE.Mesh(this.planeGeo, this.shieldFloorMat);
    this.shieldFloorMesh.rotation.x = -Math.PI / 2;
    this.shieldFloorMesh.scale.setScalar(3.6);
    this.shieldFloorMesh.visible = false;
    this.scene.add(this.shieldFloorMesh);
  }

  private acquire(): ActiveCircle {
    const slot = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_CIRCLES;
    return slot;
  }

  /**
   * Blooms an arcane magic circle right in front of the cast origin, facing downrange.
   */
  public spawnCastCircle(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    colorHex: number,
    scale = 1.0,
    duration = 0.48,
    kind: SigilKind = 'cast',
    distance = 1.55,
  ): void {
    _dir.copy(dir);
    if (_dir.lengthSq() < 1e-6) _dir.set(0, 0, -1);
    _dir.normalize();

    const slot = this.acquire();
    slot.active = true;
    slot.life = duration;
    slot.maxLife = duration;
    slot.baseScale = scale * 0.55;
    slot.expandScale = scale * 1.45;
    slot.spinSpeed = (Math.random() > 0.5 ? 1 : -1) * (2.2 + Math.random() * 1.2);

    slot.mat.map = kind === 'charge' ? this.chargeTex : kind === 'shield' ? this.shieldTex : this.castTex;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.92;
    slot.mat.needsUpdate = true;

    slot.mesh.position.copy(origin).addScaledVector(_dir, distance);
    _lookAt.copy(slot.mesh.position).add(_dir);
    slot.mesh.lookAt(_lookAt);
    slot.mesh.scale.setScalar(slot.baseScale);
    slot.mesh.visible = true;
  }

  public spawnImpactCircle(
    pos: THREE.Vector3,
    facePos: THREE.Vector3,
    colorHex: number,
    scale = 1.6,
    duration = 0.42,
  ): void {
    const slot = this.acquire();
    slot.active = true;
    slot.life = duration;
    slot.maxLife = duration;
    slot.baseScale = scale * 0.4;
    slot.expandScale = scale * 1.4;
    slot.spinSpeed = -3.4;

    slot.mat.map = this.castTex;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.9;
    slot.mat.needsUpdate = true;

    slot.mesh.position.copy(pos);
    slot.mesh.lookAt(facePos);
    slot.mesh.scale.setScalar(slot.baseScale);
    slot.mesh.visible = true;
  }

  public updateChargeCircle(
    active: boolean,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    colorHex: number,
    ratio: number,
    dt: number,
  ): void {
    if (!active || ratio <= 0.02) {
      this.chargeMesh.visible = false;
      return;
    }
    _dir.copy(dir);
    if (_dir.lengthSq() < 1e-6) _dir.set(0, 0, -1);
    _dir.normalize();

    _tmpPos.copy(origin).addScaledVector(_dir, 1.5);
    this.chargeMesh.position.copy(_tmpPos);
    _lookAt.copy(_tmpPos).add(_dir);
    this.chargeMesh.lookAt(_lookAt);
    this.chargeMesh.rotateZ(performance.now() * 0.001 * (2.5 + ratio * 5.0));

    const scale = 0.45 + ratio * 1.05;
    this.chargeMesh.scale.setScalar(scale);
    this.chargeMat.color.setHex(ratio >= 1 ? 0xffe27a : colorHex);
    this.chargeMat.opacity = Math.min(0.95, 0.25 + ratio * 0.7);
    this.chargeMesh.visible = true;
    void dt;
  }

  public updateShieldFloor(active: boolean, playerPos: THREE.Vector3, dt: number): void {
    if (!active) {
      this.shieldFloorMesh.visible = false;
      return;
    }
    this.shieldFloorMesh.visible = true;
    this.shieldFloorMesh.position.set(playerPos.x, 0.06, playerPos.z - 0.6);
    this.shieldFloorMesh.rotation.z += dt * 1.1;
    this.shieldFloorMat.opacity = 0.58;
  }

  public update(dt: number): void {
    for (let i = 0; i < MAX_CIRCLES; i++) {
      const s = this.pool[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      const eased = 1 - Math.pow(1 - p, 2);
      s.mesh.scale.setScalar(s.baseScale + (s.expandScale - s.baseScale) * eased);
      s.mesh.rotateZ(s.spinSpeed * dt);
      s.mat.opacity = Math.max(0, (1 - p) * 0.9);
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_CIRCLES; i++) {
      this.pool[i].active = false;
      this.pool[i].mesh.visible = false;
    }
    this.chargeMesh.visible = false;
    this.shieldFloorMesh.visible = false;
  }

  public dispose(): void {
    this.pool.forEach((s) => {
      this.scene.remove(s.mesh);
      s.mat.dispose();
    });
    this.scene.remove(this.chargeMesh);
    this.scene.remove(this.shieldFloorMesh);
    this.chargeMat.dispose();
    this.shieldFloorMat.dispose();
    this.planeGeo.dispose();
    this.castTex.dispose();
    this.chargeTex.dispose();
    this.shieldTex.dispose();
  }
}
