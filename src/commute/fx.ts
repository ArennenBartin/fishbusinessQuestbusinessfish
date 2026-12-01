// The original build's screen warp, ported from its two RPG Maker plugins:
//   Cyberdelic.js (Brem): music-driven wobble, RGB split, hue rotation and bloom.
//   SpatialDistortion_MZ.js: fisheye bulge and circular ripples.
// The shader math and every value are copied from the plugins and plugins.js:
//   Ripple Speed 5.0, Ripple Frequency 40.0, Ripple Strength 0.01, Fisheye Bulge 1.2.
// RPG Maker applied Cyberdelic first and SpatialDistortion second to the map scene.
// Here they warp the world only; dialogue and menus are drawn crisp on top.
//
// The 3D commute tunes them (CLEAR below): the middle of the screen, where Fish is, keeps its
// geometry exactly, so it stays crisp, and only its colours cycle and bloom; the ripples, the
// RGB split, a bowl-like stretch and a slow hue swirl grow toward the edges. With calm at 0 the
// shaders run the plugins' math unchanged (the 2D commute).

const VERTEX = `
attribute vec2 aPos;
varying vec2 vTextureCoord;
void main() {
  vTextureCoord = vec2((aPos.x + 1.0) * 0.5, (1.0 - aPos.y) * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

// Our framebuffer stores rows bottom-up; PIXI's filter textures did not. uFlip undoes that
// on reads so the plugin math sees the same coordinates it did in RPG Maker.
// uLinear: the source holds linear light (a three.js render target): encode it as the screen would.
const SAMPLE = `
uniform float uFlip;
uniform float uLinear;
vec4 sampleScreen(sampler2D s, vec2 uv) {
  vec4 c = texture2D(s, vec2(uv.x, uFlip > 0.5 ? 1.0 - uv.y : uv.y));
  if (uLinear > 0.5) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c.rgb));
  return c;
}`

// Zero by default in the original WebGL renderer. Widescreen supplies Fish's projected
// position to both passes so the colour split and the lens open up together.
const WARP_FOCUS = `
uniform vec3 uFishFocus;
vec2 warpCenter() {
  return uFishFocus.z > 0.5 ? uFishFocus.xy : vec2(0.5);
}
float warpEdge(vec2 uv, float dist) {
  if (uCalm <= 0.0) return 1.0;
  if (uFishFocus.z < 0.5) return smoothstep(uCalm, 0.62, dist);
  vec2 dir = uv - uFishFocus.xy;
  vec2 span = mix(uFishFocus.xy, 1.0 - uFishFocus.xy, step(vec2(0.0), dir));
  vec2 progress = abs(dir) / max(span, vec2(0.001));
  float rim = dist / max(max(progress.x, progress.y), 0.001);
  float outer = max(0.001, rim * 0.95);
  return smoothstep(min(uCalm * 1.25, outer * 0.65), outer, dist);
}`

export const CYBERDELIC = `
precision mediump float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform float uTime;
uniform float uBass;
uniform float uBassVolume;
uniform float uMid;
uniform float uHigh;
uniform float uCalm;
uniform float uAspect;
uniform float uSplitK;
uniform float uWobbleK;
uniform float uEdgeHue;
uniform float uKeepTileHue;
uniform float uBloomK;
${SAMPLE}
${WARP_FOCUS}
vec3 hueShift(vec3 c, float a){
  const vec3 k = vec3(0.57735);
  float cosA = cos(a);
  return c*cosA + cross(k,c)*sin(a) + k*dot(k,c)*(1.0-cosA);
}
void main() {
  vec2 uv = vTextureCoord;
  // 0 in the calm middle, 1 at the edges (always 1 when calm is 0: the plugin as it was).
  vec2 fromMid = uv - warpCenter();
  fromMid.x *= uAspect;
  float edge = warpEdge(uv, length(fromMid));
  float wobble = sin(uv.y * 100.0 + (uTime * 1.0 + uBass * 1.0)) * 0.001 * uWobbleK * edge;
  float split = uBassVolume * 0.002 * uSplitK * edge;
  float r = sampleScreen(uSampler, vec2(uv.x + wobble + split, uv.y)).r;
  float g = sampleScreen(uSampler, vec2(uv.x + wobble, uv.y)).g;
  float b = sampleScreen(uSampler, vec2(uv.x + wobble - split, uv.y)).b;
  float alpha = sampleScreen(uSampler, uv + wobble).a;
  vec3 originalRGB = vec3(r, g, b);
  float swirl = uEdgeHue * edge * sin(atan(fromMid.y, fromMid.x) * 2.0 + uTime * 0.35);
  vec3 shiftedRGB = hueShift(originalRGB, uMid * 0.05 + swirl);
  float redDominance = r - max(g, b);
  float protection = clamp(redDominance * 4.0, 0.0, 1.0);
  // Hold the amber and cobalt inks through the music cycle on checker floors.
  float gold = min(r - g, g - b);
  float blue = b - max(r, g);
  protection = max(protection, uKeepTileHue * smoothstep(0.015, 0.08, max(gold, blue)));
  vec3 finalRGB = mix(shiftedRGB, originalRGB, protection);
  vec3 brightPart = max(finalRGB - vec3(0.1), 0.0);
  float bloomStrength = uHigh * 0.5 * uBloomK;
  finalRGB += brightPart * bloomStrength;
  gl_FragColor = vec4(finalRGB, alpha);
}`

export const SPATIAL = `
precision mediump float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform float uTime;
uniform float uAspect;
uniform float uRippleFreq;
uniform float uRippleStr;
uniform float uLensStr;
uniform float uCalm;
${SAMPLE}
${WARP_FOCUS}
void main() {
  vec2 uv = vTextureCoord;
  vec2 center = warpCenter();
  vec2 dir = uv - center;
  vec2 distVec = dir;
  distVec.x *= uAspect;
  float dist = length(distVec);
  if (uCalm > 0.0) {
    // The middle samples exactly where it is; toward the edges the picture stretches outward a
    // little, like the rim of a bowl, and ripples.
    float edge = warpEdge(uv, dist);
    vec2 bowl = center + dir * (1.0 - uLensStr * edge * edge);
    float ring = sin(dist * uRippleFreq - uTime);
    gl_FragColor = sampleScreen(uSampler, bowl + dir * ring * uRippleStr * edge);
    return;
  }
  vec2 lensUV = center + dir * pow(dist * 2.0, uLensStr) / (dist * 2.0);
  if(dist == 0.0) lensUV = center;
  float wave = sin(dist * uRippleFreq - uTime);
  vec2 rippleOffset = dir * wave * uRippleStr;
  gl_FragColor = sampleScreen(uSampler, lensUV + rippleOffset);
}`

export const WARP = { rippleSpeed: 5.0, rippleFrequency: 40.0, rippleStrength: 0.01, fisheyeBulge: 1.2 }

// Where an output pixel samples the world from, ignoring the small ripple. Used to turn a
// tap on the warped screen back into the tile under the finger.
export function unwarp(u: number, v: number, aspect: number): [number, number] {
  const dx = u - 0.5,
    dy = v - 0.5
  const dist = Math.hypot(dx * aspect, dy)
  if (dist === 0) return [0.5, 0.5]
  const k = Math.pow(dist * 2, WARP.fisheyeBulge) / (dist * 2)
  return [0.5 + dx * k, 0.5 + dy * k]
}

export type Spectrum = () => Uint8Array | null

// Cyberdelic's analyser state, advanced once per 60 Hz frame as in RPG Maker.
export function createWarpClock(spectrum: Spectrum) {
  const c = { frames: 0, colorClock: 0, wobbleClock: 0, audio: { bass: 0, mid: 0, high: 0 }, tick }
  let last = performance.now()
  function updateAudio() {
    const audio = c.audio
    // For looking at the warp without music: set fbqWarpLevels = { bass, mid, high } in the console.
    const forced = (globalThis as { fbqWarpLevels?: { bass: number; mid: number; high: number } }).fbqWarpLevels
    if (forced) {
      Object.assign(audio, forced)
      c.colorClock = (c.colorClock + audio.mid * 0.1) % 6.283
      c.wobbleClock += audio.bass * 0.05
      return
    }
    const data = spectrum()
    if (!data) {
      audio.bass *= 0.9
      audio.mid *= 0.9
      audio.high *= 0.9
      return
    }
    let b = 0
    for (let i = 0; i < 6; i++) b += data[i]
    let m = 0
    for (let i = 6; i < 30; i++) m += data[i]
    let h = 0
    for (let i = 30; i < 150; i++) h += data[i]
    const sens = 4.0
    audio.bass = audio.bass * 0.8 + Math.min((b / 6 / 255) * sens, 2.0) * 0.2
    audio.mid = audio.mid * 0.8 + Math.min((m / 24 / 255) * sens, 2.0) * 0.2
    audio.high = audio.high * 0.8 + Math.min((h / 120 / 255) * sens, 2.0) * 0.2
    c.colorClock += audio.mid * 0.1
    c.wobbleClock += audio.bass * 0.05
    if (c.colorClock > 6.283) c.colorClock -= 6.283
  }
  function tick() {
    const now = performance.now()
    const steps = Math.max(1, Math.min(4, Math.round(((now - last) / 1000) * 60)))
    last = now
    for (let i = 0; i < steps; i++) {
      c.frames++
      updateAudio()
    }
  }
  return c
}
export type WarpClock = ReturnType<typeof createWarpClock>

// calm: radius of the still middle (0 = the plugins as they were). lens: the bulge exponent when
// calm is 0, otherwise how far the edges stretch. split, wobble, bloom: multiples of the plugin's.
// edgeHue: radians of hue swirl at the edges.
export type WarpTuning = {
  calm: number
  lens: number
  rippleSpeed: number
  rippleFrequency: number
  rippleStrength: number
  split: number
  wobble: number
  edgeHue: number
  bloom: number
}
export const ORIGINAL: WarpTuning = {
  calm: 0,
  lens: WARP.fisheyeBulge,
  rippleSpeed: WARP.rippleSpeed,
  rippleFrequency: WARP.rippleFrequency,
  rippleStrength: WARP.rippleStrength,
  split: 1,
  wobble: 1,
  edgeHue: 0,
  bloom: 1,
}
// The 3D commute: clear where Fish is, psychedelic round the edges.
export const CLEAR: WarpTuning = {
  calm: 0.2,
  lens: 0.09,
  rippleSpeed: 2.6,
  rippleFrequency: 24,
  rippleStrength: 0.007,
  split: 1.6,
  wobble: 1.6,
  edgeHue: 0.9,
  bloom: 0.85,
}

export function createWarp(canvas: HTMLCanvasElement, width: number, height: number, spectrum: Spectrum, tune: WarpTuning = ORIGINAL) {
  canvas.width = width
  canvas.height = height
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: false })
  if (!gl) return null

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    return s
  }
  const program = (frag: string) => {
    const p = gl.createProgram()!
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag))
    gl.bindAttribLocation(p, 0, 'aPos')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
    return p
  }
  let cyber: WebGLProgram, spatial: WebGLProgram
  try {
    cyber = program(CYBERDELIC)
    spatial = program(SPATIAL)
  } catch (error) {
    console.warn('Warp disabled:', error)
    return null
  }

  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  // Textures match the screen exactly, as PIXI's full-screen filter textures did,
  // and clamp at the edges, so the bulge smears the border pixels outward.
  const texture = () => {
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }
  const source = texture()
  const middle = texture()
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  const fbo = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, middle, 0)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  const u = (p: WebGLProgram, name: string) => gl.getUniformLocation(p, name)
  const cu = {
    time: u(cyber, 'uTime'), bass: u(cyber, 'uBass'), kick: u(cyber, 'uBassVolume'), mid: u(cyber, 'uMid'),
    high: u(cyber, 'uHigh'), flip: u(cyber, 'uFlip'), sampler: u(cyber, 'uSampler'),
    calm: u(cyber, 'uCalm'), aspect: u(cyber, 'uAspect'), split: u(cyber, 'uSplitK'), wobble: u(cyber, 'uWobbleK'),
    edgeHue: u(cyber, 'uEdgeHue'), bloom: u(cyber, 'uBloomK'),
  }
  const su = {
    time: u(spatial, 'uTime'), aspect: u(spatial, 'uAspect'), freq: u(spatial, 'uRippleFreq'),
    str: u(spatial, 'uRippleStr'), lens: u(spatial, 'uLensStr'), flip: u(spatial, 'uFlip'), sampler: u(spatial, 'uSampler'),
    calm: u(spatial, 'uCalm'),
  }

  const clock = createWarpClock(spectrum)
  return {
    render(world: HTMLCanvasElement) {
      clock.tick()
      const { frames, wobbleClock, colorClock, audio } = clock
      gl.viewport(0, 0, width, height)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, source)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, world)

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
      gl.useProgram(cyber)
      gl.uniform1i(cu.sampler, 0)
      gl.uniform1f(cu.flip, 0)
      gl.uniform1f(cu.time, frames / 30.0)
      gl.uniform1f(cu.bass, wobbleClock)
      gl.uniform1f(cu.kick, audio.bass)
      gl.uniform1f(cu.mid, colorClock)
      gl.uniform1f(cu.high, audio.high)
      gl.uniform1f(cu.calm, tune.calm)
      gl.uniform1f(cu.aspect, width / height)
      gl.uniform1f(cu.split, tune.split)
      gl.uniform1f(cu.wobble, tune.wobble)
      gl.uniform1f(cu.edgeHue, tune.edgeHue)
      gl.uniform1f(cu.bloom, tune.bloom)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(gl.TEXTURE_2D, middle)
      gl.useProgram(spatial)
      gl.uniform1i(su.sampler, 0)
      gl.uniform1f(su.flip, 1)
      gl.uniform1f(su.time, (frames / 60.0) * tune.rippleSpeed)
      gl.uniform1f(su.aspect, width / height)
      gl.uniform1f(su.freq, tune.rippleFrequency)
      gl.uniform1f(su.str, tune.rippleStrength)
      gl.uniform1f(su.lens, tune.lens)
      gl.uniform1f(su.calm, tune.calm)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
  }
}
