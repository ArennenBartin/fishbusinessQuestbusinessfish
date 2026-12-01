// Draws the commute: baked map paint, RPG Maker character sheets, physical props, and
// the readouts that make a turn predictable (what Fish faces, where a throw will go,
// which tiles the enemy is about to hit). Pure display; the rules live in rules.ts.
import Phaser from 'phaser'
import { maps, npcExtras, propSpecs, SCREEN_H, SCREEN_W, TILE, type Dir, type MapKey, type Pos } from './content.ts'
import { type Beat, type Npc, type Prop, type World } from './rules.ts'

const asset = (p: string) => `${import.meta.env.BASE_URL}commute/${p}`
const ROW: Record<Dir, number> = { 2: 0, 4: 1, 6: 2, 8: 3 }
const PATTERN = [0, 1, 2, 1]
export const WALK_MS = 267 // RPG Maker move speed 4: 16 frames a tile.
export const DASH_MS = 133 // Speed 5 while running.

type SheetInfo = { key: string; frame: number; cols: number; single: boolean }
const sheets: Record<string, SheetInfo> = {
  Actor1: { key: 'Actor1', frame: 48, cols: 12, single: false },
  Monster: { key: 'Monster', frame: 48, cols: 12, single: false },
  $soul1: { key: '_soul1', frame: 96, cols: 3, single: true },
  People1: { key: 'People1', frame: 144, cols: 12, single: false },
  '!Chest': { key: '_Chest', frame: 48, cols: 12, single: false },
}
function frameOf(sheet: SheetInfo, index: number, dir: Dir, pattern: number) {
  if (sheet.single) return ROW[dir] * 3 + pattern
  const col = (index % 4) * 3
  const row = Math.floor(index / 4) * 4 + ROW[dir]
  return row * sheet.cols + col + pattern
}

export type Overlay = {
  front: Pos | null
  danger: Pos[]
  path: Pos[]
  bubble: boolean
  combat: boolean
}

type Body = {
  sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite
  x: number // Displayed tile position, eased toward the world.
  y: number
  route: Pos[] // Remaining tiles of a slide.
  speed: number // ms per tile
  t: number
  from: Pos
  walking: boolean
  sheet?: SheetInfo
  index?: number
  dir?: Dir
  kind: 'fish' | 'npc' | 'prop' | 'held'
  flicker?: boolean
  burning?: boolean
}

export class CommuteScene extends Phaser.Scene {
  private mapKey: MapKey | null = null
  private lower?: Phaser.GameObjects.Image
  private upper?: Phaser.GameObjects.Image
  private bodies = new Map<string, Body>()
  private marks!: Phaser.GameObjects.Graphics
  private flames!: Phaser.GameObjects.Graphics
  private balloon!: Phaser.GameObjects.Sprite
  private balloonUntil = 0
  private bubble!: Phaser.GameObjects.Sprite
  private world: World | null = null
  private overlay: Overlay = { front: null, danger: [], path: [], bubble: false, combat: false }
  private onReady: () => void
  ready = false
  walkMs = WALK_MS

  constructor(onReady: () => void) {
    super('Commute')
    this.onReady = onReady
  }

  preload() {
    for (const [key, m] of Object.entries(maps)) {
      this.load.image(`map:${key}`, asset(`maps/${key}.png`))
      if (m.upper) this.load.image(`map:${key}:upper`, asset(`maps/${key}-upper.png`))
      for (const p of m.props) this.load.image(`prop:${p.sprite}`, asset(`props/${p.sprite}.png`))
    }
    this.load.image('prop:plant', asset('props/plant.png'))
    for (const s of Object.values(sheets))
      this.load.spritesheet(s.key, asset(`characters/${s.key}.png`), { frameWidth: s.frame, frameHeight: s.frame })
    this.load.spritesheet('Balloon', asset('system/Balloon.png'), { frameWidth: 48, frameHeight: 48 })
  }

  create() {
    this.cameras.main.setBackgroundColor('#000000')
    this.cameras.main.roundPixels = true
    this.marks = this.add.graphics().setDepth(5)
    this.flames = this.add.graphics().setDepth(90000)
    this.balloon = this.add.sprite(0, 0, 'Balloon', 0).setOrigin(0.5, 1).setDepth(100001).setVisible(false)
    this.bubble = this.add.sprite(0, 0, 'Balloon', 8).setOrigin(0.5, 1).setDepth(100001).setVisible(false)
    this.ready = true
    this.onReady()
  }

