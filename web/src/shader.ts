export const VERTEX_SHADER = `
attribute vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uEnergy;
uniform vec3 uCore;
uniform vec3 uHalo;
uniform float uRotation;
uniform float uSpin;
uniform float uArc;
uniform float uTurbulence;
uniform float uPresence;
uniform float uLight;

const float TAU = 6.2831853;

float hash(vec3 point) {
  point = fract(point * 0.3183099 + 0.1);
  point *= 17.0;
  return fract(point.x * point.y * point.z * (point.x + point.y + point.z));
}

float noise(vec3 point) {
  vec3 cell = floor(point);
  vec3 local = fract(point);
  local = local * local * (3.0 - 2.0 * local);
  float bottom = mix(
    mix(hash(cell), hash(cell + vec3(1.0, 0.0, 0.0)), local.x),
    mix(hash(cell + vec3(0.0, 1.0, 0.0)), hash(cell + vec3(1.0, 1.0, 0.0)), local.x),
    local.y);
  float top = mix(
    mix(hash(cell + vec3(0.0, 0.0, 1.0)), hash(cell + vec3(1.0, 0.0, 1.0)), local.x),
    mix(hash(cell + vec3(0.0, 1.0, 1.0)), hash(cell + vec3(1.0, 1.0, 1.0)), local.x),
    local.y);
  return mix(bottom, top, local.z);
}

float fbm(vec3 point) {
  float total = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 4; octave++) {
    total += amplitude * noise(point);
    point *= 2.03;
    amplitude *= 0.5;
  }
  return total;
}

vec2 rotate(vec2 point, float angle) {
  float cosine = cos(angle);
  float sine = sin(angle);
  return vec2(cosine * point.x - sine * point.y, sine * point.x + cosine * point.y);
}

float ring(float radius, float target, float width) {
  return 1.0 - smoothstep(0.0, width, abs(radius - target));
}

vec3 innerLight(vec2 inside) {
  vec3 total = vec3(0.0);
  for (int index = 0; index < 3; index++) {
    float seed = float(index);
    float speed = 0.23 + seed * 0.07;
    vec2 center = 0.42 * vec2(cos(uTime * speed + seed * 2.1), sin(uTime * speed * 1.31 + seed * 1.7));
    vec2 offset = inside - center;
    float lobe = exp(-dot(offset, offset) * (3.2 - 1.2 * uEnergy));
    vec3 tint = seed < 0.5 ? uCore : (seed < 1.5 ? mix(uHalo, uCore, 0.2) : mix(uCore, vec3(1.0), 0.4));
    total += tint * lobe;
  }
  return total / 3.0;
}

vec4 shadeOrb(vec2 inside, float edge, float body, float radius) {
  float depth = clamp(length(inside), 0.0, 1.0);
  vec3 normal = vec3(inside, sqrt(max(0.0, 1.0 - depth * depth)));
  vec3 light = normalize(vec3(-0.45, 0.6, 0.66));
  float diffuse = clamp(dot(normal, light), 0.0, 1.0);
  vec3 shadow = mix(uHalo * 0.22, mix(uHalo, uCore, 0.3), uLight);
  vec3 color = mix(shadow, uCore * mix(0.8, 1.0, uLight), 0.12 + 0.55 * diffuse);
  float shimmer = fbm(vec3(rotate(inside, uTime * 0.08) * 1.4, uTime * 0.12)) - 0.5;
  color += innerLight(inside + shimmer * 0.25) * mix(0.32 + 0.6 * uEnergy, 0.5 + 0.8 * uEnergy, uLight);
  float rim = pow(1.0 - normal.z, 2.6);
  color = mix(color, mix(uCore, vec3(1.0), 0.5), rim * (0.5 + 0.35 * uEnergy));
  color += vec3(1.0) * pow(diffuse, 28.0) * 0.4;
  float fade = 1.0 - smoothstep(0.78, 1.0, radius);
  float glow = exp(-max(edge, 0.0) * (8.0 - 3.5 * uEnergy)) * (0.3 + 0.7 * uEnergy) * fade;
  vec4 halo = vec4(uHalo * glow, glow * mix(0.3, 0.5, uLight));
  return vec4(min(color, vec3(1.0)) * body, body) + halo * (1.0 - body);
}

vec4 orbLayer(vec2 uv, float radius, float angle, float pixel) {
  vec2 direction = uv / max(radius, 1e-4);
  float wobble = fbm(vec3(direction * 1.3, uTime * 0.3)) - 0.5;
  float ripple = sin(angle * 3.0 + uTime * 1.4) * 0.6 + sin(angle * 5.0 - uTime * 1.9) * 0.4;
  float size = 0.42 + uEnergy * 0.07;
  float edgeRadius = size + wobble * (0.016 + 0.07 * uTurbulence * uEnergy) + ripple * 0.012 * uEnergy;
  float edge = radius - edgeRadius;
  float body = 1.0 - smoothstep(-pixel, pixel, edge);
  return shadeOrb(uv / edgeRadius, edge, body, radius);
}

float tickLayer(float radius, float angle, float pixel) {
  float count = 120.0;
  float turn = fract(angle / TAU + 1.0 + uRotation * 0.015);
  float index = floor(turn * count);
  float cell = fract(turn * count) - 0.5;
  float width = pixel * count / (TAU * max(radius, 0.1)) * 0.9;
  float column = 1.0 - smoothstep(width, width + pixel * count / (TAU * 0.8), abs(cell));
  float jitter = noise(vec3(index * 0.37, uTime * 2.4, 0.0));
  float tickLength = 0.012 + uEnergy * uEnergy * 0.11 * (0.35 + 0.65 * jitter);
  float start = 0.8;
  float span = smoothstep(start - pixel, start, radius) * (1.0 - smoothstep(start + tickLength, start + tickLength + pixel, radius));
  return column * span * (0.22 + 0.6 * uEnergy);
}

float arcLayer(float radius, float angle, float pixel) {
  float turn = fract((angle / TAU) - uRotation * 0.16 + 1.0);
  float tail = smoothstep(0.0, 0.28, turn) * step(turn, 0.28);
  float head = pow(tail, 2.2) * (1.0 - smoothstep(0.27, 0.28, turn));
  return head * ring(radius, 0.74, pixel * 2.2) * uArc;
}

float orbiterLayer(vec2 uv, float pixel) {
  float total = 0.0;
  for (int index = 0; index < 3; index++) {
    float phase = float(index) * TAU / 3.0 + uRotation;
    vec2 center = vec2(cos(phase), sin(phase)) * 0.66;
    float distanceToCenter = length(uv - center);
    total += exp(-distanceToCenter * distanceToCenter / (pixel * pixel * 18.0 + 0.0004));
  }
  return total * clamp(uSpin, 0.0, 1.0) * (1.0 - uArc);
}

float bracketLayer(float radius, float angle, float pixel) {
  float turn = fract(angle / TAU + uRotation * 0.02 + 1.0);
  float segment = fract(turn * 4.0);
  float visible = smoothstep(0.08, 0.1, segment) * (1.0 - smoothstep(0.4, 0.42, segment));
  return visible * ring(radius, 0.93, pixel * 1.1) * 0.22;
}

void main() {
  float shortSide = min(uResolution.x, uResolution.y);
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * shortSide);
  float pixel = 2.0 / shortSide;
  float radius = length(uv);
  float angle = atan(uv.y, uv.x);
  vec4 orb = orbLayer(uv, radius, angle, pixel);
  float lines = ring(radius, 0.74, pixel * 1.2) * 0.16 + bracketLayer(radius, angle, pixel);
  float accents = tickLayer(radius, angle, pixel) + arcLayer(radius, angle, pixel) + orbiterLayer(uv, pixel);
  vec3 lineColor = mix(vec3(0.75, 0.82, 0.95), vec3(0.2, 0.26, 0.38), uLight);
  vec4 overlay = vec4(lineColor * lines, lines) + vec4(uCore * accents, accents);
  vec4 color = (orb + overlay * (1.0 - orb.a)) * uPresence;
  gl_FragColor = vec4(min(color.rgb, vec3(1.0)), clamp(color.a, 0.0, 1.0));
}
`;
