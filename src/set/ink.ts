// Crayon ink: the concept art's sketchy, off-register look, laid over the 3D world (the sets, the
// modelled neighbours, the 3D props) and never over the 2D sprites. Two extra renders a frame:
//  - the 3D things alone (layer INK), with their surface angles and depth;
//  - the whole scene, with its depth.
// Then one pass draws, on whatever pixel shows a 3D surface (nothing nearer in front of it):
//  - outlines wherever depth or angle jumps, wobbling and redrawn a few times a second so they
//    boil gently like hand-drawn line, printed a little off-register in magenta and cyan;
//  - crayon hatching scribbled into the darker parts, in an off colour;
//  - a little grain, like the paper under the crayon.
import * as THREE from 'three'

export const INK_LAYER = 2
// Dry/wet: the ink mixed in at 60% over the plain picture, so Fish's sprite sits in it.
export const INK_WET = 0.6

// Put a 3D object (and everything in it) on the ink layer, except water, which keeps its ripples.
export function inked(obj: THREE.Object3D) {
  obj.traverse((o) => {
    if (o.userData.noInk) return
    o.layers.enable(INK_LAYER)
  })
}

const VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uColor, uColorDepth, uNormal, uInkDepth;
uniform vec2 uPx; // One pixel.
uniform float uNear, uFar, uBoil, uStrength, uWet; // uWet: how much of the ink is mixed in over the plain picture.

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float lin(float d) { return (uNear * uFar) / (uFar - d * (uFar - uNear)); }
vec3 nrm(vec2 uv) { return texture2D(uNormal, uv).xyz * 2.0 - 1.0; }

// How strongly an outline crosses this point: depth or surface angle jumping between neighbours.
float edge(vec2 uv) {
  float d0 = lin(texture2D(uInkDepth, uv).r);
  vec3 n0 = nrm(uv);
  float e = 0.0;
  vec2 dirs[4];
  dirs[0] = vec2(1.0, 0.0); dirs[1] = vec2(-1.0, 0.0); dirs[2] = vec2(0.0, 1.0); dirs[3] = vec2(0.0, -1.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = uv + dirs[i] * uPx * 1.4;
    float d = lin(texture2D(uInkDepth, q).r);
    e = max(e, smoothstep(0.012, 0.05, abs(d - d0) / d0));
    e = max(e, smoothstep(0.22, 0.5, 1.0 - dot(n0, nrm(q))));
  }
  return e;
}

