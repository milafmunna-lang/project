import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface PodiumStudent {
  id: number;
  name: string;
  xp: number;
  level: number;
  branch?: string | null;
}

interface LeaderboardPodium3DProps {
  topThree: PodiumStudent[];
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

function buildTrophyAssembly(colorHex: number, scale = 1): THREE.Group {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.94,
    roughness: 0.16,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.2,
    roughness: 0.55,
  });

  // Grounded plinth base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.16, 28), baseMat);
  base.position.y = 0.08;
  group.add(base);

  // Brass collar ring
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.06, 28), metalMat);
  collar.position.y = 0.19;
  group.add(collar);

  // LatheGeometry cup silhouette
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.14, 0.02),
    new THREE.Vector2(0.08, 0.22),
    new THREE.Vector2(0.16, 0.34),
    new THREE.Vector2(0.34, 0.62),
    new THREE.Vector2(0.37, 0.86),
    new THREE.Vector2(0.32, 0.86),
    new THREE.Vector2(0.26, 0.56),
    new THREE.Vector2(0.0, 0.42),
  ];
  const cup = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), metalMat);
  cup.position.y = 0.22;
  group.add(cup);

  // Side handles
  const handleGeo = new THREE.TorusGeometry(0.14, 0.028, 12, 24, Math.PI * 1.15);
  const hLeft = new THREE.Mesh(handleGeo, metalMat);
  hLeft.position.set(-0.31, 0.82, 0);
  hLeft.rotation.z = Math.PI * 0.55;
  group.add(hLeft);

  const hRight = new THREE.Mesh(handleGeo, metalMat);
  hRight.position.set(0.31, 0.82, 0);
  hRight.rotation.z = -Math.PI * 1.55;
  hRight.rotation.y = Math.PI;
  group.add(hRight);

  group.scale.setScalar(scale);
  return group;
}

export function LeaderboardPodium3D({ topThree }: LeaderboardPodium3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 720;
    const height = container.clientHeight || 320;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b18);
    scene.fog = new THREE.FogExp2(0x070b18, 0.055);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);
    camera.position.set(0, 3.0, 8.2);
    camera.lookAt(0, 1.35, 0);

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

    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.95));
    const key = new THREE.DirectionalLight(0xfff1d6, 2.4);
    key.position.set(5, 8, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8b5cf6, 1.7);
    rim.position.set(-5, 4, -5);
    scene.add(rim);

    // Subtle reflective stage floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(7, 48),
      new THREE.MeshStandardMaterial({ color: 0x0d1328, roughness: 0.42, metalness: 0.45 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const stage = new THREE.Group();
    scene.add(stage);

    const pedMat = new THREE.MeshStandardMaterial({
      color: 0x131d3d,
      roughness: 0.35,
      metalness: 0.4,
    });

    const configs = [
      { x: 0, h: 1.9, color: 0xfbbf24, scale: 1.15, ring: 0xf59e0b }, // 1st Gold
      { x: -2.25, h: 1.35, color: 0xe2e8f0, scale: 0.95, ring: 0x94a3b8 }, // 2nd Silver
      { x: 2.25, h: 1.0, color: 0xd97706, scale: 0.85, ring: 0xb45309 }, // 3rd Bronze
    ];

    const trophies: THREE.Group[] = [];
    configs.forEach((cfg) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.75, cfg.h, 1.5), pedMat);
      box.position.set(cfg.x, cfg.h / 2, 0);
      stage.add(box);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(1.83, 0.08, 1.58),
        new THREE.MeshStandardMaterial({ color: cfg.ring, metalness: 0.85, roughness: 0.2 })
      );
      trim.position.set(cfg.x, cfg.h + 0.04, 0);
      stage.add(trim);

      const trophy = buildTrophyAssembly(cfg.color, cfg.scale);
      trophy.position.set(cfg.x, cfg.h + 0.08, 0);
      stage.add(trophy);
      trophies.push(trophy);
    });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let disposed = false;
    let frameId = 0;
    const clock = new THREE.Clock();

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
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const t = clock.getElapsedTime();
      trophies.forEach((tr, i) => {
        tr.rotation.y = t * (0.45 + i * 0.08);
      });
      stage.rotation.y = Math.sin(t * 0.28) * 0.16;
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
      pedMat.dispose();
      renderer.dispose();
    };
  }, []);

  const first = topThree[0];
  const second = topThree[1];
  const third = topThree[2];

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#070B18] overflow-hidden">
      <div ref={mountRef} className="w-full h-[290px] sm:h-[330px]" />
      <div className="grid grid-cols-3 divide-x divide-slate-800 border-t border-slate-800 bg-slate-950/90">
        <div className="p-4 text-center">
          <div className="text-xs font-mono text-slate-400">2nd Place · Silver</div>
          <div className="text-sm font-semibold text-white mt-1 truncate">{second?.name || '—'}</div>
          <div className="text-xs text-slate-400 tabular-nums mt-0.5">{second ? `${second.xp} XP · Lv ${second.level}` : ''}</div>
        </div>
        <div className="p-4 text-center bg-violet-950/20">
          <div className="text-xs font-mono text-amber-300">1st Place · Gold</div>
          <div className="text-sm font-bold text-white mt-1 truncate">{first?.name || '—'}</div>
          <div className="text-xs text-amber-200/90 tabular-nums mt-0.5">{first ? `${first.xp} XP · Lv ${first.level}` : ''}</div>
        </div>
        <div className="p-4 text-center">
          <div className="text-xs font-mono text-amber-500">3rd Place · Bronze</div>
          <div className="text-sm font-semibold text-white mt-1 truncate">{third?.name || '—'}</div>
          <div className="text-xs text-slate-400 tabular-nums mt-0.5">{third ? `${third.xp} XP · Lv ${third.level}` : ''}</div>
        </div>
      </div>
    </div>
  );
}
