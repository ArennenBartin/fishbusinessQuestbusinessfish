// Fishland's modelled neighbours, acted. They're rigged with ten bones (spine, head, upper and lower
// arms and legs) and carry an Idle and a Walk clip from tools/blender/rig_crossing.py, but those
// barely move and keep every limb straight. This layer goes on top of the clips, every frame:
// a pose with some attitude to it, breathing and weight shifts, looking round, watching Fish as
// he passes, acting out their lines, flinching when hit, bowing when accounted for.
//
// It also mends the rig: the legs hang off the spine bone, so any lean at the waist tipped the
// whole figure over like a plank. The spine's tilt is taken back out of the legs, so they stay
// planted however the body bends.
import * as THREE from 'three'

const D = Math.PI / 180
// In a character's own space: it faces +z, up is +y, its left is +x.
const X = new THREE.Vector3(1, 0, 0), // Turning about this leans forward (+) or back.
  Y = new THREE.Vector3(0, 1, 0), // Turns toward its left (+).
  Z = new THREE.Vector3(0, 0, 1) // Tips toward its right (+).

type Talk = 'nod' | 'wave' | 'point' | 'shrug' | 'bounce' | 'offer'
type Persona = {
  lean: number // Forward from the waist, degrees.
  tilt: number // To one side.
  head: [number, number] // Its head's own nod and tilt.
  elbows: number // How bent its elbows are when resting.
  knee: number // The knee its weight is off, bent.
  sway: number // How much it rocks.
  pace: number // How fast it breathes and rocks, cycles a second.
  beat?: boolean // Sways to a beat (the hummers).
  weed?: boolean // Bends down and up again (the garden figure).
  peer?: boolean // Leans in to look (the clerk).
  seated?: boolean // Its legs are its own business.
  perch?: number // Sitting: how far forward to sit, so its legs hang clear of what it sits on.
  armsBusy?: boolean // Its hands are full: no arm gestures (the giver's parcel).
  talk: Talk
  attention: number // How far it turns to watch Fish, 0 to 1.
}

const base: Persona = { lean: 0, tilt: 0, head: [0, 0], elbows: 22, knee: 10, sway: 1, pace: 0.22, talk: 'nod', attention: 1 }
const personas: Record<string, Partial<Persona>> = {
  // Fishland's first street.
  laundry: { lean: -4, tilt: 3, head: [-4, 8], elbows: 35, knee: 12, talk: 'wave' },
  hum_violet: { beat: true, sway: 1.6, pace: 0.5, head: [0, 10], talk: 'bounce' },
  hum_pink: { beat: true, sway: 1.6, pace: 0.45, head: [0, -10], talk: 'bounce' },
  doorman: { lean: -6, head: [-6, 6], elbows: 15, knee: 6, sway: 0.6, talk: 'point', attention: 0.8 },
  clerk: { peer: true, lean: 10, head: [10, -8], elbows: 40, knee: 14, talk: 'nod' },
  morning: { lean: -3, tilt: -4, head: [-8, 12], elbows: 28, knee: 16, sway: 1.3, pace: 0.3, talk: 'wave' },
  // The canal quarter.
  hummers: { beat: true, sway: 1.4, pace: 0.4, head: [0, 8], talk: 'bounce' },
  waiting: { seated: true, perch: 0.43, lean: 6, head: [14, 0], elbows: 10, knee: 0, sway: 0.5, pace: 0.15, talk: 'shrug', attention: 0.6 },
  fornow: { tilt: 4, head: [4, -14], elbows: 18, knee: 18, sway: 1.8, pace: 0.16, talk: 'shrug' },
  garden: { weed: true, lean: -10, head: [12, 0], elbows: 30, knee: 22, sway: 0.4, talk: 'nod', attention: 0.7 },
  // Fishland 4.
  giver: { armsBusy: true, lean: -4, head: [-4, 6], knee: 10, talk: 'offer' },
  receiver: { lean: 4, head: [6, -8], elbows: 30, knee: 12, sway: 1.2, talk: 'bounce' },
}

const NAMES = ['spine', 'head', 'L_arm', 'L_forearm', 'R_arm', 'R_forearm', 'L_thigh', 'L_shin', 'R_thigh', 'R_shin'] as const
type BoneName = (typeof NAMES)[number]

export type Puppet = {
  bones: Record<BoneName, THREE.Bone>
  spineRest: THREE.Quaternion // The spine's bind pose, in the character's own space.
  persona: Persona
  seed: number
  look: { yaw: number; pitch: number } // Where its head is turned now, eased.
  glance: { yaw: number; until: number } // An idle look round.
  clip: THREE.Quaternion[] // Each bone as the clip left it this frame, before the acting.
}

export type Act = {
  now: number // Milliseconds, for idle motion (it carries on while dialogue holds the room).
  dt: number
  walking: boolean
  fish: { yaw: number; pitch: number; dist: number } // Where Fish is from here: angles in its own space, radians.
  speaking: boolean // Saying its line.
  listening: boolean // Fish is saying his.
  hurt: number // Seconds since it was hit (large if not lately).
  accounted: number // Seconds since Fish put it on record.
  staggered: boolean
}

