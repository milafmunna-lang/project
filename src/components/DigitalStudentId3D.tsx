import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import QRCode from 'qrcode';
import { RotateCw, Download, ShieldCheck, ShieldAlert, Pause, Play } from 'lucide-react';
import type { UserProfile } from '../types';
import { getInitials } from '../lib/api';

interface DigitalStudentId3DProps {
  user: UserProfile;
}

type CardTheme = 'violet' | 'slate' | 'gold';

interface ThemePalette {
  gradA: string;
  gradB: string;
  accentHex: string;
  accentSecondaryHex: string;
  coreHex: string;
  rimHex: number;
  primaryColor: number;
  secondaryColor: number;
  coreColor: number;
  bgHex: number;
  cssGlowA: string;
  cssGlowB: string;
}

function getThemePalette(theme: CardTheme): ThemePalette {
  if (theme === 'gold') {
    return {
      gradA: '#F59E0B',
      gradB: '#B45309',
      accentHex: '#F59E0B',
      accentSecondaryHex: '#FB7185',
      coreHex: '#FEF08A',
      rimHex: 0xd97706,
      primaryColor: 0xf59e0b,
      secondaryColor: 0xfb7185,
      coreColor: 0xfef08a,
      bgHex: 0x0f0906,
      cssGlowA: 'rgba(245, 158, 11, 0.24)',
      cssGlowB: 'rgba(251, 113, 133, 0.14)',
    };
  }
  if (theme === 'slate') {
    return {
      gradA: '#38BDF8',
      gradB: '#475569',
      accentHex: '#38BDF8',
      accentSecondaryHex: '#94A3B8',
      coreHex: '#E0F2FE',
      rimHex: 0x64748b,
      primaryColor: 0x38bdf8,
      secondaryColor: 0x94a3b8,
      coreColor: 0xe0f2fe,
      bgHex: 0x060d1c,
      cssGlowA: 'rgba(56, 189, 248, 0.22)',
      cssGlowB: 'rgba(148, 163, 184, 0.14)',
    };
  }
  return {
    gradA: '#8B5CF6',
    gradB: '#4F46E5',
    accentHex: '#8B5CF6',
    accentSecondaryHex: '#38BDF8',
    coreHex: '#DDD6FE',
    rimHex: 0x7c3aed,
    primaryColor: 0x8b5cf6,
    secondaryColor: 0x38bdf8,
    coreColor: 0xc4b5fd,
    bgHex: 0x060918,
    cssGlowA: 'rgba(139, 92, 246, 0.26)',
    cssGlowB: 'rgba(56, 189, 248, 0.14)',
  };
}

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

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function buildRadiationHaloCanvas(): HTMLCanvasElement {
  const size = 1024;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Soft outer plasma bloom
  const glow = ctx.createRadialGradient(half, half, 40, half, half, half);
  glow.addColorStop(0, 'rgba(255,255,255,0.68)');
  glow.addColorStop(0.24, 'rgba(255,255,255,0.28)');
  glow.addColorStop(0.55, 'rgba(255,255,255,0.08)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Concentric calibration rings
  const ringRadii = [210, 290, 368, 438];
  ringRadii.forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = i === 1 ? 3 : 1.5;
    if (i === 2) ctx.setLineDash([18, 14]);
    else if (i === 3) ctx.setLineDash([4, 10]);
    else ctx.setLineDash([]);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Orbit arcs for visual asymmetry
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(half, half, 326, -0.5, 0.75);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(half, half, 326, Math.PI - 0.65, Math.PI + 0.55);
  ctx.stroke();

  // Radial calibration tick marks
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const major = i % 4 === 0;
    const r0 = major ? 388 : 400;
    const r1 = major ? 420 : 412;
    ctx.strokeStyle = major ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = major ? 2.5 : 1.25;
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(a) * r0, half + Math.sin(a) * r0);
    ctx.lineTo(half + Math.cos(a) * r1, half + Math.sin(a) * r1);
    ctx.stroke();
  }

  return canvas;
}

