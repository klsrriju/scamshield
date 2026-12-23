import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Shield } from 'lucide-react';
import {
  createAfterDraw,
  detectSoftwareGl,
  isWebglAvailable,
  prefersReducedMotion,
} from './webglUtils.ts';

// Pre-allocated math helpers (zero GC inside animation loop)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function createShieldShape(scale = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 1.55 * scale);
  s.bezierCurveTo(0.65 * scale, 1.52 * scale, 1.12 * scale, 1.32 * scale, 1.28 * scale, 1.16 * scale);
  s.bezierCurveTo(1.26 * scale, 0.28 * scale, 1.16 * scale, -0.46 * scale, 0.68 * scale, -1.04 * scale);
  s.quadraticCurveTo(0.32 * scale, -1.42 * scale, 0, -1.62 * scale);
  s.quadraticCurveTo(-0.32 * scale, -1.42 * scale, -0.68 * scale, -1.04 * scale);
  s.bezierCurveTo(-1.16 * scale, -0.46 * scale, -1.26 * scale, 0.28 * scale, -1.28 * scale, 1.16 * scale);
  s.bezierCurveTo(-1.12 * scale, 1.32 * scale, -0.65 * scale, 1.52 * scale, 0, 1.55 * scale);
  return s;
}

function createRadialContactTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
  grad.addColorStop(0, 'rgba(225, 29, 72, 0.42)');
  grad.addColorStop(0.45, 'rgba(136, 19, 55, 0.18)');
  grad.addColorStop(1, 'rgba(13, 6, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function CrimsonShieldScene({ className = '' }: { className?: string }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallback, setFallback] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    if (!isWebglAvailable()) {
      setFallback(true);
      return;
    }

    const isSoftwareGl = detectSoftwareGl();
    const reducedMotion = prefersReducedMotion();

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 300);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x110609);
    scene.fog = new THREE.FogExp2(0x110609, 0.068);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 6.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Procedural studio environment map for metallic & crystal reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // 3-point warm/cool lighting rig
    const hemi = new THREE.HemisphereLight(0xfda4af, 0x1a090e, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1f2, 2.2);
    keyLight.position.set(4.5, 5.5, 5.0);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe11d48, 2.6);
    rimLight.position.set(-4.5, 2.0, -4.0);
    scene.add(rimLight);

    const fillPoint = new THREE.PointLight(0xf43f5e, 14, 14, 2);
    fillPoint.position.set(0, 0.2, 2.4);
    scene.add(fillPoint);

    // Composite 8-part procedural shield assembly
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const shieldAssembly = new THREE.Group();
    scene.add(shieldAssembly);

    // 1. Outer beveled crimson metallic shield hull
    const outerGeo = track(
      new THREE.ExtrudeGeometry(createShieldShape(1), {
        depth: 0.22,
        bevelEnabled: true,
        bevelThickness: 0.09,
        bevelSize: 0.075,
        bevelSegments: 4,
        curveSegments: 24,
      }),
    );
    outerGeo.center();
    const outerMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x9f1239,
        metalness: 0.85,
        roughness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.14,
      }),
    );
    const outerShield = new THREE.Mesh(outerGeo, outerMat);
    outerShield.castShadow = !isSoftwareGl;
    outerShield.receiveShadow = !isSoftwareGl;
    shieldAssembly.add(outerShield);

    // 2. Inner brushed dark obsidian-titanium plate (contrasting roughness >= 0.25 delta)
    const innerGeo = track(
      new THREE.ExtrudeGeometry(createShieldShape(0.84), {
        depth: 0.28,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.03,
        bevelSegments: 2,
        curveSegments: 20,
      }),
    );
    innerGeo.center();
    const innerMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1e0e13,
        metalness: 0.92,
        roughness: 0.52,
      }),
    );
    const innerPlate = new THREE.Mesh(innerGeo, innerMat);
    innerPlate.position.z = 0.06;
    shieldAssembly.add(innerPlate);

    // 3. Raised crimson rim trim line
    const rimEdges = track(new THREE.EdgesGeometry(outerGeo, 24));
    const rimLineMat = track(
      new THREE.LineBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.55,
      }),
    );
    shieldAssembly.add(new THREE.LineSegments(rimEdges, rimLineMat));

    // 4. Recessed hexagonal core bezel ring
    const bezelGeo = track(new THREE.TorusGeometry(0.66, 0.055, 16, 6));
    const bezelMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe11d48,
        metalness: 0.88,
        roughness: 0.2,
        emissive: 0x4c0519,
        emissiveIntensity: 0.9,
      }),
    );
    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    bezel.position.z = 0.25;
    bezel.rotation.z = Math.PI / 6;
    shieldAssembly.add(bezel);

    // 5. Faceted ruby crystal energy core
    const coreGeo = track(new THREE.OctahedronGeometry(0.42, 0));
    const coreMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf43f5e,
        emissive: 0xbe123c,
        emissiveIntensity: 0.85,
        metalness: 0.15,
        roughness: 0.08,
        clearcoat: 1.0,
        ior: 1.77,
        transmission: isSoftwareGl ? 0 : 0.72,
        thickness: 0.9,
        transparent: true,
        opacity: isSoftwareGl ? 0.82 : 1,
      }),
    );
    const coreCrystal = new THREE.Mesh(coreGeo, coreMat);
    coreCrystal.position.z = 0.28;
    shieldAssembly.add(coreCrystal);

    // 6. Vertical structural spine accent bar behind crystal
    const spineGeo = track(new THREE.CylinderGeometry(0.035, 0.025, 2.35, 8));
    const spineMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfda4af,
        metalness: 0.95,
        roughness: 0.25,
      }),
    );
    const spine = new THREE.Mesh(spineGeo, spineMat);
    spine.position.z = 0.21;
    shieldAssembly.add(spine);

    // 7. Two counter-rotating orbital defense rings
    const ringInnerGeo = track(new THREE.TorusGeometry(1.92, 0.018, 12, 96));
    const ringInnerMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfb7185,
        emissive: 0x9f1239,
        emissiveIntensity: 0.45,
        metalness: 0.9,
        roughness: 0.28,
      }),
    );
    const ringInner = new THREE.Mesh(ringInnerGeo, ringInnerMat);
    ringInner.rotation.x = Math.PI * 0.42;
    ringInner.rotation.y = 0.25;
    scene.add(ringInner);

    const ringOuterGeo = track(new THREE.TorusGeometry(2.38, 0.014, 10, 112));
    const ringOuterMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xbe123c,
        metalness: 0.85,
        roughness: 0.35,
      }),
    );
    const ringOuter = new THREE.Mesh(ringOuterGeo, ringOuterMat);
    ringOuter.rotation.x = -Math.PI * 0.34;
    ringOuter.rotation.z = 0.4;
    scene.add(ringOuter);

    // 8. Instanced orbital intelligence nodes (48 nodes, zero draw-call bloat)
    const nodeCount = 48;
    const nodeGeo = track(new THREE.OctahedronGeometry(0.052, 0));
    const nodeMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.6,
        roughness: 0.25,
        emissive: 0x881337,
        emissiveIntensity: 0.55,
      }),
    );
    const instancedNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, nodeCount);
    instancedNodes.frustumCulled = false;

    const nodeMeta: Array<{ radius: number; angle: number; speed: number; tilt: number; yOff: number; scale: number }> = [];
    for (let i = 0; i < nodeCount; i++) {
      const outer = i % 2 === 0;
      const radius = outer ? 2.38 + (Math.sin(i * 1.7) * 0.25) : 1.92 + (Math.cos(i * 2.1) * 0.2);
      const angle = (i / nodeCount) * Math.PI * 2;
      const speed = (outer ? 0.16 : -0.24) * (0.8 + ((i * 13) % 10) * 0.04);
      const tilt = outer ? -Math.PI * 0.34 : Math.PI * 0.42;
      const yOff = ((i % 7) - 3) * 0.09;
      const scale = 0.72 + ((i * 19) % 11) * 0.05;
      nodeMeta.push({ radius, angle, speed, tilt, yOff, scale });

      _color.setHex(i % 5 === 0 ? 0xfda4af : i % 3 === 0 ? 0xf43f5e : 0xe11d48);
      instancedNodes.setColorAt(i, _color);
    }
    if (instancedNodes.instanceColor) instancedNodes.instanceColor.needsUpdate = true;
    scene.add(instancedNodes);

    // Subtle soft radial grounding glow disc beneath shield
    const contactTex = track(createRadialContactTexture());
    const contactGeo = track(new THREE.PlaneGeometry(4.6, 4.6));
    const contactMat = track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.75,
      }),
    );
    const contactPlane = new THREE.Mesh(contactGeo, contactMat);
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = -2.05;
    scene.add(contactPlane);

    // Interactive orbit controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.05;
    controls.minPolarAngle = Math.PI * 0.28;
    controls.maxPolarAngle = Math.PI * 0.72;
    controls.autoRotate = !isSoftwareGl && !reducedMotion;
    controls.autoRotateSpeed = 0.55;

    // Gentle pointer tilt tracking
    let targetPtrX = 0;
    let targetPtrY = 0;
    let smoothPtrX = 0;
    let smoothPtrY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      targetPtrX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.35;
      targetPtrY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.22;
    };
    container.addEventListener('pointermove', onPointerMove);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const updateNodes = (elapsed: number) => {
      for (let i = 0; i < nodeCount; i++) {
        const m = nodeMeta[i];
        const a = m.angle + elapsed * m.speed;
        const lx = Math.cos(a) * m.radius;
        const lz = Math.sin(a) * m.radius;
        const ly = m.yOff + Math.sin(elapsed * 0.8 + i) * 0.06;
        // Apply tilt around X axis without allocating vectors
        const ty = ly * Math.cos(m.tilt) - lz * Math.sin(m.tilt);
        const tz = ly * Math.sin(m.tilt) + lz * Math.cos(m.tilt);
        _dummy.position.set(lx, ty, tz);
        _dummy.rotation.set(elapsed * 0.6 + i, elapsed * 0.4, 0);
        _dummy.scale.setScalar(m.scale);
        _dummy.updateMatrix();
        instancedNodes.setMatrixAt(i, _dummy.matrix);
      }
      instancedNodes.instanceMatrix.needsUpdate = true;
    };

    // Initial placement
    updateNodes(0);
    renderer.render(scene, camera);

    // Animation loop with software-WebGL pacing & reduced-motion respect
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    const afterDraw = createAfterDraw(renderer, (id) => {
      frameId = id;
    });

    const onResize = () => {
      if (disposed || !container) return;
      const w = Math.max(container.clientWidth, 260);
      const h = Math.max(container.clientHeight, 260);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      smoothPtrX = THREE.MathUtils.damp(smoothPtrX, targetPtrX, 4.0, dt);
      smoothPtrY = THREE.MathUtils.damp(smoothPtrY, targetPtrY, 4.0, dt);

      if (!reducedMotion) {
        shieldAssembly.position.y = Math.sin(elapsed * 1.15) * 0.14;
        shieldAssembly.rotation.y = smoothPtrX + Math.sin(elapsed * 0.45) * 0.22;
        shieldAssembly.rotation.x = smoothPtrY * 0.7;

        coreCrystal.rotation.y = elapsed * 0.85;
        coreCrystal.rotation.x = Math.sin(elapsed * 0.5) * 0.35;
        bezel.rotation.z = Math.PI / 6 - elapsed * 0.18;

        ringInner.rotation.z = elapsed * 0.24;
        ringOuter.rotation.z = 0.4 - elapsed * 0.14;
        fillPoint.intensity = 13 + Math.sin(elapsed * 2.2) * 3.0;
        updateNodes(elapsed);
      }

      controls.update();
      renderer.render(scene, camera);

      if (reducedMotion) return;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (reducedMotion) {
      controls.addEventListener('change', () => renderer.render(scene, camera));
    } else if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallback || contextLost) {
    return (
      <div
        className={`relative w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1B090E] via-[#110609] to-[#2D0A14] ${className}`}
      >
        <Shield className="w-20 h-20 text-rose-500 mb-3" />
        <p className="text-xs text-[#B89AA3]">Interactive 3D Defense Shield</p>
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full select-none ${className}`}>
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-[#B89AA3] bg-[#16090D]/88 border border-[#381822] px-3 py-1 rounded-md whitespace-nowrap">
        Drag to rotate 3D shield
      </p>
    </div>
  );
}
