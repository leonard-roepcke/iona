import type { IndicatorState } from "./indicator";
import {
  blendVisual,
  type Levels,
  SILENT_LEVELS,
  smoothLevels,
  type VisualTarget,
  visualTarget,
} from "./levels";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "./shader";
import type { Theme } from "./theme";

export type OrbInput = {
  state: IndicatorState;
  levels: Levels;
  theme: Theme;
  reducedMotion: boolean;
};

export type OrbHandle = { stop_inplace: () => void };

type Program = {
  gl: WebGLRenderingContext;
  uniforms: Record<string, WebGLUniformLocation | null>;
};

type Motion = {
  time: number;
  rotation: number;
  levels: Levels;
  visual: VisualTarget;
};

const UNIFORMS = [
  "uResolution",
  "uTime",
  "uEnergy",
  "uCore",
  "uHalo",
  "uRotation",
  "uSpin",
  "uArc",
  "uTurbulence",
  "uPresence",
  "uLight",
];

const MAX_PIXEL_RATIO = 2;
const MAX_FRAME_MS = 64;

export function startOrb(canvas: HTMLCanvasElement, readInput: () => OrbInput): OrbHandle | null {
  const program = createProgram(canvas);
  if (program === null) {
    return null;
  }
  const first = readInput();
  let motion: Motion = {
    time: 0,
    rotation: 0,
    levels: SILENT_LEVELS,
    visual: visualTarget(first.state, SILENT_LEVELS, first.theme),
  };
  let previous = performance.now();
  let frame = 0;
  const tick = (now: number) => {
    const elapsed = Math.min(now - previous, MAX_FRAME_MS);
    previous = now;
    motion = advanceMotion(motion, readInput(), elapsed);
    resizeCanvas_inplace(canvas);
    drawFrame_inplace(program, motion, readInput().theme);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return { stop_inplace: () => cancelAnimationFrame(frame) };
}

function advanceMotion(motion: Motion, input: OrbInput, elapsedMs: number): Motion {
  const levels = smoothLevels(motion.levels, input.levels, elapsedMs);
  const target = visualTarget(input.state, levels, input.theme);
  const calmed = input.reducedMotion ? calmTarget(target) : target;
  const visual = blendVisual(motion.visual, calmed, elapsedMs);
  const speed = input.reducedMotion ? 0.12 : 1;
  const seconds = (elapsedMs / 1000) * speed;
  return {
    time: motion.time + seconds,
    rotation: motion.rotation + seconds * visual.spin * 2.2,
    levels,
    visual,
  };
}

function calmTarget(target: VisualTarget): VisualTarget {
  return { ...target, energy: target.energy * 0.5, turbulence: target.turbulence * 0.3 };
}

function resizeCanvas_inplace(canvas: HTMLCanvasElement): void {
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function drawFrame_inplace(program: Program, motion: Motion, theme: Theme): void {
  const { gl, uniforms } = program;
  const { visual } = motion;
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(uniforms.uResolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.uniform1f(uniforms.uTime, motion.time);
  gl.uniform1f(uniforms.uEnergy, visual.energy);
  gl.uniform3f(uniforms.uCore, ...visual.core);
  gl.uniform3f(uniforms.uHalo, ...visual.halo);
  gl.uniform1f(uniforms.uRotation, motion.rotation);
  gl.uniform1f(uniforms.uSpin, visual.spin);
  gl.uniform1f(uniforms.uArc, visual.arc);
  gl.uniform1f(uniforms.uTurbulence, visual.turbulence);
  gl.uniform1f(uniforms.uPresence, visual.presence);
  gl.uniform1f(uniforms.uLight, theme === "light" ? 1 : 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function createProgram(canvas: HTMLCanvasElement): Program | null {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true });
  if (gl === null) {
    return null;
  }
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (vertex === null || fragment === null || program === null) {
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    return null;
  }
  gl.useProgram(program);
  bindQuad_inplace(gl, program);
  const uniforms = Object.fromEntries(
    UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
  );
  return { gl, uniforms };
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (shader === null) {
    return null;
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn(gl.getShaderInfoLog(shader));
    return null;
  }
  return shader;
}

function bindQuad_inplace(gl: WebGLRenderingContext, program: WebGLProgram): void {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const location = gl.getAttribLocation(program, "aPosition");
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
}