  // --- World sync -----------------------------------------------------------------
  show(world: World, overlay: Overlay, snap = false) {
    if (world.map !== this.mapKey) {
      this.loadMap(world.map)
      snap = true
    }
    this.world = world
    this.overlay = overlay
    const place = world.places[world.map]
    const live = new Set<string>()
    this.syncBody('fish', { x: world.x, y: world.y }, snap, () => this.character('Actor1', 1, world.dir), 'fish', (b) => {
      b.dir = world.dir
    })
    live.add('fish')
    for (const npc of place?.npcs ?? []) {
      if (npc.gone) continue
      const base = maps[world.map]?.npcs.find((n) => n.id === npc.id)
      if (!base) continue
      live.add(npc.id)
      this.syncBody(npc.id, npc, snap, () => this.character(base.sprite, base.index, npc.dir), 'npc', (b) => {
        b.dir = npc.dir
        b.flicker = !!npcExtras[npc.id]?.intangible
        b.burning = !!npc.burning
      })
    }
    for (const prop of place?.props ?? []) {
      if (prop.gone) continue
      live.add(prop.id)
      this.syncBody(prop.id, prop, snap, () => this.propImage(world.map, prop), 'prop', (b) => {
        b.flicker = !prop.known
        b.burning = !!prop.burning
        if (prop.kind === 'printer') (b.sprite as Phaser.GameObjects.Sprite).setFrame(frameOf(sheets['!Chest'], 0, prop.printed ? 8 : 2, 0))
      })
    }
    if (world.held) {
      live.add('held')
      const held = world.held
      const existing = this.bodies.get('held')
      if (existing && existing.sprite.getData('id') !== held.id) {
        existing.sprite.destroy()
        this.bodies.delete('held')
      }
      this.syncBody('held', { x: world.x, y: world.y }, true, () => this.propImage(world.map, held).setData('id', held.id), 'held', (b) => {
        b.burning = !!held.burning
      })
      // A thrown or placed object keeps the held sprite's id for its slide.
    }
    for (const [id, b] of this.bodies) {
      if (!live.has(id)) {
        b.sprite.destroy()
        this.bodies.delete(id)
      }
    }
    if (snap) this.place(true)
  }

  // Slides from beats replace straight easing for the objects they name.
  routes(beats: Beat[], heldBefore: Prop | null) {
    for (const b of beats) {
      if (b.t !== 'slide') continue
      const body = this.bodies.get(b.id)
      if (!body) continue
      if (heldBefore && heldBefore.id === b.id) {
        body.x = b.path[0].x
        body.y = b.path[0].y - 0.85
      }
      body.route = b.path.slice(1)
      body.from = { x: body.x, y: body.y }
      body.t = 0
      body.speed = 70
    }
  }

  private syncBody(id: string, at: Pos, snap: boolean, make: () => Body['sprite'], kind: Body['kind'], apply: (b: Body) => void) {
    let b = this.bodies.get(id)
    if (!b) {
      const sprite = make()
      b = { sprite, x: at.x, y: at.y, route: [], speed: this.walkMs, t: 0, from: { ...at }, walking: false, kind }
      const sheet = sprite.getData('sheet') as SheetInfo | undefined
      if (sheet) {
        b.sheet = sheet
        b.index = sprite.getData('index')
      }
      this.bodies.set(id, b)
    }
    apply(b)
    if (snap) {
      b.x = at.x
      b.y = at.y
      b.route = []
    } else if (!b.route.length && (b.x !== at.x || b.y !== at.y)) {
      b.from = { x: b.x, y: b.y }
      b.route = [{ x: at.x, y: at.y }]
      b.t = 0
      b.speed = kind === 'fish' ? this.walkMs : 140
    }
  }

  private character(name: string, index: number, dir: Dir) {
    const sheet = sheets[name] ?? sheets.Monster
    const s = this.add.sprite(0, 0, sheet.key, frameOf(sheet, index, dir, 1)).setOrigin(0.5, 1)
    s.setData('sheet', sheet)
    s.setData('index', index)
    return s
  }

