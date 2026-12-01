import { STIR } from './stirAudit.ts'
import { outToLunch, poolPlant } from './cases.ts'
import { inventorySprites, WALL_LISTING } from './inventory.ts'
import { terminalSprite } from './attendance.ts'
import type { QuestMarker } from './quests.ts'
// Draws a room: 3D sets built from the original pixel art, sprite characters standing in
// them, a fixed camera, and the readouts that make the room predictable (what Fish is
// facing, where a throw will land, where someone is about to hit). Pure display: everything
// it shows comes from the Sim. One renderer lives for the whole game; load() swaps rooms.
import * as THREE from 'three'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { SCREEN_H, SCREEN_W, type Cue } from '../commute/content.ts'
import { CYBERDELIC, SPATIAL, type WarpClock, type WarpTuning } from '../commute/fx.ts'
import { propSpecs, turnAt, type Box, type Door, type Glow, type Grid, type Look2D, type Piece, type PropKind, type V3 } from './room.ts'
import { profiles } from './foes.ts'
import { createSkillFx } from './skillfx.ts'
import { createInk, inked } from './ink.ts'
import { act as actPuppet, afterClip, beforeClip, makePuppet, type Puppet } from './puppet.ts'
import { attackPoseSeconds, DT, FISH_SPEED, FISH_STEP_DISTANCE, type Npc, type Sim, type SkillFx, type Tone } from './sim.ts'
import { disposeHotelPencil, hotelPencil } from './hotelPencil.ts'
import { applySetInk, updateInkLamps } from './crossingInk.ts'
import { hasPropSurface, loadPropSurfaces, paintPropSurfaces } from './propSurfaces.ts'

const asset = (p: string) => `${import.meta.env.BASE_URL}commute/${p}`

const images = new Map<string, Promise<HTMLImageElement>>()
function loadImage(path: string): Promise<HTMLImageElement> {
  let p = images.get(path)
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error(`Could not load ${path}`))
      img.src = asset(path)
    })
    images.set(path, p)
  }
  return p
}
// Drawn on transparent paper in the Crossing and used throughout the commute.
async function loadSetDrawings() {
  const [sky, halo, reflection, form, exit] = await Promise.all(
    ['night.jpg', 'lamplight.png', 'reflection.png', 'form.png', 'exit.png'].map(async (file) => {
      const tex = new THREE.Texture(await loadImage('crossing/' + file))
      tex.colorSpace = THREE.SRGBColorSpace
      tex.needsUpdate = true
      return tex
    }),
  )
  // Reuse the illustrated paper and the tooth of its red ink for the other two
  // stamps Fish can find along the route. The creased corner stays legible at pickup size.
  function stampedForm(glyph: Path2D, ink: string) {
    const sheet = form.image
    const [c, g] = canvas(sheet.width, sheet.height)
    g.drawImage(sheet, 0, 0)
    g.drawImage(sheet, 52, 21, 37, 8, 52, 30, 39, 37)
    g.save()
    g.clip(glyph)
    g.drawImage(sheet, 67, 34, 8, 13, 51, 29, 42, 40)
    g.globalCompositeOperation = 'color'
    g.fillStyle = ink
    g.fillRect(51, 29, 42, 40)
    g.restore()
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }
  const fire = stampedForm(new Path2D('M58 57 Q54 49 65 41 Q65 48 68 48 Q75 40 72 30 Q90 44 85 56 Q82 66 72 65 Q74 60 71 54 Q70 61 65 64 Z'), '#ac5926')
  const defense = stampedForm(new Path2D('M56 35 L72 30 L88 35 L86 51 Q83 60 72 67 Q60 61 57 51 Z'), '#307977')
  return { sky, halo, reflection, form, exit, fire, defense }
}
// Whatever part of Fish is hidden behind something is drawn as a flat silhouette instead:
// one colour, every other 2x2 block of pixels, so it reads as seen through the thing in front,
// never as Fish standing in front of it. Drawn after the room, only where the room is nearer.
function occludedMaterial(map: THREE.Texture) {
  const mat = new THREE.MeshBasicMaterial({ map, color: 0x8fe0ff, alphaTest: 0.5, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false })
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = diffuse;')
      .replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>
  vec2 block = floor(gl_FragCoord.xy / 2.0);
  if (mod(block.x + block.y, 2.0) > 0.5) discard;`,
      )
  }
  return mat
}

// Water: the baked surface, with ripples drifting across it and glints coming and going on
// their crests, so a canal never reads as one more wet street. A set's water is its own mesh
// (named ...Water by tools/blender), and every water surface shares one clock.
const emptyGlows: Glow[] = []
// These rooms carry the gold-and-blue floor, from the elevator approach to the offices.
const goldCheckerRooms = new Set(['fishland4', 'elevator', 'lobby', 'hallway', 'officelobby'])
const waterTime = { value: 0 }
// Reuse each drawing's UVs and pigment as a shallow height field. Animated sheet UVs
// therefore move the surface relief along with the frame.
function painted(o: THREE.MeshPhongMaterialParameters) {
  return new THREE.MeshPhongMaterial({ bumpMap: o.map ?? null, bumpScale: 0.024, specular: 0x111111, shininess: 14, ...o })
}

// The 2D characters' own touch of the concept art, gentler than the 3D world's ink (ink.ts): a thin
// crayon rim just inside each sprite's edge, its magenta and cyan copies printed a little out of
// line, and a grain that boils with the ink's. Only what the sprite already draws is touched, so a
// silhouette never grows or shifts.
const sketchTime = { value: 0 }
// rim: the rim's colour and how much of it; a dark sprite (the Hand's black scribble) gets a
// pale, glowing one instead, so it never sinks into a dark room.
function sketched(mat: THREE.MeshPhongMaterial, tex: THREE.Texture, rim: [number, number, number, number] = [0.07, 0.03, 0.11, 0.45]) {
  const img = tex.image as { width?: number; height?: number } | undefined
  const texel = new THREE.Vector2(1 / (img?.width || 192), 1 / (img?.height || 192))
  mat.customProgramCacheKey = () => 'sketched-sprite'
  // Kept on the material so the view can change it as it draws (a foe's rim turns red; foeMark).
  const rimValue = new THREE.Vector4(...rim)
  mat.userData.rim = rimValue
  mat.userData.rimBase = rimValue.clone()
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTexel = { value: texel }
    sh.uniforms.uRim = { value: rimValue }
    sh.uniforms.uSketchTime = sketchTime
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uTexel;\nuniform vec4 uRim;\nuniform float uSketchTime;\nfloat sketchHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }')
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    float a0 = diffuseColor.a;
    if (a0 > 0.5) {
      vec2 t = uTexel * 2.5;
      float inside = min(min(texture2D(map, vMapUv + vec2(t.x, 0.0)).a, texture2D(map, vMapUv - vec2(t.x, 0.0)).a),
                         min(texture2D(map, vMapUv + vec2(0.0, t.y)).a, texture2D(map, vMapUv - vec2(0.0, t.y)).a));
      float rim = 1.0 - smoothstep(0.3, 0.7, inside);
      float wax = 0.6 + 0.4 * sketchHash(floor(vMapUv / uTexel / 3.0) + uSketchTime);
      diffuseColor.rgb = mix(diffuseColor.rgb, uRim.rgb, rim * uRim.a * wax);
      float m = 1.0 - texture2D(map, vMapUv + uTexel * vec2(4.0, -3.0)).a;
      float c = 1.0 - texture2D(map, vMapUv + uTexel * vec2(-4.0, 3.0)).a;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.25, 0.65), m * 0.22 * wax);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.85, 1.0), c * 0.18 * wax);
      diffuseColor.rgb *= 0.96 + 0.08 * sketchHash(floor(vMapUv / uTexel / 2.0) + uSketchTime * 1.7);
    }
  }`)
  }
  return mat
}

function waterMaterial(map: THREE.Texture | null, crossing: boolean) {
  const mat = painted({ map, shininess: 48 })
  mat.customProgramCacheKey = () => crossing ? 'drawn-current' : 'water'
  const sample = crossing
    ? THREE.ShaderChunk.map_fragment.replace('vMapUv', '(vMapUv + 0.014 * vec2(sin(vWaterXZ.y * 1.1 - uWaterTime * 0.33), cos(vWaterXZ.x * 0.7 + uWaterTime * 0.25)))')
    : '#include <map_fragment>'
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWaterTime = waterTime
    sh.uniforms.uRippleStrength = { value: crossing ? 0.16 : 1 }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWaterXZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWaterXZ;\nuniform float uWaterTime;\nuniform float uRippleStrength;').replace(
      '#include <map_fragment>',
      `${sample}
  {
    vec2 p = vWaterXZ;
    float t = uWaterTime;
    // The swell: the whole surface slowly pushed about.
    vec2 q = p + vec2(sin(p.y * 1.7 + t * 0.6), sin(p.x * 1.1 - t * 0.4)) * 0.35;
    // Thin ripple lines drifting across it, broken into short runs, two sets crossing.
    float r1 = sin(q.y * 7.0 + sin(q.x * 1.9 + t * 0.9) * 2.0 - t * 1.3);
    float r2 = sin(q.y * 9.5 + q.x * 2.2 + sin(q.x * 2.7 - t * 1.1) * 1.6 + t * 0.9);
    float run1 = smoothstep(-0.2, 0.6, sin(q.x * 2.3 + q.y * 0.7 + t * 0.7));
    float run2 = smoothstep(-0.1, 0.7, sin(q.x * 1.7 - q.y * 1.3 - t * 0.5));
    float lines = smoothstep(0.9, 0.985, r1) * run1 + 0.7 * smoothstep(0.93, 0.99, r2) * run2;
    // Glints: small round specks that blink on and off, scattered over the surface.
    vec2 g = p * 4.0;
    vec2 id = floor(g);
    float rnd = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
    vec2 at = vec2(fract(rnd * 17.0), fract(rnd * 31.0)) * 0.6 + 0.2;
    float on = step(0.88, fract(rnd * 7.0 + t * (0.35 + 0.5 * rnd)));
    float glint = on * smoothstep(0.09, 0.0, length(fract(g) - at));
    // Fainter where the bake has darkened it, past the edge of the place.
    float lit = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 30.0, 0.0, 1.0);
    diffuseColor.rgb += (${crossing ? 'vec3(0.13, 0.32, 0.23)' : 'vec3(0.12, 0.42, 0.5)'} * lines + ${crossing ? 'vec3(0.8, 0.74, 0.46)' : 'vec3(0.7, 0.95, 1.0)'} * glint) * lit * uRippleStrength;
  }`,
    )
  }
  return mat
}

