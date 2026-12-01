// How Fish's skills look as they go off, in the room itself: ruled ink lines and rubber stamps,
// rings across the floor, paper flying. Everything is drawn in office supplies. The sim says what
// happened (SkillFx events) and where; this plays it, then tidies up after itself.
import * as THREE from 'three'
import type { Sim, SkillFx } from './sim.ts'
import type { V3 } from './room.ts'

type Live = { born: number; life: number; obj: THREE.Object3D; tick: (k: number, age: number, dt: number) => void; done: () => void }
type Ghost = () => { tex: THREE.Texture; w: number; h: number } | null

const RED = 0xe8243c,
  CYAN = 0x45e0ff,
  GOLD = 0xffe14d,
  INK = 0x2a2bd8

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// A rubber stamp's impression: an inked frame and the word, with bits of the rubber not taking.
function stampTexture(word: string) {
  return canvasTex(256, 112, (g) => {
    g.strokeStyle = g.fillStyle = '#e8243c'
    g.lineWidth = 9
    g.beginPath()
    g.roundRect(10, 10, 236, 92, 12)
    g.stroke()
    g.font = '44px Yoster, monospace'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(word, 128, 60)
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 260; i++) {
      g.globalAlpha = 0.3 + Math.random() * 0.7
      g.fillRect(Math.random() * 256, Math.random() * 112, 1 + Math.random() * 3, 1 + Math.random() * 2)
    }
  })
}

