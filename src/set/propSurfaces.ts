import * as THREE from 'three'
import type { PropKind } from './room.ts'

// Corresponds to the printed swatches in tools/blender/prop_surfaces.py.
const tile = {
  stool: 0, seat: 1, leg: 2, pouf: 3, tuft: 4, zinc: 5,
  rim: 6, inside: 7, frame: 8, rail: 9, casing: 10, lid: 11,
}
const parts: Partial<Record<PropKind, number[]>> = {
  stool: [tile.stool, tile.seat, tile.leg, tile.leg, tile.leg],
  pouf: [tile.pouf, tile.tuft],
  bin: [tile.zinc, tile.inside, tile.rim],
  picture: [tile.frame], bed: [tile.rail], printer: [tile.casing],
}
const cell = 192
const gutter = 6
const ink = cell - gutter * 2
let atlas: THREE.Texture | undefined
let loading: Promise<void> | undefined
const facePrints = new WeakMap<THREE.Texture, THREE.Texture>()

export function hasPropSurface(kind: PropKind) {
  return kind in parts
}

export function loadPropSurfaces() {
  return loading ??= new THREE.TextureLoader()
    .loadAsync(import.meta.env.BASE_URL + 'sets/prop-surfaces.webp')
    .then((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = 4
      atlas = texture
    })
    .catch((error) => {
      // Furniture remains interactive with its original finish while the image is unavailable.
      console.warn('Could not load the furniture drawings', error)
      loading = undefined
    })
}

// Keep the actual picture, quilt and printer indicator, including their orientation and colours.
// Print them on the same paper as their sides. These three small finished faces are made once.
function printedFace(kind: PropKind, original: THREE.Texture, paper: THREE.Texture) {
  const cached = facePrints.get(original)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = kind === 'bed' ? 512 : 256
  const g = canvas.getContext('2d')!
  const swatch = kind === 'picture' ? tile.frame : kind === 'bed' ? tile.seat : tile.casing
  const print = () => g.drawImage(paper.image as HTMLImageElement, (swatch % 4) * cell + gutter, Math.floor(swatch / 4) * cell + gutter,
    ink, ink, 0, 0, canvas.width, canvas.height)
  print()
  if (kind === 'printer') g.globalCompositeOperation = 'multiply'
  g.drawImage(original.image as CanvasImageSource, 0, 0, canvas.width, canvas.height)
  if (kind !== 'printer') {
    g.globalCompositeOperation = 'soft-light'
    g.globalAlpha = kind === 'bed' ? 0.50 : 0.32
    print()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  facePrints.set(original, texture)
  return texture
}

// The game already supplies UVs around each cushion, pot and rim. Fit each unrolled face
// to the drawing; thin rail edges sample a strip at a consistent grain scale.
function placeInk(mesh: THREE.Mesh, swatch: number, faces: (number | undefined)[]) {
  const geo = mesh.geometry
  const uv = geo.getAttribute('uv')
  const normal = geo.getAttribute('normal')
  const box = geo instanceof THREE.BoxGeometry ? geo.parameters : undefined
  const cylinder = geo instanceof THREE.CylinderGeometry ? geo.parameters : undefined
  for (let i = 0; i < uv.count; i++) {
    const x = normal.getX(i), y = normal.getY(i), z = normal.getZ(i)
    let u = uv.getX(i), v = uv.getY(i), index = swatch
    if (box) {
      const face = x > 0.5 ? 0 : x < -0.5 ? 1 : y > 0.5 ? 2 : y < -0.5 ? 3 : z > 0 ? 4 : 5
      const mapped = faces[face]
      if (mapped === undefined) continue
      index = mapped
      const horizontal = Math.abs(x) > 0.5 ? box.depth : box.width
      const vertical = Math.abs(y) > 0.5 ? box.depth : box.height
      if (vertical > horizontal) {
        const along = v
        v = 0.5 + (u - 0.5) * horizontal / vertical
        u = along
      } else v = 0.5 + (v - 0.5) * vertical / horizontal
    } else if (cylinder && Math.abs(y) < 0.5) {
      const circumference = Math.PI * (cylinder.radiusBottom + cylinder.radiusTop)
      v = 0.5 + (v - 0.5) * Math.min(1, cylinder.height / circumference)
    }
    uv.setXY(i,
      ((index % 4) * cell + gutter + u * ink) / (4 * cell),
      1 - (Math.floor(index / 4) * cell + gutter + (1 - v) * ink) / (3 * cell))
  }
  uv.needsUpdate = true
}

export function paintPropSurfaces(kind: PropKind, group: THREE.Group) {
  const stock = parts[kind]
  const paper = atlas
  if (!stock || !paper) return group
  // The clones share decoded pixels and GPU storage. Room teardown can release each prop's
  // texture handles and materials without touching another prop or losing the source drawings.
  const page = paper.clone()
  group.children.forEach((child, i) => {
    if (!(child instanceof THREE.Mesh) || stock[i] === undefined) return
    const swatch = stock[i]
    const mats: THREE.MeshPhongMaterial[] = Array.isArray(child.material) ? child.material : [child.material]
    const sources = mats.map((m) => m.map)
    const faces = sources.map((source, face) => source ? undefined : kind === 'printer' && face === 2 ? tile.lid : swatch)
    placeInk(child, swatch, faces)
    for (const [face, mat] of mats.entries()) {
      const source = sources[face]
      const map = source ? printedFace(kind, source, paper).clone() : page
      if (source && mat.emissiveMap === source) mat.emissiveMap = map
      if (mat.isMeshPhongMaterial) mat.bumpMap = map
      mat.map = map
      mat.color.setHex(0xffffff)
      mat.needsUpdate = true
    }
  })
  return group
}
