import { clamp } from '../config/schema.js';

const VERTEX_SHADER_SRC = `#version 300 es
out vec2 vUv;
void main() {
  vec2 positions[3] = vec2[3](
    vec2(-1.0, -1.0),
    vec2(3.0, -1.0),
    vec2(-1.0, 3.0)
  );
  vec2 p = positions[gl_VertexID];
  gl_Position = vec4(p, 0.0, 1.0);
  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uCanvasSize;
uniform vec4 uBox;
uniform vec4 uFadeBounds;
uniform vec4 uFadeParams;
uniform float uOpacity;
uniform float uOpaqueBg;

void main() {
  vec2 pos = vUv * uCanvasSize;
  vec2 halfBox = max(vec2(1.0), uBox.zw * 0.5);
  vec2 delta = pos - uBox.xy;
  float s = max(1.0, max(abs(delta.x) / halfBox.x, abs(delta.y) / halfBox.y));
  vec2 sampleUv = clamp(vec2(0.5) + delta / (uBox.zw * s), 0.0, 1.0);
  vec3 color = texture(uTex, sampleUv).rgb;

  float leftEdge = uFadeBounds.x;
  float rightEdge = uFadeBounds.y;
  float leftSpace = leftEdge - uFadeBounds.z;
  float rightSpace = uFadeBounds.w - rightEdge;
  float dist = 0.0;
  if (pos.x < leftEdge && leftSpace > 1.0) {
    dist = clamp((leftEdge - pos.x) / leftSpace, 0.0, 1.0);
  } else if (pos.x > rightEdge && rightSpace > 1.0) {
    dist = clamp((pos.x - rightEdge) / rightSpace, 0.0, 1.0);
  }

  float start = uFadeParams.x;
  float end = max(start + 0.01, uFadeParams.y);
  float power = max(0.1, uFadeParams.z);
  float strength = clamp(uFadeParams.w, 0.0, 1.0);
  float t = clamp((dist - start) / (end - start), 0.0, 1.0);
  float fadeAlpha = (1.0 - strength) + strength * pow(1.0 - t, power);
  float alpha = clamp(fadeAlpha * uOpacity, 0.0, 1.0);

  if (uOpaqueBg > 0.5) {
    vec3 bg = vec3(5.0 / 255.0);
    fragColor = vec4(mix(bg, color, alpha), 1.0);
  } else {
    fragColor = vec4(color * alpha, alpha);
  }
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export class WebGlRadialRenderer {
  constructor() {
    this._canvas = document.createElement('canvas');
    this._gl = this._canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power'
    });
    this._available = false;
    this._program = null;
    this._texture = null;
    this._uniforms = null;

    if (this._gl) {
      this._init();
    }
  }

  get available() {
    return this._available && Boolean(this._gl && !this._gl.isContextLost());
  }

  get canvas() {
    return this._canvas;
  }

  _init() {
    const gl = this._gl;
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    const texture = gl.createTexture();
    if (!texture) {
      gl.deleteProgram(program);
      return;
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this._program = program;
    this._texture = texture;
    this._uniforms = {
      uTex: gl.getUniformLocation(program, 'uTex'),
      uCanvasSize: gl.getUniformLocation(program, 'uCanvasSize'),
      uBox: gl.getUniformLocation(program, 'uBox'),
      uFadeBounds: gl.getUniformLocation(program, 'uFadeBounds'),
      uFadeParams: gl.getUniformLocation(program, 'uFadeParams'),
      uOpacity: gl.getUniformLocation(program, 'uOpacity'),
      uOpaqueBg: gl.getUniformLocation(program, 'uOpaqueBg')
    };
    this._available = true;
  }

  render({
    snapshot,
    width,
    height,
    cx,
    cy,
    boxW,
    boxH,
    leftEdge,
    rightEdge,
    viewportLeft,
    viewportRight,
    fadeStart,
    fadeEnd,
    fadePower,
    fadeStrength,
    opacity,
    opaqueBg
  }) {
    if (!this.available) return false;
    const gl = this._gl;

    // Limiter la surface interne WebGL2 a 960 px de large (le resultat est floute ensuite).
    const downScale = Math.min(1, 960 / Math.max(1, width));
    const rw = Math.max(1, Math.round(width * downScale));
    const rh = Math.max(1, Math.round(height * downScale));

    if (this._canvas.width !== rw || this._canvas.height !== rh) {
      this._canvas.width = rw;
      this._canvas.height = rh;
    }

    gl.viewport(0, 0, rw, rh);
    gl.useProgram(this._program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this._texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshot);

    const sx = rw / Math.max(1, width);
    const sy = rh / Math.max(1, height);

    gl.uniform1i(this._uniforms.uTex, 0);
    gl.uniform2f(this._uniforms.uCanvasSize, rw, rh);
    gl.uniform4f(this._uniforms.uBox, cx * sx, cy * sy, boxW * sx, boxH * sy);
    gl.uniform4f(
      this._uniforms.uFadeBounds,
      leftEdge * sx,
      rightEdge * sx,
      viewportLeft * sx,
      viewportRight * sx
    );
    gl.uniform4f(
      this._uniforms.uFadeParams,
      clamp(Number(fadeStart) || 0, 0, 0.95),
      clamp(Number(fadeEnd) || 0.94, 0.01, 1),
      Math.max(0.1, Number(fadePower) || 1.5),
      clamp(Number(fadeStrength) || 0, 0, 1)
    );
    gl.uniform1f(this._uniforms.uOpacity, clamp(opacity, 0, 1));
    gl.uniform1f(this._uniforms.uOpaqueBg, opaqueBg ? 1 : 0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  destroy() {
    if (this._gl) {
      if (this._texture) this._gl.deleteTexture(this._texture);
      if (this._program) this._gl.deleteProgram(this._program);
      this._gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this._available = false;
    this._program = null;
    this._texture = null;
    this._gl = null;
  }
}
