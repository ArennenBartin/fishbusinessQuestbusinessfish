// Preserve fine pencil striations below the resolution of each room's baked lighting atlas.
import * as THREE from 'three'

const drawings = {
  plaster: new URL('../../tools/blender/textures/tower/blacklight/plaster.jpg', import.meta.url).href,
  brass: new URL('../../tools/blender/textures/tower/blacklight/brass.jpg', import.meta.url).href,
  timber: new URL('../../tools/blender/textures/tower/blacklight/timber.jpg', import.meta.url).href,
  toner: new URL('../../tools/blender/textures/tower/business/paper.jpg', import.meta.url).href,
  graphite: new URL('../../tools/blender/textures/tower/business/steel.jpg', import.meta.url).href,
}
type Drawing = keyof typeof drawings
const roomDrawings: Record<string, Drawing> = {
  garden: 'plaster', lobby: 'brass', bar: 'timber', diner: 'brass', lounge: 'plaster', pool: 'brass',
  lostproperty: 'timber', laundry: 'brass', corridor: 'plaster', songwriter: 'timber',
  nightclerk: 'brass', porch: 'timber', doublebooking: 'plaster', insomniac: 'plaster',
  hallway: 'graphite', officelobby: 'toner', office: 'graphite',
  records: 'toner', accounts: 'graphite', supply: 'toner',
}
const pencils = new Map<Drawing, THREE.Texture>()

export function hotelPencil(mat: THREE.MeshPhongMaterial, path: string) {
  const drawing = roomDrawings[path.replace(/^sets\//, '').replace(/\.glb$/, '')]
  if (!drawing) return
  let pencil = pencils.get(drawing)
  if (!pencil) {
    pencil = new THREE.TextureLoader().load(drawings[drawing])
    pencil.wrapS = pencil.wrapT = THREE.MirroredRepeatWrapping
    pencil.anisotropy = 4
    pencils.set(drawing, pencil)
  }
  mat.customProgramCacheKey = () => 'hotel-pencil'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHotelPencil = { value: pencil }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaper;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaper = position;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      `#include <common>
       varying vec3 vPaper;
       uniform sampler2D uHotelPencil;
       float pencilStroke(vec2 uv) {
         uv += 0.085 * sin(uv.yx * 2.7 + sin(uv.xy));
         float mark = texture2D(uHotelPencil, uv).g;
         // Remove broad swirls already supplied by the baked material. Keep their filaments.
         float average = texture2D(uHotelPencil, uv, 3.0).g;
         return mark - 0.95 * average;
       }`)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        // Room meshes have baked UVs and no exported normals. Project the drawing onto
        // the local face plane so even a movable chair carries its marks when thrown.
        vec3 n = abs(normalize(cross(dFdx(vPaper), dFdy(vPaper))));
        vec3 weights = pow(n, vec3(6.0));
        weights /= max(dot(weights, vec3(1.0)), 0.0001);
        vec3 p = vPaper * 0.62;
        float pressure = dot(weights, vec3(
          pencilStroke(p.yz),
          pencilStroke(p.xz),
          pencilStroke(p.xy)));
        float grooves = 1.0 - smoothstep(-0.075, 0.045, pressure);
        float strokes = smoothstep(0.035, 0.18, pressure);
        // Colour the pencil against the local pigment. Bright lamp faces keep their glow.
        float paper = 1.0 - smoothstep(0.40, 0.85, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b));
        diffuseColor.rgb *= 1.0 - 0.18 * grooves * paper;
        diffuseColor.rgb += paper * strokes * (sqrt(diffuseColor.rgb) * vec3(0.16, 0.13, 0.18));
      `)
  }
}

export function disposeHotelPencil() {
  for (const texture of pencils.values()) texture.dispose()
  pencils.clear()
}