// Modelled sets and characters, built and lit in Blender (tools/blender/). The lighting is
// baked into their textures, so they are drawn unlit. Each file is fetched once.
const models = new Map<string, Promise<THREE.Group>>()
// A room's set is big (several 2048-pixel atlases): it is loaded fresh each time and freed
// completely when Fish leaves (see forget()). Characters and props are small and kept, at no
// more than 512 pixels a texture: on screen they are never bigger than that.
function loadModel(path: string, roomSet = false): Promise<THREE.Group> {
  let p = models.get(path)
  if (!p) {
    p = modelBytes(path)
      .then((bytes) => gltfLoader(roomSet ? 4096 : 512).parseAsync(bytes, ''))
      .then((gltf) => {
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          const old = m.material as THREE.MeshStandardMaterial
          if (!m.geometry.hasAttribute('normal')) m.geometry.computeVertexNormals()
          const surface = { map: old.map, color: old.color, normalMap: old.normalMap, normalScale: old.normalScale, bumpMap: old.normalMap ? null : old.map }
          if (old.name === 'MAT_Home_PortholeView' && old.map) {
            // The outdoor light is already in the view. Slip it behind the fixed
            // crossbars as the camera moves, using the margin around the image.
            const pane = new THREE.MeshBasicMaterial({ map: old.map, side: THREE.DoubleSide })
            pane.onBeforeCompile = (shader) => {
              shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
                #include <uv_vertex>
                vec3 eye = normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz);
                vMapUv = 0.5 + (vMapUv - 0.5) * 0.79
                  + clamp(vec2(-eye.x, eye.y - 0.43) * 0.59, -0.10, 0.10);
              `)
            }
            m.material = pane
          } else if (old.name.startsWith('Ink_checks_') && path === 'sets/fishland4.glb' && old.map && old.emissiveMap) {
            // The checker and its sconce shadows are painted into this atlas.
            // Light the tile colours directly, using the separate stone UVs for relief.
            old.map.wrapS = old.map.wrapT = THREE.RepeatWrapping
            const tile = old.emissiveMap
            m.material = painted({ map: tile, bumpMap: old.map, bumpScale: 0.012,
              emissiveMap: tile, emissive: 0xffffff, emissiveIntensity: 0.42 })
          } else if (old.name.startsWith('Ink_') && old.map && old.emissiveMap) {
            // Object-fitted ink UVs and the baked light atlas are sampled independently.
            const wrap = /^sets\/fishland[2-4]?\.glb$/.test(path) ? THREE.RepeatWrapping : THREE.MirroredRepeatWrapping
            old.map.wrapS = old.map.wrapT = wrap
            old.map.anisotropy = 4
            const role = old.name.slice(4, old.name.indexOf('_SM_'))
            const water = old.userData.ink_finish === 'canal' || role === 'water'
            if (water) m.userData.noInk = true // Ripples, not outlines.
            const mat = water ? waterMaterial(old.map, true) : painted({ map: old.map })
            applySetInk(mat, role, old.userData, path === 'sets/fishland2.glb')
            mat.lightMap = old.emissiveMap
            mat.lightMapIntensity = Math.PI * 1.40
            m.material = mat
          } else if (m.name.includes('Water')) {
            m.material = waterMaterial(old.map, false)
            m.userData.noInk = true
          }
          else if (gltf.animations.length) {
            // Keep the painted eyes readable on the shaded side of a moving face.
            m.material = painted({ ...surface, vertexColors: old.vertexColors, emissiveMap: old.map, emissive: old.color, emissiveIntensity: 0.28 })
          }
          else {
            const mat = painted({ ...surface, emissive: old.map ? 0xffffff : 0, emissiveMap: old.map, emissiveIntensity: 0.42 })
            if (roomSet) hotelPencil(mat, path)
            m.material = mat
          }
          old.dispose()
          m.userData.shared = true
        })
        gltf.scene.animations = gltf.animations
        return gltf.scene
      })
    models.set(path, p)
  }
  return p
}
// The .glb itself, or, where a host won't serve .glb files (the published page), the same
// bytes packed as base64 in <name>.glb.json. Whatever comes back must really be a model.
// Downloads under way or done, by URL: a room's model can be fetched ahead (warmModels) while Fish
// is still in the room before it, so the door doesn't wait on the network. An entry is handed
// over, and dropped, when the model is read.
const bodies = new Map<string, Promise<Blob | null>>()
function body(url: string, keep = false): Promise<Blob | null> {
  let p = bodies.get(url)
  if (!p) p = fetch(url).then((r) => (r.ok ? r.blob() : null), () => null)
  if (keep) bodies.set(url, p)
  else bodies.delete(url)
  return p
}
const PACKED = !!import.meta.env.VITE_PACKED_MODELS
// Fetch these models' files now, one after another, and hold them (undecoded) until they're
// wanted. Anything fetched earlier and not in this list is let go, so at most one neighbourhood
// is held. Nothing is parsed here: decoding waits for the door.
let warming = 0
export async function warmModels(paths: string[]) {
  const run = ++warming
  const urls = new Set(paths.map((p) => `${import.meta.env.BASE_URL}${p}`))
  for (const held of [...bodies.keys()]) if (![...urls].some((u) => held.startsWith(u))) bodies.delete(held)
  for (const url of urls) {
    if (run !== warming) return
    if (!PACKED) {
      await body(url, true)
      continue
    }
    // Packed: the head file is either the whole model or, in a few bytes, how many parts follow.
    const head = await body(`${url}.json`, true)
    if (!head || head.size > 200) continue
    const parts = (JSON.parse(await head.text()) as { parts?: number }).parts ?? 0
    for (let i = 0; i < parts && run === warming; i++) await body(`${url}.${i}.json`, true)
  }
}
async function modelBytes(path: string): Promise<ArrayBuffer> {
  const url = `${import.meta.env.BASE_URL}${path}`
  const glb = async () => (await body(url))?.arrayBuffer() ?? null
  const json = async (u: string) => {
    const b = await body(u)
    return b ? (JSON.parse(await b.text()) as { glb?: string; parts?: number }) : null
  }
  const packed = async () => {
    // A model too big for one file comes in parts: <name>.glb.0.json, <name>.glb.1.json...
    const head = await json(`${url}.json`)
    if (!head) return null
    let b64 = head.glb ?? ''
    for (let i = 0; i < (head.parts ?? 0); i++) {
      const part = await json(`${url}.${i}.json`)
      if (!part?.glb) return null
      b64 += part.glb
    }
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out.buffer
  }
  const isGlb = (b: ArrayBuffer | null): b is ArrayBuffer => !!b && b.byteLength > 12 && new DataView(b).getUint32(0, true) === 0x46546c67 // "glTF"
  let why = 'not found'
  for (const get of PACKED ? [packed, glb] : [glb, packed]) {
    try {
      const b = await get()
      if (isGlb(b)) return b
    } catch (e) {
      why = (e as Error).message
    }
  }
  throw new Error(`Could not load ${path}: ${why}`)
}
// Textures are decoded straight from the model's bytes, without blob: URLs.
function gltfLoader(maxSize: number) {
  const loader = new GLTFLoader()
  // A bake group can reference the same light atlas once for every pigment. Share the
  // decoded image and its GPU storage while letting each slot retain its UV channel.
  const sources = new Map<number, Promise<THREE.Source<ImageBitmap | HTMLCanvasElement>>>()
  loader.register((parser) => ({
    name: 'fbq_bitmaps',
    loadTexture(i: number) {
      const json = parser.json
      const image = json.images?.[json.textures[i].source]
      if (image?.bufferView === undefined) return null
      let source = sources.get(image.bufferView)
      if (!source) {
        const bytes: Promise<ArrayBuffer> = parser.getDependency('bufferView', image.bufferView)
        source = bytes.then(async (data) => {
          const img = await createImageBitmap(new Blob([data], { type: image.mimeType }))
          const ratio = maxSize / Math.max(img.width, img.height)
          if (ratio >= 1) return new THREE.Source(img)
          const c = document.createElement('canvas')
          c.width = Math.max(1, Math.round(img.width * ratio))
          c.height = Math.max(1, Math.round(img.height * ratio))
          c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
          img.close()
          return new THREE.Source(c)
        })
        sources.set(image.bufferView, source)
      }
      return source.then((shared) => {
        const t = new THREE.Texture()
        t.source = shared
        t.flipY = false
        t.needsUpdate = true
        return t
      })
    },
  }))
  return loader
}
// Free a room's set: its geometry, its textures on the GPU, and the decoded images behind them.
function forget(path: string, scene: THREE.Group) {
  models.delete(path)
  const textures = new Set<THREE.Texture>()
  const bitmaps = new Set<ImageBitmap>()
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    const mat = m.material as THREE.MeshPhongMaterial
    if (mat.bumpMap) textures.add(mat.bumpMap)
    if (mat.normalMap) textures.add(mat.normalMap)
    if (mat.map) textures.add(mat.map)
    if (mat.lightMap) textures.add(mat.lightMap)
    mat.dispose()
  })
  for (const tex of textures) {
    const img = tex.image as ImageBitmap | undefined
    if (img && typeof img.close === 'function') bitmaps.add(img)
    tex.dispose()
  }
  for (const img of bitmaps) img.close()
}
// A copy of one named part of a model file, with its own materials.
function part(file: THREE.Group, name: string) {
  const src = file.getObjectByName(name)
  if (!src) throw new Error(`No ${name} in model`)
  const obj = src.clone()
  obj.position.set(0, 0, 0)
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const original = m.material as THREE.Material
    const copy = original.clone()
    copy.onBeforeCompile = original.onBeforeCompile
    copy.customProgramCacheKey = original.customProgramCacheKey
    m.material = copy
    m.userData.ownMaterial = true // The geometry stays shared with the file; this is ours.
  })
  return obj
}

// RPG Maker marks some sheet names with $ and !; the baked copies use _ instead.
const sheetFile = (name: string) => `characters/${name.replace(/^[$!]/, '_')}.png`

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

function pixel(source: HTMLCanvasElement | HTMLImageElement, repeat = false) {
  const t = new THREE.Texture(source)
  t.magFilter = THREE.NearestFilter
  t.minFilter = THREE.NearestFilter
  t.generateMipmaps = false
  t.colorSpace = THREE.SRGBColorSpace
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}

// A small procedural texture: base colour plus a few drawn details, 16 px per unit.
function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const [c, g] = canvas(w, h)
  g.imageSmoothingEnabled = false
  draw(g)
  return pixel(c, repeat)
}

// Box UVs scaled so a repeating texture tiles once per unit on every face.
function worldUV(geo: THREE.BoxGeometry, sx: number, sy: number, sz: number) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute
  const dims = [
    [sz, sy],
    [sz, sy],
    [sx, sz],
    [sx, sz],
    [sx, sy],
    [sx, sy],
  ]
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1])
    }
  uv.needsUpdate = true
  return geo
}



type Pop = { at: V3; text: string; tone: Tone; born: number }
const TONE: Record<Tone, string> = { hurt: '#ffffff', heal: '#7dff9a', info: '#ffe14d', fire: '#ff8a3a', ledger: '#ffffff', poison: '#b6ff3a' }

// A character standing in the set: a frame of an RPG Maker sheet, or a battle sprite.
type Figure = {
  mesh: THREE.Mesh
  model?: THREE.Object3D // A modelled neighbour, drawn instead of the sprite.
  tex: THREE.Texture
  sheet: { cols: number; rows: number; index: number } | null
  lettered?: boolean // A battle sprite with writing on it: never mirrored, so the writing reads.
  shadow: THREE.Mesh
  motion?: { mixer: THREE.AnimationMixer; idle: THREE.AnimationAction; walk: THREE.AnimationAction; hum: THREE.AnimationAction | null }
  danger?: THREE.Group
  strip?: THREE.Group // An Eye's glare, marked on the floor.
  foeRing?: THREE.Mesh // A foe's red ring at its feet (foeMark).
  puppet?: Puppet | null // A rigged neighbour's acting (puppet.ts).
}

// The stood-up map: floor tiles flat, solid tiles raised, and each raised block's front
// face showing the tiles painted above it.
function gridGeometry(g: Grid) {
  const { width: W, height: H, wallH: h, passage } = g
  const solid = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || passage[y * W + x] === 0
  // RPG Maker draws a wall as the rows painted just above a floor. Only those stand up;
  // solid tiles anywhere else stay flat, so nothing south of Fish hides him.
  const reach = Math.ceil(h)
  const raised = (x: number, y: number) => {
    if (!solid(x, y) || x < 0 || x >= W) return false
    for (let k = 1; k <= reach; k++) {
      if (y + k >= H) return false
      if (!solid(x, y + k)) return true
    }
    return false
  }
  const pos: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    idx: number[] = []
  const u = (x: number) => x / W,
    v = (y: number) => 1 - y / H
  // Corners in order: bottom-left, bottom-right, top-right, top-left (as seen from outside).
  const quad = (p: number[][], r: [number, number, number, number], shade: number) => {
    const n = pos.length / 3
    for (const q of p) pos.push(q[0], q[1], q[2])
    const [u0, v0, u1, v1] = r
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1)
    for (let i = 0; i < 4; i++) col.push(shade, shade, shade)
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell: [number, number, number, number] = [u(x), v(y + 1), u(x + 1), v(y)]
      if (!raised(x, y)) {
        quad([[x, 0, y + 1], [x + 1, 0, y + 1], [x + 1, 0, y], [x, 0, y]], cell, solid(x, y) ? 0.7 : 1)
        continue
      }
      quad([[x, h, y + 1], [x + 1, h, y + 1], [x + 1, h, y], [x, h, y]], cell, 0.45)
      if (!solid(x, y + 1)) {
        // The front: rows y+1-h to y+1 of the art, standing up.
        const top = Math.max(0, y + 1 - h)
        quad([[x, 0, y + 1], [x + 1, 0, y + 1], [x + 1, h, y + 1], [x, h, y + 1]], [u(x), v(y + 1), u(x + 1), v(top)], 1)
      }
      if (!raised(x + 1, y)) quad([[x + 1, 0, y + 1], [x + 1, 0, y], [x + 1, h, y], [x + 1, h, y + 1]], cell, 0.6)
      if (!raised(x - 1, y)) quad([[x, 0, y], [x, 0, y + 1], [x, h, y + 1], [x, h, y]], cell, 0.6)
    }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

export type View = Awaited<ReturnType<typeof createView>>
export type FloorMarker = { at: V3; width: number; depth: number }

export async function createView(apronHummer = false) {
  let viewWidth: number = SCREEN_W
  const [houseImg, pictureImg, bedImg, vendingImg, drawings] = await Promise.all([
    loadImage('maps/house6.png'), loadImage('props/8-274.png'), loadImage('props/8-745.png'), loadImage('props/vending.png'), loadSetDrawings(),
  ])
  const sharedDrawings = new Set<THREE.Texture>(Object.values(drawings))

  // Draw the world above the stage resolution when frame times allow it.
  let drawScale = 1.25
  const drawW = () => Math.round(viewWidth * drawScale),
    drawH = () => Math.round(SCREEN_H * drawScale)

  // --- Renderer, camera, light ------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' })
  // A phone short of memory can take the GPU away. Ask for it back, then rebuild the room.
  renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault())
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    for (const [path, p] of [...models]) void p.then((scene) => forget(path, scene))
    setShown = null
    if (current) void load(current)
  })
  renderer.setPixelRatio(1)
  renderer.setSize(drawW(), drawH(), false)
  renderer.domElement.style.imageRendering = 'auto'
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  // Crayon ink over the 3D world (ink.ts); the menu turns it off.
  const ink = createInk(renderer, drawW(), drawH())
  let inkOn = true
  function sizeDrawing() {
    const w = drawW(),
      h = drawH()
    renderer.setSize(w, h, false)
    ink.resize(w, h)
    for (const pass of passes.values()) {
      pass.world.setSize(w, h)
      pass.middle.setSize(w, h)
    }
    // Whole pixels stay sharp; a fraction of one is smoothed rather than shimmering.
    renderer.domElement.style.imageRendering = drawScale === 1 || drawScale === 0.5 ? '' : 'auto'
  }
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x000000)
  scene.fog = new THREE.Fog(0x000000, 30, 46)
  const floorMarkInk = paint(96, 80, (g) => {
    g.fillStyle = '#ffdf882a'
    g.fillRect(4, 4, 88, 72)
    g.strokeStyle = '#231427'
    g.lineWidth = 7
    g.strokeRect(5, 5, 86, 70)
    g.strokeStyle = '#ffdf88'
    g.lineWidth = 3
    g.setLineDash([10, 4])
    g.strokeRect(5, 5, 86, 70)
    g.setLineDash([])
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(32, 43)
    g.lineTo(48, 26)
    g.lineTo(64, 43)
    g.moveTo(32, 60)
    g.lineTo(48, 43)
    g.lineTo(64, 60)
    g.stroke()
  })
  const floorMark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: floorMarkInk, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }))
  floorMark.name = 'Table destination'
  floorMark.rotation.x = -Math.PI / 2
  floorMark.visible = false
  scene.add(floorMark)
  // The camera never comes closer than 5 units to anything; a near plane out there keeps
  // phones' depth buffers precise enough that close surfaces don't fight.
  const camera = new THREE.PerspectiveCamera(30, viewWidth / SCREEN_H, 5, 90)
  let pitch = (34 * Math.PI) / 180,
    distance = 19
  // A round room's camera hangs in its middle and turns to look out at Fish (the tower's atrium).
  // yaw is that turn: 0 faces north, as every other room's camera does.
  let turning: { x: number; z: number } | null = null,
    yaw = 0

  const ambient = new THREE.AmbientLight(0x6a4a8a, 0.9)
  const hemi = new THREE.HemisphereLight(0x9a80ff, 0x400818, 0.9)
  scene.add(ambient, hemi)
  // The sun follows the camera so its shadows cover whatever part of the map is in view.
  const sun = new THREE.DirectionalLight(0xffe2c4, 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 })
  sun.shadow.bias = -0.0008
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)
  const localLights = Array.from({ length: 3 }, () => new THREE.PointLight(0xffffff, 0, 6))
  scene.add(...localLights)
  // A modelled set is lit by its baked moon; sprites in it get a moonlit light to match.
  function night(on: boolean) {
    const sky = on ? 0x050308 : 0x000000
    ;(scene.background as THREE.Color).setHex(sky)
    scene.fog!.color.setHex(sky)
    ;(scene.fog as THREE.Fog).near = on ? 34 : 30
    ;(scene.fog as THREE.Fog).far = on ? 60 : 46
    ambient.color.setHex(on ? 0x8070b0 : 0x6a4a8a)
    ambient.intensity = on ? 1.1 : 0.9
    hemi.color.setHex(on ? 0x9ab8ff : 0x9a80ff)
    hemi.groundColor.setHex(on ? 0x301838 : 0x400818)
    hemi.intensity = on ? 0.8 : 0.9
    sun.color.setHex(on ? 0xb8d0ff : 0xffe2c4)
    sun.intensity = on ? 1.5 : 2.4
  }

  // --- Textures for the hand-built house ------------------------------------------------
  const floorTex = (() => {
    const [c, g] = canvas(48, 48)
    g.drawImage(houseImg, 288, 240, 48, 48, 0, 0, 48, 48)
    // The original floor is nearly black; lift it a little so it reads under the lights.
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = 0.7
    g.drawImage(c, 0, 0)
    return pixel(c, true)
  })()
  const wallImg = (hUnits: number) => {
    const H = Math.round(hUnits * 48)
    const [c, g] = canvas(48, H)
    g.fillStyle = '#000'
    g.fillRect(0, 0, 48, H)
    for (let y = H - 48; y > -48; y -= 48) g.drawImage(houseImg, 288, 96, 48, 48, 0, y - 48, 48, 48)
    g.drawImage(houseImg, 288, 144, 48, 48, 0, H - 48, 48, 48)
    return pixel(c, true)
  }
  const woodTex = paint(16, 16, (g) => {
    g.fillStyle = '#6b3a1e'
    g.fillRect(0, 0, 16, 16)
    g.fillStyle = '#7f4a26'
    for (let y = 1; y < 16; y += 4) g.fillRect(0, y, 16, 2)
    g.fillStyle = '#3e1f0c'
    g.fillRect(5, 0, 1, 16)
    g.fillRect(12, 0, 1, 7)
  }, true)
  const metalTex = paint(16, 16, (g) => {
    g.fillStyle = '#6f7486'
    g.fillRect(0, 0, 16, 16)
    g.fillStyle = '#8b90a3'
    g.fillRect(0, 0, 16, 1)
    g.fillStyle = '#4a4e5c'
    g.fillRect(0, 15, 16, 1)
  }, true)
  const cabinetFront = paint(16, 18, (g) => {
    g.fillStyle = '#6f7486'
    g.fillRect(0, 0, 16, 20)
    g.fillStyle = '#3b3f4b'
    for (const y of [6, 13]) g.fillRect(0, y, 16, 1)
    g.fillStyle = '#d8dbe6'
    for (const y of [2, 9, 16]) g.fillRect(6, y, 4, 1)
    g.fillStyle = '#2a2d36'
    g.fillRect(15, 0, 1, 18)
  }, true)
  cabinetFront.repeat.set(1, 1 / 1.1) // One cabinet per unit across, one tall.
  const printerFront = paint(16, 14, (g) => {
    g.fillStyle = '#d9d6cc'
    g.fillRect(0, 0, 16, 14)
    g.fillStyle = '#2a2a33'
    g.fillRect(2, 3, 12, 2)
    g.fillStyle = '#9b988f'
    g.fillRect(0, 12, 16, 2)
    g.fillStyle = '#4dff6a'
    g.fillRect(12, 8, 2, 1)
  })
  const crtFront = paint(16, 14, (g) => {
    g.fillStyle = '#b8b3a3'
    g.fillRect(0, 0, 16, 14)
    g.fillStyle = '#0d3b16'
    g.fillRect(2, 2, 12, 9)
    g.fillStyle = '#3cff6a'
    for (let y = 3; y < 10; y += 2) g.fillRect(3, y, 4 + ((y * 7) % 6), 1)
  })
  const bedTop = pixel(bedImg)
  const pictureFront = pixel(pictureImg)
  const vendingFront = pixel(vendingImg) // tools/paint_props.py
  const black = painted({ color: 0x050308 })

  // Everything belonging to the current room lives in this group.
  let requestEnvelope: THREE.Mesh | null = null
  let roomGroup = new THREE.Group()
  scene.add(roomGroup)
  let W = 1,
    D = 1,
    authored = true
  const figures = new Map<string, Figure>()
  // sprite: drawn as its standee. A prop with a model as well as a standee is only a sprite when
  // the model can't be had, so a modelled potted tree is inked, lit and turned like any 3D thing.
  type PropView = { obj: THREE.Object3D; shadow: THREE.Mesh; mats: THREE.MeshLambertMaterial[]; lift: number; sprite: boolean }
  const propViews = new Map<string, PropView>()
  const setPropNames = new Map<string, string>()
  const attendanceFurniture = new Map<string, THREE.Object3D>()
  let attendanceDisplay: THREE.Mesh | null = null
  const pickupViews = new Map<string, { sprite: THREE.Sprite; shadow: THREE.Mesh }>()
  const standees = new Map<string, HTMLImageElement>()
  const sheets = new Map<string, HTMLImageElement>()
  const animatedFiles = new Map<string, THREE.Group>()
  let neighbourFile: THREE.Group | null = null,
    propFile: THREE.Group | null = null
  let facingArrow: THREE.Mesh
  const shoveLean = new THREE.Vector2()
  let lastAuditSeat: V3 | null = null
  let seatAmount = 0
  let fish: Figure
  // Who's talking (main.ts says, line by line): an NPC's id, 'fish', or nobody; and who Fish is
  // talking with, so they can listen.
  let speakerNow: string | null = null,
    talkWith: string | null = null
  // The line's cue, and when it came up (performance.now()). Whoever a cue has walk up to Fish:
  // where it is on the way, how far along, and whether it's walking back now the talk is done.
  let cueNow: Cue | undefined,
    cueAt = 0
  let walkUp: { id: string; via: { x: number; z: number }[]; at: { x: number; z: number }; leg: number; home: boolean } | null = null
  // A word, a pause: the rhythm everyone talks in, 0 to 1.
  const syllable = (now: number) => Math.max(0, Math.sin(now / 77) * Math.sin(now / 322 + 0.7))
  let puppetsOn = true // The neighbours' acting (puppet.ts); off in the console to compare.
  // The skills' animations (skillfx.ts). Transfer leaves a carbon copy of Fish as he stood.
  const skillFx = createSkillFx(scene, () => {
    if (!fish) return null
    const tex = fish.tex.clone()
    tex.needsUpdate = true
    return { tex, w: 1.1, h: 1.1 * tallness() }
  })
  let setShown: { path: string; scene: THREE.Group } | null = null // The room set on screen.
  let current: Sim | null = null // The room asked for last, to rebuild after a lost context.
  let loaded: Sim | null = null // The room the scene was built for; others aren't drawn.

  function pieceMesh(p: Piece): THREE.Object3D | null {
    const sx = p.max.x - p.min.x,
      sy = p.max.y - p.min.y,
      sz = p.max.z - p.min.z
    const center = new THREE.Vector3(p.min.x + sx / 2, p.min.y + sy / 2, p.min.z + sz / 2)
    let mats: THREE.Material | THREE.Material[]
    switch (p.look) {
      case 'desk':
      case 'shelf':
        mats = painted({ map: woodTex })
        break
      case 'cabinet': {
        const side = painted({ map: metalTex })
        mats = [side, side, side, side, painted({ map: cabinetFront }), side]
        break
      }
      case 'printer': {
        const side = painted({ color: 0xc9c6bb })
        mats = [side, side, painted({ color: 0xe8e5da }), side, painted({ map: printerFront }), side]
        break
      }
      case 'crt': {
        const side = painted({ color: 0xa8a393 })
        mats = [side, side, side, side, new THREE.MeshBasicMaterial({ map: crtFront }), side]
        break
      }
      case 'bed': {
        const frame = painted({ color: 0xb69155 })
        mats = [frame, frame, painted({ map: bedTop }), frame, frame, frame]
        break
      }
      default:
        return null
    }
    const geo = new THREE.BoxGeometry(sx, sy, sz)
    if (p.look === 'desk' || p.look === 'shelf' || p.look === 'cabinet') worldUV(geo, sx, sy, sz)
    const m = new THREE.Mesh(geo, mats)
    m.position.copy(center)
    m.castShadow = m.receiveShadow = true
    if (p.look === 'shelf') {
      // Brackets under the shelf, so it reads as fixed to the wall.
      const g = new THREE.Group()
      g.add(m)
      for (const bx of [p.min.x + 0.4, p.max.x - 0.4]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, sz * 0.8), black)
        b.position.set(bx, p.min.y - 0.25, p.min.z + sz * 0.4)
        g.add(b)
      }
      return g
    }
    if (p.look === 'desk') {
      // Legs: the desk top is the collider; the legs are just paint.
      m.geometry = worldUV(new THREE.BoxGeometry(sx, 0.12, sz), sx, 0.12, sz)
      m.position.y = p.max.y - 0.06
      const g = new THREE.Group()
      g.add(m)
      for (const [lx, lz] of [
        [p.min.x + 0.1, p.min.z + 0.1],
        [p.max.x - 0.1, p.min.z + 0.1],
        [p.min.x + 0.1, p.max.z - 0.1],
        [p.max.x - 0.1, p.max.z - 0.1],
      ]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, sy - 0.12, 0.1), painted({ color: 0x3e1f0c }))
        leg.position.set(lx, (sy - 0.12) / 2, lz)
        leg.castShadow = true
        g.add(leg)
      }
      return g
    }
    return m
  }

  // --- Props ---------------------------------------------------------------------------
  const tallness = () => 1 / Math.cos(pitch) // Undo the camera's foreshortening of an upright sprite.
  function propMesh(kind: PropKind, size: V3, standee?: string): THREE.Object3D {
    const g = new THREE.Group()
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.castShadow = m.receiveShadow = true
      g.add(m)
      return m
    }
    if (standee) {
      // Trees, lamps and plants: their original sprites, standing up.
      const img = standees.get(standee)!
      const px = propSpecs[kind].standeePx ?? 48
      const w = img.width / px,
        h = (img.height / px) * tallness()
      const geo = new THREE.PlaneGeometry(w, h)
      geo.translate(0, h / 2 - size.y / 2, 0)
      const map = pixel(img)
      const m = add(geo, sketched(painted({ map, alphaTest: 0.5, side: THREE.DoubleSide }), map))
      m.renderOrder = 3
      return g
    }
    if (kind === 'stool') {
      // "Three legs." Purple seat, green legs, as in the original sprite.
      add(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 12), painted({ color: 0x4800aa }), 0, 0.23, 0)
      add(new THREE.CylinderGeometry(0.31, 0.31, 0.03, 12), painted({ color: 0xda00aa }), 0, 0.29, 0)
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 2
        const leg = add(new THREE.CylinderGeometry(0.035, 0.035, 0.48, 6), painted({ color: 0x24b600 }), Math.cos(a) * 0.19, -0.04, Math.sin(a) * 0.19)
        leg.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18)
      }
    } else if (kind === 'pouf') {
      const body = add(new THREE.SphereGeometry(0.36, 14, 10), painted({ color: 0x480055 }))
      body.scale.y = 0.58
      const top = add(new THREE.SphereGeometry(0.2, 10, 6), painted({ color: 0xda00aa }), 0, 0.1, 0)
      top.scale.y = 0.4
    } else if (kind === 'bin') {
      add(new THREE.CylinderGeometry(0.25, 0.21, 0.62, 14, 1, true), painted({ color: 0x9aa0b4, side: THREE.DoubleSide }))
      const inner = add(new THREE.CircleGeometry(0.2, 14), painted({ color: 0x1a1c24 }), 0, -0.25, 0)
      inner.rotation.x = -Math.PI / 2
      const rim = add(new THREE.TorusGeometry(0.25, 0.02, 4, 16), painted({ color: 0xd0d4e2 }), 0, 0.31, 0)
      rim.rotation.x = Math.PI / 2
    } else if (kind === 'picture') {
      const frame = painted({ color: 0x2a0a2e })
      add(new THREE.BoxGeometry(0.8, 0.62, 0.1), [frame, frame, frame, frame, painted({ map: pictureFront, emissive: 0xffffff, emissiveMap: pictureFront, emissiveIntensity: 0.35 }), frame])
    } else if (kind === 'bed') {
      const frame = painted({ color: 0xb69155 })
      add(new THREE.BoxGeometry(size.x, size.y, size.z), [frame, frame, painted({ map: bedTop }), frame, frame, frame])
    } else if (kind === 'vending') {
      // The Forms machine: a teal cabinet, its painted front lit from inside so it glows in the dark.
      const side = painted({ color: 0x1c6266 })
      const front = painted({ map: vendingFront, emissive: 0xffffff, emissiveMap: vendingFront, emissiveIntensity: 0.45 })
      add(new THREE.BoxGeometry(size.x, size.y, size.z), [side, side, painted({ color: 0x2b8a8e }), side, front, side])
    } else if (kind === 'printer') {
      const side = painted({ color: 0xc9c6bb })
      add(new THREE.BoxGeometry(size.x, size.y, size.z), [side, side, painted({ color: 0xe8e5da }), side, painted({ map: printerFront }), side])
    } else {
      add(new THREE.BoxGeometry(size.x, size.y, size.z), painted({ color: 0x777777 }))
    }
    return paintPropSurfaces(kind, g)
  }

  function standIn(h: number) {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, Math.max(0.1, h - 0.6), 4, 10), painted({ color: 0x5a8ac0 }))
    m.geometry.translate(0, h / 2, 0)
    const g = new THREE.Group()
    g.add(m)
    return g
  }

  // A modelled prop: its origin is the middle of its floor, the body's is its middle.
  function propModel(file: THREE.Group, name: string, size: V3) {
    const g = new THREE.Group()
    const m = part(file, name)
    m.visible = true
    m.position.y = -size.y / 2
    g.add(m)
    return g
  }

  const blobTex = paint(32, 32, (g) => {
    const r = g.createRadialGradient(16, 16, 2, 16, 16, 16)
    r.addColorStop(0, 'rgba(0,0,0,0.85)')
    r.addColorStop(0.6, 'rgba(0,0,0,0.55)')
    r.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 32, 32)
  })
  const blobGeo = new THREE.CircleGeometry(0.5, 16)
  const ringGeo = new THREE.RingGeometry(0.46, 0.5, 24)
  // A dark blob straight below, plus a pale ring while airborne: on a nearly black floor
  // the ring is what tells you where you will land.
  function blob(size: number) {
    // Pulled toward the camera a little so it never fights the ground it lies on.
    const m = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }))
    m.rotation.x = -Math.PI / 2
    m.scale.setScalar(size)
    m.renderOrder = 2
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff0ff, transparent: true, opacity: 0.55, depthWrite: false }))
    ring.position.z = 0.001
    ring.renderOrder = 2
    ring.visible = false
    ring.name = 'ring'
    m.add(ring)
    roomGroup.add(m)
    return m
  }

  function makeFacingArrow() {
    const map = paint(64, 64, (g) => {
      g.beginPath()
      g.moveTo(32, 61)
      g.lineTo(9, 42)
      g.lineTo(32, 49)
      g.lineTo(55, 42)
      g.closePath()
      g.lineJoin = 'round'
      g.lineWidth = 3
      g.strokeStyle = '#241629'
      g.stroke()
      g.fillStyle = '#fff0ce'
      g.fill()
    })
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const arrow = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.65, depthWrite: false }))
    arrow.renderOrder = 3
    roomGroup.add(arrow)
    return arrow
  }

  // --- Characters ---------------------------------------------------------------------------
  function figure(look: Look2D, shadowSize: number): Figure {
    let geo: THREE.PlaneGeometry, tex: THREE.Texture, sheet: Figure['sheet'] = null
    if ('model' in look) {
      // The sprite slot stays empty; the model does the drawing.
      // If the model file is missing, a plain stand-in keeps the room playable.
      const file = look.file && animatedFiles.get(look.file)
      let model: THREE.Object3D
      let motion: Figure['motion']
      let puppet: Puppet | null = null
      if (file) {
        model = cloneSkeleton(file)
        const mixer = new THREE.AnimationMixer(model)
        const idle = mixer.clipAction('Idle')
        const walk = mixer.clipAction('Walk')
        if (!idle || !walk) throw new Error(`Missing motion clips in ${look.file}`)
        const hum = mixer.clipAction('Hum')?.setEffectiveWeight(0).play() ?? null
        idle.play()
        walk.setEffectiveWeight(0).play()
        motion = { mixer, idle, walk, hum }
        puppet = makePuppet(model, look.model, (look.model.length * 7 + figures.size * 3) % 11)
      } else {
        model = neighbourFile?.getObjectByName(look.model) ? part(neighbourFile, look.model) : standIn(look.height)
      }
      roomGroup.add(model)
      inked(model)
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshBasicMaterial({ visible: false }))
      return { mesh, model, motion, puppet, tex: new THREE.Texture(), sheet: null, shadow: blob(shadowSize) }
    }
    if ('battler' in look) {
      const img = sheets.get(`enemies/${look.battler}.png`)!
      tex = pixel(img)
      const h = look.height,
        w = (h * img.width) / img.height
      geo = new THREE.PlaneGeometry(w, h * tallness())
      geo.translate(0, (h * tallness()) / 2, 0)
    } else {
      const img = sheets.get(sheetFile(look.sheet))!
      tex = pixel(img)
      const cols = img.width / look.frame,
        rows = img.height / look.frame
      tex.repeat.set(1 / cols, 1 / rows)
      sheet = { cols, rows, index: look.index }
      const size = look.size ?? look.frame / 48
      geo = new THREE.PlaneGeometry(size, size * tallness())
      geo.translate(0, (size * tallness()) / 2, 0)
    }
    // The Hand is a black scribble: it gets a pale rim that glows, so it shows in the dark.
    const pale = 'battler' in look && look.battler === 'hand'
    const mat = sketched(painted({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, transparent: false }), tex, pale ? [0.86, 0.78, 1.0, 0.95] : undefined)
    if (pale) mat.emissive.setHex(0x3a2a55)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.renderOrder = 3
    roomGroup.add(mesh)
    return { mesh, tex, sheet, lettered: 'battler' in look && !!look.lettered, shadow: blob(shadowSize) }
  }
  function figureOf(n: Npc): Figure {
    let fig = figures.get(n.id)
    if (!fig) figures.set(n.id, (fig = figure(n.place.look, n.r > 0.4 ? 1.3 : 0.7)))
    return fig
  }
  const ROW = { down: 0, left: 1, right: 2, up: 3 }
  function setFrame(c: Figure, facing: { x: number; z: number }, pattern: number) {
    // Upright sprites always face the camera, and which way someone faces is read from there.
    c.mesh.rotation.y = -yaw
    if (yaw) {
      const cos = Math.cos(yaw),
        sin = Math.sin(yaw)
      facing = { x: facing.x * cos + facing.z * sin, z: -facing.x * sin + facing.z * cos }
    }
    if (!c.sheet) {
      // A battle sprite faces right as drawn; mirror it to face left.
      c.mesh.scale.x = Math.abs(c.mesh.scale.x) * (facing.x < -0.1 && !c.lettered ? -1 : 1)
      return
    }
    const row = Math.abs(facing.x) > Math.abs(facing.z) ? (facing.x < 0 ? ROW.left : ROW.right) : facing.z < 0 ? ROW.up : ROW.down
    const col = (c.sheet.index % 4) * 3 + pattern
    const r = Math.floor(c.sheet.index / 4) * 4 + row
    c.tex.offset.set(col / c.sheet.cols, 1 - (r + 1) / c.sheet.rows)
  }

  // --- Telegraphs: hatched area on the floor that fills as the blow comes ----------------------
  const hatchTex = paint(32, 32, (g) => {
    g.strokeStyle = 'rgba(255,42,74,0.9)'
    g.lineWidth = 3
    for (let i = -32; i < 64; i += 8) {
      g.beginPath()
      g.moveTo(i, 32)
      g.lineTo(i + 32, 0)
      g.stroke()
    }
  }, true)
  hatchTex.repeat.set(3, 3)
  const circle = new THREE.CircleGeometry(1, 32),
    rim = new THREE.RingGeometry(0.94, 1, 40)
  function dangerMarker() {
    const g = new THREE.Group()
    const hatch = new THREE.Mesh(circle, new THREE.MeshBasicMaterial({ map: hatchTex, transparent: true, opacity: 0.5, depthWrite: false }))
    const fill = new THREE.Mesh(circle, new THREE.MeshBasicMaterial({ color: 0xff2a4a, transparent: true, opacity: 0.4, depthWrite: false }))
    const ring = new THREE.Mesh(rim, new THREE.MeshBasicMaterial({ color: 0xff2a4a, transparent: true, opacity: 0.95, depthWrite: false }))
    for (const m of [hatch, fill, ring]) {
      m.rotation.x = -Math.PI / 2
      m.renderOrder = 1
      g.add(m)
    }
    hatch.name = 'hatch'
    fill.name = 'fill'
    fill.position.y = 0.002
    ring.position.y = 0.004
    g.visible = false
    roomGroup.add(g)
    return g
  }

  // An Eye's glare: a hatched strip from the Eye to where it stops, filling toward its far end.
  const stripGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5)
  function dangerStrip() {
    const g = new THREE.Group()
    const hatch = new THREE.Mesh(stripGeo, new THREE.MeshBasicMaterial({ map: hatchTex, transparent: true, opacity: 0.55, depthWrite: false }))
    const fill = new THREE.Mesh(stripGeo, new THREE.MeshBasicMaterial({ color: 0xff2a4a, transparent: true, opacity: 0.45, depthWrite: false }))
    for (const m of [hatch, fill]) {
      m.renderOrder = 1
      g.add(m)
    }
    fill.name = 'fill'
    fill.position.y = 0.002
    g.visible = false
    roomGroup.add(g)
    return g
  }

  // --- Light: halos, wet reflections, the painted sky -------------------------------------------
  const haloTex = paint(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(0.12, 'rgba(255,255,255,0.75)')
    r.addColorStop(0.35, 'rgba(255,255,255,0.28)')
    r.addColorStop(0.65, 'rgba(255,255,255,0.08)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
  })
  type GlowView = { halo: THREE.Sprite; bloom: THREE.Sprite; streak: THREE.Mesh | null; phase: number; r: number }
  let glowViews: GlowView[] = []
  function addGlows(glows: Glow[]) {
    glowViews = glows.map((gl, i) => {
      const color = new THREE.Color(gl.color)
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: drawings.halo, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
      // Pulled toward the camera so the wall it hangs on doesn't cut it in half. In a round
      // room the camera is somewhere in the middle, so that's the way.
      let tx = 0,
        tz = 1
      if (turning) {
        const dx = turning.x - gl.at.x,
          dz = turning.z - gl.at.z,
          len = Math.hypot(dx, dz) || 1
        tx = dx / len
        tz = dz / len
      }
      const pull = Math.cos(pitch) * gl.r * 0.7
      halo.position.set(gl.at.x + tx * pull, gl.at.y + Math.sin(pitch) * gl.r * 0.7, gl.at.z + tz * pull)
      halo.scale.setScalar(gl.r * 0.45)
      halo.renderOrder = 6
      // And a wide, faint wash around it: the bloom in the paintings.
      const bloom = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
      bloom.position.copy(halo.position)
      bloom.scale.setScalar(gl.r * 3.8)
      bloom.renderOrder = 6
      roomGroup.add(halo, bloom)
      let streak: THREE.Mesh | null = null
      // A streak points at a fixed camera; a turning one would see it swing about.
      if (gl.reflect !== false && !turning) {
        const h = Math.max(0.3, gl.at.y - gl.floor)
        const len = 0.8 + h * 0.85
        streak = new THREE.Mesh(
          new THREE.PlaneGeometry(gl.r * 0.95, len),
          new THREE.MeshBasicMaterial({ map: drawings.reflection, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
        )
        streak.rotation.x = -Math.PI / 2
        // Where a reflection of something h up shows for this camera: h / tan(pitch) toward it.
        streak.position.set(gl.at.x, gl.floor + 0.02, gl.at.z + h / Math.tan(pitch) + len * 0.1)
        streak.renderOrder = 2
        roomGroup.add(streak)
      }
      return { halo, bloom, streak, phase: i * 1.7, r: gl.r }
    })
  }
  function syncGlows(now: number) {
    for (const v of glowViews) {
      const k = 0.88 + 0.08 * Math.sin(now / 170 + v.phase) + 0.04 * Math.sin(now / 47 + v.phase * 3)
      ;(v.halo.material as THREE.SpriteMaterial).opacity = k * 0.28
      ;(v.bloom.material as THREE.SpriteMaterial).opacity = 0.22 * k
      if (v.streak) {
        ;(v.streak.material as THREE.MeshBasicMaterial).opacity = k * 0.22
        v.streak.scale.x = 1 + 0.18 * Math.sin(now / 260 + v.phase)
      }
    }
  }
  // Beyond the edge of a night set: black, with a few strokes of painted cloud.
  function addSky(w: number) {
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(w + 50, 24), new THREE.MeshBasicMaterial({ map: drawings.sky, transparent: true, depthWrite: false, fog: false }))
    sky.rotation.x = -pitch // Faces the camera.
    sky.position.set(w / 2, -3, -16)
    sky.renderOrder = -1
    roomGroup.add(sky)
  }

  // --- Ways out: a warm pool on the floor with chevrons pointing out of the room ---------------
  type ExitView = { mark: THREE.Mesh; spill: THREE.Sprite | null; strength: number; phase: number }
  let exitViews: ExitView[] = []
  function addExits(doors: Door[], indoor: boolean) {
    exitViews = doors.map((d, i) => {
      const b = d.box
      let x = (b.min.x + b.max.x) / 2,
        z = (b.min.z + b.max.z) / 2
      const floor = Math.max(0, b.min.y + 0.5)
      // A way off the edge, or out of a room, is marked plainly; an outdoor house door softly.
      const edge = b.min.x < 0.6 || b.max.x > W - 0.6 || b.min.z < 0.6 || b.max.z > D - 0.6
      const plain = indoor || edge
      let ox = x - W / 2,
        oz = z - D / 2
      if (!plain) [ox, oz] = [0, -1] // A house door: point in through it.
      else if (!turning) {
        // A door in a wall points straight out through that wall; only in a round room, whose
        // doors all face its middle, does out mean away from the middle.
        const sides: [number, number, number][] = [[b.min.x, -1, 0], [W - b.max.x, 1, 0], [b.min.z, 0, -1], [D - b.max.z, 0, 1]]
        const [gap, sx, sz] = sides.reduce((a, s) => (s[0] < a[0] ? s : a))
        if (gap < 1.2) [ox, oz] = [sx, sz]
      }
      const l = Math.hypot(ox, oz) || 1
      ox /= l
      oz /= l
      if (plain) {
        // Pull the mark back onto the floor in front of the way out.
        x -= ox * 0.7
        z -= oz * 0.7
      }
      // A room reads almost wall-to-wall on screen. Keep its painted threshold
      // inside the door jambs, leaving the surrounding floor and rug visible.
      const size = indoor ? 1.12 : plain ? 2.0 : 1.3
      const mark = new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({ map: drawings.exit, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
      )
      mark.geometry.rotateX(-Math.PI / 2) // Flat; the chevrons point north as drawn.
      mark.rotation.y = Math.atan2(-ox, -oz) // Turned to point out.
      mark.position.set(x, floor + 0.03, z)
      mark.renderOrder = 2
      roomGroup.add(mark)
      // Out of a room, light spills in at the doorway, as if the street is lit beyond it.
      let spill: THREE.Sprite | null = null
      if (indoor) {
        spill = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: 0xffb060, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
        spill.position.set(x + ox * 0.7, floor + 0.9, z + oz * 0.7)
        spill.scale.setScalar(2.6)
        spill.renderOrder = 6
        roomGroup.add(spill)
      }
      return { mark, spill, strength: indoor ? 0.62 : plain ? 1 : 0.5, phase: i }
    })
  }
  function syncExits(now: number) {
    for (const v of exitViews) {
      const k = 0.75 + 0.25 * Math.sin(now / 380 + v.phase)
      ;(v.mark.material as THREE.MeshBasicMaterial).opacity = v.strength * k
      if (v.spill) (v.spill.material as THREE.SpriteMaterial).opacity = 0.55 * k
    }
  }

  // --- Building a room ---------------------------------------------------------------------------
  async function load(sim: Sim) {
    loaded = null
    current = sim
    const room = sim.room
    // Everything the room draws, fetched before anything is torn down.
    const needs = new Set<string>([sheetFile('Fishbusinessman')])
    for (const n of room.npcs) if (!('model' in n.look)) needs.add('battler' in n.look ? `enemies/${n.look.battler}.png` : sheetFile(n.look.sheet))
    // Room 702's Inventory may get up mid-visit (inventory.ts): its drawings are fetched with the Porch.
    if (room.key === 'porch') for (const f of inventorySprites) needs.add(f)
    if (room.key === 'office') needs.add(terminalSprite) // Guy's desk may get up too (attendance.ts).
    const standeeNames = new Set(['plant', ...[...sim.props.values()].flatMap((p) => (p.spec.standee ? [p.spec.standee] : []))])
    const modelled = room.npcs.some((n) => 'model' in n.look && !n.look.file)
    const animated = new Set(room.npcs.flatMap(({ look }) => 'model' in look && look.file ? [look.file] : []))
    const [mapImg, set, roomProps] = await Promise.all([
      room.grid ? loadImage(`maps/${room.grid.image}.png`) : Promise.resolve(null),
      room.model ? loadModel(room.model, true) : Promise.resolve(null),
      [...sim.props.values()].some((p) => p.spec.model)
        ? loadModel('sets/crossing/props.glb').catch(() => null) : null,
      modelled ? loadModel('sets/neighbours.glb').then((f) => (neighbourFile = f), () => null) : null,
      ...[...animated].map(async (path) => {
        const source = apronHummer && path === 'sets/crossing/hummer-classic.glb' ? 'sets/crossing/hummers.glb' : path
        animatedFiles.set(path, await loadModel(source))
      }),
      ...[...needs].map(async (n) => sheets.set(n, await loadImage(n))),
      ...[...standeeNames].map(async (n) => standees.set(n, await loadImage(`props/${n}.png`))),
      [...sim.props.values()].some((p) => hasPropSurface(p.kind)) ? loadPropSurfaces() : null,
    ])

    scene.remove(roomGroup)
    if (setShown && setShown.scene !== set) forget(setShown.path, setShown.scene)
    setShown = set && room.model ? { path: room.model, scene: set } : null
    if (set) roomGroup.remove(set) // Already freed above if it was the last room's.
    roomGroup.traverse((o) => {
      const m = o as THREE.Mesh
      // Characters' and props' model files are kept for next time (their copies' materials aren't).
      if (m instanceof THREE.SkinnedMesh) m.skeleton.dispose()
      if (!m.userData.shared) m.geometry?.dispose?.()
      if (m.userData.shared && !m.userData.ownMaterial) return
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []
      for (const mat of mats) {
        // Textures made for this room (sprites, standees) go too; shared ones upload again if used.
        const map = (mat as THREE.MeshBasicMaterial).map
        if (!m.userData.shared && map && !sharedDrawings.has(map)) map.dispose()
        mat.dispose()
      }
    })
    propFile = roomProps
    roomGroup = new THREE.Group()
    scene.add(roomGroup)
    requestEnvelope = null
    const inTray = room.pieces.find(piece => piece.id === poolPlant.desk)
    if (inTray) {
      // Open-front stationery tray beside Fish's laptop. Its bare base is visible after payday.
      const tray = new THREE.Group()
      tray.position.set(inTray.min.x + 0.25, inTray.max.y, inTray.max.z - 0.19)
      tray.rotation.y = -0.08
      const trayPiece = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => {
        const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.72 }))
        part.position.set(x, y, z)
        tray.add(part)
      }
      trayPiece(0.48, 0.025, 0.33, 0, 0.013, 0, 0x514d50)
      for (const side of [-1, 1]) trayPiece(0.016, 0.050, 0.33, side * 0.232, 0.045, 0, 0x9d815f)
      trayPiece(0.45, 0.056, 0.018, 0, 0.047, -0.156, 0x9d815f)
      roomGroup.add(tray)
      const paper = paint(64, 40, g => {
        g.fillStyle = '#ead8a6'
        g.fillRect(0, 0, 64, 40)
        g.strokeStyle = '#665440'
        g.lineWidth = 2
        g.strokeRect(1, 1, 62, 38)
        g.beginPath()
        g.moveTo(2, 2)
        g.lineTo(31, 24)
        g.lineTo(62, 2)
        g.stroke()
        g.fillStyle = '#944345'
        g.fillRect(27, 18, 10, 8)
      })
      requestEnvelope = new THREE.Mesh(new THREE.PlaneGeometry(0.39, 0.25), new THREE.MeshBasicMaterial({ map: paper }))
      requestEnvelope.rotation.x = -Math.PI / 2
      requestEnvelope.position.y = 0.028
      requestEnvelope.visible = false
      tray.add(requestEnvelope)
    }
    skillFx.clear()
    figures.clear()
    glowViews = []
    exitViews = []
    propViews.clear()
    setPropNames.clear()
    attendanceFurniture.clear()
    attendanceDisplay = null
    pickupViews.clear()
    lookInit = false
    lastAuditSeat = null
    seatAmount = 0
    camFloor = null
    fishWasAir = false
    walkUp = null

    pitch = (room.camera.pitchDeg * Math.PI) / 180
    distance = room.camera.distance
    turning = room.camera.centre ?? null
    // Looking out at wherever Fish comes in: through the lift, or the west door from the offices.
    yaw = turning ? turnAt(room, sim.fish.pos ?? room.fishStart) : 0
    camera.fov = room.camera.fovDeg
    // From the middle of a round room the near galleries can be closer than 5 units.
    camera.near = turning ? 2.5 : 5
    camera.updateProjectionMatrix()
    W = room.size.w
    D = room.size.d
    // A room small enough to see whole drifts with Fish; a big one follows him.
    authored = !room.grid && W * D <= 160
    night(room.light === 'night')
    if (room.key === 'fishland3' || room.key === 'fishland4') {
      // The moon and lamp pools are baked. A restrained sky fill keeps their contrast.
      ambient.color.setHex(0xa4a9b1)
      ambient.intensity = 0.38
      hemi.color.setHex(0xb9c8d5)
      hemi.groundColor.setHex(0x45362e)
      hemi.intensity = 0.46
      sun.color.setHex(0xc9d3df)
      sun.intensity = 0.72
    }

    // A modelled set's shadows are baked in: skip drawing a shadow map every frame.
    sun.castShadow = !set
    if (set) {
      for (const p of room.props) {
        if (!p.setMesh) continue
        const mesh = set.getObjectByName(p.setMesh)
        if (!mesh) throw new Error(`Missing prop mesh ${p.setMesh} in ${room.model}`)
        mesh.visible = false // Only the physics-driven copy is drawn, even after a prop is gone.
        setPropNames.set(p.id, p.setMesh)
        // The chair experiment plays at the original workstation, even on saves where a prop is gone.
        if (p.id === outToLunch.chair || p.id === outToLunch.monitor) attendanceFurniture.set(p.id, mesh)
        if (p.id === outToLunch.monitor) {
          const screen = paint(80, 45, g => {
            g.fillStyle = '#142d28'
            g.fillRect(0, 0, 80, 45)
            g.fillStyle = '#c9efaa'
            g.font = '14px Yoster, monospace'
            g.fillText('GUY:', 5, 17)
            g.fillText('PRESENT', 5, 35)
          })
          attendanceDisplay = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.16), new THREE.MeshBasicMaterial({ map: screen }))
          attendanceDisplay.position.set(p.at.x, p.at.y + 0.25, p.at.z + 0.081)
          attendanceDisplay.rotation.x = -0.11 // The glass slopes back into the monitor at the top.
          attendanceDisplay.visible = false
          roomGroup.add(attendanceDisplay)
        }
      }
      roomGroup.add(set)
      inked(set)
      addGlows(room.glows ?? [])
      addExits(room.doors, room.light !== 'night')
      if (room.light === 'night') addSky(W)
    } else if (room.grid && mapImg) {
      const tex = pixel(mapImg)
      const mesh = new THREE.Mesh(gridGeometry(room.grid), painted({ map: tex, vertexColors: true }))
      mesh.receiveShadow = true
      roomGroup.add(mesh)
    } else {
      // The hand-built house: floor, three walls, a pink crust along their tops.
      const H = room.size.h
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), painted({ map: floorTex }))
      floorTex.repeat.set(W, D)
      floor.rotation.x = -Math.PI / 2
      floor.position.set(W / 2, 0, D / 2)
      floor.receiveShadow = true
      const wallTex = wallImg(H)
      const wallMat = (len: number) => {
        const t = wallTex.clone()
        t.repeat.set(len, 1)
        t.needsUpdate = true
        return painted({ map: t })
      }
      const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat(W))
      back.position.set(W / 2, H / 2, 0)
      const left = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat(D))
      left.rotation.y = Math.PI / 2
      left.position.set(0, H / 2, D / 2)
      const right = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat(D))
      right.rotation.y = -Math.PI / 2
      right.position.set(W, H / 2, D / 2)
      for (const m of [back, left, right]) m.receiveShadow = true
      roomGroup.add(floor, back, left, right)
      const trimMat = painted({ color: 0xffb0ff })
      for (const [x, z, sx, sz] of [
        [W / 2, -0.05, W + 0.2, 0.1],
        [-0.05, D / 2, 0.1, D],
        [W + 0.05, D / 2, 0.1, D],
      ]) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.06, sz), trimMat)
        t.position.set(x, H, z)
        roomGroup.add(t)
      }
      const glow = new THREE.PointLight(0xff3cff, 9, 7, 1.6)
      glow.position.set(6.8, 1.9, 1.6)
      const lamp = new THREE.PointLight(0xffb060, 6, 8, 1.6)
      lamp.position.set(12.4, 3.6, 2.2)
      roomGroup.add(glow, lamp)
    }
    // A modelled set already shows its furniture; the boxes are only colliders.
    if (!set)
      for (const p of room.pieces) {
        const m = pieceMesh(p)
        if (m) roomGroup.add(m)
      }
    fish = figure({ sheet: 'Fishbusinessman', index: 0, frame: 192, size: 1.1 }, 0.7)
    shoveLean.set(0, 0)
    fish.mesh.rotation.order = 'YXZ'
    const coat = fish.mesh.material as THREE.MeshLambertMaterial
    coat.emissiveMap = fish.tex
    coat.emissive.setHex(0xffffff)
    coat.emissiveIntensity = 0.4
    facingArrow = makeFacingArrow()
    // Behind a house, a wall or a person, Fish shows as a dithered silhouette.
    const occluded = new THREE.Mesh(fish.mesh.geometry, occludedMaterial(fish.tex))
    occluded.renderOrder = 10
    fish.mesh.add(occluded)
    for (const n of sim.npcs.values()) figureOf(n)
    // Compile every shader now, including things only shown later (the landing ring under
    // Fish in the air, danger markers, ghosts): otherwise the first jump compiles mid-frame.
    const hidden: THREE.Object3D[] = []
    scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o)
        o.visible = true
      }
    })
    renderer.compile(scene, camera)
    ink.compile(scene, camera)
    if (warp) renderer.compile(warp.cyber, quadCam), renderer.compile(warp.spatial, quadCam)
    for (const o of hidden) o.visible = false
    loaded = sim
  }

  // --- 2D overlay: composite canvas the warp reads from --------------------------------------
  const [frame, g2] = canvas(viewWidth, SCREEN_H)
  g2.imageSmoothingEnabled = false
  const pops: Pop[] = []
  let shakeUntil = 0,
    shakeStrength = 0
  const look = new THREE.Vector3()
  let lookInit = false
  let fishWasAir = false,
    fishFall = 0,
    fishLand = { at: -1e9, k: 0 }

  function project(p: V3) {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(camera)
    return { x: ((v.x + 1) / 2) * viewWidth, y: ((1 - v.y) / 2) * SCREEN_H, z: v.z }
  }

  function screenBounds(box: Box) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          const s = project({ x, y, z })
          left = Math.min(left, s.x)
          top = Math.min(top, s.y)
          right = Math.max(right, s.x)
          bottom = Math.max(bottom, s.y)
        }
      }
    }
    return { left, top, right, bottom }
  }

  function tutorialTipOverlaps(sim: Sim, foe: Npc | null, top: number): boolean {
    if (sim !== loaded) return false
    const left = viewWidth / 2 - 242
    const right = viewWidth / 2 + 242
    const overlaps = (bounds: ReturnType<typeof screenBounds>) => bounds.right >= left && bounds.left <= right
      && bounds.bottom >= top - 14 && bounds.top <= top + 73
    const f = sim.fish.pos
    const fishBounds = { min: { x: f.x - 0.38, y: f.y, z: f.z - 0.38 }, max: { x: f.x + 0.38, y: f.y + 1.2, z: f.z + 0.38 } }
    return overlaps(screenBounds(fishBounds)) || (!!foe && overlaps(screenBounds(sim.npcBox(foe))))
  }

  // Where the camera looks. The house is small enough to drift gently; a map follows Fish
  // and stops at its edges.
  // Between the last two sim steps: the sim runs at a fixed 60 Hz, the screen at whatever it runs at.
  let alpha = 1
  let world: Sim
  const mix = (a: V3 | undefined, b: V3): V3 => (a ? { x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha, z: a.z + (b.z - a.z) * alpha } : b)
  const qa = new THREE.Quaternion(),
    qb = new THREE.Quaternion()

  // The height the camera holds to: where Fish last stood, or lower if he drops below it. A jump
  // doesn't bob the view; landing on something higher, or falling off it, carries the view along.
  let camFloor: number | null = null
  function lookAt(sim: Sim) {
    const f = { pos: mix(sim.prev.fish, sim.fish.pos) }
    camFloor = sim.fish.grounded || camFloor === null ? f.pos.y : Math.min(camFloor, f.pos.y)
    const camY = camFloor + (f.pos.y - camFloor) * 0.3
    // A round room: straight at Fish, at the height of the floor he's over, so a jump doesn't
    // throw the view about but a flight of stairs carries it up a storey.
    if (turning) return new THREE.Vector3(f.pos.x, 0.7 + sim.fish.shadowY + (f.pos.y - sim.fish.shadowY) * 0.35, f.pos.z)
    if (authored) return new THREE.Vector3(W / 2 + (f.pos.x - W / 2) * 0.3, 0.9 + camY * 0.45, 3.9 + (f.pos.z - D / 2) * 0.3)
    const k = distance / 19
    // Where the set goes on past the room's edges, the camera may follow Fish part way out.
    const past = loaded?.room.camera.past ?? 0
    // Indoors nothing goes on past the cut-away near wall: keep the bottom of the view on the
    // floor, where the lowest ray of the view meets it.
    const floorBelow = loaded?.room.light === 'indoor' && !past ? distance * Math.cos(pitch) - (distance * Math.sin(pitch) + 0.6) / Math.tan(pitch + (camera.fov * Math.PI) / 360) : 0
    const halfW = 6.2 * k * (viewWidth / SCREEN_W) - past,
      upRows = 5 * k - past,
      downRows = Math.max(2.6 * k - past, floorBelow)
    const x = W <= halfW * 2 ? W / 2 : clamp(f.pos.x, halfW, W - halfW)
    const fit = D <= upRows + downRows ? (D + upRows - downRows) / 2 : clamp(f.pos.z, upRows, D - downRows)
    // A room too shallow for the view leaves its spare at the top, over the back wall.
    const z = floorBelow ? Math.min(fit, D - floorBelow) : fit
    return new THREE.Vector3(x, 0.6 + camY * 0.4, z)
  }

  let fightEase = 0 // 0 at peace, 1 in a fight: how far the warp has settled (render).
  function sync(sim: Sim, now: number, dt: number, between = 1) {
    fightEase += ((sim.inFight ? 1 : 0) - fightEase) * Math.min(1, dt * 2.5)
    if (sim !== loaded) return
    if (requestEnvelope) requestEnvelope.visible = sim.book.cases['pool-plant'].filed && !sim.book.cases['out-to-lunch'].accepted
    waterTime.value = (now / 1000) % 3600
    sketchTime.value = Math.floor(now / 330) % 997 // Boils with the 3D ink.
    alpha = Math.max(0, Math.min(1, between))
    world = sim
    const f = sim.fish
    if (sim.auditSeat) lastAuditSeat = sim.auditSeat
    seatAmount = clamp(seatAmount + (sim.auditSeat ? 1 : -1) * dt / 0.24, 0, 1)
    const seat = seatAmount > 0 ? lastAuditSeat : null
    const sit = seatAmount * seatAmount * (3 - 2 * seatAmount)
    const fp = mix(sim.prev.fish, f.pos)
    // Camera: fixed angle, eased toward Fish. It never turns, except in a round room, where it
    // hangs in the middle and turns to keep looking out at him.
    const want = lookAt(sim)
    const wantYaw = turning ? turnAt(sim.room, fp, yaw) : 0
    if (!lookInit) {
      look.copy(want)
      yaw = wantYaw
      lookInit = true
    } else {
      look.lerp(want, 1 - Math.exp(-dt * (turning ? 6 : 4)))
      const d = Math.atan2(Math.sin(wantYaw - yaw), Math.cos(wantYaw - yaw))
      yaw += d * (1 - Math.exp(-dt * 7))
    }
    const reach = Math.cos(pitch) * distance
    camera.position.set(look.x - Math.sin(yaw) * reach, look.y + Math.sin(pitch) * distance, look.z + Math.cos(yaw) * reach)
    if (now < shakeUntil) {
      const k = (shakeUntil - now) / 300
      camera.position.x += (Math.random() - 0.5) * 0.06 * shakeStrength * k
      camera.position.y += (Math.random() - 0.5) * 0.06 * shakeStrength * k
    }
    camera.lookAt(look)
    // The sun keeps its place relative to the camera, so sprites are lit the same as it turns.
    sun.position.set(look.x - 5 * Math.cos(yaw) - 8 * Math.sin(yaw), 14, look.z - 5 * Math.sin(yaw) + 8 * Math.cos(yaw))
    sun.target.position.copy(look)

    // Fish.
    const walking = f.moving > 0.5
    // Between steps, like his position: his bob and sway are drawn from it every frame.
    const stride = (sim.prev.stride + (f.strideDistance - sim.prev.stride) * alpha) * Math.PI / FISH_STEP_DISTANCE
    // Lean from the feet into the contact face, even when steering sideways.
    const push = f.grounded && !f.stun ? f.push : null
    const effort = push ? Math.min(1, push.t / 0.28) : 0
    const ease = 1 - Math.exp(-dt * 16)
    shoveLean.x += ((push?.inward.x ?? 0) * effort - shoveLean.x) * ease
    shoveLean.y += ((push?.inward.z ?? 0) * effort - shoveLean.y) * ease
    const brace = shoveLean.length()
    const sideLean = shoveLean.x * Math.cos(yaw) + shoveLean.y * Math.sin(yaw)
    const depthLean = shoveLean.y * Math.cos(yaw) - shoveLean.x * Math.sin(yaw)
    const sway = f.grounded ? Math.min(1, f.moving / FISH_SPEED.run) * (1 - 0.65 * brace) : 0
    const pattern = walking ? [1, 0, 1, 2][Math.floor(stride * 2 / Math.PI) % 4] : 1
    setFrame(fish, seat ? { x: 0, z: -1 } : f.facing, seat ? 1 : f.grounded ? pattern : 2)
    const fm = fish.mesh
    fm.position.set(fp.x, fp.y - 0.08 + Math.abs(Math.sin(stride)) * 0.045 * sway, fp.z)
    // Stretched by speed in the air (round at the top of a jump), squashed for a beat on landing.
    const air = !f.grounded
    if (air) fishFall = Math.min(fishFall, f.vy)
    else if (fishWasAir) {
      fishLand = { at: now, k: Math.min(1, Math.max(0.25, -fishFall / 12)) }
      fishFall = 0
    }
    fishWasAir = air
    const landAge = (now - fishLand.at) / 150
    const land = landAge < 1 ? (1 - landAge) * (1 - landAge) * fishLand.k : 0
    const stretch = air ? Math.min(1, Math.abs(f.vy) / 9) : 0
    const squash = f.swing > 0 && !air ? [1.1, 0.92]
      : [1 - 0.08 * stretch + 0.22 * land, 1 + 0.1 * stretch - 0.2 * land]
    const says = speakerNow === 'fish' ? syllable(now) : 0 // Up a little on each word.
    fm.scale.set(squash[0] * (1 + 0.035 * brace) * (1 - 0.035 * says), squash[1] * (1 - 0.065 * brace) * (1 + 0.06 * says), 1)
    fm.position.x += f.swing > 0 ? f.facing.x * 0.12 : 0
    fm.visible = !(f.invuln > 0 && Math.floor(now / 60) % 2 === 0)
    // Poisoned: green about the gills. Being Fish: a steady glow.
    ;(fm.material as THREE.MeshLambertMaterial).color.setHex(f.poison > 0 ? 0xa4ff8e : 0xffffff)
    ;(fm.material as THREE.MeshLambertMaterial).emissiveIntensity = f.brace > sim.time ? 0.75 + Math.sin(now / 90) * 0.15 : 0.4
    fm.rotation.x = depthLean * 0.16
    fm.rotation.z = sim.stirHold?.gripped ? -0.25 + Math.sin(now / 65) * 0.025 : f.stun > 0 ? Math.sin(now / 50) * 0.12 : Math.sin(stride) * 0.09 * sway - sideLean * 0.18
    if (seat) {
      // The chair back masks his shins, his shoulders settle, and he leans toward the screen.
      fm.position.x += (seat.x - fm.position.x) * sit
      fm.position.y += (seat.y + 0.27 - fm.position.y) * sit + Math.sin(sit * Math.PI) * 0.17
      fm.position.z += (seat.z - 0.06 - fm.position.z) * sit
      fm.rotation.set(-0.11 * sit, -yaw, 0)
      fm.scale.set(1 + 0.04 * sit, 1 - 0.18 * sit + 0.025 * says, 1)
      shear(fm, 0)
    } else shear(fm, poseFish(fm, f, sim.time + DT * (alpha - 1)))
    fish.shadow.visible = facingArrow.visible = !seat
    placeShadow(fish.shadow, fp, f.shadowY, 0.7)
    facingArrow.position.set(fp.x, f.shadowY + 0.025, fp.z)
    const n = f.shadowNormal
    facingArrow.up.set(n.x, n.y, n.z)
    // Follow the slope while preserving the horizontal direction used for interactions.
    const rise = -(n.x * f.facing.x + n.z * f.facing.z) / n.y
    facingArrow.lookAt(fp.x + f.facing.x, facingArrow.position.y + rise, fp.z + f.facing.z)

    updateInkLamps(sim.room.glows ?? emptyGlows, look.x, look.z, localLights)
    syncGlows(now)
    syncExits(now)

    skillFx.update(sim, now, dt)

    // Everyone else.
    for (const n of sim.npcs.values()) syncNpc(n, figureOf(n), now, dt) // Anyone who turned up since the room loaded gets drawn now.

    // Props.
    for (const model of attendanceFurniture.values()) model.visible = !!seat
    if (attendanceDisplay) attendanceDisplay.visible = !!sim.auditSeat && sit > 0.85
    for (const p of sim.props.values()) {
      let v = propViews.get(p.id)
      if (p.gone) {
        if (v) {
          roomGroup.remove(v.obj, v.shadow)
          propViews.delete(p.id)
        }
        continue
      }
      if (!v) {
        const setName = setPropNames.get(p.id)
        const modelled = !!setName || !!(p.spec.model && propFile?.getObjectByName(p.spec.model))
        const sprite = !modelled && !!p.spec.standee
        if (sprite && !standees.has(p.spec.standee!)) continue
        const obj = setName
          ? propModel(setShown!.scene, setName, p.spec.size)
          : modelled
            ? propModel(propFile!, p.spec.model!, p.spec.size)
            : propMesh(p.kind, p.spec.size, p.spec.standee)
        const mats: THREE.MeshLambertMaterial[] = []
        obj.traverse((o) => {
          const mm = (o as THREE.Mesh).material
          if (!mm) return
          for (const one of Array.isArray(mm) ? mm : [mm]) mats.push(one as THREE.MeshLambertMaterial)
        })
        roomGroup.add(obj)
        if (!sprite) inked(obj)
        else obj.traverse((o) => o.layers.disable(2)) // A standee is a sprite: no ink.
        v = { obj, shadow: blob(Math.max(p.spec.size.x, p.spec.size.z) * 1.3), mats, lift: 0, sprite }
        propViews.set(p.id, v)
      }
      const was = sim.prev.props.get(p.id)
      // Draw the set's authored furniture for the reading; the physical room and its save stay intact.
      v.obj.visible = !(seat && attendanceFurniture.has(p.id))
      const t = mix(was?.t, p.body.translation()),
        r = p.body.rotation()
      v.obj.position.set(t.x, t.y, t.z)
      if (sim.inventory && p.id === WALL_LISTING) v.obj.visible = false // Off its wall and fighting Fish.
      if (sim.attendance && p.id === outToLunch.monitor) v.obj.visible = false // Up off Guy's desk.
      if (!v.sprite) {
        qb.set(r.x, r.y, r.z, r.w)
        if (was) v.obj.quaternion.copy(qa.set(was.r.x, was.r.y, was.r.z, was.r.w).slerp(qb, alpha))
        else v.obj.quaternion.copy(qb)
      }
      // Not on record: it shimmers, the way the commute shows it.
      const ghost = !p.known
      const pulse = 0.5 + 0.5 * Math.sin(now / 90 + t.x * 3)
      for (const mm of v.mats) {
        mm.transparent = ghost
        mm.opacity = ghost ? 0.45 + 0.25 * pulse : 1
        if (mm.alphaTest > 0) mm.alphaTest = ghost ? 0.05 : 0.5 // Fading never cuts a sprite out.
        if (mm.emissive) {
          if (ghost) mm.emissive.setRGB(0.25 + 0.25 * pulse, 0.05, 0.4 + 0.2 * pulse)
          else mm.emissive.setHex(p.burning > 0 ? 0x802000 : 0x000000)
        } else if (ghost) mm.color.setRGB(0.8 + 0.2 * pulse, 0.5, 1)
        else mm.color.setHex(p.burning > 0 ? 0xff9060 : 0xffffff)
      }
      const lift = t.y - p.spec.size.y / 2 - p.shadowY
      v.shadow.visible = v.obj.visible && (lift > 0.12 || v.sprite || setPropNames.has(p.id)) && !p.held && !p.bolted
      if (v.shadow.visible) placeShadow(v.shadow, { x: t.x, y: t.y - p.spec.size.y / 2, z: t.z }, p.shadowY, Math.max(p.spec.size.x, p.spec.size.z) * 1.3)
    }

    // Forms waiting to be picked up.
    for (const pk of sim.pickups) {
      let v = pickupViews.get(pk.id)
      if (!v && !pk.taken) {
        const paper = pk.form === 'ART-f' ? drawings.fire : pk.form.startsWith('DEF') ? drawings.defense : drawings.form
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: paper }))
        sprite.scale.set(0.53, 0.35, 1)
        roomGroup.add(sprite)
        v = { sprite, shadow: blob(0.45) }
        pickupViews.set(pk.id, v)
      }
      if (!v) continue
      if (pk.taken) {
        roomGroup.remove(v.sprite, v.shadow)
        pickupViews.delete(pk.id)
        continue
      }
      v.sprite.position.set(pk.at.x, pk.at.y + Math.sin(now / 300) * 0.08, pk.at.z)
      v.shadow.position.set(pk.at.x, pk.at.y - 0.42, pk.at.z)
    }
  }

  function syncNpc(n: Npc, fig: Figure, now: number, dt: number) {
    if (fig.model) return syncModel(n, fig, now, dt)
    const mesh = fig.mesh
    const mat = mesh.material as THREE.MeshLambertMaterial
    if (n.state === 'gone' && n.begone) {
      // Told to begone: not there, all at once.
      mesh.visible = fig.shadow.visible = false
      if (walkUp?.id === n.id) walkUp = null
      return
    }
    if (n.state === 'gone') {
      if (mesh.visible) {
        // Down: up on its toes for a moment, then flat, then gone.
        const age = world.time - n.hurtAt
        const sx = Math.sign(mesh.scale.x) || 1
        mat.transparent = true
        mat.alphaTest = 0.05
        if (age < 0.12) mesh.scale.set(sx * 0.7, 1.45, 1)
        else {
          const k = Math.min(1, (age - 0.12) / 0.4)
          mesh.scale.set(sx * (0.7 + 1.1 * k), Math.max(0.08, 1.45 - 1.35 * k), 1)
          mat.opacity = Math.max(0, mat.opacity - dt * 1.6)
        }
        mesh.visible = fig.shadow.visible = mat.opacity > 0
        shear(mesh, age < 0.5 ? Math.sin(age * 40) * 0.25 * (1 - age * 2) : 0)
      }
      if (fig.danger) fig.danger.visible = false
      if (fig.strip) fig.strip.visible = false
      if (fig.foeRing) fig.foeRing.visible = false
      return
    }
    if (!mesh.visible) {
      // Back from being a plant.
      mesh.visible = fig.shadow.visible = true
      mat.opacity = 1
      mat.transparent = false
      mat.alphaTest = 0.5
    }
    const np = { ...mix(world.prev.npcs.get(n.id), n.pos) }
    const st = staged(n, np, dt)
    setFrame(fig, st.facing, n.walking || st.walking ? [0, 1, 2, 1][Math.floor(now / (st.walking ? 140 : 220)) % 4] : 1)
    mesh.position.set(np.x, np.y - (fig.sheet ? 0.08 : 0.02), np.z)
    const m = n.move
    if (profiles[n.foe].floats) mesh.position.y += 0.3 + Math.sin(now / 520 + n.pos.x) * 0.07 // An Eye hangs in the air.
    act(n, fig, mat, now, st.facing, st.close)
    if (n.kind === 'soul') {
      // Not on this plane yet: see-through, breathing slowly. The cut-off is lowered so the
      // fade never drops the sprite out entirely (that read as flicker).
      mat.transparent = true
      mat.alphaTest = 0.05
      mat.opacity = 0.62 + 0.13 * Math.sin(now / 900 + n.pos.x)
    }
    placeShadow(fig.shadow, np, n.shadowY, n.r > 0.4 ? 1.3 : 0.7)
    if (n.kind === 'foe' || n.hostile) foeMark(fig, mat, n.hostile, now)
    const show = !!m && (m.kind === 'review' || m.kind === 'bodyslam' || m.kind === 'venom') && n.state === 'windup'
    const glaring = !!m && (m.kind === 'glare' || m.kind === 'charge') && n.state === 'windup'
    if (glaring && !fig.strip) fig.strip = dangerStrip()
    if (fig.strip) {
      fig.strip.visible = glaring
      if (glaring && m) {
        fig.strip.position.set(n.pos.x, n.pos.y + 0.016, n.pos.z)
        fig.strip.rotation.y = Math.atan2(m.dir!.x, m.dir!.z)
        fig.strip.scale.set(0.7, 1, m.len!)
        fig.strip.getObjectByName('fill')!.scale.z = Math.max(0.02, Math.min(1, m.t / m.dur))
      }
    }
    if (show && !fig.danger) fig.danger = dangerMarker()
    if (fig.danger) {
      fig.danger.visible = show
      if (show && m) {
        fig.danger.position.set(m.at.x, n.pos.y + 0.015, m.at.z)
        fig.danger.scale.setScalar(m.r)
        fig.danger.getObjectByName('fill')!.scale.setScalar(Math.max(0.02, Math.min(1, m.t / m.dur)))
        fig.danger.getObjectByName('hatch')!.rotation.z = now / 2000
      }
    }
  }

  // A modelled neighbour turns to face where it faces, breathes, and wobbles when struck.
  function syncModel(n: Npc, fig: Figure, now: number, dt: number) {
    const m = fig.model!
    const np = mix(world.prev.npcs.get(n.id), n.pos)
    m.position.set(np.x, np.y, np.z)
    const onSeat = fig.puppet?.persona.seated && !n.walking && Math.hypot(np.x - n.place.at.x, np.z - n.place.at.z) < 0.3
    const facing = onSeat ? n.place.facing : n.facing
    if (onSeat) {
      const perch = fig.puppet?.persona.perch ?? 0
      m.position.set(np.x + facing.x * perch, np.y, np.z + facing.z * perch)
    }
    const want = Math.atan2(facing.x, facing.z)
    let d = want - m.rotation.y
    d = Math.atan2(Math.sin(d), Math.cos(d))
    m.rotation.y += d * (1 - Math.exp(-dt * 8))
    if (fig.motion) {
      const onBreak = !!fig.motion.hum && !n.walking && Math.hypot(n.pos.x - n.place.at.x, n.pos.z - n.place.at.z) > 0.5
      fig.motion.hum?.setEffectiveWeight(onBreak ? 1 : 0)
      fig.motion.idle.setEffectiveWeight(n.walking || onBreak ? 0 : 1)
      fig.motion.walk.setEffectiveWeight(n.walking ? 1 : 0)
      if (fig.puppet) beforeClip(fig.puppet)
      fig.motion.mixer.update(dt)
      if (fig.puppet) afterClip(fig.puppet)
    }
    if (fig.puppet && puppetsOn && n.state !== 'gone') {
      // Acting on top of the clip: where Fish is, from here, in its own terms.
      const f = world.fish
      const dx = f.pos.x - np.x,
        dz = f.pos.z - np.z
      const dist = Math.hypot(dx, dz)
      const yaw = Math.atan2(Math.sin(Math.atan2(dx, dz) - m.rotation.y), Math.cos(Math.atan2(dx, dz) - m.rotation.y))
      const headY = np.y + ('model' in n.place.look ? n.place.look.height : 1.6) * 0.88
      const s = actPuppet(fig.puppet, m, {
        now,
        dt,
        walking: n.walking,
        fish: { yaw, pitch: Math.atan2(f.pos.y + 0.9 - headY, Math.max(0.5, dist)), dist },
        speaking: speakerNow === n.id,
        listening: speakerNow === 'fish' && talkWith === n.id,
        hurt: world.time - n.hurtAt,
        accounted: world.time - n.accountedAt,
        staggered: n.state === 'stagger',
      })
      m.scale.set(s.wide, s.tall, s.wide)
    } else {
      const breathe = fig.motion ? 0 : Math.sin(now / 520 + n.pos.x) * 0.025
      m.scale.set(1 - breathe * 0.5, 1 + breathe, 1 - breathe * 0.5)
    }
    m.rotation.z = n.state === 'stagger' ? Math.sin(now / 60) * 0.12 : 0
    m.visible = n.state !== 'gone'
    fig.shadow.visible = m.visible
    placeShadow(fig.shadow, np, n.shadowY, n.r > 0.4 ? 1.3 : 0.8)
  }

  // A shear on an upright sprite, feet planted: k leans its top toward screen right. It holds to
  // the sprite's own frame, so a mirrored battle sprite is sheared the other way to look the same.
  const shearM = new THREE.Matrix4()
  function shear(mesh: THREE.Mesh, k: number) {
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    if (k) {
      shearM.set(1, k * (Math.sign(mesh.scale.x) || 1), 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
      mesh.matrix.multiply(shearM)
    }
  }
  // Which way someone faces, across the screen: -1 left to 1 right.
  const screenX = (facing: { x: number; z: number }) => facing.x * Math.cos(yaw) + facing.z * Math.sin(yaw)
  const bumpOf = (age: number, dur: number) => (age >= 0 && age < dur ? Math.sin((Math.PI * age) / dur) : 0)
  const fadeOf = (age: number, dur: number) => (age >= 0 && age < dur ? 1 - age / dur : 0)

  // Where a skit has a sprite stand and look (it moves np). Everyone near whoever is talking turns
  // to them; whoever a cue walked up to Fish goes there round the furniture and, once the talk is over,
  // back home the same way. close: it's there, right up to Fish.
  function staged(n: Npc, np: V3, dt: number) {
    let facing = n.facing,
      walking = false,
      close = false
    const fish = world.fish.pos
    const w = walkUp?.id === n.id ? walkUp : null
    if (w) {
      const from = w.via[w.via.length - 1] ?? np
      const d0 = Math.hypot(from.x - fish.x, from.z - fish.z) || 1
      const by = { x: fish.x + ((from.x - fish.x) / d0) * 0.42, z: fish.z + ((from.z - fish.z) / d0) * 0.42 } // In his face.
      const route = w.home ? [...w.via].reverse().concat({ x: np.x, z: np.z }) : [...w.via, by]
      let step = 3.2 * dt
      while (step > 0) {
        const goal = route[Math.min(w.leg, route.length - 1)]
        const dx = goal.x - w.at.x,
          dz = goal.z - w.at.z,
          d = Math.hypot(dx, dz)
        if (d > step) {
          w.at = { x: w.at.x + (dx / d) * step, z: w.at.z + (dz / d) * step }
          facing = { x: dx / d, z: dz / d }
          walking = true
          break
        }
        w.at = { x: goal.x, z: goal.z }
        step -= d
        if (w.leg >= route.length - 1) break
        w.leg++
      }
      np.x = w.at.x
      np.z = w.at.z
      if (!walking) {
        if (w.home) walkUp = null
        else {
          facing = { x: fish.x - np.x, z: fish.z - np.z }
          close = true
        }
      }
      return { facing, walking, close }
    }
    if (speakerNow && speakerNow !== n.id && !n.hostile && (n.state === 'idle' || n.state === 'notice') && !n.walking) {
      const who = speakerNow === 'fish' ? fish : walkUp?.id === speakerNow ? walkUp.at : world.npcs.get(speakerNow)?.pos
      if (who && Math.hypot(who.x - np.x, who.z - np.z) < 7) facing = { x: who.x - np.x, z: who.z - np.z }
    }
    return { facing, walking, close }
  }

  // Everyone who fights acts it out, rubber-hose style: squash, stretch and skew for every move.
  // Talking, they bob on each word, and act out what their line's cue says.
  function act(n: Npc, fig: Figure, mat: THREE.MeshLambertMaterial, now: number, facing = n.facing, close = false) {
    const mesh = fig.mesh
    const t = world.time
    const m = n.move
    const dir = screenX(facing) // Toward its target, on screen.
    let sx = 1,
      sy = 1,
      k = 0, // Skew.
      lift = 0,
      fwd = 0 // Toward where it faces.
    const hold = world.stirHold
    if (n.id === STIR && hold?.gripped) {
      if (hold.beat >= 3) {
        // The fight has gone out of him: he sags, and breathes.
        sy -= 0.07 - 0.02 * Math.sin(t * 2)
      } else {
        // His shoulders strain the way he's pulling, harder as the strain builds, and he starts
        // that way a moment before the pull takes hold (the lean Fish reads).
        const lean = 0.06 + 0.1 * hold.strain + 0.02 * hold.beat
        const turning = Math.min(1, (t - hold.turnAt) / 0.15)
        const dx = screenX(hold.pull)
        k += lean * dx * turning * (1 + 0.3 * Math.sin(t * 11))
        fwd += 0.06 * turning
        sy -= lean * 0.35
      }
    }
    const battler = !fig.sheet
    // At rest it breathes; a battle sprite has no walk cycle, so it hops along instead.
    if (battler) {
      const b = Math.sin(now / 400 + n.pos.x)
      sy *= 1 + 0.035 * b
      sx *= 1 - 0.025 * b
    }
    if (n.walking && battler) {
      const hop = Math.abs(Math.sin(now / 95))
      lift += hop * 0.1
      sy *= 1 + 0.16 * hop - 0.1 * (1 - hop)
      sx *= 1 - 0.1 * hop + 0.08 * (1 - hop)
      k += 0.16 * dir
    }
    if (n.holding) {
      // Something heavy overhead: a waddle.
      k += Math.sin(now / 110) * 0.14
      sy *= 0.93
      sx *= 1.06
    }
    // Noticing Fish: a jolt upward.
    const startle = bumpOf(t - n.noticedAt, 0.32)
    sy *= 1 + 0.45 * startle
    sx *= 1 - 0.22 * startle
    lift += 0.22 * startle
    if (speakerNow === n.id) {
      const up = syllable(now)
      sy *= 1 + 0.08 * up
      sx *= 1 - 0.045 * up
      lift += 0.03 * up
      if (close) k += 0.22 * dir // Right up in Fish's face, leaning in.
      const age = (now - cueAt) / 1000
      switch (cueNow) {
        case 'hop': {
          // Two springy hops.
          const h = age < 0.7 ? Math.abs(Math.sin((age * Math.PI) / 0.35)) : 0
          lift += 0.3 * h
          sy *= 1 + 0.22 * h
          sx *= 1 - 0.12 * h
          break
        }
        case 'yawn': {
          // Up, and up, arms nowhere, then down a bit further than before.
          const p = bumpOf(age, 1.8)
          sy *= age < 1.8 ? 1 + 0.32 * p : 0.95
          sx *= age < 1.8 ? 1 - 0.14 * p : 1.03
          k += Math.sin(age * 2.2) * 0.12 * p
          break
        }
        case 'jabber':
          // Manager manager manager: all at once, wobbling.
          sy *= 1 + 0.09 * Math.sin(now / 38)
          sx *= 1 - 0.06 * Math.sin(now / 38)
          k += Math.sin(now / 64) * 0.16
          break
        case 'cough': {
          // Five coughs, doubled over.
          const ph = (age % 0.34) / 0.34,
            j = age < 1.7 ? Math.exp(-ph * 7) : 0
          sy *= 1 - 0.26 * j
          sx *= 1 + 0.2 * j
          k += 0.3 * j * dir
          fwd += 0.1 * j
          break
        }
        case 'shout': {
          // Swelling up with it, shaking.
          const p = bumpOf(age, 0.6)
          sy *= 1 + 0.32 * p
          sx *= 1 + 0.24 * p
          k += age < 0.9 ? Math.sin(now / 24) * 0.1 : 0
          break
        }
      }
    }
    // Winding up.
    if (n.state === 'windup' && m) {
      const p = Math.min(1, m.t / m.dur)
      const shake = p > 0.7 ? Math.sin(now / 22) * 0.04 * (p - 0.7) * 3 : 0
      switch (m.kind) {
        case 'review':
        case 'venom':
        case 'strike':
          sy *= 1 - 0.28 * p
          sx *= 1 + 0.22 * p
          k += -0.4 * p * dir + shake * 4
          fwd -= 0.12 * p
          break
        case 'bodyslam':
          // Down low, then up into the air for the slam.
          sy *= p < 0.6 ? 1 - 0.35 * (p / 0.6) : 0.65 + 0.85 * ((p - 0.6) / 0.4)
          sx *= p < 0.6 ? 1 + 0.3 * (p / 0.6) : 1.3 - 0.45 * ((p - 0.6) / 0.4)
          lift += p > 0.6 ? 0.7 * Math.sin(((p - 0.6) / 0.4) * (Math.PI / 2)) : 0
          k += -0.25 * p * dir
          break
        case 'glare': {
          // Swelling, throbbing faster as it fills.
          const throb = Math.sin(now / (90 - 70 * p)) * 0.07 * p
          sx *= 1 + 0.32 * p + throb
          sy *= 1 + 0.32 * p - throb
          k += shake * 3
          break
        }
        case 'fling':
          // Cocked back, the thing held high.
          k += -0.55 * p * dir
          sy *= 1 + 0.18 * p
          sx *= 1 - 0.12 * p
          fwd -= 0.15 * p
          break
        case 'charge':
          // Rocking, back and forth, further back each time.
          k += Math.sin(now / (110 - 50 * p)) * (0.2 + 0.35 * p) - 0.25 * p * dir
          sy *= 1 - 0.12 * p
          sx *= 1 + 0.1 * p
          break
      }
    }
    // A charge under way: leaning right into it, stretched long.
    if (n.dash) {
      k += 0.55 * dir
      sx *= 1.25
      sy *= 0.85
    }
    // Letting go: the follow-through.
    const r = n.released
    if (r) {
      const age = t - r.at
      const b = bumpOf(age, 0.3),
        f = fadeOf(age, 0.3)
      switch (r.kind) {
        case 'review':
        case 'venom':
        case 'strike':
          fwd += 0.38 * b
          k += 0.5 * b * dir
          sx *= 1 + 0.38 * b
          sy *= 1 - 0.22 * b
          break
        case 'bodyslam':
          sy *= 1 - 0.5 * f
          sx *= 1 + 0.55 * f
          break
        case 'glare':
          fwd -= 0.22 * b
          sx *= 1 + 0.35 * b
          sy *= 1 - 0.2 * b
          break
        case 'fling':
          k += 0.75 * b * dir
          sx *= 1 + 0.25 * b
          fwd += 0.2 * b
          break
      }
    }
    // Lifting something: down under the weight, then up with it.
    const heave = t - n.liftedAt
    if (heave >= 0 && heave < 0.35) {
      const q = heave / 0.35
      sy *= q < 0.45 ? 1 - 0.32 * Math.sin((q / 0.45) * Math.PI) : 1 + 0.25 * Math.sin(((q - 0.45) / 0.55) * Math.PI)
      sx *= q < 0.45 ? 1 + 0.25 * Math.sin((q / 0.45) * Math.PI) : 1 - 0.12 * Math.sin(((q - 0.45) / 0.55) * Math.PI)
    }
    // Hurt: squished back from the blow, and flushed red for a moment.
    const hurt = fadeOf(t - n.hurtAt, 0.28)
    sx *= 1 + 0.38 * hurt
    sy *= 1 - 0.3 * hurt
    k += -0.35 * hurt * dir
    mat.color.setRGB(1, 1 - 0.5 * hurt, 1 - 0.5 * hurt)
    if (n.state === 'stagger') k += Math.sin(now / 55) * 0.3
    const s = Math.sign(mesh.scale.x) || 1
    mesh.scale.set(s * sx, sy, 1)
    mesh.position.y += lift
    mesh.position.x += facing.x * fwd
    mesh.position.z += facing.z * fwd
    mesh.rotation.z = 0
    shear(mesh, k)
  }

  // Fish acts out the skill he just used: lunges into an Audit, flicks a Write-Off away, pops back
  // in after a Transfer, spins for a Mass Audit and stamps down, puffs up to Be Fish and holds it.
  // Returns how far to skew him.
  function poseFish(fm: THREE.Mesh, f: Sim['fish'], time: number): number {
    const sx = Math.sign(fm.scale.x) || 1
    const dir = screenX(f.facing)
    let k = 0
    if (f.brace > time) fm.scale.set(fm.scale.x * 1.1, fm.scale.y * 0.94, 1) // Feet planted.
    const p = f.pose
    if (!p) return k
    const age = time - p.at
    switch (p.task) {
      case 'audit': {
        // Wound back for a beat, then all of him into it.
        const back = bumpOf(age, 0.07),
          thrust = bumpOf(age - 0.05, attackPoseSeconds.audit - 0.05)
        fm.position.x += f.facing.x * (0.3 * thrust - 0.08 * back)
        fm.position.z += f.facing.z * (0.3 * thrust - 0.08 * back)
        fm.scale.set(fm.scale.x * (1 + 0.38 * thrust - 0.12 * back), fm.scale.y * (1 - 0.2 * thrust + 0.12 * back), 1)
        k = (0.55 * thrust - 0.3 * back) * dir
        break
      }
      case 'writeoff': {
        // Back, then forward: a flick of the wrist.
        const duration = attackPoseSeconds.writeoff
        if (age >= 0 && age < duration) {
          const lean = age < 0.12 ? -(age / 0.12) : -1 + ((age - 0.12) / (duration - 0.12)) * 2.2
          const fade = 1 - age / duration
          k = 0.6 * lean * fade * dir
          fm.scale.set(fm.scale.x * (1 + 0.2 * bumpOf(age - 0.1, 0.24)), fm.scale.y * (1 - 0.12 * bumpOf(age - 0.1, 0.24)), 1)
        }
        break
      }
      case 'transfer': {
        // Out of thin air: thin and tall, then himself, wobbling.
        if (age >= 0 && age < 0.4) {
          const q = age / 0.4
          const e = 1 - Math.pow(1 - q, 3)
          const wob = Math.sin(q * Math.PI * 4) * (1 - q) * 0.25
          fm.scale.set(fm.scale.x * (0.12 + 0.88 * e + wob), fm.scale.y * (1.9 - 0.9 * e - wob), 1)
          k = Math.sin(q * Math.PI * 5) * (1 - q) * 0.4
        }
        break
      }
      case 'mass': {
        if (age >= 0 && age < attackPoseSeconds.mass) {
          // Round on the spot, leaning into the turn, then down hard.
          fm.scale.x = sx * Math.abs(fm.scale.x) * Math.cos((age / 0.32) * Math.PI * 4)
          k = age < 0.32 ? Math.sin((age / 0.32) * Math.PI * 4) * 0.35 : 0
          if (age > 0.32) {
            const slam = bumpOf(age - 0.32, attackPoseSeconds.mass - 0.32)
            fm.scale.set(fm.scale.x * (1 + 0.45 * slam), fm.scale.y * (1 - 0.4 * slam), 1)
          }
        }
        break
      }
      case 'befish': {
        // Puffed up, wobbling, then planted.
        const puff = bumpOf(age, 0.38)
        fm.scale.set(fm.scale.x * (1 + 0.32 * puff), fm.scale.y * (1 + 0.24 * puff), 1)
        k = Math.sin(age * 40) * 0.2 * puff
        break
      }
    }
    return k
  }

  // Who is a foe, at a glance, in any light and through the warp: a ring at its feet in the red
  // of an enemy's aim, faint while it waits and pulsing while it's after Fish, and its sprite
  // outlined in the same red while it fights. Residents and neighbours never get either.
  const foeRingGeo = new THREE.RingGeometry(0.38, 0.5, 32)
  function foeMark(fig: Figure, mat: THREE.Material, hostile: boolean, now: number) {
    if (!fig.foeRing) {
      fig.foeRing = new THREE.Mesh(foeRingGeo, new THREE.MeshBasicMaterial({ color: 0xff2a4a, transparent: true, depthWrite: false }))
      fig.foeRing.position.z = 0.002
      fig.foeRing.renderOrder = 2
      fig.shadow.add(fig.foeRing)
    }
    const pulse = 0.5 + 0.5 * Math.sin(now / 180)
    fig.foeRing.visible = true
    ;(fig.foeRing.material as THREE.MeshBasicMaterial).opacity = hostile ? 0.55 + 0.3 * pulse : 0.28
    const rim = mat.userData.rim as THREE.Vector4 | undefined
    const base = mat.userData.rimBase as THREE.Vector4 | undefined
    if (!rim || !base) return
    if (hostile) rim.set(1.0, 0.16, 0.3, 0.8 + 0.2 * pulse)
    else rim.copy(base)
  }

  function placeShadow(m: THREE.Mesh, feet: V3, groundY: number, size: number) {
    const h = Math.max(0, feet.y - groundY)
    const k = Math.max(0.45, 1 - h * 0.2)
    m.position.set(feet.x, groundY + 0.012, feet.z)
    m.scale.setScalar(size * k)
    ;(m.material as THREE.MeshBasicMaterial).opacity = 0.95 * k
    m.getObjectByName('ring')!.visible = h > 0.15
  }

  // --- The screen warp, on the GPU ---------------------------------------------------------------
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quadGeo = new THREE.PlaneGeometry(2, 2)
  // The plugins' math reads top-down coordinates; render targets are bottom-up (uFlip).
  const QUAD_VERT = 'varying vec2 vTextureCoord;\nvoid main() { vTextureCoord = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }'
  type Warp = { clock: WarpClock; tune: WarpTuning; world: THREE.WebGLRenderTarget; middle: THREE.WebGLRenderTarget; cyber: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; spatial: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> }
  let warp: (Warp & { scenes?: never }) | null = null
  const passes = new Map<string, Warp>()
  const warpFocus = new THREE.Vector3()
  function setWarp(clock: WarpClock | null, tune?: WarpTuning) {
    if (!clock || !tune) return void (warp = null)
    if (!passes.has('w')) {
      // The world is written sRGB-encoded, exactly as it would be to the screen, so glows add up
      // the same with the warp on or off. three encodes for a target only when it is flagged as
      // an XR one; a plain RGBA8 format keeps the GPU from decoding it again when the warp reads it.
      const world = new THREE.WebGLRenderTarget(drawW(), drawH())
      world.texture.colorSpace = THREE.SRGBColorSpace
      world.texture.internalFormat = 'RGBA8'
      ;(world as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true
      const middle = new THREE.WebGLRenderTarget(drawW(), drawH(), { depthBuffer: false })
      const pass = (frag: string, uniforms: Record<string, { value: unknown }>) => {
        const m = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false }))
        m.frustumCulled = false
        return m
      }
      const v = (value: unknown) => ({ value })
      const aspect = viewWidth / SCREEN_H
      const cyber = pass(CYBERDELIC, {
        uKeepTileHue: v(0), uFishFocus: v(warpFocus), uSampler: v(world.texture), uFlip: v(1), uLinear: v(0), uTime: v(0), uBass: v(0), uBassVolume: v(0), uMid: v(0), uHigh: v(0),
        uCalm: v(tune.calm), uAspect: v(aspect), uSplitK: v(tune.split), uWobbleK: v(tune.wobble), uEdgeHue: v(tune.edgeHue), uBloomK: v(tune.bloom),
      })
      const spatial = pass(SPATIAL, {
        uFishFocus: v(warpFocus), uSampler: v(middle.texture), uFlip: v(1), uLinear: v(0), uTime: v(0), uAspect: v(aspect),
        uRippleFreq: v(tune.rippleFrequency), uRippleStr: v(tune.rippleStrength), uLensStr: v(tune.lens), uCalm: v(tune.calm),
      })
      passes.set('w', { clock, tune, world, middle, cyber, spatial })
    }
    warp = passes.get('w')!
  }

  // --- Drawing ------------------------------------------------------------------------------------
  function render(sim: Sim, now: number, marker?: FloorMarker, quests: QuestMarker[] = []) {
    if (sim !== loaded) return
    floorMark.visible = !!marker
    if (marker) {
      floorMark.position.set(marker.at.x, marker.at.y + 0.02, marker.at.z)
      floorMark.scale.set(marker.width, marker.depth, 1)
    }
    if (warp) {
      // The original screen warp, as two passes on the GPU: the picture never leaves it.
      const { clock, tune, cyber, spatial } = warp
      clock.tick()
      const cu = cyber.material.uniforms,
        su = spatial.material.uniforms
      cu.uKeepTileHue.value = goldCheckerRooms.has(sim.room.key) ? 1 : 0
      cu.uTime.value = clock.frames / 30
      cu.uBass.value = clock.wobbleClock
      cu.uBassVolume.value = clock.audio.bass
      cu.uMid.value = clock.colorClock
      cu.uHigh.value = clock.audio.high
      su.uTime.value = (clock.frames / 60) * tune.rippleSpeed
      // In a fight the edges settle (less colour split, wobble and ripple) so foes and their
      // telegraphs read; it eases back over a second or so when the fight is over.
      cu.uSplitK.value = tune.split * (1 - 0.65 * fightEase)
      cu.uWobbleK.value = tune.wobble * (1 - 0.5 * fightEase)
      su.uRippleStr.value = tune.rippleStrength * (1 - 0.5 * fightEase)
      if (inkOn) ink.render(scene, camera, warp.world, now)
      else {
        renderer.setRenderTarget(warp.world)
        renderer.render(scene, camera)
      }
      if (viewWidth > SCREEN_W) {
        warpFocus.copy(fish.mesh.position)
        warpFocus.y += 0.55
        warpFocus.project(camera)
        warpFocus.set(clamp(0.5 + warpFocus.x * 0.5, 0.015, 0.985), clamp(0.5 - warpFocus.y * 0.5, 0.015, 0.985), 1)
      } else warpFocus.set(0.5, 0.5, 0)
      renderer.setRenderTarget(warp.middle)
      renderer.render(cyber, quadCam)
      renderer.setRenderTarget(null)
      renderer.render(spatial, quadCam)
    } else if (inkOn) ink.render(scene, camera, null, now)
    else renderer.render(scene, camera)
    // Everything below is drawn crisp on a transparent canvas over the 3D one.
    g2.clearRect(0, 0, viewWidth, SCREEN_H)

    // Where a throw or blow will carry something: white for Fish, red for an enemy.
    drawAim(sim.preview ?? sim.aim, '#ffffff')
    drawLink(sim, now)
    drawAim(sim.foeAim, '#ff2a4a')
    drawDrop(sim, now)
    drawBrace(sim, now)
    drawSwing(sim)

    // Corner brackets around what Fish is facing.
    const target = sim.targetBox()
    if (target) {
      drawBrackets(screenBounds(target), sim.focusFoe() ? '#ffe14d' : '#ffffff', 0.75 + 0.25 * Math.sin(now / 160))
    }

    // Fire on anything burning.
    for (const p of sim.props.values()) {
      if (p.gone || p.burning <= 0) continue
      const t = p.body.translation()
      const s = project({ x: t.x, y: t.y + p.spec.size.y / 2, z: t.z })
      for (let i = 0; i < 6; i++) {
        const k = Math.sin(now / 70 + i * 1.7)
        g2.fillStyle = i % 2 ? '#ffd23a' : '#ff5a1f'
        g2.globalAlpha = 0.85
        g2.beginPath()
        g2.arc(s.x - 14 + i * 6, s.y - 6 - Math.abs(k) * 14, 4 + (i % 3), 0, Math.PI * 2)
        g2.fill()
      }
      g2.globalAlpha = 1
    }

    // Damage numbers and short notes.
    g2.textAlign = 'center'
    g2.textBaseline = 'bottom'
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i]
      const age = (now - p.born) / 1100
      if (age >= 1) {
        pops.splice(i, 1)
        continue
      }
      const s = project(p.at)
      const size = p.tone === 'info' ? 18 : 26
      g2.font = `${size}px Yoster, monospace`
      g2.globalAlpha = 1 - age * age
      const y = s.y - 36 * (1 - Math.pow(1 - age, 3))
      g2.lineWidth = 5
      g2.strokeStyle = '#000'
      g2.strokeText(p.text, s.x, y)
      if (p.tone === 'ledger') {
        // A filed entry: the text lands split into colour, then settles.
        const k = 3 * (1 - age)
        g2.fillStyle = '#ff2fa8'
        g2.fillText(p.text, s.x + k, y)
        g2.fillStyle = '#3cf0ff'
        g2.fillText(p.text, s.x - k, y)
      }
      g2.fillStyle = TONE[p.tone]
      g2.fillText(p.text, s.x, y)
      g2.globalAlpha = 1
    }

    // A soft vignette: the set reads as a lit diorama in the dark.
    const vg = g2.createRadialGradient(viewWidth / 2, SCREEN_H / 2, SCREEN_H * 0.35, viewWidth / 2, SCREEN_H / 2, SCREEN_H * 0.85)
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, 'rgba(0,0,0,0.55)')
    g2.fillStyle = vg
    g2.fillRect(0, 0, viewWidth, SCREEN_H)
    for (const quest of quests) drawQuest(quest)
  }

  // Inside the view the nib points down at its subject. Outside, it becomes
  // a compass needle inset far enough to clear the status and action bars.
  function drawQuest(quest: QuestMarker) {
    const p = project(quest.at)
    const cx = viewWidth / 2, cy = SCREEN_H / 2
    const sign = p.z > 1 ? -1 : 1
    const dx = (p.x - cx) * sign, dy = (p.y - cy) * sign
    if (!Number.isFinite(dx + dy)) return
    g2.save()
    g2.font = '16px Yoster, monospace'
    const half = g2.measureText(quest.label).width / 2
    const limitX = cx - half - 14, limitY = cy - 104
    const outside = p.z > 1 || Math.abs(dx) > limitX || Math.abs(dy) > limitY
    const factor = outside ? 1 / Math.max(Math.abs(dx) / limitX, Math.abs(dy) / limitY, 0.001) : 1
    const x = cx + dx * factor, y = cy + dy * factor
    g2.translate(x, y)
    g2.textAlign = 'center'
    g2.textBaseline = 'bottom'
    g2.fillStyle = '#211628'
    g2.fillRect(-half - 5, -35, half * 2 + 10, 21)
    g2.fillStyle = '#ffe4a2'
    g2.fillText(quest.label, 0, -15)
    if (outside) g2.rotate(Math.atan2(dy, dx) - Math.PI / 2)
    g2.beginPath()
    g2.moveTo(0, 2)
    g2.lineTo(-6, -8)
    g2.lineTo(0, -12)
    g2.lineTo(6, -8)
    g2.closePath()
    g2.strokeStyle = '#211628'
    g2.lineWidth = 3
    g2.stroke()
    g2.fill()
    g2.restore()
  }

  function drawBrackets({ left, top, right, bottom }: ReturnType<typeof screenBounds>, color: string, opacity: number) {
    const pad = 4
    const corner = Math.min(12, (right - left) / 3, (bottom - top) / 3)
    g2.strokeStyle = color
    g2.globalAlpha = opacity
    g2.lineWidth = 3
    g2.beginPath()
    for (const [x, y, dx, dy] of [
      [left - pad, top - pad, 1, 1],
      [right + pad, top - pad, -1, 1],
      [left - pad, bottom + pad, 1, -1],
      [right + pad, bottom + pad, -1, -1],
    ]) {
      g2.moveTo(x + dx * corner, y)
      g2.lineTo(x, y)
      g2.lineTo(x, y + dy * corner)
    }
    g2.stroke()
    g2.globalAlpha = 1
  }

  // The swing: a crescent sweeping round in front of Fish, yellow when it connects.
  function drawSwing(sim: Sim) {
    const f = sim.fish
    if (f.swing <= 0) return
    const k = 1 - f.swing / 0.22
    const head = 1 - Math.pow(1 - k, 3)
    const base = Math.atan2(f.facing.z, f.facing.x)
    // One, two, three: a swing one way, then back the other, then the finisher, wide and heavy.
    const step = f.swingLanded ? (f.combo.n === 0 ? 3 : f.combo.n) : 1
    const back = step === 2
    const from = base + (back ? 1.3 : -1.3) * (step === 3 ? 1.25 : 1),
      span = (back ? -2.6 : 2.6) * (step === 3 ? 1.25 : 1)
    const reach = step === 3 ? 1.2 : 0.95
    const c = { x: f.pos.x, y: f.pos.y + 0.6, z: f.pos.z }
    const at = (a: number, r: number) => project({ x: c.x + Math.cos(a) * r, y: c.y, z: c.z + Math.sin(a) * r })
    const end = from + span * head,
      start = back ? Math.min(from, end + 1.6) : Math.max(from, end - 1.6)
    const steps = 14
    g2.lineCap = 'round'
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps,
        t1 = (i + 1) / steps
      const a0 = start + (end - start) * t0,
        a1 = start + (end - start) * t1
      const p0 = at(a0, reach),
        p1 = at(a1, reach)
      g2.strokeStyle = f.swingLanded ? (step === 3 ? '#ff9a3d' : '#ffe14d') : '#ffffff'
      g2.globalAlpha = (0.15 + 0.85 * t1) * (1 - k * 0.6)
      g2.lineWidth = (2 + 9 * t1) * (step === 3 ? 1.6 : 1)
      g2.beginPath()
      g2.moveTo(p0.x, p0.y)
      g2.lineTo(p1.x, p1.y)
      g2.stroke()
    }
    g2.globalAlpha = 1
    g2.lineCap = 'butt'
  }

  // While Fish holds something: a dashed outline where Use would set it down.
  function drawDrop(sim: Sim, now: number) {
    const f = sim.fish
    if (!f.held || !sim.drop) return
    const s = sim.props.get(f.held)!.spec.size
    const d = sim.drop
    const hx = s.x / 2,
      hy = s.y / 2,
      hz = s.z / 2
    const corner = (i: number) => project({ x: d.x + (i & 1 ? hx : -hx), y: d.y + (i & 2 ? hy : -hy), z: d.z + (i & 4 ? hz : -hz) })
    const pts = Array.from({ length: 8 }, (_, i) => corner(i))
    g2.strokeStyle = '#ffffff'
    g2.globalAlpha = 0.6 + 0.3 * Math.sin(now / 160)
    g2.lineWidth = 2
    g2.setLineDash([5, 4])
    g2.beginPath()
    for (let i = 0; i < 8; i++)
      for (const bit of [1, 2, 4]) {
        if (i & bit) continue
        g2.moveTo(pts[i].x, pts[i].y)
        g2.lineTo(pts[i | bit].x, pts[i | bit].y)
      }
    g2.stroke()
    g2.setLineDash([])
    g2.globalAlpha = 1
  }

  // Holding Stir: an arrow from Fish the way to lean (against Stir's pull), white while he's
  // braced and pulsing amber while he's being dragged, and round Fish a red arc of how near Stir is
  // to pulling free.
  function drawBrace(sim: Sim, now: number) {
    const hold = sim.stirHold
    if (!hold?.gripped || hold.beat >= 3) return
    const f = sim.fish
    const at = { x: f.pos.x, y: f.pos.y + 0.55, z: f.pos.z }
    const o = project(at)
    const tip = project({ x: at.x - hold.pull.x * 0.9, y: at.y, z: at.z - hold.pull.z * 0.9 })
    let dx = tip.x - o.x,
      dy = tip.y - o.y
    const len = Math.hypot(dx, dy) || 1
    dx /= len
    dy /= len
    const from = 30, to = 62 // Pixels out from Fish.
    const ax = o.x + dx * to, ay = o.y + dy * to
    g2.lineCap = 'round'
    g2.lineJoin = 'round'
    g2.globalAlpha = hold.bracing ? 0.95 : 0.6 + 0.4 * Math.abs(Math.sin(now / 110))
    g2.strokeStyle = '#1b0f22'
    g2.lineWidth = 9
    const stroke = () => {
      g2.beginPath()
      g2.moveTo(o.x + dx * from, o.y + dy * from)
      g2.lineTo(ax, ay)
      g2.moveTo(ax - dx * 14 - dy * 11, ay - dy * 14 + dx * 11)
      g2.lineTo(ax, ay)
      g2.lineTo(ax - dx * 14 + dy * 11, ay - dy * 14 - dx * 11)
      g2.stroke()
    }
    stroke()
    g2.strokeStyle = hold.bracing ? '#ffffff' : '#ffd23f'
    g2.lineWidth = 4
    stroke()
    if (hold.strain > 0.02) {
      g2.globalAlpha = 0.85
      g2.strokeStyle = '#ff2a4a'
      g2.lineWidth = 5
      g2.beginPath()
      g2.arc(o.x, o.y, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, hold.strain))
      g2.stroke()
    }
    g2.globalAlpha = 1
    g2.lineCap = 'butt'
  }

  // Write-Off: a marching dashed ruling from the thing in flight to the foe it's going for.
  function drawLink(sim: Sim, now: number) {
    const w = sim.writeOff
    const n = w?.target ? sim.npcs.get(w.target) : undefined,
      p = w && sim.props.get(w.prop)
    if (!n || !p || p.gone) return
    const a = project({ x: n.pos.x, y: n.pos.y + n.half, z: n.pos.z })
    const t = p.body.translation()
    const b = project({ x: t.x, y: t.y, z: t.z })
    g2.save()
    g2.setLineDash([6, 8])
    g2.lineDashOffset = -now / 40
    g2.lineWidth = 2
    g2.strokeStyle = '#ffe14d'
    g2.beginPath()
    g2.moveTo(a.x, a.y)
    g2.lineTo(b.x, b.y)
    g2.stroke()
    g2.restore()
  }

  function drawAim(aim: Sim['aim'], color: string) {
    if (!aim || aim.points.length < 2) return
    g2.fillStyle = color
    const pts = aim.points
    for (let i = 1; i < pts.length - 1; i += 2) {
      const s = project(pts[i])
      g2.beginPath()
      g2.arc(s.x, s.y, 3.5, 0, Math.PI * 2)
      g2.fill()
    }
    const end = project(pts[pts.length - 1])
    g2.strokeStyle = color
    g2.lineWidth = 3
    if (aim.end === 'npc' || aim.end === 'fish') {
      // A crosshair: it will hit someone.
      g2.beginPath()
      g2.arc(end.x, end.y, 11, 0, Math.PI * 2)
      g2.moveTo(end.x - 16, end.y)
      g2.lineTo(end.x + 16, end.y)
      g2.moveTo(end.x, end.y - 16)
      g2.lineTo(end.x, end.y + 16)
      g2.stroke()
    } else {
      // A square: where it stops or first lands.
      g2.strokeRect(end.x - 6, end.y - 6, 12, 12)
    }
  }

  return {
    frame, // The crisp overlay: aim, numbers, brackets. Transparent; laid over canvas.
    canvas: renderer.domElement, // The world, warped or not.
    resize(width: number) {
      if (width === viewWidth) return
      viewWidth = width
      sizeDrawing()
      frame.width = width
      g2.imageSmoothingEnabled = false
      camera.aspect = width / SCREEN_H
      camera.updateProjectionMatrix()
      for (const pass of passes.values()) {
        pass.cyber.material.uniforms.uAspect.value = camera.aspect
        pass.spatial.material.uniforms.uAspect.value = camera.aspect
      }
    },
    setWarp,
    // Draw the 3D world at this multiple of the stage resolution.
    setDrawScale(k: number) {
      if (k === drawScale) return
      drawScale = k
      sizeDrawing()
    },
    get drawScale() {
      return drawScale
    },
    renderer, // For checking memory from the console.
    load,
    sync,
    render,
    tutorialTipOverlaps,
    pop(at: V3, text: string, tone: Tone) {
      pops.push({ at, text, tone, born: performance.now() })
    },
    fx(fx: SkillFx) {
      skillFx.spawn(fx, performance.now())
    },
    skillFx, // For checking from the console.
    setInk(on: boolean) {
      inkOn = on
    },
    puppets(on: boolean) {
      puppetsOn = on
    },
    speaking(who: string | null, cue?: Cue) {
      speakerNow = who
      cueNow = cue
      cueAt = performance.now()
      if (!who) talkWith = null
      else if (who !== 'fish') talkWith = who
      const n = who && who !== 'fish' ? world.npcs.get(who) : undefined
      const way = n && cue === 'approach' && walkUp?.id !== who ? world.wayToFish(n.id) : null
      if (n && way) walkUp = { id: n.id, via: way.slice(0, -1), at: { x: n.pos.x, z: n.pos.z }, leg: 0, home: false }
      // The talk is over: whoever walked up goes back.
      if (!who && walkUp && !walkUp.home) walkUp = { ...walkUp, at: { ...walkUp.at }, leg: 0, home: true }
    },
    shake(strength: number) {
      shakeUntil = performance.now() + 140 + strength * 40
      shakeStrength = strength
    },
    dispose() {
      for (const texture of sharedDrawings) texture.dispose()
      floorMarkInk.dispose()
      floorMark.geometry.dispose()
      floorMark.material.dispose()
      disposeHotelPencil()
      renderer.dispose()
    },
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
