import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  createAfterDraw,
  detectSoftwareGl,
  isWebglAvailable,
  prefersReducedMotion,
} from './webglUtils.ts';

/**
 * Lightweight atmospheric 3D particle lattice positioned behind the workspace.
 * Strictly pointer-events-none, low opacity, and respects reduced-motion.
 */
export function CrimsonAmbientCanvas() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    if (!isWebglAvailable() || prefersReducedMotion()) return;

    const isSoftwareGl = detectSoftwareGl();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / Math.max(window.innerHeight, 1),
      0.1,
      100,
    );
    camera.position.set(0, 0, 22);

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: 'low-power',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const group = new THREE.Group();
    scene.add(group);

    // Floating crimson ember nodes (single Points draw call)
    const count = 90;
    const positions = new Float32Array(count * 3);
    const basePts: Array<[number, number, number]> = [];
    for (let i = 0; i < count; i++) {
      const theta = (i / count) * Math.PI * 2 * 3.1;
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const r = 10 + (i % 5) * 2.4;
      const x = Math.sin(phi) * Math.cos(theta) * r * 1.4;
      const y = Math.cos(phi) * r * 0.72;
      const z = Math.sin(phi) * Math.sin(theta) * r * 0.65;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      basePts.push([x, y, z]);
    }

    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const ptMat = new THREE.PointsMaterial({
      color: 0xf43f5e,
      size: 0.22,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const points = new THREE.Points(ptGeo, ptMat);
    group.add(points);

    // Connect nearby nodes into a delicate 3D constellation (single LineSegments call)
    const lineCoords: number[] = [];
    for (let i = 0; i < count; i++) {
      const [ax, ay, az] = basePts[i];
      for (let j = i + 1; j < count; j++) {
        const [bx, by, bz] = basePts[j];
        const d2 = (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2;
        if (d2 < 34) {
          lineCoords.push(ax, ay, az, bx, by, bz);
        }
      }
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineCoords, 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x9f1239,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    group.add(new THREE.LineSegments(lineGeo, lineMat));

    const onResize = () => {
      camera.aspect = window.innerWidth / Math.max(window.innerHeight, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    const afterDraw = createAfterDraw(renderer, (id) => {
      frameId = id;
    });

    const tick = () => {
      if (disposed) return;
      const elapsed = clock.getElapsedTime();
      group.rotation.y = elapsed * 0.025;
      group.rotation.x = Math.sin(elapsed * 0.08) * 0.06;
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
      window.removeEventListener('resize', onResize);
      ptGeo.dispose();
      ptMat.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none opacity-80"
    />
  );
}