export function makePuppet(model: THREE.Object3D, name: string, seed: number): Puppet | null {
  const bones = {} as Record<BoneName, THREE.Bone>
  for (const b of NAMES) {
    const o = model.getObjectByName(b)
    if (!(o instanceof THREE.Bone)) return null
    bones[b] = o
  }
  model.updateWorldMatrix(true, true)
  const spineRest = inModel(model, bones.spine, new THREE.Quaternion())
  return { bones, spineRest, persona: { ...base, ...(personas[name] ?? {}) }, seed, look: { yaw: 0, pitch: 0 }, glance: { yaw: 0, until: 0 }, clip: NAMES.map((n) => bones[n].quaternion.clone()) }
}

// Three's mixer only writes a bone when its clip value changes, and these clips hold most bones
// still: without this, last frame's acting would stay on and pile up. Before the mixer runs, put
// every bone back as the clip had it; after, note it again.
export function beforeClip(p: Puppet) {
  NAMES.forEach((n, i) => p.bones[n].quaternion.copy(p.clip[i]))
}
export function afterClip(p: Puppet) {
  NAMES.forEach((n, i) => p.clip[i].copy(p.bones[n].quaternion))
}

const qa = new THREE.Quaternion(),
  qb = new THREE.Quaternion(),
  qm = new THREE.Quaternion(),
  qw = new THREE.Quaternion(), // Scratch, so acting a frame makes no garbage.
  qs = new THREE.Quaternion(),
  va = new THREE.Vector3()

const spineNow = new THREE.Quaternion(),
  spineRestInv = new THREE.Quaternion()

// A bone's orientation in the character's own space.
function inModel(model: THREE.Object3D, o: THREE.Object3D, out: THREE.Quaternion) {
  model.getWorldQuaternion(qm)
  o.getWorldQuaternion(out)
  return out.premultiply(qm.invert())
}

// Turn a bone about an axis of the character's own space, at its joint.
function turn(model: THREE.Object3D, bone: THREE.Bone, axis: THREE.Vector3, degrees: number) {
  if (!degrees) return
  model.getWorldQuaternion(qm)
  va.copy(axis).applyQuaternion(qm)
  qa.setFromAxisAngle(va, degrees * D)
  bone.parent!.getWorldQuaternion(qb)
  // In the parent's frame: parent⁻¹ · turn · parent.
  bone.quaternion.premultiply(qw.copy(qb).invert().multiply(qa).multiply(qb))
}
// The same, by a rotation already worked out in the character's own space.
function turnBy(model: THREE.Object3D, bone: THREE.Bone, q: THREE.Quaternion) {
  model.getWorldQuaternion(qm)
  const world = qs.copy(qm).multiply(q).multiply(qm.invert())
  bone.parent!.getWorldQuaternion(qb)
  bone.quaternion.premultiply(qw.copy(qb).invert().multiply(world).multiply(qb))
}

const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-dt * rate))
const bump = (age: number, dur: number) => (age >= 0 && age < dur ? Math.sin((Math.PI * age) / dur) : 0)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