export function createSkillFx(scene: THREE.Scene, ghost: Ghost) {
  const group = new THREE.Group()
  group.name = 'skill-fx'
  scene.add(group)
  const live: Live[] = []
  // The effects' own clock, in seconds: normally the page's, slowed down for a closer look
  // (fbqSet.view.skillFx.slow(10) in the console).
  let scale = 1,
    base = 0,
    real = 0
  const clock = (ms: number) => base + (ms / 1000 - real) * scale

  // --- What everything is drawn with ------------------------------------------------------------
  const stamps = { audit: stampTexture('AUDITED'), mass: stampTexture('AUDITED'), off: stampTexture('WRITTEN OFF') }
  const paper = canvasTex(32, 40, (g) => {
    g.fillStyle = '#f6f1e2'
    g.fillRect(0, 0, 32, 40)
    g.strokeStyle = '#6aa0ff'
    g.lineWidth = 1.5
    for (let y = 9; y < 40; y += 7) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(32, y)
      g.stroke()
    }
    g.strokeStyle = '#ff5a6a'
    g.beginPath()
    g.moveTo(7, 0)
    g.lineTo(7, 40)
    g.stroke()
  })
  const dot = canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(0.35, 'rgba(255,255,255,0.55)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
  })
  // A ledger's ruled ring: a band with tick marks, like a dial of columns.
  const ledgerRing = canvasTex(256, 256, (g) => {
    g.strokeStyle = '#ffffff'
    g.lineWidth = 7
    g.beginPath()
    g.arc(128, 128, 118, 0, Math.PI * 2)
    g.stroke()
    g.lineWidth = 2
    g.beginPath()
    g.arc(128, 128, 104, 0, Math.PI * 2)
    g.stroke()
    g.lineWidth = 3
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2,
        r0 = i % 4 ? 106 : 96
      g.beginPath()
      g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0)
      g.lineTo(128 + Math.cos(a) * 116, 128 + Math.sin(a) * 116)
      g.stroke()
    }
  })
  // Be Fish: a ring of scales round his feet.
  const scales = canvasTex(256, 256, (g) => {
    g.strokeStyle = '#ffffff'
    g.lineWidth = 5
    for (let ring = 0; ring < 2; ring++) {
      const R = 98 + ring * 18,
        n = 18
      for (let i = 0; i < n; i++) {
        const a = ((i + ring * 0.5) / n) * Math.PI * 2
        g.beginPath()
        g.arc(128 + Math.cos(a) * R, 128 + Math.sin(a) * R, 13, a - Math.PI / 2, a + Math.PI / 2)
        g.stroke()
      }
    }
  })
  // The red pen: struck through, twice.
  const strike = canvasTex(128, 128, (g) => {
    g.strokeStyle = '#e8243c'
    g.lineCap = 'round'
    g.lineWidth = 12
    g.beginPath()
    g.moveTo(18, 24)
    g.quadraticCurveTo(64, 58, 110, 106)
    g.moveTo(108, 20)
    g.quadraticCurveTo(70, 66, 20, 108)
    g.stroke()
  })
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const rod = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2)

  const add = (born: number, life: number, obj: THREE.Object3D, tick: Live['tick'], extra?: () => void) => {
    obj.visible = false // Until its moment comes.
    group.add(obj)
    live.push({
      born,
      life,
      obj,
      tick,
      done: () => {
        group.remove(obj)
        obj.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material | undefined
          m?.dispose()
        })
        extra?.()
      },
    })
  }
  const sprite = (map: THREE.Texture, color = 0xffffff, additive = false) =>
    new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, depthTest: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false }))
  const floorMesh = (map: THREE.Texture, color: number, additive = true) =>
    new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false }))
  const ease = (k: number) => 1 - Math.pow(1 - k, 3)

  // A rubber stamp coming down on something: big and faint, then down hard, then lifting away.
  function stampAt(now: number, at: V3, tex: THREE.Texture, size = 1) {
    const s = sprite(tex)
    s.position.set(at.x, at.y + 0.25, at.z)
    s.renderOrder = 12
    s.material.rotation = (Math.random() - 0.5) * 0.5
    add(now, 0.85, s, (k, age) => {
      const down = Math.min(1, age / 0.12)
      const sc = (2.4 - 1.4 * ease(down)) * size
      s.scale.set(sc * 1.15, sc * 0.5, 1)
      s.material.opacity = age < 0.12 ? 0.3 + 0.7 * down : 1 - Math.max(0, (k - 0.55) / 0.45)
    })
  }

  // A ruled line, inked out from one point to another: red, with its blue copy a hair off.
  function ruledLine(now: number, from: V3, to: V3, color: number, delay = 0, width = 0.035) {
    const d = new THREE.Vector3(to.x - from.x, to.y - from.y, to.z - from.z)
    const len = d.length()
    for (const [c, off] of [[color, 0], [CYAN, 0.04]] as const) {
      const m = new THREE.Mesh(rod, new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
      m.position.set(from.x + off, from.y + off, from.z)
      m.lookAt(from.x + off + d.x, from.y + off + d.y, from.z + d.z)
      m.renderOrder = 11
      add(now + delay, 0.45, m, (k, age) => {
        const grow = Math.min(1, age / 0.09)
        m.scale.set(width * (1 - k * 0.6), width * (1 - k * 0.6), len * ease(grow))
        m.material.opacity = (off ? 0.55 : 0.95) * (1 - Math.max(0, (k - 0.3) / 0.7))
      })
    }
  }

  // Paper flying out of a point, tumbling and falling.
  function scraps(now: number, at: V3, count: number, speed = 3.2, lift = 2.6) {
    for (let i = 0; i < count; i++) {
      const s = sprite(paper)
      const a = Math.random() * Math.PI * 2
      const v = { x: Math.cos(a) * speed * (0.5 + Math.random()), y: lift * (0.6 + Math.random() * 0.8), z: Math.sin(a) * speed * (0.5 + Math.random()) }
      const p = { x: at.x, y: at.y, z: at.z }
      const spin = (Math.random() - 0.5) * 14
      s.renderOrder = 10
      add(now, 0.65 + Math.random() * 0.3, s, (k, _age, dt) => {
        v.y -= 9 * dt
        p.x += v.x * dt
        p.y += v.y * dt
        p.z += v.z * dt
        s.position.set(p.x, p.y, p.z)
        s.material.rotation += spin * dt
        const sc = 0.16 + 0.06 * Math.sin(k * 20 + i)
        s.scale.set(sc, sc * 1.25, 1)
        s.material.opacity = 1 - k * k
      })
    }
  }

  // A ring that runs out across the floor from a point.
  function floorRing(now: number, at: V3, tex: THREE.Texture, color: number, from: number, to: number, life: number, delay = 0, opacity = 0.9) {
    const m = floorMesh(tex, color)
    m.position.set(at.x, at.y + 0.03, at.z)
    m.renderOrder = 9
    add(now + delay, life, m, (k) => {
      const r = from + (to - from) * ease(k)
      m.scale.set(r * 2, 1, r * 2)
      m.rotation.y = k * 0.6
      m.material.opacity = opacity * (1 - k)
    })
  }

  function flash(now: number, at: V3, color: number, size: number, life = 0.25) {
    const s = sprite(dot, color, true)
    s.position.set(at.x, at.y, at.z)
    s.renderOrder = 13
    add(now, life, s, (k) => {
      const sc = size * (0.6 + 0.8 * ease(k))
      s.scale.set(sc, sc, 1)
      s.material.opacity = 1 - k
    })
  }

  // --- The skills --------------------------------------------------------------------------------
  function spawn(fx: SkillFx, now: number) {
    switch (fx.kind) {
      case 'audit':
        // A ruled line straight to the foe, then the stamp, then the paperwork flies.
        ruledLine(now, fx.from, fx.to, RED)
        flash(now + 0.08, fx.to, RED, 1.4)
        stampAt(now + 0.06, fx.to, stamps.audit, 1.45)
        scraps(now + 0.08, fx.to, 7)
        break
      case 'mass':
        floorRing(now, fx.at, ledgerRing, GOLD, 0.3, fx.r, 0.45)
        floorRing(now, fx.at, ledgerRing, RED, 0.2, fx.r * 0.8, 0.5, 0.07, 0.6)
        fx.hits.forEach((h, i) => {
          const delay = 0.05 + 0.04 * i
          ruledLine(now + delay, { ...fx.at, y: fx.at.y + 0.7 }, h, GOLD, 0, 0.03)
          stampAt(now + delay + 0.05, h, stamps.mass, 1.1)
          scraps(now + delay + 0.08, h, 4)
        })
        break
      case 'writeoff': {
        // The red pen strikes it through as it lifts.
        const s = sprite(strike)
        s.position.set(fx.at.x, fx.at.y + 0.1, fx.at.z)
        s.renderOrder = 12
        add(now, 0.6, s, (k, age) => {
          const sc = 0.5 + 0.7 * ease(Math.min(1, age / 0.15))
          s.scale.set(sc, sc, 1)
          s.material.opacity = 1 - Math.max(0, (k - 0.4) / 0.6)
        })
        flash(now, fx.at, RED, 1.1)
        break
      }
      case 'ricochet':
        flash(now, fx.at, fx.n > 1 ? GOLD : RED, 1.2 + fx.n * 0.3)
        scraps(now, fx.at, 6 + fx.n * 3, 3.6)
        if (fx.n >= 3) stampAt(now + 0.04, fx.at, stamps.off, 0.9)
        break
      case 'transfer': {
        // Fish's carbon copy, left where he stood, lifts and fades; carbon slips fly across.
        const g = ghost()
        if (g) {
          // Drawn over whoever now stands where he stood: it's the copy left on top.
          const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: g.tex, color: 0x6fd8ff, transparent: true, depthWrite: false, depthTest: false, fog: false }))
          s.center.set(0.5, 0)
          s.position.set(fx.from.x, fx.from.y - 0.08, fx.from.z)
          s.renderOrder = 14
          add(now, 0.7, s, (k) => {
            s.scale.set(g.w * (1 + k * 0.6), g.h * (1 - k * 0.3), 1)
            s.position.y = fx.from.y - 0.08 + k * 0.7
            s.material.opacity = 0.8 * (1 - k)
          }, () => g.tex.dispose())
        }
        floorRing(now, fx.from, ledgerRing, CYAN, 0.2, 1.1, 0.35)
        floorRing(now, fx.to, ledgerRing, INK, 1.3, 0.15, 0.3, 0, 1)
        flash(now + 0.25, { ...fx.to, y: fx.to.y + 0.6 }, CYAN, 1.6, 0.3)
        for (let i = 0; i < 9; i++) {
          const s = sprite(paper, 0x9fe8ff)
          s.renderOrder = 10
          const delay = i * 0.025,
            arc = 1.2 + Math.random() * 0.8,
            side = (Math.random() - 0.5) * 0.8
          add(now + delay, 0.32, s, (k) => {
            const e = ease(k)
            s.position.set(fx.from.x + (fx.to.x - fx.from.x) * e + side * Math.sin(Math.PI * k), fx.from.y + 0.6 + arc * Math.sin(Math.PI * k), fx.from.z + (fx.to.z - fx.from.z) * e)
            s.material.rotation = k * 8
            s.scale.set(0.16, 0.2, 1)
            s.material.opacity = 1 - k * k
          })
        }
        break
      }
      case 'befish':
        floorRing(now, fx.at, scales, CYAN, 0.3, 1.6, 0.5)
        flash(now, { ...fx.at, y: fx.at.y + 0.6 }, CYAN, 2, 0.35)
        break
      case 'braced':
        floorRing(now, fx.at, scales, GOLD, 0.6, 1.2, 0.3, 0, 1)
        break
      case 'finisher':
        // The third blow: a white burst where it lands, paper off the foe, a ring where it stood.
        flash(now, fx.at, 0xffffff, 1.5, 0.16)
        flash(now + 0.03, fx.at, GOLD, 2.3, 0.26)
        scraps(now, fx.at, 7, 4.2)
        floorRing(now, fx.floor, ledgerRing, GOLD, 0.25, 1.25, 0.32, 0, 1)
        break
      case 'down':
        // Down: accounted for, in a shower of paper.
        flash(now, fx.at, 0xffffff, 2.2, 0.2)
        flash(now + 0.05, fx.at, RED, 3, 0.35)
        scraps(now, fx.at, 16, 4.6, 3.4)
        scraps(now + 0.08, fx.at, 8, 2.4, 4.2)
        break
    }
  }

  // --- Things that last: a written-off thing's trail, Be Fish's aura -----------------------------
  let trailClock = 0
  let aura: THREE.Mesh | null = null
  let dropClock = 0
  function update(sim: Sim, now: number, dt: number) {
    const t = clock(now)
    dt *= scale
    for (let i = live.length - 1; i >= 0; i--) {
      const l = live[i]
      const age = t - l.born
      if (age < 0) continue
      const k = Math.min(1, age / l.life)
      l.tick(k, age, dt)
      l.obj.visible = true
      if (k >= 1) {
        l.done()
        live.splice(i, 1)
      }
    }
    // The written-off thing leaves a trail of red ink and paper.
    const w = sim.writeOff
    const p = w && sim.props.get(w.prop)
    if (p && !p.gone) {
      trailClock += dt
      while (trailClock > 0.035) {
        trailClock -= 0.035
        const c = p.body.translation()
        flash(t, { x: c.x, y: c.y, z: c.z }, RED, 0.55, 0.35)
        if (Math.random() < 0.45) scraps(t, { x: c.x, y: c.y, z: c.z }, 1, 0.8, 0.6)
      }
    } else trailClock = 0
    // Be Fish: the ring of scales stays round his feet, turning, while it lasts.
    const f = sim.fish
    const braced = f.brace > sim.time && !sim.fallen
    if (braced && !aura) {
      aura = floorMesh(scales, CYAN)
      aura.renderOrder = 9
      group.add(aura)
    }
    if (aura) {
      if (!braced) {
        group.remove(aura)
        ;(aura.material as THREE.Material).dispose()
        aura = null
      } else {
        const left = f.brace - sim.time
        aura.position.set(f.pos.x, f.shadowY + 0.035, f.pos.z)
        aura.rotation.y = t * 0.8
        aura.scale.set(1.9, 1, 1.9)
        ;(aura.material as THREE.MeshBasicMaterial).opacity = (0.55 + 0.25 * Math.sin(t * 7)) * Math.min(1, left / 0.5)
        dropClock += dt
        if (dropClock > 0.12) {
          dropClock = 0
          const a = Math.random() * Math.PI * 2
          const at = { x: f.pos.x + Math.cos(a) * 0.8, y: f.shadowY + 0.1, z: f.pos.z + Math.sin(a) * 0.8 }
          const s = sprite(dot, CYAN, true)
          s.renderOrder = 10
          add(t, 0.6, s, (k) => {
            s.position.set(at.x, at.y + k * 1.2, at.z)
            s.scale.set(0.18, 0.26, 1)
            s.material.opacity = 0.9 * (1 - k)
          })
        }
      }
    }
  }

  function clear() {
    for (const l of live) l.done()
    live.length = 0
    if (aura) {
      group.remove(aura)
      ;(aura.material as THREE.Material).dispose()
      aura = null
    }
  }

  return {
    spawn: (fx: SkillFx, now: number) => spawn(fx, clock(now)),
    update,
    clear,
    group,
    slow(times: number) {
      const now = performance.now()
      base = clock(now)
      real = now / 1000
      scale = 1 / Math.max(1, times)
    },
  }
}
