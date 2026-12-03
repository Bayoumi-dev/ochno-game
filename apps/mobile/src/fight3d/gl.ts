import { BONE_COUNT } from './character';
import { STRIDE, type MeshData } from './mesh';

const BODY_VS = `#version 300 es
precision highp float;
in vec3 a_pos;
in vec3 a_normal;
in vec3 a_color;
in vec4 a_skin;
uniform mat4 u_bones[${BONE_COUNT}];
uniform mat4 u_model;
uniform mat4 u_view;
uniform vec3 u_light;
uniform vec3 u_eye;
uniform float u_outline;
uniform float u_shadow;
out vec3 v_color;
out vec3 v_normal;
out vec3 v_world;
void main() {
  mat4 skin = u_bones[int(a_skin.x)] * (1.0 - a_skin.z) + u_bones[int(a_skin.y)] * a_skin.z;
  mat4 m = u_model * skin;
  vec4 world = m * vec4(a_pos, 1.0);
  vec3 n = normalize(mat3(m) * a_normal);
  if (u_outline > 0.0) {
    // Thicker further away, so the line keeps its width on screen.
    float far = length(u_eye - world.xyz);
    world.xyz += n * (u_outline * a_skin.w * (0.5 + far * 0.11));
    if (a_skin.w < 0.5) world.xyz = vec3(0.0, -50.0, 0.0);
  }
  if (u_shadow > 0.0) {
    world.xz -= u_light.xz / u_light.y * max(world.y, 0.0);
    world.y = 0.012;
  }
  v_color = a_color;
  v_normal = n;
  v_world = world.xyz;
  gl_Position = u_view * world;
}`;

const BODY_FS = `#version 300 es
precision highp float;
in vec3 v_color;
in vec3 v_normal;
in vec3 v_world;
uniform vec3 u_light;
uniform vec3 u_eye;
uniform vec4 u_solid;
uniform vec4 u_tint;
uniform vec3 u_fog;
uniform vec3 u_shade;
out vec4 color;
void main() {
  if (u_solid.a > 0.0) {
    color = vec4(u_solid.rgb, 1.0);
    return;
  }
  vec3 n = normalize(v_normal);
  float lit = dot(n, u_light);
  float band = smoothstep(-0.04, 0.1, lit);
  vec3 c = v_color * mix(u_shade, vec3(1.0), band);
  vec3 eye = normalize(u_eye - v_world);
  float rim = smoothstep(0.62, 0.86, 1.0 - max(dot(n, eye), 0.0)) * step(0.0, lit);
  c += rim * 0.12;
  c = mix(c, u_tint.rgb, u_tint.a);
  float d = length(u_eye - v_world);
  c = mix(c, u_fog, smoothstep(26.0, 78.0, d) * 0.85);
  color = vec4(c, 1.0);
}`;

const FX_VS = `#version 300 es
precision highp float;
in vec3 a_pos;
in vec4 a_color;
uniform mat4 u_view;
out vec4 v_color;
void main() {
  v_color = a_color;
  gl_Position = u_view * vec4(a_pos, 1.0);
}`;

const FX_FS = `#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 color;
void main() {
  color = v_color;
}`;

const SKY_VS = `#version 300 es
precision highp float;
in vec2 a_at;
out float v_y;
void main() {
  v_y = a_at.y;
  gl_Position = vec4(a_at, 0.999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision mediump float;
in float v_y;
uniform vec3 u_top;
uniform vec3 u_low;
out vec4 color;
void main() {
  color = vec4(mix(u_low, u_top, smoothstep(-0.1, 1.0, v_y)), 1.0);
}`;

export type GL = WebGL2RenderingContext;
type Uniforms = Record<string, WebGLUniformLocation | null>;
export type Program = { id: WebGLProgram; u: Uniforms };
export type Mesh = { vao: WebGLVertexArrayObject; count: number };

function compile(
  gl: GL,
  vs: string,
  fs: string,
  attributes: string[],
  uniforms: string[],
): Program {
  const id = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Shader: ${gl.getShaderInfoLog(shader) ?? ''}`);
    }
    gl.attachShader(id, shader);
  }
  attributes.forEach((name, i) => gl.bindAttribLocation(id, i, name));
  gl.linkProgram(id);
  if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
    throw new Error(`Program: ${gl.getProgramInfoLog(id) ?? ''}`);
  }
  const u: Uniforms = {};
  for (const name of uniforms) u[name] = gl.getUniformLocation(id, name);
  return { id, u };
}

export function bodyProgram(gl: GL): Program {
  return compile(
    gl,
    BODY_VS,
    BODY_FS,
    ['a_pos', 'a_normal', 'a_color', 'a_skin'],
    [
      'u_bones',
      'u_model',
      'u_view',
      'u_light',
      'u_eye',
      'u_outline',
      'u_shadow',
      'u_solid',
      'u_tint',
      'u_fog',
      'u_shade',
    ],
  );
}

export function fxProgram(gl: GL): Program {
  return compile(gl, FX_VS, FX_FS, ['a_pos', 'a_color'], ['u_view']);
}

export function skyProgram(gl: GL): Program {
  return compile(gl, SKY_VS, SKY_FS, ['a_at'], ['u_top', 'u_low']);
}

export function uploadMesh(gl: GL, data: MeshData): Mesh {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
  const size = STRIDE * 4;
  [3, 3, 3, 4].forEach((n, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, size, i * 12);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: data.indices.length };
}

/** Floats per effect vertex: position 3, colour 4. */
export const FX_STRIDE = 7;

export function fxBuffer(gl: GL, vertices: number) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices * FX_STRIDE), gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, FX_STRIDE * 4, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, FX_STRIDE * 4, 12);
  gl.bindVertexArray(null);
  return { vao, buffer };
}

export function skyQuad(gl: GL): Mesh {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return { vao, count: 3 };
}
