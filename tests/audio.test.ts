import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createAudio } from '../src/commute/audio.ts'

class Gain {
  value = 1
  ramps: [number, number][] = []
  setValueAtTime(value: number) { this.value = value }
  cancelScheduledValues() {}
  linearRampToValueAtTime(value: number, at: number) { this.ramps.push([value, at]) }
}

class Source {
  buffer!: { name: string; duration: number }
  onended?: () => void
  startArgs?: [number, number]
  stoppedAt?: number
  gain?: Gain
  connect(node: { gain: Gain }) { this.gain = node.gain; return node }
  disconnect() {}
  start(at: number, offset = 0) { this.startArgs = [at, offset] }
  stop(at = 0) { this.stoppedAt = at }
}

function setup(t: TestContext) {
  const sources: Source[] = []
  const clock = { currentTime: 0 }
  class Context {
    destination = {}
    get currentTime() { return clock.currentTime }
    createGain() { return { gain: new Gain(), connect: (node: unknown) => node, disconnect() {} } }
    createAnalyser() { return { frequencyBinCount: 256 } }
    createDynamicsCompressor() {
      return {
        threshold: new Gain(), knee: new Gain(), ratio: new Gain(), release: new Gain(),
        connect: (node: unknown) => node,
      }
    }
    createBufferSource() {
      const source = new Source()
      sources.push(source)
      return source
    }
    async decodeAudioData(name: string) { return { name, duration: 10 } }
  }
  t.mock.method(globalThis, 'fetch', async (name) => ({ ok: true, arrayBuffer: async () => name }))
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { AudioContext: Context } })
  t.after(() => {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  return { audio: createAudio(), clock, sources }
}

test('combat crossfades both ways and the area loop resumes from the end of its fade', async (t) => {
  const { audio, clock, sources } = setup(t)
  await audio.bgm('Fishland')
  clock.currentTime = 12
  await audio.combat('FBQCombat')
  const [area, battle] = sources
  assert.equal(area.stoppedAt, 12.45)
  assert.deepEqual(area.gain?.ramps, [[0, 12.45]])
  assert.deepEqual(battle.startArgs, [12, 0])
  assert.deepEqual(battle.gain?.ramps, [[0.9, 12.45]])

  clock.currentTime = 42
  await audio.combat(null)
  assert.deepEqual(battle.gain?.ramps.at(-1), [0, 42.45])
  const resumed = sources.at(-1)!
  assert.equal(resumed.buffer.name, area.buffer.name)
  assert.equal(resumed.startArgs?.[0], 42)
  assert.ok(Math.abs(resumed.startArgs![1] - 2.45) < 1e-9)
  assert.deepEqual(resumed.gain?.ramps, [[0.9, 42.45]])
})

test('boss victory crossfades through the jingle and resumes the area on its tail', async (t) => {
  const { audio, clock, sources } = setup(t)
  await audio.bgm('Fishland')
  clock.currentTime = 3
  await audio.combat('FBQBoss')
  clock.currentTime = 20
  const victory = audio.me('Papal Hub', 3)
  await audio.combat(null)
  await victory
  const [area, battle, jingle, resumed] = sources
  assert.match(battle.buffer.name, /\/bgm\/FBQBoss\.ogg$/)
  assert.equal(battle.stoppedAt, 20.45)
  assert.deepEqual(jingle.gain?.ramps, [[1, 20.45], [0, 23]])
  assert.equal(resumed.buffer.name, area.buffer.name)
  assert.deepEqual(resumed.startArgs, [22.55, 3.45])
  assert.deepEqual(resumed.gain?.ramps, [[0.9, 23]])

  clock.currentTime = 23
  jingle.onended?.()
  assert.equal(sources.length, 4)
})

test('a reversal cuts the outgoing copy and resumes from its current position', async (t) => {
  const { audio, clock, sources } = setup(t)
  await audio.bgm('Fishland')
  clock.currentTime = 2
  await audio.combat('FBQCombat')
  clock.currentTime = 2.2
  await audio.combat(null)
  assert.equal(sources[0].stoppedAt, 2.2)
  assert.deepEqual(sources[2].startArgs, [2.2, 2.2])
  assert.ok(sources[2].gain!.value > 0)
})