  private propImage(map: MapKey, prop: Prop) {
    if (prop.kind === 'printer') {
      const s = this.add.sprite(0, 0, '_Chest', frameOf(sheets['!Chest'], 0, prop.printed ? 8 : 2, 0)).setOrigin(0, 1)
      return s
    }
    const sprite = prop.from ? 'plant' : maps[map]?.props.find((p) => p.kind === prop.kind)?.sprite ?? Object.values(maps).flatMap((m) => m.props).find((p) => p.kind === prop.kind)?.sprite
    return this.add.image(0, 0, `prop:${sprite}`).setOrigin(0, 1)
  }

  private loadMap(key: MapKey) {
    for (const b of this.bodies.values()) b.sprite.destroy()
    this.bodies.clear()
    this.lower?.destroy()
    this.upper?.destroy()
    this.mapKey = key
    const m = maps[key]
    if (!m) return
    this.lower = this.add.image(0, 0, `map:${key}`).setOrigin(0, 0).setDepth(0)
    this.upper = m.upper ? this.add.image(0, 0, `map:${key}:upper`).setOrigin(0, 0).setDepth(100000) : undefined
  }

  // --- Frame loop -----------------------------------------------------------------
  update(_time: number, dt: number) {
    if (!this.world) return
    for (const b of this.bodies.values()) {
      if (b.route.length) {
        b.t += dt
        const next = b.route[0]
        const k = Math.min(1, b.t / b.speed)
        b.x = b.from.x + (next.x - b.from.x) * k
        b.y = b.from.y + (next.y - b.from.y) * k
        b.walking = true
        if (k >= 1) {
          b.from = { ...next }
          b.route.shift()
          b.t = 0
        }
      } else b.walking = false
    }
    this.place(false)
    this.drawMarks()
  }

  moving(): boolean {
    for (const b of this.bodies.values()) if (b.route.length) return true
    return false
  }

  private place(snap: boolean) {
    const now = this.time.now
    const fish = this.bodies.get('fish')
    for (const b of this.bodies.values()) {
      const px = b.x * TILE,
        py = b.y * TILE
      if (b.kind === 'prop') {
        b.sprite.setPosition(Math.round(px), Math.round(py + TILE)).setDepth(py + TILE)
      } else if (b.kind === 'held' && fish) {
        b.sprite.setPosition(Math.round(fish.x * TILE), Math.round(fish.y * TILE + TILE - 40)).setDepth(fish.y * TILE + TILE + 1)
      } else {
        // RPG Maker draws characters 6px above the tile bottom.
        const shift = b.sheet?.key === '_Chest' ? 0 : 6
        b.sprite.setPosition(Math.round(px + TILE / 2), Math.round(py + TILE - shift)).setDepth(py + TILE)
        if (b.sheet && b.sprite instanceof Phaser.GameObjects.Sprite) {
          const pattern = b.walking ? PATTERN[Math.floor(now / 150) % 4] : 1
          b.sprite.setFrame(frameOf(b.sheet, b.index ?? 0, b.dir ?? 2, pattern))
        }
      }
      b.sprite.setAlpha(b.flicker ? 0.45 + 0.25 * Math.sin(now / 90 + b.x * 3) : 1)
    }
    // RPG Maker keeps the player centred and clamps at the map edge.
    const m = this.mapKey ? maps[this.mapKey] : null
    if (fish && m) {
      const cam = this.cameras.main
      const w = m.width * TILE,
        h = m.height * TILE
      const sx = w <= SCREEN_W ? (w - SCREEN_W) / 2 : Math.max(0, Math.min(w - SCREEN_W, fish.x * TILE - 8 * TILE))
      const sy = h <= SCREEN_H ? (h - SCREEN_H) / 2 : Math.max(0, Math.min(h - SCREEN_H, fish.y * TILE - 6 * TILE))
      cam.setScroll(Math.round(sx), Math.round(sy))
    }
    void snap
  }

