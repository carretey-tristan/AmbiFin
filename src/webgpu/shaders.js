export const DOWNSCALE_WGSL = `
struct VertexOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f
};

@vertex fn vs(@builtin(vertex_index) idx: u32) -> VertexOut {
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0)
  );
  let p = positions[idx];
  var out: VertexOut;
  out.pos = vec4f(p, 0.0, 1.0);
  out.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

@group(0) @binding(0) var inputTexture: texture_2d<f32>;
@group(0) @binding(1) var inputSampler: sampler;

@fragment fn fs(in: VertexOut) -> @location(0) vec4f {
  return textureSample(inputTexture, inputSampler, in.uv);
}
`;

export const COMPOSITOR_WGSL = `
struct Varying {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f
};

@vertex fn vs(@builtin(vertex_index) idx: u32) -> Varying {
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0)
  );
  let v = positions[idx];
  var out: Varying;
  out.pos = vec4f(v, 0.0, 1.0);
  out.uv = vec2f(0.5 * v.x + 0.5, 0.5 - 0.5 * v.y);
  return out;
}

struct Settings {
  content: vec4f, // left, top, right, bottom en coordonnees UV
  params: vec4f   // x: largeur fondu bord, y: intensite, z/w: reserve
};

@group(0) @binding(0) var halo: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var<uniform> settings: Settings;

@fragment fn fs(in: Varying) -> @location(0) vec4f {
  let p = in.uv;
  let r = settings.content;
  let blend = settings.params.x;
  let outside = p.x < r.x || p.x > r.z || p.y < r.y || p.y > r.w;
  var visibility = 0.0;

  if (outside) {
    visibility = 1.0;
  } else if (blend > 0.00001 && p.y >= r.y && p.y <= r.w) {
    let dist = min(p.x - r.x, r.z - p.x);
    visibility = 1.0 - smoothstep(0.0, blend, dist);
  }

  if (visibility < 0.0001) {
    discard;
  }

  let color = textureSampleLevel(halo, linearSampler, p, 0.0);
  return vec4f(color.rgb, color.a * visibility * settings.params.y);
}
`;