void main() {
  vec3 col = texture2D(uColor, vUv).rgb;
  float dc = texture2D(uColorDepth, vUv).r, di = texture2D(uInkDepth, vUv).r;
  // Only on a 3D surface with nothing (a sprite, an effect, water) in front of it.
  bool surface = di < 0.99999 && dc >= di - 0.00004;
  bool silhouette = di >= 0.99999 && dc >= 0.99999;
  if (!surface && !silhouette) { gl_FragColor = vec4(col, 1.0); return; }
  // The line wobbles, and is redrawn a few times a second.
  vec2 jit = (vec2(noise(vUv * vec2(160.0, 120.0) + uBoil * 17.0), noise(vUv * vec2(150.0, 130.0) - uBoil * 13.0)) - 0.5) * uPx * 1.0; // A slight wobble: more is disorienting on the move.
  vec2 uv = vUv + jit;
  float e0 = edge(uv);
  // Printed off-register: a magenta pass and a cyan one, each a little out.
  float em = edge(uv + uPx * vec2(2.2, -1.0));
  float ec = edge(uv + uPx * vec2(-2.0, 1.2));
  // Crayon: lines aren't solid; some of the wax doesn't take.
  float wax = 0.65 + 0.35 * noise(gl_FragCoord.xy * 0.7 + uBoil * 5.0);
  vec3 ink = vec3(0.05, 0.02, 0.09);
  vec3 c = col;
  if (surface) {
    // Hatching in the shadows: diagonal crayon strokes, a second set across them where it's darkest.
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float shade = smoothstep(0.30, 0.04, l);
    vec2 g = gl_FragCoord.xy;
    float wob = noise(g * 0.05 + uBoil * 3.0) * 2.5;
    float h1 = smoothstep(0.55, 0.85, abs(fract((g.x + g.y + wob) / 7.0) * 2.0 - 1.0));
    float h2 = smoothstep(0.55, 0.85, abs(fract((g.x - g.y - wob) / 9.0) * 2.0 - 1.0));
    float strokes = max(h1 * step(0.25, shade), h2 * step(0.6, shade)) * (0.55 + 0.45 * noise(g * 0.12));
    // An off colour: the surface's own, pushed toward magenta and lifted.
    vec3 off = clamp(vec3(col.r * 1.7 + 0.1, col.g * 0.8 + 0.02, col.b * 1.9 + 0.12), 0.0, 1.0);
    c = mix(c, off, strokes * shade * 0.55 * uStrength);
    // Grain.
    c *= 0.94 + 0.12 * hash(floor(g * 0.5) + floor(uBoil) * 3.1);
  }
  c = mix(c, vec3(1.0, 0.18, 0.62), clamp(em - e0, 0.0, 1.0) * 0.6 * uStrength * wax);
  c = mix(c, vec3(0.2, 0.85, 1.0), clamp(ec - e0, 0.0, 1.0) * 0.5 * uStrength * wax);
  c = mix(c, ink, e0 * 0.85 * uStrength * wax);
  gl_FragColor = vec4(mix(col, c, uWet), 1.0);
}
`

export function createInk(renderer: THREE.WebGLRenderer, width: number, height: number) {
  const target = (encoded: boolean) => {
    const t = new THREE.WebGLRenderTarget(width, height, { depthBuffer: true })
    t.depthTexture = new THREE.DepthTexture(width, height)
    if (encoded) {
      // Written encoded, as to the screen (see view.ts's warp): read back the same way.
      t.texture.colorSpace = THREE.SRGBColorSpace
      t.texture.internalFormat = 'RGBA8'
      ;(t as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true
    }
    return t
  }
  const color = target(true)
  const surfaces = target(false) // Normals stay as they are: no encoding.
  const normals = new THREE.MeshNormalMaterial()
  // The surfaces' angles are drawn with a normals material standing in for each thing's own. One
  // shared stand-in (scene.overrideMaterial) would have three.js work its shader settings out
  // again every time it passed between a rigged neighbour and a plain mesh, many times a frame,
  // making garbage that the browser stops to collect: a hitch every second or so. Instead each
  // kind of thing has a stand-in of its own, made once.
  const standIns = new Map<string, THREE.MeshNormalMaterial>()
  type Drawn = THREE.Mesh | THREE.Line | THREE.Points
  const swapped: Drawn[] = []
  const originals: (THREE.Material | THREE.Material[])[] = []
  const standInFor = (o: Drawn) => {
    const mesh = o as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isBatchedMesh?: boolean }
    const key = `${o.type}${mesh.isSkinnedMesh ? 's' : ''}${mesh.isInstancedMesh ? 'i' : ''}${mesh.isBatchedMesh ? 'b' : ''}${mesh.morphTargetInfluences?.length ? 'm' : ''}`
    let m = standIns.get(key)
    if (!m) standIns.set(key, (m = normals.clone()))
    return m
  }
  const swapIn = (o: THREE.Object3D) => {
    // three.js gathers only the lights on the camera's layers. If this pass saw none and the next
    // saw them all, the light setup would change twice a frame and every lit material's shader
    // settings would be worked out again: megabytes of garbage a second. So the lights are on the
    // ink layer too (the stand-ins ignore them).
    if ((o as THREE.Light).isLight) {
      o.layers.enable(INK_LAYER)
      return
    }
    const d = o as Drawn
    if (!(d as THREE.Mesh).isMesh && !(d as THREE.Line).isLine && !(d as THREE.Points).isPoints) return
    if (!o.layers.isEnabled(INK_LAYER)) return
    swapped.push(d)
    originals.push(d.material)
    d.material = standInFor(d)
  }
  // Draw the 3D things alone, in their stand-ins, then put their own materials back.
  const drawSurfaces = (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => {
    const layers = camera.layers.mask
    camera.layers.set(INK_LAYER)
    scene.traverseVisible(swapIn)
    // The shadows were drawn for the frame already (or will be): not again for the angles.
    const shadows = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(surfaces)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.shadowMap.autoUpdate = shadows
    for (let i = 0; i < swapped.length; i++) swapped[i].material = originals[i]
    swapped.length = originals.length = 0
    camera.layers.mask = layers
  }
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uColor: { value: color.texture },
      uColorDepth: { value: color.depthTexture },
      uNormal: { value: surfaces.texture },
      uInkDepth: { value: surfaces.depthTexture },
      uPx: { value: new THREE.Vector2(1 / width, 1 / height) },
      uNear: { value: 1 },
      uFar: { value: 100 },
      uBoil: { value: 0 },
      uStrength: { value: 1 },
      uWet: { value: INK_WET },
    },
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)
  quad.frustumCulled = false
  const quadScene = new THREE.Scene()
  quadScene.add(quad)
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const clear = new THREE.Color()

  return {
    resize(w: number, h: number) {
      color.setSize(w, h)
      surfaces.setSize(w, h)
      mat.uniforms.uPx.value.set(1 / w, 1 / h)
    },
    // The scene, inked, into `to` (null: the screen).
    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, to: THREE.WebGLRenderTarget | null, now: number) {
      // The 3D surfaces alone: their angles, and how far off they are.
      renderer.getClearColor(clear)
      const alpha = renderer.getClearAlpha()
      renderer.setClearColor(0x8080ff, 1)
      drawSurfaces(scene, camera)
      renderer.setClearColor(clear, alpha)
      // Everything, as it would be drawn.
      renderer.setRenderTarget(color)
      renderer.render(scene, camera)
      const u = mat.uniforms
      u.uNear.value = camera.near
      u.uFar.value = camera.far
      u.uBoil.value = Math.floor(now / 330) // About three fresh drawings a second.
      renderer.setRenderTarget(to)
      renderer.render(quadScene, quadCam)
    },
    // Build its shaders now (the angles of every 3D thing, and the ink pass), not on the first frame.
    compile(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      // compile() passes over the stand-ins, so the angles are drawn once, off screen.
      const was = renderer.getRenderTarget()
      drawSurfaces(scene, camera)
      renderer.setRenderTarget(was)
      renderer.compile(quadScene, quadCam)
    },
    dispose() {
      color.dispose()
      surfaces.dispose()
      normals.dispose()
      for (const m of standIns.values()) m.dispose()
      mat.dispose()
    },
  }
}
