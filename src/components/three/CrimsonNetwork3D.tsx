import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GraphNode, NetworkGraphData } from '../../shared/types.ts';
import {
  createAfterDraw,
  detectSoftwareGl,
  isWebglAvailable,
  prefersReducedMotion,
} from './webglUtils.ts';

interface CrimsonNetwork3DProps {
  data: NetworkGraphData;
  nodeColors: Record<GraphNode['type'], string>;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
}

export function CrimsonNetwork3D({
  data,
  nodeColors,
  selectedNodeId,
  onSelectNode,
}: CrimsonNetwork3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef<string | null>(selectedNodeId);
  const onSelectRef = useRef(onSelectNode);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    selectedRef.current = selectedNodeId;
  }, [selectedNodeId]);

  useEffect(() => {
    onSelectRef.current = onSelectNode;
  }, [onSelectNode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    if (!isWebglAvailable()) {
      setFallback(true);
      return;
    }

    const isSoftwareGl = detectSoftwareGl();
    const reducedMotion = prefersReducedMotion();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x110609);
    scene.fog = new THREE.FogExp2(0x110609, 0.032);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 150);
    camera.position.set(0, 5.2, 16.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xfda4af, 0x1a090e, 0.9);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff1f2, 1.9);
    key.position.set(8, 12, 10);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xe11d48, 2.2);
    rim.position.set(-10, -4, -10);
    scene.add(rim);

    // Subtle ground reference grid ring (spatial orientation)
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const gridRingGeo = track(new THREE.RingGeometry(8.15, 8.22, 96));
    const gridRingMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x4c0519,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      }),
    );
    const gridRing = new THREE.Mesh(gridRingGeo, gridRingMat);
    gridRing.rotation.x = -Math.PI / 2;
    gridRing.position.y = -3.8;
    scene.add(gridRing);

    const innerRingGeo = track(new THREE.RingGeometry(3.45, 3.5, 64));
    const innerRing = new THREE.Mesh(innerRingGeo, gridRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = -3.8;
    scene.add(innerRing);

    // Deterministic 3D spherical distribution: categories form inner crown, identifiers orbit outside
    const catNodes = data.nodes.filter((n) => n.type === 'category');
    const idNodes = data.nodes.filter((n) => n.type !== 'category');

    const posMap = new Map<string, THREE.Vector3>();
    catNodes.forEach((n, idx) => {
      if (catNodes.length === 1) {
        posMap.set(n.id, new THREE.Vector3(0, 0.3, 0));
      } else {
        const a = (idx / catNodes.length) * Math.PI * 2;
        const y = Math.sin(idx * 1.4) * 1.1;
        posMap.set(n.id, new THREE.Vector3(Math.cos(a) * 3.5, y, Math.sin(a) * 3.5));
      }
    });

    idNodes.forEach((n, idx) => {
      const golden = Math.PI * (3 - Math.sqrt(5));
      const yNorm = 1 - (idx / Math.max(1, idNodes.length - 1)) * 2;
      const y = (idNodes.length === 1 ? 0 : yNorm) * 3.6;
      const radiusAtY = Math.sqrt(Math.max(0.15, 1 - yNorm * yNorm)) * 7.8;
      const theta = golden * idx;
      posMap.set(
        n.id,
        new THREE.Vector3(Math.cos(theta) * radiusAtY, y, Math.sin(theta) * radiusAtY),
      );
    });

    // Build clickable node meshes + decorative orbit halos for category hubs
    const nodeMeshes: Array<{
      id: string;
      mesh: THREE.Mesh;
      baseScale: number;
      mat: THREE.MeshStandardMaterial;
      halo?: THREE.Mesh;
    }> = [];
    const clickableMeshes: THREE.Object3D[] = [];

    const catGeo = track(new THREE.OctahedronGeometry(0.62, 0));
    const idGeo = track(new THREE.SphereGeometry(0.32, 20, 16));
    const haloGeo = track(new THREE.TorusGeometry(0.92, 0.025, 10, 48));

    for (const node of data.nodes) {
      const p = posMap.get(node.id)!;
      const colorHex = nodeColors[node.type] || '#E11D48';
      const isCat = node.type === 'category';
      const baseScale = isCat ? 1 : 0.85 + Math.min(0.9, node.independentCount * 0.2);

      const mat = track(
        new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: isCat ? 0.35 : 0.22,
          metalness: isCat ? 0.78 : 0.45,
          roughness: isCat ? 0.22 : 0.36,
        }),
      );

      const mesh = new THREE.Mesh(isCat ? catGeo : idGeo, mat);
      mesh.position.copy(p);
      mesh.scale.setScalar(baseScale);
      mesh.userData = { nodeId: node.id, isCat };
      scene.add(mesh);
      clickableMeshes.push(mesh);

      let halo: THREE.Mesh | undefined;
      if (isCat) {
        const haloMat = track(
          new THREE.MeshBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.48,
          }),
        );
        halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.copy(p);
        halo.rotation.x = Math.PI * 0.42;
        scene.add(halo);
      }

      nodeMeshes.push({ id: node.id, mesh, baseScale, mat, halo });
    }

    // Build association edges (individual lines so highlight state updates cleanly)
    const edgeItems: Array<{
      source: string;
      target: string;
      mat: THREE.LineBasicMaterial;
    }> = [];
    for (const edge of data.edges) {
      const a = posMap.get(edge.source);
      const b = posMap.get(edge.target);
      if (!a || !b) continue;
      const lineGeo = track(new THREE.BufferGeometry().setFromPoints([a, b]));
      const lineMat = track(
        new THREE.LineBasicMaterial({
          color: 0x6b283b,
          transparent: true,
          opacity: 0.55,
        }),
      );
      scene.add(new THREE.Line(lineGeo, lineMat));
      edgeItems.push({ source: edge.source, target: edge.target, mat: lineMat });
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 7;
    controls.maxDistance = 30;
    controls.autoRotate = !isSoftwareGl && !reducedMotion;
    controls.autoRotateSpeed = 0.45;

    // Click & hover raycasting
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return; // drag orbit, not click
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        onSelectRef.current(String(hits[0].object.userData.nodeId));
      } else {
        onSelectRef.current(null);
      }
    };

    let lastHoverCheck = 0;
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    if (!isSoftwareGl) renderer.compile(scene, camera);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    const afterDraw = createAfterDraw(renderer, (id) => {
      frameId = id;
    });

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const sel = selectedRef.current;

      for (const item of nodeMeshes) {
        const isSel = sel === item.id;
        const targetScale = item.baseScale * (isSel ? 1.48 : 1.0);
        const s = THREE.MathUtils.damp(item.mesh.scale.x, targetScale, 8, dt);
        item.mesh.scale.setScalar(s);
        item.mat.emissiveIntensity = isSel ? 0.9 : item.mesh.userData.isCat ? 0.35 : 0.22;
        if (!reducedMotion && item.mesh.userData.isCat) {
          item.mesh.rotation.y = elapsed * 0.55;
        }
        if (item.halo) {
          item.halo.scale.setScalar(s / item.baseScale);
          if (!reducedMotion) item.halo.rotation.z = elapsed * 0.4;
        }
      }

      for (const edge of edgeItems) {
        const highlighted = sel && (edge.source === sel || edge.target === sel);
        edge.mat.color.setHex(highlighted ? 0xfb7185 : 0x6b283b);
        edge.mat.opacity = sel ? (highlighted ? 0.95 : 0.14) : 0.52;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    renderer.render(scene, camera);
    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [data, nodeColors]);

  if (fallback) {
    return (
      <div className="h-[460px] flex items-center justify-center bg-[#110609] text-sm text-[#B89AA3]">
        WebGL is unavailable in this browser. Switch to the 2D Graph tab to inspect reported associations.
      </div>
    );
  }

  return (
    <div className="relative h-[460px] w-full bg-[#110609] select-none">
      <div ref={mountRef} className="w-full h-full" />
      <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-[#B89AA3] bg-[#16090D]/90 border border-[#381822] px-3 py-1 rounded-md whitespace-nowrap">
        Drag to orbit · Scroll to zoom · Click any node to inspect
      </p>
    </div>
  );
}
