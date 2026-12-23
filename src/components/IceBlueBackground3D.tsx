import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function buildGlowSpriteCanvas(innerHex: string, midHex: string, outerRgba: string): HTMLCanvasElement {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.28, midHex);
  grad.addColorStop(0.7, outerRgba);
  grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function buildEduTextSprite(label: string, color = '#a5f3fc'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle holographic pill backing
  ctx.fillStyle = 'rgba(8, 28, 60, 0.32)';
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.28)';
  ctx.lineWidth = 2;
  const rx = 20;
  const ry = 18;
  const rw = canvas.width - 40;
  const rh = canvas.height - 36;
  ctx.beginPath();
  ctx.roundRect(rx, ry, rw, rh, 16);
  ctx.fill();
  ctx.stroke();

  ctx.font = '600 32px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(34, 211, 238, 0.65)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = color;
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 1);
  return canvas;
}

function buildEduIconSprite(kind: 'cap' | 'book' | 'atom' | 'brain'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  const cx = 80;
  const cy = 80;

  // Soft neon halo ring
  const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 68);
  glow.addColorStop(0, 'rgba(34, 211, 238, 0.20)');
  glow.addColorStop(0.6, 'rgba(56, 189, 248, 0.08)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 160, 160);

  ctx.strokeStyle = 'rgba(165, 243, 252, 0.9)';
  ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
  ctx.lineWidth = 3.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(34, 211, 238, 0.7)';
  ctx.shadowBlur = 10;

  if (kind === 'cap') {
    // Graduation cap diamond
    ctx.beginPath();
    ctx.moveTo(cx, 44);
    ctx.lineTo(126, 68);
    ctx.lineTo(cx, 92);
    ctx.lineTo(34, 68);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Base band
    ctx.beginPath();
    ctx.moveTo(52, 78);
    ctx.lineTo(52, 102);
    ctx.quadraticCurveTo(cx, 118, 108, 102);
    ctx.lineTo(108, 78);
    ctx.stroke();
    // Tassel
    ctx.beginPath();
    ctx.moveTo(126, 68);
    ctx.lineTo(126, 102);
    ctx.stroke();
  } else if (kind === 'book') {
    // Open book
    ctx.beginPath();
    ctx.moveTo(cx, 54);
    ctx.quadraticCurveTo(56, 44, 34, 52);
    ctx.lineTo(34, 108);
    ctx.quadraticCurveTo(58, 100, cx, 112);
    ctx.quadraticCurveTo(102, 100, 126, 108);
    ctx.lineTo(126, 52);
    ctx.quadraticCurveTo(104, 44, cx, 54);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, 54);
    ctx.lineTo(cx, 112);
    ctx.stroke();
  } else if (kind === 'atom') {
    // Atom orbitals
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Stylized AI neural brain cluster
    const pts = [
      [54, 56], [80, 44], [106, 56],
      [44, 82], [80, 78], [116, 82],
      [58, 108], [102, 108],
    ];
    const links = [
      [0, 1], [1, 2], [0, 3], [0, 4], [1, 4], [2, 4], [2, 5],
      [3, 4], [4, 5], [3, 6], [4, 6], [4, 7], [5, 7], [6, 7],
    ];
    ctx.lineWidth = 2.5;
    for (const [a, b] of links) {
      ctx.beginPath();
      ctx.moveTo(pts[a][0], pts[a][1]);
      ctx.lineTo(pts[b][0], pts[b][1]);
      ctx.stroke();
    }
    ctx.fillStyle = '#cffafe';
    for (const [x, y] of pts) {
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return canvas;
}

/**
 * Interactive Deep Navy + Ice Blue + Cyan 3D Educational Environment:
 * - Animated AI neural network constellation with traveling signal pulses
 * - Holographic vertex-displaced cyan/ice-blue light waves
 * - Subtle scrolling perspective horizon grid
 * - Floating translucent glass spheres, cubes, octahedra & icosahedra
 * - Crisp floating engineering/AI formulas, binary tokens, and academic icons
 * - Two-layer glowing starfield & mouse-reactive smooth parallax
 * Optimized for desktop/mobile, respects prefers-reduced-motion, zero per-frame allocations.
 */
export function IceBlueBackground3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareGl();
    const isCompact = (window.innerWidth || 1280) < 768;

    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 720;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x040b1a, 0.036);

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 80);
    camera.position.set(0, 0.5, 16);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !isCompact,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isCompact ? 1.5 : 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;
    pmrem.dispose();

    // Neon ice-blue & cyan lighting rig
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x071a38, 1.05);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xf0f9ff, 1.6);
    keyLight.position.set(8, 12, 12);
    scene.add(keyLight);
    const cyanPoint = new THREE.PointLight(0x22d3ee, 42, 46);
    cyanPoint.position.set(-9, 3, 7);
    scene.add(cyanPoint);
    const bluePoint = new THREE.PointLight(0x38bdf8, 38, 46);
    bluePoint.position.set(9, -2, 8);
    scene.add(bluePoint);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    // Shared glow sprite texture
    const starTex = new THREE.CanvasTexture(
      buildGlowSpriteCanvas('rgba(255,255,255,1)', 'rgba(125,211,252,0.85)', 'rgba(34,211,238,0.22)')
    );
    starTex.colorSpace = THREE.SRGBColorSpace;
    const nodeTex = new THREE.CanvasTexture(
      buildGlowSpriteCanvas('rgba(255,255,255,1)', 'rgba(103,232,249,0.95)', 'rgba(14,165,233,0.3)')
    );
    nodeTex.colorSpace = THREE.SRGBColorSpace;
    textures.push(starTex, nodeTex);

    // ---------------------------------------------------------
    // 1. Subtle moving perspective horizon grid
    // ---------------------------------------------------------
    const gridGroup = new THREE.Group();
    const gridSize = 48;
    const gridDiv = isCompact ? 16 : 24;
    const gridGeo = new THREE.BufferGeometry();
    const gridVerts: number[] = [];
    const half = gridSize / 2;
    const step = gridSize / gridDiv;
    for (let i = 0; i <= gridDiv; i++) {
      const p = -half + i * step;
      // Parallel to X
      gridVerts.push(-half, 0, p, half, 0, p);
      // Parallel to Z
      gridVerts.push(p, 0, -half, p, 0, half);
    }
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const gridLines = new THREE.LineSegments(gridGeo, gridMat);
    gridGroup.add(gridLines);
    gridGroup.position.set(0, -7.2, -8);
    scene.add(gridGroup);
    geometries.push(gridGeo);
    materials.push(gridMat);

    // ---------------------------------------------------------
    // 2. Holographic animated light waves (vertex-displaced ribbons)
    // ---------------------------------------------------------
    const waveSegX = isCompact || isSoftwareGl ? 36 : 56;
    const waveSegY = isCompact || isSoftwareGl ? 8 : 12;
    const waveGeo1 = new THREE.PlaneGeometry(46, 12, waveSegX, waveSegY);
    const waveMat1 = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.085,
      depthWrite: false,
    });
    const waveMesh1 = new THREE.Mesh(waveGeo1, waveMat1);
    waveMesh1.rotation.x = -Math.PI * 0.41;
    waveMesh1.position.set(0, -4.6, -13);
    scene.add(waveMesh1);

    const waveGeo2 = new THREE.PlaneGeometry(42, 10, waveSegX, waveSegY);
    const waveMat2 = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      wireframe: true,
      transparent: true,
      opacity: 0.065,
      depthWrite: false,
    });
    const waveMesh2 = new THREE.Mesh(waveGeo2, waveMat2);
    waveMesh2.rotation.x = Math.PI * 0.44;
    waveMesh2.position.set(0, 5.8, -17);
    scene.add(waveMesh2);
    geometries.push(waveGeo1, waveGeo2);
    materials.push(waveMat1, waveMat2);

    const wavePos1 = waveGeo1.attributes.position as THREE.BufferAttribute;
    const wavePos2 = waveGeo2.attributes.position as THREE.BufferAttribute;
    const waveBase1 = new Float32Array(wavePos1.array as Float32Array);
    const waveBase2 = new Float32Array(wavePos2.array as Float32Array);

    // ---------------------------------------------------------
    // 3. Animated AI Neural Network (interconnected nodes + signal pulses)
    // ---------------------------------------------------------
    const nodeCount = isCompact ? 18 : isSoftwareGl ? 24 : 38;
    const nodePositions = new Float32Array(nodeCount * 3);
    const nodeBases: Array<{ x: number; y: number; z: number; px: number; py: number; speed: number }> = [];

    for (let i = 0; i < nodeCount; i++) {
      // Favor periphery & mid-depth so text stays ultra readable
      const angle = (i / nodeCount) * Math.PI * 2;
      const radiusX = 5.5 + (i % 5) * 2.15;
      const radiusY = 2.6 + ((i * 3) % 5) * 1.1;
      const x = Math.cos(angle) * radiusX + ((i % 2 === 0 ? 1 : -1) * 0.6);
      const y = Math.sin(angle) * radiusY;
      const z = -4.5 - (i % 6) * 2.1;
      nodePositions[i * 3] = x;
      nodePositions[i * 3 + 1] = y;
      nodePositions[i * 3 + 2] = z;
      nodeBases.push({
        x,
        y,
        z,
        px: i * 0.73,
        py: i * 1.19,
        speed: 0.25 + (i % 4) * 0.08,
      });
    }

    const nodeGeo = new THREE.BufferGeometry();
    const nodeAttr = new THREE.BufferAttribute(nodePositions, 3);
    nodeGeo.setAttribute('position', nodeAttr);
    const nodeMat = new THREE.PointsMaterial({
      map: nodeTex,
      color: 0xe0f2fe,
      size: isCompact ? 0.42 : 0.52,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const nodePoints = new THREE.Points(nodeGeo, nodeMat);
    scene.add(nodePoints);
    geometries.push(nodeGeo);
    materials.push(nodeMat);

    // Pre-compute edges between nearby nodes
    const edges: Array<[number, number]> = [];
    const maxDistSq = isCompact ? 48 : 56;
    for (let i = 0; i < nodeCount; i++) {
      let links = 0;
      for (let j = i + 1; j < nodeCount && links < 3; j++) {
        const dx = nodeBases[i].x - nodeBases[j].x;
        const dy = nodeBases[i].y - nodeBases[j].y;
        const dz = nodeBases[i].z - nodeBases[j].z;
        if (dx * dx + dy * dy + dz * dz < maxDistSq) {
          edges.push([i, j]);
          links++;
        }
      }
    }

    const edgePositions = new Float32Array(edges.length * 6);
    const edgeGeo = new THREE.BufferGeometry();
    const edgeAttr = new THREE.BufferAttribute(edgePositions, 3);
    edgeGeo.setAttribute('position', edgeAttr);
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
    scene.add(edgeLines);
    geometries.push(edgeGeo);
    materials.push(edgeMat);

    // Signal pulses traveling along neural edges
    const pulseCount = Math.min(edges.length, isCompact ? 10 : isSoftwareGl ? 14 : 24);
    const pulsePositions = new Float32Array(pulseCount * 3);
    const pulseState = Array.from({ length: pulseCount }, (_, i) => ({
      edgeIdx: i % Math.max(1, edges.length),
      t: (i * 0.27) % 1,
      speed: 0.22 + (i % 4) * 0.08,
    }));
    const pulseGeo = new THREE.BufferGeometry();
    const pulseAttr = new THREE.BufferAttribute(pulsePositions, 3);
    pulseGeo.setAttribute('position', pulseAttr);
    const pulseMat = new THREE.PointsMaterial({
      map: nodeTex,
      color: 0xffffff,
      size: 0.34,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pulsePoints = new THREE.Points(pulseGeo, pulseMat);
    if (edges.length > 0) scene.add(pulsePoints);
    geometries.push(pulseGeo);
    materials.push(pulseMat);

    // ---------------------------------------------------------
    // 4. Floating glass geometric objects (spheres, cubes, octahedra, icosahedra)
    // ---------------------------------------------------------
    const sphereGeo = new THREE.SphereGeometry(0.72, 24, 18);
    const cubeGeo = new THREE.BoxGeometry(0.95, 0.95, 0.95);
    const octaGeo = new THREE.OctahedronGeometry(0.78, 0);
    const icoGeo = new THREE.IcosahedronGeometry(0.82, 0);
    const cubeWire = new THREE.EdgesGeometry(cubeGeo);
    const octaWire = new THREE.EdgesGeometry(octaGeo);
    const icoWire = new THREE.EdgesGeometry(icoGeo);
    const ringGeo = new THREE.TorusGeometry(1.05, 0.02, 8, 48);
    geometries.push(sphereGeo, cubeGeo, octaGeo, icoGeo, cubeWire, octaWire, icoWire, ringGeo);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      metalness: 0.14,
      roughness: 0.12,
      transparent: true,
      opacity: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      depthWrite: false,
    });
    const neonWireMat = new THREE.LineBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.56,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.34,
    });
    materials.push(glassMat, neonWireMat, ringMat);

    interface FloatSolid {
      group: THREE.Group;
      baseX: number;
      baseY: number;
      ampY: number;
      speedY: number;
      rotX: number;
      rotY: number;
      phase: number;
    }

    const solids: FloatSolid[] = [];
    const solidCount = isCompact ? 6 : isSoftwareGl ? 8 : 12;
    for (let i = 0; i < solidCount; i++) {
      const group = new THREE.Group();
      const kind = i % 4;
      if (kind === 0) {
        group.add(new THREE.Mesh(sphereGeo, glassMat));
        const r = new THREE.Mesh(ringGeo, ringMat);
        r.rotation.x = Math.PI * 0.38;
        group.add(r);
      } else if (kind === 1) {
        group.add(new THREE.Mesh(cubeGeo, glassMat));
        group.add(new THREE.LineSegments(cubeWire, neonWireMat));
      } else if (kind === 2) {
        group.add(new THREE.Mesh(octaGeo, glassMat));
        group.add(new THREE.LineSegments(octaWire, neonWireMat));
      } else {
        group.add(new THREE.Mesh(icoGeo, glassMat));
        group.add(new THREE.LineSegments(icoWire, neonWireMat));
      }

      const scale = 0.62 + ((i * 29) % 100) / 140;
      group.scale.setScalar(scale);

      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * ((isCompact ? 4.2 : 6.4) + (i % 4) * 2.0);
      const by = -5.4 + ((i * 3.2) % 11.2);
      const bz = -2.2 - (i % 5) * 2.1;
      group.position.set(bx, by, bz);
      group.rotation.set(i * 0.4, i * 0.8, i * 0.25);
      scene.add(group);

      solids.push({
        group,
        baseX: bx,
        baseY: by,
        ampY: 0.38 + (i % 3) * 0.16,
        speedY: 0.3 + (i % 4) * 0.08,
        rotX: 0.07 + (i % 3) * 0.04,
        rotY: 0.1 + (i % 4) * 0.035,
        phase: i * 1.07,
      });
    }

    // ---------------------------------------------------------
    // 5. Floating educational formulas, binary tokens & academic icons
    // ---------------------------------------------------------
    const formulas = [
      '∇L(θ)',
      'f(x)=σ(z)',
      'E = mc²',
      '∑ xᵢwᵢ+b',
      'O(n log n)',
      'def ai():',
      '0101 1010',
      'P(A|B)',
      'λx.x',
      'import ml',
    ];
    const iconKinds: Array<'cap' | 'book' | 'atom' | 'brain'> = ['brain', 'atom', 'cap', 'book'];

    interface EduSprite {
      sprite: THREE.Sprite;
      baseX: number;
      baseY: number;
      amp: number;
      speed: number;
      phase: number;
    }

    const eduSprites: EduSprite[] = [];
    const formulaLimit = isCompact ? 5 : isSoftwareGl ? 6 : formulas.length;
    for (let i = 0; i < formulaLimit; i++) {
      const tex = new THREE.CanvasTexture(
        buildEduTextSprite(formulas[i], i % 2 === 0 ? '#a5f3fc' : '#e0f2fe')
      );
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      textures.push(tex);
      materials.push(mat);

      const sprite = new THREE.Sprite(mat);
      const scale = 1.9 + (i % 3) * 0.35;
      sprite.scale.set(scale, scale * (96 / 256), 1);

      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * ((isCompact ? 3.8 : 6.2) + (i % 4) * 2.1);
      const by = -5.6 + ((i * 2.4) % 11.4);
      const bz = -3.8 - (i % 5) * 1.8;
      sprite.position.set(bx, by, bz);
      scene.add(sprite);

      eduSprites.push({
        sprite,
        baseX: bx,
        baseY: by,
        amp: 0.35 + (i % 3) * 0.14,
        speed: 0.28 + (i % 4) * 0.06,
        phase: i * 1.4,
      });
    }

    const iconLimit = isCompact ? 2 : iconKinds.length;
    for (let i = 0; i < iconLimit; i++) {
      const tex = new THREE.CanvasTexture(buildEduIconSprite(iconKinds[i]));
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      textures.push(tex);
      materials.push(mat);

      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(1.55, 1.55, 1);

      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * (isCompact ? 4.6 : 9.4 + (i % 2) * 1.8);
      const by = i < 2 ? 3.6 - i * 0.9 : -3.4 + (i - 2) * 1.1;
      const bz = -4.8 - i * 1.3;
      sprite.position.set(bx, by, bz);
      scene.add(sprite);

      eduSprites.push({
        sprite,
        baseX: bx,
        baseY: by,
        amp: 0.42,
        speed: 0.24 + i * 0.05,
        phase: i * 2.1,
      });
    }

    // ---------------------------------------------------------
    // 6. Glowing starfield & drifting ice-blue digital particles
    // ---------------------------------------------------------
    const starCount = isCompact ? 95 : isSoftwareGl ? 130 : 240;
    const starPositions = new Float32Array(starCount * 3);
    const starSpeeds = new Float32Array(starCount);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 44;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 26;
      starPositions[i * 3 + 2] = -2 - Math.random() * 24;
      starSpeeds[i] = 0.08 + Math.random() * 0.22;
    }
    const starGeo = new THREE.BufferGeometry();
    const starAttr = new THREE.BufferAttribute(starPositions, 3);
    starGeo.setAttribute('position', starAttr);
    const starMat = new THREE.PointsMaterial({
      map: starTex,
      color: 0xe0f2fe,
      size: 0.24,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);
    geometries.push(starGeo);
    materials.push(starMat);

    // Interactive gentle pointer parallax
    let targetMouseX = 0;
    let targetMouseY = 0;
    const onPointerMove = (e: PointerEvent) => {
      targetMouseX = (e.clientX / (window.innerWidth || 1) - 0.5) * 1.4;
      targetMouseY = (e.clientY / (window.innerHeight || 1) - 0.5) * -0.85;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let disposed = false;
    let frameId = 0;
    let elapsed = 0;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 90);
        }
      };
      frameId = window.setTimeout(poll, 8);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      // Smooth pointer parallax on camera
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetMouseX, 2.0, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 0.5 + targetMouseY, 2.0, dt);
      camera.lookAt(0, 0, -6);

      // Gentle dynamic neon lighting sway
      cyanPoint.position.x = -9 + Math.sin(elapsed * 0.28) * 2.8;
      cyanPoint.position.y = 3 + Math.cos(elapsed * 0.22) * 1.8;
      bluePoint.position.x = 9 + Math.cos(elapsed * 0.24) * 2.6;

      // Scrolling horizon grid
      gridLines.position.z = (elapsed * 0.65) % step;

      // Holographic light wave displacement (zero allocation)
      const wArr1 = wavePos1.array as Float32Array;
      for (let i = 0; i < wavePos1.count; i++) {
        const i3 = i * 3;
        const bx = waveBase1[i3];
        const by = waveBase1[i3 + 1];
        wArr1[i3 + 2] =
          Math.sin(bx * 0.22 + elapsed * 0.7) * 0.75 +
          Math.cos(by * 0.35 + elapsed * 0.5) * 0.45;
      }
      wavePos1.needsUpdate = true;

      const wArr2 = wavePos2.array as Float32Array;
      for (let i = 0; i < wavePos2.count; i++) {
        const i3 = i * 3;
        const bx = waveBase2[i3];
        const by = waveBase2[i3 + 1];
        wArr2[i3 + 2] =
          Math.cos(bx * 0.19 - elapsed * 0.55) * 0.65 +
          Math.sin(by * 0.3 + elapsed * 0.42) * 0.4;
      }
      wavePos2.needsUpdate = true;

      // AI Neural Network nodes gently breathing
      const nArr = nodeAttr.array as Float32Array;
      for (let i = 0; i < nodeCount; i++) {
        const nb = nodeBases[i];
        const i3 = i * 3;
        nArr[i3] = nb.x + Math.cos(elapsed * nb.speed + nb.px) * 0.28;
        nArr[i3 + 1] = nb.y + Math.sin(elapsed * nb.speed + nb.py) * 0.28;
      }
      nodeAttr.needsUpdate = true;

      // Neural network edges track nodes
      const eArr = edgeAttr.array as Float32Array;
      for (let i = 0; i < edges.length; i++) {
        const [a, b] = edges[i];
        const a3 = a * 3;
        const b3 = b * 3;
        const o = i * 6;
        eArr[o] = nArr[a3];
        eArr[o + 1] = nArr[a3 + 1];
        eArr[o + 2] = nArr[a3 + 2];
        eArr[o + 3] = nArr[b3];
        eArr[o + 4] = nArr[b3 + 1];
        eArr[o + 5] = nArr[b3 + 2];
      }
      edgeAttr.needsUpdate = true;

      // Synaptic signal pulses gliding along neural edges
      if (edges.length > 0) {
        const pArr = pulseAttr.array as Float32Array;
        for (let i = 0; i < pulseCount; i++) {
          const ps = pulseState[i];
          ps.t += ps.speed * dt;
          if (ps.t >= 1) {
            ps.t = 0;
            ps.edgeIdx = (ps.edgeIdx + 3) % edges.length;
          }
          const [a, b] = edges[ps.edgeIdx];
          const a3 = a * 3;
          const b3 = b * 3;
          const t = ps.t;
          pArr[i * 3] = nArr[a3] + (nArr[b3] - nArr[a3]) * t;
          pArr[i * 3 + 1] = nArr[a3 + 1] + (nArr[b3 + 1] - nArr[a3 + 1]) * t;
          pArr[i * 3 + 2] = nArr[a3 + 2] + (nArr[b3 + 2] - nArr[a3 + 2]) * t;
        }
        pulseAttr.needsUpdate = true;
      }

      // Floating glass educational solids
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        s.group.position.y = s.baseY + Math.sin(elapsed * s.speedY + s.phase) * s.ampY;
        s.group.position.x = s.baseX + Math.cos(elapsed * 0.2 + s.phase) * 0.22;
        s.group.rotation.x += s.rotX * dt;
        s.group.rotation.y += s.rotY * dt;
      }

      // Floating educational formulas & icons
      for (let i = 0; i < eduSprites.length; i++) {
        const es = eduSprites[i];
        es.sprite.position.y = es.baseY + Math.sin(elapsed * es.speed + es.phase) * es.amp;
        es.sprite.position.x = es.baseX + Math.cos(elapsed * 0.18 + es.phase) * 0.16;
      }

      // Starfield drift
      const sArr = starAttr.array as Float32Array;
      for (let i = 0; i < starCount; i++) {
        const i3 = i * 3;
        sArr[i3 + 1] += starSpeeds[i] * dt;
        if (sArr[i3 + 1] > 13.5) sArr[i3 + 1] = -13.5;
      }
      starAttr.needsUpdate = true;

      renderer.render(scene, camera);

      if (reducedMotion) return;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden"
    />
  );
}

export default IceBlueBackground3D;
