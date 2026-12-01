// Pigment and finish for object-mapped drawings on the commute. The original Crossing
// uses these swatches. Each subsequent set can carry its own palette in its materials.
import * as THREE from 'three'
import type { Glow } from './room.ts'

type Wash = [shadow: number, body: number, highlight: number]
const washes: Record<string, Wash> = {
  blue: [0x081019, 0x19414a, 0x487b86],
  slate_shell: [0x11121c, 0x303748, 0x68728a],
  wine_shell: [0x170f1b, 0x473044, 0x925c59],
  pink: [0x180e14, 0x63312d, 0xb26d57],
  sage_shell: [0x0b1519, 0x294640, 0x718c75],
  wet: [0x252632, 0x454250, 0x68646d],
  flags: [0x29262c, 0x46434a, 0x777074],
  stone_light: [0x30292c, 0x595052, 0x99887b],
  bridge: [0x342d34, 0x655856, 0x978477],
  rail_stone: [0x25212a, 0x46434c, 0x827667],
  kerb: [0x25242b, 0x49474e, 0x8c7e70],
  stone: [0x18131a, 0x49352f, 0x77624e],
  yard: [0x111019, 0x272632, 0x46414a],
  blocks: [0x181723, 0x40434c, 0x85674c],
  canal_wall: [0x121721, 0x2b2c35, 0x515755],
  water: [0x050812, 0x0e1c27, 0x31505b],
  wood: [0x311b19, 0x855133, 0xd49860],
  timber: [0x171318, 0x46342e, 0x8a6856],
  crate: [0x22141b, 0x633c31, 0xa26c4e],
  iron: [0x0e141a, 0x39404b, 0x8c9ca0],
  brass: [0x261a15, 0xb98240, 0xffcf82],
  eye: [0x141a29, 0x345364, 0x709292],
  glass: [0x090b12, 0x192536, 0x637777],
  window: [0x6e3114, 0xf7af63, 0xffe6ac],
  bulb: [0x995321, 0xffb66c, 0xffdf9b],
  canvas: [0x2b1720, 0x722f34, 0xb75c4a],
  cloth_pink: [0x3f2026, 0x97504e, 0xd88e77],
  cloth_white: [0x393133, 0x9c917d, 0xeedbb2],
  cloth_violet: [0x11272a, 0x366560, 0x86a69a],
  rope: [0x342a28, 0x7a634c, 0xb49c77],
  stitch: [0x66544e, 0xb3a589, 0xe8d2ac],
  grass: [0x15191b, 0x35443b, 0x727654],
  soil: [0x0e0f15, 0x292521, 0x524637],
  swirl: [0x171a26, 0x4c575c, 0xa07454],
}

// Only nearby lamps can cast a visible streak in the fixed walking camera.
const lamps = Array.from({ length: 6 }, () => new THREE.Vector4())
let lastGlows: Glow[] | undefined
let lastX = Infinity, lastZ = Infinity
export function updateInkLamps(glows: Glow[], x: number, z: number, lights: THREE.PointLight[]) {
  if (lastGlows === glows && Math.hypot(x - lastX, z - lastZ) < 0.4) return
  lastGlows = glows
  lastX = x
  lastZ = z
  const nearest = glows.slice().sort((a, b) =>
    ((a.at.x - x) ** 2 + (a.at.z - z) ** 2) - ((b.at.x - x) ** 2 + (b.at.z - z) ** 2))
  lamps.forEach((lamp, i) => {
    const g = nearest[i]
    const light = lights[i]
    if (light) {
      light.intensity = g ? Math.min(4, g.r * 2) : 0
      if (g) {
        light.position.set(g.at.x, g.at.y, g.at.z)
        light.color.set(g.color)
      }
    }
    if (g) lamp.set(g.at.x, g.at.z, g.r, g.at.y)
    else lamp.set(0, 0, 0, 0)
  })
}

type Finish = 'dry' | 'wet' | 'shell' | 'metal' | 'canal'
type InkSettings = { ink_wash?: Wash; ink_finish?: Finish; ink_levels?: number[] }

function defaultFinish(role: string): Finish {
  if (role === 'water') return 'canal'
  if (['wet', 'flags', 'bridge', 'stone_light'].includes(role)) return 'wet'
  if (role === 'blue' || role === 'pink' || role.endsWith('_shell')) return 'shell'
  if (['iron', 'brass', 'glass', 'eye'].includes(role)) return 'metal'
  return 'dry'
}

