import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { room, roomKeys } from '../src/set/maps.ts'
import { setResidents } from '../src/set/residents.ts'

const castRooms = [...new Set([...roomKeys, ...Object.keys(setResidents).map(id => id.split(':')[0])])]

test('each sprite resident in the 3D commute has a distinct four-direction walk sheet', () => {
  const seen = new Set<string>()
  for (const npc of castRooms.flatMap(key => room(key).npcs)) {
    if ('model' in npc.look || npc.kind === 'foe') continue // Foes are battle sprites (tests/combat.test.ts).
    assert.ok('sheet' in npc.look, npc.id)
    const { sheet, index, frame } = npc.look
    assert.ok(!seen.has(sheet), npc.id)
    seen.add(sheet)
    assert.equal(index, 0, npc.id)
    const png = readFileSync(new URL(`../public/commute/characters/${sheet}.png`, import.meta.url))
    assert.equal(png.readUInt32BE(16), frame * 3, sheet)
    assert.equal(png.readUInt32BE(20), frame * 4, sheet)
    assert.equal(png[25], 6, `${sheet} needs RGBA for its cutout`)
  }
  assert.ok(seen.has('Uhh'))
})

// A flat colour bake still renders and passes the physics tests. Catch an exporter
// dropping the object UVs or putting the light atlas on the repeating pigment channel.
test('street sets and shared props keep separate image and light coordinates', () => {
  for (const name of ['fishland', 'fishland2', 'fishland3', 'fishland4', 'crossing/props']) {
    const bytes = readFileSync(new URL(`../public/sets/${name}.glb`, import.meta.url))
    const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
    for (const mesh of json.meshes) {
      for (const primitive of mesh.primitives) {
        const mat = json.materials[primitive.material]
        const pigment = mat.pbrMetallicRoughness.baseColorTexture
        const light = mat.emissiveTexture
        const where = `${name} / ${mat.name}`
        assert.ok(pigment && light, where)
        assert.notEqual(pigment.texCoord ?? 0, light.texCoord ?? 0, where)
        if (name.startsWith('fishland')) {
          const sampler = json.samplers?.[json.textures[pigment.index].sampler]
          // glTF defaults to REPEAT (10497) when the exporter omits the wrap.
          assert.equal(sampler?.wrapS ?? 10497, 10497, where)
          assert.equal(sampler?.wrapT ?? 10497, 10497, where)
        }
        for (const slot of [pigment, light]) {
          assert.ok(primitive.attributes[`TEXCOORD_${slot.texCoord ?? 0}`] !== undefined, where)
          assert.ok(json.images[json.textures[slot.index].source]?.bufferView !== undefined, where)
        }
      }
    }
  }
})

test('each placed 3D neighbor has its own textured skin with idle and walk clips', () => {
  const files = new Set<string>()
  for (const npc of castRooms.flatMap((key) => room(key).npcs)) {
    if (!('model' in npc.look)) continue
    const { file } = npc.look
    assert.ok(file && !files.has(file), npc.id)
    files.add(file)
    const glb = readFileSync(new URL(`../public/${file}`, import.meta.url))
    const asset = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
    const parts = asset.nodes.filter((node: { skin?: number }) => node.skin !== undefined)
    assert.ok(parts.length > 0 && asset.skins.length === 1 && asset.skins[0].joints.length >= 10, file)
    for (const p of parts.flatMap((node: { mesh: number }) => asset.meshes[node.mesh].primitives)) {
      assert.ok(p.attributes.JOINTS_0 !== undefined && p.attributes.WEIGHTS_0 !== undefined, file)
      const texture = asset.materials[p.material].pbrMetallicRoughness.baseColorTexture
      assert.ok(texture && asset.images[asset.textures[texture.index].source].bufferView !== undefined, file)
    }
    for (const name of ['Idle', 'Walk']) {
      const clip = asset.animations.find((a: { name: string }) => a.name === name)
      assert.ok(clip?.channels.some((c: { target: { node: number } }) => asset.skins[0].joints.includes(c.target.node)), file)
    }
  }
  assert.ok(files.size >= 12)
})
