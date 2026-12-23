import type * as THREE from 'three';

/**
 * Detects software WebGL rasterizers (SwiftShader, llvmpipe, WARP) using the
 * renderer string so we can tune pixel ratio, shadows, and frame pacing
 * without changing scene contents or UI layout.
 */
export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function isWebglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Creates a safe software-WebGL frame pacer that waits for GPU completion via
 * fenceSync before scheduling the next tick, preventing main-thread starvation.
 */
export function createAfterDraw(
  renderer: THREE.WebGLRenderer,
  setTimer: (id: number) => void,
) {
  return (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          setTimer(window.setTimeout(poll, 5));
        } else {
          if (sync) gl.deleteSync(sync);
          setTimer(window.setTimeout(cb, 80));
        }
      };
      setTimer(window.setTimeout(poll, 5));
    } else {
      setTimer(window.setTimeout(cb, 80));
    }
  };
}
