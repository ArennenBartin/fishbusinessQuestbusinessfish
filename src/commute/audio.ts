import type { Line } from './content.ts'
import { DIALOGUE_RATE, npcSpeechEffect, speechClip, speechSpeaker } from './dialogue.ts'

// Music and sound from the original project. The music bus feeds an analyser shaped like
// Cyberdelic's (fftSize 512), so the warp reacts to the same frequencies it did before.
const base = `${import.meta.env?.BASE_URL ?? '/'}commute/audio/`
const COMBAT_FADE = 0.45
const SPEECH_CACHE_SIZE = 24

// Short rising pops follow the loud parts of Fish's recording so the bubbles feel like
// they're being made by his mouth. Keep them quieter than the words.
function fishBubbles(ctx: AudioContext, line: AudioBuffer) {
  const sampleRate = 16000
  const duration = line.duration / DIALOGUE_RATE
  const out = ctx.createBuffer(1, Math.max(1, Math.ceil(duration * sampleRate)), sampleRate)
  const samples = out.getChannelData(0)
  const speech = line.getChannelData(0)
  let seed = 731
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  for (let time = 0.055; time < duration; time += 0.065 + random() * 0.075) {
    const center = Math.floor(time * DIALOGUE_RATE * line.sampleRate)
    const radius = Math.floor(line.sampleRate * 0.033)
    let energy = 0
    let count = 0
    for (let i = Math.max(0, center - radius); i < Math.min(speech.length, center + radius); i += 12) {
      energy += speech[i] * speech[i]
      count++
    }
    const rms = Math.sqrt(energy / Math.max(count, 1))
    if (rms < 0.013) continue
    const start = Math.floor(time * sampleRate)
    const length = Math.min(samples.length - start, Math.floor((0.04 + random() * 0.045) * sampleRate))
    const pitch = 280 + 480 * random()
    const gain = Math.min(0.123, 0.035 + rms * 0.29)
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate
      const phase = 2 * Math.PI * (pitch * t + 3400 * t * t)
      const envelope = Math.min(1, i / 55) * (1 - i / length) ** 3
      samples[start + i] += (Math.sin(phase) + 0.19 * Math.sin(phase * 1.91)) * gain * envelope
    }
  }
  return out
}

type Theme = { name: string; volume: number; offset: number }
type Fade = { from: number; to: number; start: number; end: number }
type Voice = {
  theme: Theme
  node: AudioBufferSourceNode
  gain: AudioParam
  started: number
  offset: number
  duration: number
  fade: Fade
}

function levelAt(fade: Fade, time: number): number {
  if (time >= fade.end) return fade.to
  if (time <= fade.start) return fade.from
  return fade.from + (fade.to - fade.from) * (time - fade.start) / (fade.end - fade.start)
}

function offsetAt(voice: Voice, time: number): number {
  return (voice.offset + Math.max(0, time - voice.started)) % voice.duration
}