  private drawMarks() {
    const g = this.marks
    g.clear()
    const now = this.time.now
    const o = this.overlay
    const fish = this.bodies.get('fish')
    const settled = !this.moving()
    if (settled && o.danger.length) {
      for (const t of o.danger) {
        const pulse = 0.25 + 0.15 * Math.sin(now / 160)
        g.fillStyle(0xff2a4a, pulse)
        g.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4)
        g.lineStyle(2, 0xff2a4a, 0.9)
        // Diagonal hatching keeps the enemy's threat distinct from Fish's aim.
        for (let i = -TILE; i < TILE; i += 12) {
          g.lineBetween(t.x * TILE + Math.max(0, i), t.y * TILE + Math.max(0, -i), t.x * TILE + Math.min(TILE, i + TILE), t.y * TILE + Math.min(TILE, TILE - i))
        }
      }
    }
    if (settled && o.path.length) {
      g.fillStyle(0xffffff, 0.85)
      o.path.forEach((t, i) => {
        const r = i === o.path.length - 1 ? 7 : 4
        g.fillCircle(t.x * TILE + TILE / 2, t.y * TILE + TILE / 2, r)
      })
    }
    if (settled && o.front) {
      const x = o.front.x * TILE,
        y = o.front.y * TILE,
        c = 10
      g.lineStyle(3, o.combat ? 0xffe14d : 0xffffff, 0.8)
      for (const [cx, cy, dx, dy] of [
        [x, y, 1, 1],
        [x + TILE, y, -1, 1],
        [x, y + TILE, 1, -1],
        [x + TILE, y + TILE, -1, -1],
      ]) {
        g.lineBetween(cx, cy, cx + dx * c, cy)
        g.lineBetween(cx, cy, cx, cy + dy * c)
      }
    }
    // Flames on anything burning.
    const f = this.flames
    f.clear()
    for (const b of this.bodies.values()) {
      if (!b.burning) continue
      const bx = b.sprite.x + (b.kind === 'prop' ? TILE / 2 : 0),
        by = b.sprite.y - 10
      for (let i = 0; i < 6; i++) {
        const s = Math.sin(now / 70 + i * 1.7)
        f.fillStyle(i % 2 ? 0xffd23a : 0xff5a1f, 0.85)
        f.fillCircle(bx - 14 + i * 6, by - 8 - Math.abs(s) * 14, 4 + (i % 3))
      }
    }
    if (fish) {
      // Balloons sit on the head, the way RPG Maker draws them.
      const top = fish.y * TILE - (this.world?.held ? 26 : 2)
      const bx = fish.x * TILE + TILE / 2
      this.bubble.setVisible(settled && o.bubble && now >= this.balloonUntil)
      if (this.bubble.visible) {
        this.bubble.setFrame(8 + (Math.floor(now / 120) % 8))
        this.bubble.setPosition(bx, top + Math.sin(now / 200) * 2)
      }
      if (now < this.balloonUntil) this.balloon.setPosition(bx, top)
      else this.balloon.setVisible(false)
    }
  }

  // --- Effects --------------------------------------------------------------------
  balloonIcon(icon: number) {
    // Balloon.png rows: 0 exclamation, 1 question, 2 music note, 3 heart, ...
    this.balloon.setVisible(true)
    this.balloonUntil = this.time.now + 900
    const anim = `balloon-${icon}`
    if (!this.anims.exists(anim))
      this.anims.create({ key: anim, frames: this.anims.generateFrameNumbers('Balloon', { start: icon * 8, end: icon * 8 + 7 }), frameRate: 14 })
    this.balloon.play(anim)
  }

  pop(at: Pos, text: string, tone: 'hurt' | 'heal' | 'info' | 'fire') {
    const color = { hurt: '#ffffff', heal: '#7dff9a', info: '#ffe14d', fire: '#ff8a3a' }[tone]
    const t = this.add
      .text(at.x * TILE + TILE / 2, at.y * TILE, text, {
        fontFamily: 'Yoster, monospace',
        fontSize: tone === 'info' ? '18px' : '26px',
        color,
        stroke: '#000000',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 1)
      .setDepth(100002)
    this.tweens.add({ targets: t, y: t.y - 36, alpha: { from: 1, to: 0 }, duration: 1100, ease: 'Cubic.easeOut', onComplete: () => t.destroy() })
  }

  shake(strength: number) {
    this.cameras.main.shake(140 + strength * 30, 0.002 * strength)
  }

  npcBody(npc: Npc) {
    return this.bodies.get(npc.id)
  }
}

export function mountScene(parent: HTMLElement, onReady: () => void) {
  const scene = new CommuteScene(onReady)
  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    width: SCREEN_W,
    height: SCREEN_H,
    parent,
    scene: [scene],
    pixelArt: true,
    roundPixels: true,
    backgroundColor: '#000000',
    audio: { noAudio: true },
    input: { keyboard: false, mouse: false, touch: false },
    banner: false,
    scale: { mode: Phaser.Scale.NONE },
  })
  return { scene, game, canvas: () => game.canvas }
}
export { propSpecs }