// After the clip has set the bones for this frame: the acting on top. Returns a squash and stretch
// for the whole figure (x and z, then y).
export function act(p: Puppet, model: THREE.Object3D, a: Act): { wide: number; tall: number } {
  const b = p.bones,
    s = p.persona
  const t = a.now / 1000 + p.seed * 7.3
  const breath = Math.sin(t * Math.PI * 2 * s.pace)
  const rock = Math.sin(t * Math.PI * 2 * s.pace * 0.5 + 1.3)
  const beat = s.beat ? Math.sin(t * Math.PI * 2 * 1.6) : 0 // About a hundred beats a minute.

  // Where it's looking: at Fish if he's near and it cares, else round about now and then.
  // Behind it, it doesn't crane round for him, unless they're talking.
  const behind = Math.abs(a.fish.yaw) > 100 * D && !a.speaking && !a.listening
  const near = !behind && (a.fish.dist < 4.5 || a.speaking || a.listening)
  if (t > p.glance.until) {
    p.glance = { yaw: (Math.sin(t * 12.9898 + p.seed) * 43758.5453) % 1 * 70, until: t + 2.5 + ((p.seed * 13.37) % 3) }
  }
  const wantYaw = near ? clamp(a.fish.yaw / D, -80, 80) * s.attention : p.glance.yaw * 0.4
  const wantPitch = near ? clamp(a.fish.pitch / D, -30, 25) * s.attention : 0
  p.look.yaw = ease(p.look.yaw, wantYaw, near ? 6 : 2.5, a.dt)
  p.look.pitch = ease(p.look.pitch, wantPitch, 5, a.dt)

  // Moments.
  const talking = a.speaking ? 1 : 0
  const syll = Math.sin(t * 13) * Math.sin(t * 3.1 + 0.7) // Talking rhythm: a word, a pause.
  const flinch = a.hurt < 0.45 ? Math.exp(-a.hurt * 7) * Math.sin(Math.min(1, a.hurt / 0.06) * Math.PI / 2) : 0
  const bow = bump(a.accounted, 0.9)
  const weed = s.weed && !near ? Math.max(0, Math.sin(t * 1.3)) : 0

  // The waist: its lean, breathing, rocking, the beat, part of the turn toward Fish.
  const spineLean = s.lean + breath * 1.5 * s.sway + (s.peer && near ? 10 : 0) + weed * 22 + bow * 28 - flinch * 18 + talking * syll * 3 + (a.walking ? 6 : 0) - (s.weed && near ? 12 : 0)
  turn(model, b.spine, X, spineLean)
  turn(model, b.spine, Z, s.tilt + rock * 2.5 * s.sway + beat * 6 * s.sway + flinch * 8 * Math.sin(a.hurt * 40))
  turn(model, b.spine, Y, p.look.yaw * 0.3 + beat * 4)

  // The head: its own nod and tilt, the rest of the turn, and nodding along to what's said.
  turn(model, b.head, Y, p.look.yaw * 0.7)
  turn(model, b.head, X, s.head[0] - p.look.pitch + talking * syll * 9 + (a.listening ? Math.max(0, Math.sin(t * 4)) * 6 : 0) + bow * 15 - flinch * 20)
  turn(model, b.head, Z, s.head[1] + beat * 9 + rock * 3 * s.sway + (a.listening ? 6 : 0))

  // The legs: the spine's tilt taken back out of them, so they stand, then weight off one knee.
  if (!s.seated) {
    const undo = inModel(model, b.spine, spineNow).multiply(spineRestInv.copy(p.spineRest).invert()).invert()
    turnBy(model, b.L_thigh, undo)
    turnBy(model, b.R_thigh, undo)
    if (!a.walking) {
      const knee = s.knee * (1 + 0.25 * rock) + weed * 10 + flinch * 12
      const side = rock > 0 ? b.L_thigh : b.R_thigh,
        shin = rock > 0 ? b.L_shin : b.R_shin
      turn(model, side, X, -knee * 0.6)
      turn(model, shin, X, knee)
      if (s.beat) {
        turn(model, b.L_shin, X, Math.max(0, beat) * 14)
        turn(model, b.R_shin, X, Math.max(0, -beat) * 14)
      }
    }
  }

  // The arms: elbows soft, a little swing with the breath, and what it does with its hands.
  if (!s.armsBusy) {
    for (const [arm, fore, sign] of [[b.L_arm, b.L_forearm, 1], [b.R_arm, b.R_forearm, -1]] as const) {
      turn(model, fore, X, -s.elbows - breath * 3)
      turn(model, arm, Z, sign * (-6 - flinch * 25)) // Out from its sides, more when it flinches.
      if (a.walking) turn(model, arm, X, Math.sin(t * 9) * 18 * sign)
      if (weed) turn(model, arm, X, -weed * 30)
      if (s.beat) turn(model, fore, X, -Math.abs(beat) * 18)
    }
    if (talking) gesture(model, p, s.talk, t, syll)
    if (flinch) {
      turn(model, b.L_forearm, X, -flinch * 50)
      turn(model, b.R_forearm, X, -flinch * 50)
    }
  } else if (talking && s.talk === 'offer') {
    // Holding it out to whoever it's talking to.
    turn(model, b.spine, X, 6 + Math.max(0, syll) * 6)
  }

  // The whole figure: a little bounce when it talks or hums, a squash when hit, up on its toes
  // when put on record.
  const bounce = talking * Math.max(0, syll) * 0.05 + (s.beat ? Math.max(0, beat) * 0.04 : 0)
  const tall = 1 + bounce + breath * 0.012 - flinch * 0.14 + bow * 0.04
  return { wide: 1 / Math.sqrt(Math.max(0.5, tall)), tall }
}

// Saying something, with its hands.
function gesture(model: THREE.Object3D, p: Puppet, style: Talk, t: number, syll: number) {
  const b = p.bones
  const up = Math.max(0, syll)
  switch (style) {
    case 'wave':
      // One hand up, waving.
      turn(model, b.R_arm, X, -70)
      turn(model, b.R_arm, Z, -25)
      turn(model, b.R_forearm, Z, Math.sin(t * 9) * 30)
      break
    case 'point':
      // Showing the way: an arm out to the side, stabbing at the words.
      turn(model, b.R_arm, X, -55 - up * 15)
      turn(model, b.R_arm, Y, -35)
      turn(model, b.R_forearm, X, -10)
      break
    case 'shrug':
      turn(model, b.L_arm, Z, 20 + up * 20)
      turn(model, b.R_arm, Z, -20 - up * 20)
      turn(model, b.L_forearm, X, -40)
      turn(model, b.R_forearm, X, -40)
      break
    case 'bounce':
      turn(model, b.L_arm, Z, 15 + up * 25)
      turn(model, b.R_arm, Z, -15 - up * 25)
      break
    case 'nod':
    default:
      // Talking with one hand.
      turn(model, b.R_arm, X, -25 - up * 25)
      turn(model, b.R_forearm, X, -30 - up * 20)
      break
  }
}