export function createAudio() {
  let ctx: AudioContext | null = null
  let music: GainNode | null = null
  let musicDuck: GainNode | null = null
  let dialogueDuck: GainNode | null = null
  let analyser: AnalyserNode | null = null
  let data: Uint8Array<ArrayBuffer> | null = null
  const buffers = new Map<string, Promise<AudioBuffer | null>>()
  const dialogueBuffers = new Map<string, Promise<AudioBuffer | null>>()
  const npcTakes = new Map<string, number>()
  let speechGain: GainNode | null = null
  let field: Theme | null = null
  let battle: Theme | null = null
  let bgm: Voice | null = null
  const fading = new Map<string, Voice>()
  let revision = 0
  let pendingJingle: object | null = null
  let jingle: { node: AudioBufferSourceNode; end: number; fade: number } | null = null
  let muted = false

  function context(): AudioContext | null {
    if (ctx) return ctx
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
    music = ctx.createGain()
    music.gain.value = muted ? 0 : 1
    speechGain = ctx.createGain()
    speechGain.gain.value = muted ? 0 : 0.9
    const speechCompressor = ctx.createDynamicsCompressor()
    speechCompressor.threshold.value = -10
    speechCompressor.knee.value = 8
    speechCompressor.ratio.value = 5
    speechCompressor.release.value = 0.10
    speechGain.connect(speechCompressor).connect(ctx.destination)
    musicDuck = ctx.createGain()
    dialogueDuck = ctx.createGain()
    analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    data = new Uint8Array(analyser.frequencyBinCount)
    music.connect(musicDuck).connect(dialogueDuck).connect(ctx.destination)
    music.connect(analyser)
    return ctx
  }

  // A published build may carry the voice clips packed (tools/pack_dialogue.py): a few files of
  // clips end to end, and an index of where each one lies. A clip is cut out of its pack.
  const packedDialogue = !!import.meta.env.VITE_PACKED_DIALOGUE
  let packIndex: Promise<Record<string, [number, number, number]> | null> | null = null
  const packs = new Map<number, Promise<ArrayBuffer | null>>()
  const bytesOf = (path: string) => fetch(base + encodeURI(path)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
  async function clipBytes(path: string): Promise<ArrayBuffer> {
    const key = path.match(/^dialogue\/(.+)\.mp3$/)?.[1]
    if (!packedDialogue || !key) return bytesOf(path)
    packIndex ??= fetch(base + 'dialogue/pack.json').then((r) => (r.ok ? r.json() : null), () => null)
    const at = (await packIndex)?.[key]
    if (!at) return bytesOf(path)
    const [n, offset, length] = at
    let pack = packs.get(n)
    if (!pack) packs.set(n, (pack = bytesOf(`dialogue/pack-${n}.mp3`).catch(() => null)))
    const all = await pack
    if (!all) throw new Error('pack missing')
    return all.slice(offset, offset + length) // A copy: decoding takes it over, the pack stays whole.
  }

  function load(path: string, cache = buffers): Promise<AudioBuffer | null> {
    const c = context()
    if (!c) return Promise.resolve(null)
    let p = cache.get(path)
    if (!p) {
      p = clipBytes(path)
        .then((b) => c.decodeAudioData(b))
        .catch(() => null)
      cache.set(path, p)
    }
    return p
  }

  function loadSpeech(clip: string) {
    const cached = dialogueBuffers.get(clip)
    // Keep clips the player is using near the end of the cache.
    if (cached) dialogueBuffers.delete(clip)
    const pending = cached ?? load(clip, dialogueBuffers)
    dialogueBuffers.set(clip, pending)
    if (dialogueBuffers.size > SPEECH_CACHE_SIZE) {
      dialogueBuffers.delete(dialogueBuffers.keys().next().value!)
    }
    if (!cached) {
      void pending.then((buffer) => {
        if (!buffer && dialogueBuffers.get(clip) === pending) dialogueBuffers.delete(clip)
      })
    }
    return pending
  }

  function preloadSpeech(lines: Iterable<Line>, limit: number) {
    if (muted) return
    const clips = new Set<string>()
    for (const line of lines) {
      const clip = speechClip(line)
      if (!clip || clips.has(clip)) continue
      clips.add(clip)
      void loadSpeech(clip)
      if (clips.size >= limit) break
    }
  }

  function duckForSpeech(c: AudioContext, speaking: boolean) {
    const level = dialogueDuck?.gain
    if (!level) return
    const now = c.currentTime
    level.cancelScheduledValues(now)
    level.setTargetAtTime(speaking ? 0.58 : 1, now, speaking ? 0.018 : 0.10)
  }

  function speak(line: Line) {
    const clip = speechClip(line)
    const speaker = speechSpeaker(line)
    if (!clip || !speaker || muted) return null
    const c = context()
    const output = speechGain
    if (!c || !output || c.state === 'closed') return null
    let cancelled = false
    let stopWaiting: (() => void) | undefined
    let stopSource: (() => void) | undefined
    const started = loadSpeech(clip).then(async (buffer) => {
      if (!buffer || cancelled || muted) return null
      // Touch can unlock audio on pointerup, while the game handles pointerdown.
      if (c.state !== 'running' && c.state !== 'closed') {
        await new Promise<void>((resolve) => {
          const update = () => {
            if (c.state === 'running' || c.state === 'closed') finish()
          }
          const finish = () => {
            c.removeEventListener('statechange', update)
            stopWaiting = undefined
            resolve()
          }
          stopWaiting = finish
          c.addEventListener('statechange', update)
        })
      }
      if (cancelled || muted || c.state !== 'running') return null
      const node = c.createBufferSource()
      node.buffer = buffer
      node.playbackRate.value = DIALOGUE_RATE
      const fish = speaker === 'fish'
      const take = npcTakes.get(speaker) ?? 0
      if (!fish) npcTakes.set(speaker, (take + 1) % 3)
      const effect = npcSpeechEffect(speaker, take)
      // Keep the syllables forward while the delayed branch carries the heavy effects.
      const direct = c.createGain()
      direct.gain.value = 0.82
      const water = fish ? c.createBiquadFilter() : null
      if (water) {
        water.type = 'lowpass'
        water.frequency.value = 4300
        water.Q.value = 0.65
        node.connect(water).connect(direct)
      } else node.connect(direct)
      direct.connect(output)
      const filter = c.createBiquadFilter()
      filter.type = fish ? 'lowpass' : 'peaking'
      filter.frequency.value = fish ? 1850 : effect.frequency
      filter.gain.value = fish ? 0 : effect.boost
      filter.Q.value = fish ? 0.85 : 1.25
      const echo = c.createDelay()
      const wet = c.createGain()
      echo.delayTime.value = fish ? 0.052 : effect.delay
      wet.gain.value = fish ? 0.34 : effect.wet
      node.connect(filter).connect(echo).connect(wet).connect(output)
      const wobble = c.createOscillator()
      const depth = c.createGain()
      wobble.frequency.value = fish ? 4.5 : effect.speed
      depth.gain.value = fish ? 0.009 : effect.depth
      wobble.connect(depth).connect(echo.delayTime)
      const bubbles = fish ? c.createBufferSource() : null
      if (bubbles) {
        bubbles.buffer = fishBubbles(c, buffer)
        bubbles.connect(output)
        bubbles.start()
      }
      wobble.start()
      let tail: number | undefined
      const disconnect = () => {
        window.clearTimeout(tail)
        node.disconnect()
        bubbles?.disconnect()
        wobble.stop()
        wobble.disconnect()
        depth.disconnect()
        water?.disconnect()
        direct.disconnect()
        filter.disconnect()
        echo.disconnect()
        wet.disconnect()
        stopSource = undefined
      }
      node.onended = () => {
        duckForSpeech(c, false)
        tail = window.setTimeout(disconnect, 140)
      }
      stopSource = () => {
        if (tail === undefined) {
          node.onended = null
          node.stop()
          bubbles?.stop()
          duckForSpeech(c, false)
        }
        disconnect()
      }
      duckForSpeech(c, true)
      node.start()
      return buffer.duration / DIALOGUE_RATE
    })
    return {
      started,
      stop() {
        cancelled = true
        stopWaiting?.()
        stopSource?.()
      },
    }
  }

  function releaseBgm(now: number, fade: number) {
    const voice = bgm
    if (!voice) return
    bgm = null
    const duration = voice.started <= now ? fade : 0
    const end = now + duration
    voice.theme.offset = offsetAt(voice, end)
    if (duration) {
      const from = levelAt(voice.fade, now)
      voice.gain.cancelScheduledValues(now)
      voice.gain.setValueAtTime(from, now)
      voice.gain.linearRampToValueAtTime(0, end)
      voice.fade = { from, to: 0, start: now, end }
      fading.set(voice.theme.name, voice)
    }
    voice.node.stop(end)
  }

  async function syncBgm(fade: number) {
    const request = ++revision
    const theme = battle ?? field
    const c = context()
    if (!c || !music || !theme || pendingJingle || bgm?.theme === theme) return
    // Changing rooms during a jingle cancels any track queued for its tail.
    if (jingle && bgm) releaseBgm(c.currentTime, fade)
    const buffer = await load(`bgm/${theme.name}.ogg`)
    if (!buffer || request !== revision) return

    const now = c.currentTime
    const duration = jingle?.fade ?? fade
    const start = jingle ? Math.max(now, jingle.end - duration) : now
    releaseBgm(now, duration)

    // If a change was reversed mid-fade, replace the outgoing copy at its live playhead.
    const outgoing = fading.get(theme.name)
    let from = duration ? 0 : theme.volume
    if (outgoing && start < outgoing.fade.end) {
      theme.offset = offsetAt(outgoing, start)
      from = levelAt(outgoing.fade, start)
      outgoing.node.stop(start)
      fading.delete(theme.name)
    }
    const gain = c.createGain()
    gain.gain.setValueAtTime(from, start)
    if (duration) gain.gain.linearRampToValueAtTime(theme.volume, start + duration)
    const node = c.createBufferSource()
    node.buffer = buffer
    node.loop = true
    node.connect(gain).connect(music)
    const voice: Voice = {
      theme, node, gain: gain.gain, started: start, offset: theme.offset, duration: buffer.duration,
      fade: { from, to: theme.volume, start, end: start + duration },
    }
    node.onended = () => {
      if (fading.get(theme.name) === voice) fading.delete(theme.name)
      node.disconnect()
      gain.disconnect()
    }
    node.start(start, voice.offset)
    bgm = voice
  }

  function playBgm(name: string, volume = 0.9) {
    if (!name) return stopBgm()
    const fade = battle ? COMBAT_FADE : 0
    battle = null
    if (field?.name !== name) field = { name, volume, offset: 0 }
    return syncBgm(fade)
  }

  function playCombat(name: string | null) {
    if (name === (battle?.name ?? null)) return
    battle = name ? { name, volume: 0.9, offset: 0 } : null
    return syncBgm(COMBAT_FADE)
  }

  function stopBgm() {
    revision++
    field = battle = null
    pendingJingle = null
    releaseBgm(ctx?.currentTime ?? 0, 0)
    for (const voice of fading.values()) voice.node.stop()
    fading.clear()
    jingle?.node.stop()
    jingle = null
  }

  // A musical effect pauses the music and the music picks up again afterwards.
  // seconds: cut it short, fading out over its last half second.
  async function playMe(name: string, seconds?: number) {
    const c = context()
    if (!c || !music) return
    const request = {}
    const combat = !!battle
    pendingJingle = request
    revision++
    const buffer = await load(`me/${name}.ogg`)
    if (pendingJingle !== request) return
    pendingJingle = null
    if (!buffer) return syncBgm(combat ? COMBAT_FADE : 0)

    const now = c.currentTime
    const length = seconds && seconds < buffer.duration ? seconds : buffer.duration
    const fade = combat ? Math.min(COMBAT_FADE, length / 2) : 0
    const tail = fade || (length < buffer.duration ? Math.min(0.5, length) : 0)
    const end = now + length
    releaseBgm(now, fade)
    jingle?.node.stop()
    const node = c.createBufferSource()
    node.buffer = buffer
    const gain = c.createGain()
    node.connect(gain).connect(music)
    gain.gain.setValueAtTime(fade ? 0 : 1, now)
    if (fade) gain.gain.linearRampToValueAtTime(1, now + fade)
    if (tail) {
      gain.gain.setValueAtTime(1, end - tail)
      gain.gain.linearRampToValueAtTime(0, end)
    }
    jingle = { node, end, fade }
    node.onended = () => {
      node.disconnect()
      gain.disconnect()
      if (jingle?.node !== node) return
      jingle = null
      void syncBgm(fade)
    }
    node.start(now)
    node.stop(end)
    await syncBgm(fade)
  }

  async function se(name: string, volume = 0.9, pitch = 1) {
    const c = context()
    if (!c || muted) return
    const buffer = await load(`se/${name}.ogg`)
    if (!buffer || muted) return
    const gain = c.createGain()
    gain.gain.value = volume
    const node = c.createBufferSource()
    node.buffer = buffer
    node.playbackRate.value = pitch
    node.connect(gain).connect(c.destination)
    if (name === 'review-hit' && musicDuck) {
      const now = c.currentTime
      const level = musicDuck.gain
      level.cancelScheduledValues(now)
      level.setTargetAtTime(0.64, now, 0.004)
      level.setTargetAtTime(1, now + 0.055, 0.035)
    }
    node.start()
  }

  return {
    unlock() {
      const c = context()
      if (c && c.state !== 'running' && c.state !== 'closed') void c.resume().catch(() => {})
    },
    bgm: playBgm,
    combat: playCombat,
    stopBgm,
    me: playMe,
    se,
    speak,
    preloadSpeech,
    // Synrec_TextSounds: 'SE hover', volume 100, pitch 100, pitch variance 50.
    blip() {
      void se('SE hover', 0.55, (100 + (Math.random() * 50 - 25)) / 100)
    },
    // GabeMZ_StepSound: walk_sound, volume 75 (+/-2), pitch 100 (+/-2).
    footstep(water = false) {
      if (water) {
        void se('water-splash', 0.86 + Math.random() * 0.08, 0.97 + Math.random() * 0.14)
        return
      }
      void se('walk_sound1', (75 + (Math.random() * 4 - 2)) / 100, (100 + (Math.random() * 4 - 2)) / 100)
    },
    spectrum(): Uint8Array | null {
      if (!analyser || !data || !ctx || ctx.state !== 'running' || (!bgm && !fading.size && !jingle)) return null
      analyser.getByteFrequencyData(data)
      return data
    },
    preload(names: string[]) {
      for (const n of names) void load(n)
    },
    setMuted(v: boolean) {
      muted = v
      if (music) music.gain.value = v ? 0 : 1
      if (speechGain) speechGain.gain.value = v ? 0 : 0.9
    },
  }
}
export type Audio = ReturnType<typeof createAudio>