function buildRadiationBeamsCanvas(): HTMLCanvasElement {
  const size = 1024;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const count = 18;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const spread = i % 3 === 0 ? 0.08 : 0.04;
    const len = i % 2 === 0 ? half * 0.96 : half * 0.72;
    const grad = ctx.createRadialGradient(half, half, 70, half, half, len);
    grad.addColorStop(0, 'rgba(255,255,255,0.34)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');

    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, len, angle - spread, angle + spread);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
  }

  return canvas;
}

function buildEmitterPadCanvas(): HTMLCanvasElement {
  const size = 512;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const core = ctx.createRadialGradient(half, half, 12, half, half, half);
  core.addColorStop(0, 'rgba(255,255,255,0.85)');
  core.addColorStop(0.18, 'rgba(255,255,255,0.42)');
  core.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  [86, 138, 192, 232].forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 1 ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = idx === 0 ? 4 : 2;
    if (idx === 2) ctx.setLineDash([16, 12]);
    else ctx.setLineDash([]);
    ctx.stroke();
  });

  return canvas;
}

function buildParticleSpriteCanvas(): HTMLCanvasElement {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.15)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function buildCardFrontCanvas(user: UserProfile, accentTheme: CardTheme): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;
  const pal = getThemePalette(accentTheme);

  // Background deep gradient
  const grad = ctx.createLinearGradient(0, 0, 1024, 640);
  grad.addColorStop(0, '#091026');
  grad.addColorStop(0.52, '#111A3B');
  grad.addColorStop(1, accentTheme === 'gold' ? '#2A180B' : accentTheme === 'slate' ? '#0D2238' : '#1E1542');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 640);

  // Subtle geometric diagonal sheen lines
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 2;
  for (let i = -300; i < 1200; i += 46) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 260, 640);
    ctx.stroke();
  }

  // Holographic radiation arcs emanating from top-right core
  const radX = 875;
  const radY = 185;
  const orb = ctx.createRadialGradient(radX, radY, 18, radX, radY, 410);
  orb.addColorStop(0, accentTheme === 'gold' ? 'rgba(245,158,11,0.34)' : accentTheme === 'slate' ? 'rgba(56,189,248,0.28)' : 'rgba(139,92,246,0.36)');
  orb.addColorStop(0.45, accentTheme === 'gold' ? 'rgba(251,113,133,0.12)' : 'rgba(56,189,248,0.10)');
  orb.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, 1024, 640);

  ctx.save();
  ctx.strokeStyle = accentTheme === 'gold' ? 'rgba(254,240,138,0.14)' : accentTheme === 'slate' ? 'rgba(186,230,253,0.14)' : 'rgba(196,181,253,0.15)';
  ctx.lineWidth = 1.5;
  [120, 195, 270, 355].forEach((r, idx) => {
    ctx.beginPath();
    if (idx % 2 === 1) ctx.setLineDash([12, 10]);
    else ctx.setLineDash([]);
    ctx.arc(radX, radY, r, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.setLineDash([]);
  ctx.restore();

  // Accent top ribbon
  const rib = ctx.createLinearGradient(0, 0, 1024, 0);
  rib.addColorStop(0, pal.gradA);
  rib.addColorStop(0.55, pal.accentSecondaryHex);
  rib.addColorStop(1, pal.gradB);
  ctx.fillStyle = rib;
  ctx.fillRect(0, 0, 1024, 14);

  // Subtle corner framing reticles
  ctx.strokeStyle = pal.coreHex;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 2;
  const bl = 26;
  const corners = [
    [26, 36, 1, 1],
    [998, 36, -1, 1],
    [26, 608, 1, -1],
    [998, 608, -1, -1],
  ];
  corners.forEach(([cx, cy, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * bl);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * bl, cy);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // Header brand
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 38px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('StudyAI', 54, 88);

  ctx.fillStyle = 'rgba(203,213,225,0.85)';
  ctx.font = '500 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText(user.college_name || 'StudyAI Smart Campus', 54, 122);

  // Verification label top right
  const statusLabel =
    user.verification_status === 'verified'
      ? 'VERIFIED RECORD'
      : user.verification_status === 'demo'
        ? 'DEMO SAMPLE ID'
        : user.verification_status === 'pending_verification'
          ? 'PENDING VERIFICATION'
          : 'UNVERIFIED PROFILE';
  ctx.textAlign = 'right';
  ctx.fillStyle =
    user.verification_status === 'verified'
      ? '#6EE7B7'
      : user.verification_status === 'demo'
        ? '#FCD34D'
        : '#CBD5E1';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(statusLabel, 970, 84);
  ctx.fillStyle = 'rgba(148,163,184,0.8)';
  ctx.font = '400 17px "DM Sans", system-ui, sans-serif';
  ctx.fillText('DIGITAL IDENTITY CARD', 970, 114);
  ctx.textAlign = 'left';

  // Hairline divider
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(54, 152);
  ctx.lineTo(970, 152);
  ctx.stroke();

  // Avatar monogram block with glow halo
  roundedRectPath(ctx, 54, 198, 178, 212, 22);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fill();
  ctx.strokeStyle = pal.gradA;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#F1F5F9';
  ctx.font = 'bold 64px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(getInitials(user.name), 143, 326);
  ctx.textAlign = 'left';

  // Name & Academic details
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(user.name, 274, 246);

  ctx.fillStyle = pal.coreHex;
  ctx.font = '600 22px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`${user.course || 'B.Tech'} · ${user.branch || 'CSE'}`, 274, 286);

  const fields = [
    ['ROLL NUMBER', user.roll_number || 'Not Assigned'],
    ['DEPARTMENT', user.department || 'Computer Science & Engineering'],
    ['YEAR / SEMESTER', `${user.academic_year || '—'} · Sem ${user.semester || 1}`],
    ['UNIVERSITY', user.university_name || 'National Digital Technical University'],
  ];

  const fy = 342;
  fields.forEach(([label, val], idx) => {
    const col = idx % 2 === 0 ? 274 : 620;
    const row = fy + Math.floor(idx / 2) * 86;
    ctx.fillStyle = 'rgba(148,163,184,0.85)';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(label, col, row);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 21px "DM Sans", system-ui, sans-serif';
    ctx.fillText(String(val).slice(0, 26), col, row + 30);
  });

  // Footer strip
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.moveTo(54, 536);
  ctx.lineTo(970, 536);
  ctx.stroke();

  ctx.fillStyle = 'rgba(148,163,184,0.92)';
  ctx.font = '500 17px "JetBrains Mono", monospace';
  ctx.fillText(`ID CODE: ${user.digital_id_code || 'PENDING'}`, 54, 584);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 17px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`ADMISSION ${user.admission_year || 2026} · ${user.role.toUpperCase()}`, 970, 584);
  ctx.textAlign = 'left';

  return canvas;
}

async function buildCardBackCanvas(user: UserProfile): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 1024, 640);
  grad.addColorStop(0, '#0B122A');
  grad.addColorStop(1, '#1A133A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 640);

  // Magnetic security band look
  ctx.fillStyle = '#050812';
  ctx.fillRect(0, 58, 1024, 84);
  ctx.fillStyle = 'rgba(139,92,246,0.45)';
  ctx.fillRect(0, 142, 1024, 4);

  // QR block
  const qrPayload = JSON.stringify({
    platform: 'StudyAI',
    code: user.digital_id_code || `STU-${user.id}`,
    roll: user.roll_number || 'N/A',
    status: user.verification_status,
  });
  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    width: 300,
    margin: 1,
    color: { dark: '#0B122A', light: '#FFFFFF' },
  });
  const img = new Image();
  await new Promise<void>((resolve) => {
    img.onload = () => resolve();
    img.src = qrDataUrl;
  });

  roundedRectPath(ctx, 64, 204, 300, 300, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.drawImage(img, 80, 220, 268, 268);

  // Right-side policy details
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Campus Verification Pass', 420, 250);

  ctx.fillStyle = 'rgba(203,213,225,0.88)';
  ctx.font = '400 20px "DM Sans", system-ui, sans-serif';
  const lines = [
    'Scan this verification QR code at authorized StudyAI',
    'campus checkpoints or library desks. Individual contact',
    'details and private records are never encoded directly.',
    '',
    `Holder Status: ${user.verification_status.replace('_', ' ').toUpperCase()}`,
    `DigiLocker Link: ${user.digilocker_status.replace('_', ' ').toUpperCase()}`,
    `Verification Hash: ${user.digital_id_code || 'PENDING'}`,
  ];
  lines.forEach((line, idx) => {
    ctx.fillText(line, 420, 304 + idx * 36);
  });

  ctx.fillStyle = 'rgba(148,163,184,0.75)';
  ctx.font = '400 16px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    'Note: Profiles marked Pending Verification, Unverified, or Demo Sample are not officially issued college ID cards.',
    64,
    582
  );

  return canvas;
}

