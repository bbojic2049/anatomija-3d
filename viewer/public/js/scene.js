// 3D scene: loading layers, visibility, highlight, pins, picking, camera. No knowledge of names or UI.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const HOME = { pos: new THREE.Vector3(0, 0.92, 3.5), target: new THREE.Vector3(0, 0.9, 0) };
const VIEW_DIRS = {
  front: [0, 0, 1], back: [0, 0, -1], right: [-1, 0, 0], left: [1, 0, 0], top: [0, 1, 0.001],
};
const SOFT_LAYERS = new Set(['misici', 'krvni', 'nervi', 'organi', 'limfni']);

export class Scene3D {
  constructor(canvas, dataUrl = './data/') {
    this.canvas = canvas;
    this.dataUrl = dataUrl;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x14171c);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 60);
    this.camera.position.copy(HOME.pos);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(HOME.target);
    this.controls.zoomToCursor = true;
    this.controls.minDistance = 0.03;
    this.controls.maxDistance = 12;
    this.controls.addEventListener('change', () => { this.dirty = true; });

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f4a, 1.5));
    this.headlight = new THREE.DirectionalLight(0xffffff, 2.2);
    this.camera.add(this.headlight);
    this.headlight.position.set(0.4, 0.6, 1);
    this.scene.add(this.camera);

    this.meshes = new Map();        // structure id -> Mesh
    this.layerPromises = new Map(); // layer key -> Promise
    this.highlightMats = new Map(); // `${layer}|${color}` -> Material
    this.highlighted = [];          // [{mesh}]
    this.pins = new THREE.Group();
    this.scene.add(this.pins);
    this.pinGeo = new THREE.SphereGeometry(1, 14, 10);
    this.pinMat = new THREE.MeshBasicMaterial({ color: 0xff9d2e });
    this.pinMatSel = new THREE.MeshBasicMaterial({ color: 0xff3048 });
    this.raycaster = new THREE.Raycaster();
    this.fly = null;
    this.onFrame = null;
    this.dirty = true;

    const draco = new DRACOLoader();
    draco.setDecoderPath('./vendor/addons/libs/draco/gltf/');
    this.loader = new GLTFLoader();
    this.loader.setDRACOLoader(draco);

    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
    const loop = (t) => { this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  resize() {
    const p = this.canvas.parentElement;
    const w = p.clientWidth, h = p.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  frame(t) {
    if (this.fly) {
      const k = Math.min(1, (t - this.fly.t0) / this.fly.ms);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.camera.position.lerpVectors(this.fly.p0, this.fly.p1, e);
      this.controls.target.lerpVectors(this.fly.t0v, this.fly.t1v, e);
      if (k >= 1) this.fly = null;
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    if (this.onFrame) this.onFrame();
  }

  // ---- layers -------------------------------------------------------------
  loadLayer(key) {
    if (!this.layerPromises.has(key)) {
      const p = this.loader.loadAsync(`${this.dataUrl}${key}.glb`).then((gltf) => {
        const found = [];
        gltf.scene.traverse((o) => { if (o.isMesh) found.push(o); });
        for (const m of found) {
          m.userData.layer = key;
          m.userData.baseMaterial = m.material;
          if (SOFT_LAYERS.has(key)) m.material.side = THREE.DoubleSide;
          m.visible = false;
          this.meshes.set(m.name, m);
        }
        gltf.scene.updateMatrixWorld(true);
        this.scene.add(gltf.scene);
        this.dirty = true;
        return found.length;
      });
      p.catch(() => this.layerPromises.delete(key));
      this.layerPromises.set(key, p);
    }
    return this.layerPromises.get(key);
  }

  // fn(id, layer) -> boolean
  applyVisibility(fn) {
    for (const [id, m] of this.meshes) m.visible = fn(id, m.userData.layer);
    this.dirty = true;
  }

  // ---- highlight ----------------------------------------------------------
  // items: [{id, color}] ; replaces any previous highlight.
  setHighlight(items) {
    for (const h of this.highlighted) h.material = h.userData.baseMaterial;
    this.highlighted = [];
    for (const { id, color } of items) {
      const m = this.meshes.get(id);
      if (!m) continue;
      const key = `${m.userData.layer}|${color}`;
      if (!this.highlightMats.has(key)) {
        const mat = m.userData.baseMaterial.clone();
        // tint, not flat colour: the surface relief must stay readable
        mat.color = m.userData.baseMaterial.color.clone().lerp(new THREE.Color(color), 0.6);
        mat.emissive = new THREE.Color(color);
        mat.emissiveIntensity = 0.08;
        this.highlightMats.set(key, mat);
      }
      m.material = this.highlightMats.get(key);
      this.highlighted.push(m);
    }
    this.dirty = true;
  }

  // ---- pins ---------------------------------------------------------------
  // list: [{id, pos:[x,y,z]}]
  setPins(list, selectedId = null, radius = 0.004) {
    this.pins.clear();
    for (const p of list) {
      const sel = p.id === selectedId;
      const s = new THREE.Mesh(this.pinGeo, sel ? this.pinMatSel : this.pinMat);
      s.position.fromArray(p.pos);
      s.scale.setScalar(sel ? radius * 1.7 : radius);
      s.userData.pinId = p.id;
      this.pins.add(s);
    }
    this.dirty = true;
  }

  // ---- picking ------------------------------------------------------------
  ray(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  pickPin(clientX, clientY) {
    if (!this.pins.children.length) return null;
    this.ray(clientX, clientY);
    const hit = this.raycaster.intersectObjects(this.pins.children, false)[0];
    return hit ? { id: hit.object.userData.pinId, distance: hit.distance } : null;
  }

  // Returns {kind: 'pin'|'structure', id} or null.
  pick(clientX, clientY) {
    const pin = this.pickPin(clientX, clientY);
    this.ray(clientX, clientY);
    const visible = [];
    for (const m of this.meshes.values()) if (m.visible) visible.push(m);
    const hit = this.raycaster.intersectObjects(visible, false)[0];
    if (pin && (!hit || pin.distance <= hit.distance + 0.01)) return { kind: 'pin', id: pin.id };
    return hit ? { kind: 'structure', id: hit.object.name } : null;
  }

  // ---- geometry helpers ---------------------------------------------------
  boxOf(id) {
    const m = this.meshes.get(id);
    if (!m) return null;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    return m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
  }

  centerOf(id) {
    const b = this.boxOf(id);
    return b ? b.getCenter(new THREE.Vector3()) : null;
  }

  sizeOf(id) {
    const b = this.boxOf(id);
    return b ? b.getSize(new THREE.Vector3()).length() : 0;
  }

  // Screen position (CSS pixels inside the canvas parent) of a world point.
  project(pos) {
    const v = new THREE.Vector3().fromArray(pos).project(this.camera);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, inFront: v.z < 1 && v.z > -1 };
  }

  // True when a surface point faces the camera, judged against the centre of its structure.
  facesCamera(pos, structureId) {
    const c = this.centerOf(structureId);
    if (!c) return true;
    const p = new THREE.Vector3().fromArray(pos);
    return p.clone().sub(c).dot(this.camera.position.clone().sub(p)) > 0;
  }

  // ---- camera -------------------------------------------------------------
  flyTo(target, distance, dir = null, ms = 550) {
    const d = dir ? new THREE.Vector3().fromArray(dir).normalize()
                  : this.camera.position.clone().sub(this.controls.target).normalize();
    this.fly = { t0: performance.now(), ms, p0: this.camera.position.clone(), t0v: this.controls.target.clone(),
                 p1: target.clone().addScaledVector(d, distance), t1v: target.clone() };
  }

  fitDistance(size) {
    return Math.max(0.12, (size / 2) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.25);
  }

  flyToStructure(id, margin = 1) {
    const b = this.boxOf(id);
    if (!b) return;
    this.flyTo(b.getCenter(new THREE.Vector3()), this.fitDistance(b.getSize(new THREE.Vector3()).length()) * margin);
  }

  // Look at a surface point from outside the structure it belongs to.
  flyToPoint(pos, structureId) {
    const p = new THREE.Vector3().fromArray(pos);
    const c = this.centerOf(structureId);
    const size = this.sizeOf(structureId) || 0.3;
    let dir = c ? p.clone().sub(c) : null;
    const box = this.boxOf(structureId);
    if (dir && box) {
      // look at the point side-on: drop the part of the direction that runs along the bone's long axis
      const s = box.getSize(new THREE.Vector3());
      const long = s.x >= s.y && s.x >= s.z ? 'x' : (s.y >= s.z ? 'y' : 'z');
      const flat = dir.clone(); flat[long] = 0;
      if (flat.lengthSq() > 1e-6) dir = flat;
    }
    if (!dir || dir.lengthSq() < 1e-8) dir = this.camera.position.clone().sub(this.controls.target);
    dir.normalize();
    // keep some of the current viewing direction so the camera does not swing wildly
    const cur = this.camera.position.clone().sub(this.controls.target).normalize();
    dir.multiplyScalar(0.7).addScaledVector(cur, 0.3).normalize();
    this.flyTo(p, Math.max(0.1, this.fitDistance(size) * 0.55), dir.toArray());
  }

  setView(name) {
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.flyTo(this.controls.target.clone(), dist, VIEW_DIRS[name]);
  }

  reset() {
    this.fly = { t0: performance.now(), ms: 550, p0: this.camera.position.clone(), t0v: this.controls.target.clone(),
                 p1: HOME.pos.clone(), t1v: HOME.target.clone() };
  }
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}