export function applySetInk(mat: THREE.MeshPhongMaterial, role: string, settings: InkSettings, crossing: boolean) {
  const wash = settings.ink_wash ?? washes[role]
  if (!wash) return
  const finish = settings.ink_finish ?? defaultFinish(role)
  const water = finish === 'canal'
  const crescent = water && crossing
  const mural = role === 'mural'
  const roadMark = role === 'dash'
  const metal = finish === 'metal'
  const prev = mat.onBeforeCompile.bind(mat)
  const colors = wash.map((hex) => new THREE.Color(hex))
  const detail = crescent ? '-moon' : mural ? '-mural' : roadMark ? '-road-mark' : ''
  mat.customProgramCacheKey = () => 'set-ink-' + finish + detail
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer)
    shader.uniforms.uInk = { value: colors }
    shader.uniforms.uLevels = { value: new THREE.Vector3().fromArray(settings.ink_levels ?? [0.11, 0.23, 0.46]) }
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uInk[3];\nuniform vec3 uLevels;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      vec3 original = diffuseColor.rgb / max(diffuse, vec3(0.001));
      float value = sqrt(max(0.0, dot(original, vec3(0.26, 0.64, 0.10))));
      ${roadMark ? 'if (value < mix(uLevels.x, uLevels.y, 0.62)) discard;' : ''}
      vec3 wash = mix(uInk[0], uInk[1], smoothstep(uLevels.x * 0.7, uLevels.y, value));
      wash = mix(wash, uInk[2], smoothstep(uLevels.y, uLevels.z * 1.13, value));
      // A trace of the source pigment survives the wash in the pencil edges.
      wash *= mix(vec3(1.0), clamp(original / max(value * value, 0.002), 0.25, 2.5), 0.19);
      diffuseColor.rgb = diffuse * wash;
      #include <color_fragment>`)
    if (mural) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        // Pigment has flaked off in the brick's pits and mortar joints. The
        // stone underneath still receives the broad illumination baked into this wall.
        float exposed = 1.0 - smoothstep(uLevels.x * 0.85, mix(uLevels.x, uLevels.y, 0.70), value);
        float light = max(lightMapTexel.r, max(lightMapTexel.g, lightMapTexel.b));
        vec3 masonry = vec3(0.105, 0.115, 0.135) * light * lightMapIntensity * RECIPROCAL_PI;
        outgoingLight = mix(outgoingLight, masonry, exposed * 0.94);
        #include <opaque_fragment>`)
    }
    if (finish === 'dry') return
    shader.uniforms.uQuayLamps = { value: lamps }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vQuayPosition;\nvarying vec3 vSurfaceNormal;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvQuayPosition = (modelMatrix * vec4(transformed, 1.0)).xyz; vSurfaceNormal = mat3(modelMatrix) * normal;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vQuayPosition;\nvarying vec3 vSurfaceNormal;\nuniform vec4 uQuayLamps[6];')
    if (finish === 'shell' || metal) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 n = normalize(vSurfaceNormal);
        vec3 viewDir = normalize(cameraPosition - vQuayPosition);
        float grazing = pow(1.0 - clamp(dot(n,viewDir),0.0,1.0), 2.0);
        float moon = max(0.0, dot(n,normalize(vec3(-0.65,0.65,-0.4))));
        vec3 marks = texture2D(map, vMapUv * vec2(2.2,4.7)).rgb;
        float flecks = smoothstep(uLevels.y,uLevels.z,sqrt(dot(marks,vec3(0.26,0.64,0.10))));
        outgoingLight += vec3(0.055,0.11,0.16) * moon * (0.16 + grazing) * (0.12 + flecks);
        for (int i = 0; i < 6; ++i) {
          vec4 lamp = uQuayLamps[i];
          vec3 toward = vec3(lamp.x,lamp.w,lamp.y) - vQuayPosition;
          float falloff = lamp.z * exp(-0.44 * dot(toward,toward));
          vec3 lightDir = normalize(toward + 0.0001);
          float incident = max(0.0,dot(n,lightDir));
          float highlight = pow(max(0.0,dot(n,normalize(lightDir + viewDir))), ${metal ? '24.0' : '5.0'});
          outgoingLight += falloff * vec3(0.43,0.155,0.044) * (0.30*incident + 0.75*highlight) * (0.18 + 2.2*flecks);
        }
        #include <opaque_fragment>`)
      return
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec2 at = vQuayPosition.xz;
        float shine = 0.0;
        for (int i = 0; i < 6; ++i) {
          vec4 lamp = uQuayLamps[i];
          vec2 d = at - lamp.xy;
          // The canal sits below the quay. Reflections stretch toward the viewer.
          float stretch = max(0.2, lamp.w - vQuayPosition.y) * ${water ? '1.5' : '0.95'};
          float reach = smoothstep(-0.65,0.15,d.y) * (1.0-smoothstep(0.3,stretch+1.5,d.y));
          float width = 0.11 + max(d.y,0.0)*0.12;
          float band = exp(-abs(d.x)/width) * reach;
          float grain = smoothstep(uLevels.y,uLevels.z,value);
          ${water ? `float ripple = sin(at.y*43.0 + 2.5*sin(at.x*4.3 + at.y) + 24.0*value + 0.6*uWaterTime);
          grain *= 0.18 + 0.82*smoothstep(-0.65,0.72,ripple);` : ''}

          shine += lamp.z * (band * (0.04 + ${water ? '3.4' : '1.85'}*grain) + ${water ? '0.0' : '0.16'}*exp(-1.6*dot(d,d)));
        }
        outgoingLight += vec3(0.82,0.27,0.056) * min(1.5,shine);
        ${crescent ? `// A single crescent caught in the canal current by the moored boat.
        vec2 q = (at - vec2(14.0,13.75)) / vec2(0.69,0.31);
        q.x += 0.10 * sin(at.y*36.0 + uWaterTime*0.55);
        float crescent = (1.0-smoothstep(0.84,1.0,length(q))) * smoothstep(0.88,1.05,length(q-vec2(0.28,0.22)));
        float breaks = smoothstep(-0.25,0.68,sin(q.y*16.0 + 8.0*value + uWaterTime*0.2));
        outgoingLight += vec3(0.64,0.36,0.14) * crescent * (0.08 + 0.92*breaks);` : ''}
        #include <opaque_fragment>`)
  }
}