export function DigitalStudentId3D({ user }: DigitalStudentId3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [theme, setTheme] = useState<CardTheme>('violet');
  const [motionPaused, setMotionPaused] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const flippedRef = useRef(flipped);
  const themeRef = useRef(theme);
  const motionPausedRef = useRef(motionPaused);
  const frontCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Refs updated live when theme switches (no WebGL teardown)
  const frontTexRef = useRef<THREE.CanvasTexture | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rimMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const edgeGlowMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const beamsMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const orbitAMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const orbitBMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const nodeMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const emitterMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const particleMatRef = useRef<THREE.PointsMaterial | null>(null);
  const waveMatsRef = useRef<THREE.MeshBasicMaterial[]>([]);

  useEffect(() => {
    flippedRef.current = flipped;
  }, [flipped]);

  useEffect(() => {
    motionPausedRef.current = motionPaused;
  }, [motionPaused]);

  useEffect(() => {
    themeRef.current = theme;
    const pal = getThemePalette(theme);
    if (frontTexRef.current) {
      const next = buildCardFrontCanvas(user, theme);
      frontCanvasRef.current = next;
      frontTexRef.current.image = next;
      frontTexRef.current.needsUpdate = true;
    }
    if (sceneRef.current) {
      (sceneRef.current.background as THREE.Color).setHex(pal.bgHex);
      if (sceneRef.current.fog instanceof THREE.FogExp2) {
        sceneRef.current.fog.color.setHex(pal.bgHex);
      }
    }
    rimMatRef.current?.color.setHex(pal.rimHex);
    rimLightRef.current?.color.setHex(pal.primaryColor);
    edgeGlowMatRef.current?.color.setHex(pal.coreColor);
    haloMatRef.current?.color.setHex(pal.primaryColor);
    beamsMatRef.current?.color.setHex(pal.secondaryColor);
    orbitAMatRef.current?.color.setHex(pal.primaryColor);
    orbitBMatRef.current?.color.setHex(pal.secondaryColor);
    nodeMatRef.current?.color.setHex(pal.coreColor);
    emitterMatRef.current?.color.setHex(pal.primaryColor);
    particleMatRef.current?.color.setHex(pal.coreColor);
    waveMatsRef.current.forEach((m, i) => {
      m.color.setHex(i % 2 === 0 ? pal.primaryColor : pal.secondaryColor);
    });
  }, [theme, user]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const pal = getThemePalette(themeRef.current);
    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 720;
    const height = container.clientHeight || 440;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(pal.bgHex);
    scene.fog = new THREE.FogExp2(pal.bgHex, 0.045);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);
    camera.position.set(0, 0.35, 8.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3-point warm key + cool hemisphere + reactive colored rim
    const hemi = new THREE.HemisphereLight(0xa5b4fc, 0x0f172a, 1.15);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff4e6, 2.2);
    key.position.set(4, 5, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(pal.primaryColor, 2.0);
    rim.position.set(-5, -1.5, -3.5);
    rimLightRef.current = rim;
    scene.add(rim);

    // Track disposable resources created in this effect
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t);
      return t;
    };

    // ------------------------------------------------------------
    // 1. ANTIGRAVITY RADIATION HALO & ROTATING BEAM BACKDROP
    // ------------------------------------------------------------
    const haloTex = trackTex(new THREE.CanvasTexture(buildRadiationHaloCanvas()));
    haloTex.colorSpace = THREE.SRGBColorSpace;
    const haloGeo = trackGeo(new THREE.PlaneGeometry(10.6, 10.6));
    const haloMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: haloTex,
        color: pal.primaryColor,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    haloMatRef.current = haloMat;
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.set(0, 0.1, -2.5);
    scene.add(haloMesh);

    const beamsTex = trackTex(new THREE.CanvasTexture(buildRadiationBeamsCanvas()));
    beamsTex.colorSpace = THREE.SRGBColorSpace;
    const beamsGeo = trackGeo(new THREE.PlaneGeometry(9.8, 9.8));
    const beamsMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: beamsTex,
        color: pal.secondaryColor,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    beamsMatRef.current = beamsMat;
    const beamsMesh = new THREE.Mesh(beamsGeo, beamsMat);
    beamsMesh.position.set(0, 0.1, -2.25);
    scene.add(beamsMesh);

    // ------------------------------------------------------------
    // 2. ORBITAL ENERGY RINGS & NODES FRAMING THE CARD
    // ------------------------------------------------------------
    const orbitGroup = new THREE.Group();
    orbitGroup.position.y = 0.08;
    scene.add(orbitGroup);

    const orbitAGeo = trackGeo(new THREE.TorusGeometry(3.08, 0.016, 12, 120));
    const orbitAMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: pal.primaryColor,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    orbitAMatRef.current = orbitAMat;
    const orbitA = new THREE.Mesh(orbitAGeo, orbitAMat);
    orbitA.rotation.set(Math.PI * 0.41, 0.24, 0.15);
    orbitGroup.add(orbitA);

    const orbitBGeo = trackGeo(new THREE.TorusGeometry(3.62, 0.012, 12, 120));
    const orbitBMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: pal.secondaryColor,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    orbitBMatRef.current = orbitBMat;
    const orbitB = new THREE.Mesh(orbitBGeo, orbitBMat);
    orbitB.rotation.set(-Math.PI * 0.36, -0.35, 0.4);
    orbitGroup.add(orbitB);

    const nodeGeo = trackGeo(new THREE.SphereGeometry(0.055, 16, 16));
    const nodeMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: pal.coreColor,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    nodeMatRef.current = nodeMat;

    [
      { ring: orbitA, radius: 3.08, angle: 0.4 },
      { ring: orbitA, radius: 3.08, angle: Math.PI + 0.4 },
      { ring: orbitB, radius: 3.62, angle: 1.2 },
      { ring: orbitB, radius: 3.62, angle: Math.PI + 1.2 },
    ].forEach(({ ring, radius, angle }) => {
      const node = new THREE.Mesh(nodeGeo, nodeMat);
      node.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
      ring.add(node);
    });

    // ------------------------------------------------------------
    // 3. ANTIGRAVITY EMITTER PAD & EXPANDING LEVITATION WAVES
    // ------------------------------------------------------------
    const emitterTex = trackTex(new THREE.CanvasTexture(buildEmitterPadCanvas()));
    emitterTex.colorSpace = THREE.SRGBColorSpace;
    const emitterGeo = trackGeo(new THREE.PlaneGeometry(5.8, 5.8));
    const emitterMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: emitterTex,
        color: pal.primaryColor,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    emitterMatRef.current = emitterMat;
    const emitterMesh = new THREE.Mesh(emitterGeo, emitterMat);
    emitterMesh.rotation.x = -Math.PI / 2;
    emitterMesh.position.y = -2.02;
    scene.add(emitterMesh);

    const waveCount = 4;
    const waveGeo = trackGeo(new THREE.TorusGeometry(1.55, 0.022, 10, 96));
    const waves: THREE.Mesh[] = [];
    const waveMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < waveCount; i++) {
      const mat = trackMat(
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? pal.primaryColor : pal.secondaryColor,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      waveMats.push(mat);
      const wave = new THREE.Mesh(waveGeo, mat);
      wave.rotation.x = Math.PI / 2;
      wave.position.y = -1.96;
      scene.add(wave);
      waves.push(wave);
    }
    waveMatsRef.current = waveMats;

    // ------------------------------------------------------------
    // 4. RISING ANTIGRAVITY PLASMA PARTICLE FIELD
    // ------------------------------------------------------------
    const particleCount = isSoftwareGl ? 110 : 180;
    const pPositions = new Float32Array(particleCount * 3);
    const pSpeeds = new Float32Array(particleCount);
    const pRadii = new Float32Array(particleCount);
    const pAngles = new Float32Array(particleCount);
    const pPhases = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const r = 1.6 + Math.random() * 3.1;
      const a = Math.random() * Math.PI * 2;
      pRadii[i] = r;
      pAngles[i] = a;
      pSpeeds[i] = 0.28 + Math.random() * 0.52;
      pPhases[i] = Math.random() * Math.PI * 2;
      pPositions[i * 3] = Math.cos(a) * r;
      pPositions[i * 3 + 1] = -2.1 + Math.random() * 4.8;
      pPositions[i * 3 + 2] = Math.sin(a) * r * 0.55 - 0.6;
    }

    const pGeo = trackGeo(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pSprite = trackTex(new THREE.CanvasTexture(buildParticleSpriteCanvas()));
    const pMat = trackMat(
      new THREE.PointsMaterial({
        map: pSprite,
        color: pal.coreColor,
        size: isSoftwareGl ? 0.16 : 0.14,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    particleMatRef.current = pMat;
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // ------------------------------------------------------------
    // 5. COMPOSITE 3D DIGITAL STUDENT ID CARD
    // ------------------------------------------------------------
    const cardGroup = new THREE.Group();
    cardGroup.position.y = 0.1;
    scene.add(cardGroup);

    const cardW = 4.8;
    const cardH = 3.0;
    const cardD = 0.08;

    // Beveled metallic frame
    const frameGeo = trackGeo(new THREE.BoxGeometry(cardW + 0.08, cardH + 0.08, cardD));
    const frameMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: pal.rimHex,
        metalness: 0.88,
        roughness: 0.22,
        clearcoat: 0.75,
      })
    );
    rimMatRef.current = frameMat;
    cardGroup.add(new THREE.Mesh(frameGeo, frameMat));

    // Luminous thin edge halo strip around card perimeter
    const edgeGlowGeo = trackGeo(new THREE.BoxGeometry(cardW + 0.13, cardH + 0.13, 0.02));
    const edgeGlowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: pal.coreColor,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    edgeGlowMatRef.current = edgeGlowMat;
    cardGroup.add(new THREE.Mesh(edgeGlowGeo, edgeGlowMat));

    // Accent corner brackets
    const accentGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.06, cardD + 0.032));
    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.94,
        roughness: 0.16,
      })
    );
    [
      [-2.18, 1.54],
      [2.18, 1.54],
      [-2.18, -1.54],
      [2.18, -1.54],
    ].forEach(([x, y]) => {
      const m = new THREE.Mesh(accentGeo, accentMat);
      m.position.set(x, y, 0);
      cardGroup.add(m);
    });

    // Front face texture
    const frontCanvas = buildCardFrontCanvas(user, themeRef.current);
    frontCanvasRef.current = frontCanvas;
    const frontTex = trackTex(new THREE.CanvasTexture(frontCanvas));
    frontTex.colorSpace = THREE.SRGBColorSpace;
    frontTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    frontTexRef.current = frontTex;

    const faceGeo = trackGeo(new THREE.PlaneGeometry(cardW, cardH));
    const frontMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: frontTex,
        roughness: 0.32,
        metalness: 0.22,
      })
    );
    const frontMesh = new THREE.Mesh(faceGeo, frontMat);
    frontMesh.position.z = cardD / 2 + 0.004;
    cardGroup.add(frontMesh);

    // Back face texture (async QR generation)
    const backMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0b122a,
        roughness: 0.38,
        metalness: 0.2,
      })
    );
    const backMesh = new THREE.Mesh(faceGeo, backMat);
    backMesh.rotation.y = Math.PI;
    backMesh.position.z = -(cardD / 2 + 0.004);
    cardGroup.add(backMesh);

    let disposed = false;
    buildCardBackCanvas(user).then((bc) => {
      if (disposed) return;
      const bt = trackTex(new THREE.CanvasTexture(bc));
      bt.colorSpace = THREE.SRGBColorSpace;
      bt.anisotropy = renderer.capabilities.getMaxAnisotropy();
      backMat.map = bt;
      backMat.color.setHex(0xffffff);
      backMat.needsUpdate = true;
    });

    // Soft dark contact shadow core right under card
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 128;
    const sctx = shadowCanvas.getContext('2d')!;
    const sgrad = sctx.createRadialGradient(128, 64, 10, 128, 64, 108);
    sgrad.addColorStop(0, 'rgba(0,0,0,0.62)');
    sgrad.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = sgrad;
    sctx.fillRect(0, 0, 256, 128);
    const shadowTex = trackTex(new THREE.CanvasTexture(shadowCanvas));
    const shadowGeo = trackGeo(new THREE.PlaneGeometry(5.2, 2.0));
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -2.04;
    scene.add(shadowPlane);

    // Interactive pointer drag rotation
    let dragging = false;
    let prevX = 0;
    let prevY = 0;
    let userYaw = 0;
    let userPitch = 0;
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      userYaw += (e.clientX - prevX) * 0.008;
      userPitch = THREE.MathUtils.clamp(userPitch + (e.clientY - prevY) * 0.005, -0.45, 0.45);
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerUp = () => {
      dragging = false;
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 440;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Animation loop with zero per-frame allocations + software GL pacing
    let frameId = 0;
    let simTime = 0;
    const clock = new THREE.Clock();
    const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 75);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const paused = motionPausedRef.current;
      if (!paused) {
        simTime += dt;
      }

      // Smooth card levitation & interactive flip/drag rotation
      const targetYaw =
        (flippedRef.current ? Math.PI : 0) + userYaw + Math.sin(simTime * 0.65) * 0.14;
      const targetPitch = userPitch + Math.cos(simTime * 0.5) * 0.04;
      cardGroup.rotation.y = THREE.MathUtils.damp(cardGroup.rotation.y, targetYaw, 6, dt);
      cardGroup.rotation.x = THREE.MathUtils.damp(cardGroup.rotation.x, targetPitch, 6, dt);
      cardGroup.position.y = 0.1 + Math.sin(simTime * 1.15) * 0.09;

      // Subtle card edge radiation breath
      edgeGlowMat.opacity = 0.24 + Math.sin(simTime * 2.2) * 0.12;

      // Counter-rotating radiation halo & beams behind card
      haloMesh.rotation.z = simTime * 0.09;
      const haloScale = 1 + Math.sin(simTime * 1.1) * 0.035;
      haloMesh.scale.set(haloScale, haloScale, 1);
      haloMat.opacity = 0.64 + Math.sin(simTime * 1.6) * 0.12;

      beamsMesh.rotation.z = -simTime * 0.14;
      beamsMat.opacity = 0.44 + Math.cos(simTime * 1.3) * 0.11;

      // 3D orbital energy rings around the card
      orbitA.rotation.z = simTime * 0.34;
      orbitB.rotation.z = -simTime * 0.26;
      orbitGroup.position.y = 0.08 + Math.sin(simTime * 1.15) * 0.04;

      // Spinning emitter pad glow
      emitterMesh.rotation.z = simTime * 0.28;
      emitterMat.opacity = 0.56 + Math.sin(simTime * 2.4) * 0.12;

      // Expanding antigravity radiation waves rising from emitter base
      for (let i = 0; i < waveCount; i++) {
        const phase = (simTime * 0.36 + i / waveCount) % 1;
        const w = waves[i];
        const m = waveMats[i];
        w.position.y = -1.96 + phase * 3.2;
        const sc = 0.72 + phase * 1.35;
        w.scale.set(sc, sc, 1);
        m.opacity = Math.sin(phase * Math.PI) * 0.48;
      }

      // Helical rising antigravity particles (zero allocations)
      if (!paused) {
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < particleCount; i++) {
          const i3 = i * 3;
          let y = arr[i3 + 1] + pSpeeds[i] * dt;
          if (y > 2.75) {
            y = -2.05;
          }
          const angle = pAngles[i] + simTime * 0.35 + pPhases[i];
          const rad = pRadii[i] * (0.85 + 0.15 * Math.sin(simTime * 0.8 + pPhases[i]));
          arr[i3] = Math.cos(angle) * rad;
          arr[i3 + 1] = y;
          arr[i3 + 2] = Math.sin(angle) * rad * 0.55 - 0.6;
        }
        posAttr.needsUpdate = true;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      waveMatsRef.current = [];
      renderer.dispose();
    };
  }, [user]);

  function handleDownload() {
    const canvas = frontCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `StudyAI-ID-${user.roll_number || user.id}.png`;
    a.click();
  }

  const pal = getThemePalette(theme);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            3D Digital Student Identity Card
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Drag to inspect in 3D inside the antigravity radiation field, flip for the QR verification pass, or download your card image.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {user.verification_status === 'verified' ? (
            <span className="flex items-center gap-1.5 text-emerald-300">
              <ShieldCheck className="w-4 h-4" /> Verified Institution Record
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-amber-300">
              <ShieldAlert className="w-4 h-4" />{' '}
              {user.verification_status === 'demo'
                ? 'DEMO SAMPLE ID (Not an officially issued card)'
                : user.verification_status === 'pending_verification'
                  ? 'Pending Admin Verification'
                  : 'Unverified Profile'}
            </span>
          )}
        </div>
      </div>

      {/* 3D Viewport with cohesive fallback ambient radiation aura */}
      <div
        className="relative rounded-2xl border border-slate-800/90 overflow-hidden"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 48%, ${pal.cssGlowA}, transparent 58%), radial-gradient(circle at 50% 92%, ${pal.cssGlowB}, transparent 48%), linear-gradient(180deg, #060918 0%, #090e24 100%)`,
        }}
      >
        <div
          ref={mountRef}
          className="w-full h-[420px] sm:h-[490px] cursor-grab active:cursor-grabbing"
        />

        {/* Sleek bottom control dock */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-800/90 bg-slate-950/90">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 mr-1 whitespace-nowrap">Finish:</span>
            {(['violet', 'slate', 'gold'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap shrink-0 ${
                  theme === t
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMotionPaused((p) => !p)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              {motionPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {motionPaused ? 'Resume Field' : 'Pause Field'}
            </button>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="px-4 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCw className="w-3.5 h-3.5" />
              {flipped ? 'Show Front' : 'Flip to QR Back'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="px-4 py-1.5 text-xs font-medium rounded-lg bg-violet-600 hover:bg-violet-500 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download PNG
            </button>
          </div>
        </div>
      </div>

      {/* Metadata Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-slate-800 pt-6">
        <div>
          <div className="text-xs text-slate-400">Student Name</div>
          <div className="text-sm font-medium text-white mt-1">{user.name}</div>
        </div>
        <div>
          <div className="text-xs text-slate-400">Roll / Registration</div>
          <div className="text-sm font-mono text-white mt-1 tabular-nums">
            {user.roll_number || 'Pending'} / {user.registration_number || 'Pending'}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-400">DigiLocker Status</div>
          <div className="text-sm font-medium text-violet-300 mt-1 capitalize">
            {user.digilocker_status.replace(/_/g, ' ')}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-400">Verification Code</div>
          <div className="text-sm font-mono text-white mt-1 tabular-nums">
            {user.digital_id_code || 'Pending'}
          </div>
        </div>
      </div>
    </div>
  );
}
