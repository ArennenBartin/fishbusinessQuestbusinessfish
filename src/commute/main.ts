// The opening commute: title, opening, the walk to the Crimson Moon Tower.
import './commute.css'
import { fishBase, GAME_NAME, maps, openingShots, propSpecs, SCREEN_H, SCREEN_W, TILE, type Dir, type FormId, type MapKey } from './content.ts'
import { createAudio } from './audio.ts'
import { createWarp, unwarp } from './fx.ts'
import {
  accountFor,
  aimPreview,
  audit,
  beFish,
  confirmPrint,
  describe,
  foeIntent,
  front,
  interact,
  isWorld,
  needsAccount,
  newWorld,
  review,
  step,
  throwHeld,
  useForm,
  type Result,
  type World,
} from './rules.ts'
import { DASH_MS, mountScene, WALK_MS, type Overlay } from './scene.ts'
import { fieldExpression } from './portraits.ts'
import { createUi, type Key } from './ui.ts'

const SAVE = 'fbq.commute.v1'
const SETTINGS = 'fbq.commute.settings'

export function startCommute(root: HTMLElement) {
  root.className = 'commute'
  root.replaceChildren()
  const stage = document.createElement('div')
  stage.className = 'c-stage'
  root.appendChild(stage)
  const host = document.createElement('div')
  host.className = 'c-host'
  stage.appendChild(host)
  const warpCanvas = document.createElement('canvas')
  stage.appendChild(warpCanvas)
  const fade = document.createElement('div')
  fade.className = 'c-fade'
  stage.appendChild(fade)
  const touch = buildTouch(root)

  const audio = createAudio()
  const ui = createUi(stage, audio)
  const settings = loadSettings()
  let world: World = newWorld()
  let busy = false
  let playing = false
  let dash = false
  const held = new Set<Dir>()
  let lastDir: Dir | null = null
  let turning = false

  // Phaser draws into a hidden canvas; the warp shows it.
  const warp = createWarp(warpCanvas, SCREEN_W, SCREEN_H, () => audio.spectrum())
  const view = mountScene(host, () => {
    view.game.events.on('postrender', () => {
      if (warp && settings.warp) warp.render(view.canvas())
    })
    void document.fonts.load('22px Yoster').finally(title)
  })
  const scene = view.scene
  applyWarpSetting()

  function applyWarpSetting() {
    const on = !!warp && settings.warp
    host.classList.toggle('plain', !on)
    warpCanvas.style.display = on ? '' : 'none'
  }

  // Fit the 816 x 624 stage to the window, leaving room for touch controls.
  function fit() {
    const touchH = touch.offsetParent ? touch.offsetHeight : 0
    const s = Math.min(window.innerWidth / SCREEN_W, (window.innerHeight - touchH) / SCREEN_H)
    stage.style.transform = `scale(${s})`
    stage.style.margin = `${(SCREEN_H * (s - 1)) / 2}px ${(SCREEN_W * (s - 1)) / 2}px`
  }
  window.addEventListener('resize', fit)
  fit()

  // --- Title and endings --------------------------------------------------------
  function title() {
    playing = false
    refresh()
    const save = loadSave()
    ui.showCard(
      `<h1>${GAME_NAME}</h1><div class="small">The commute · rebuilt on the new engine</div>`,
      [
        { label: 'New Game' },
        { label: 'Continue', disabled: !save },
        { label: 'The commute in 3D' },
      ],
      (i) => {
        audio.unlock()
        if (i === 0) void begin(newWorld((Math.random() * 2 ** 32) >>> 0), true)
        if (i === 1 && save) void begin(save, false)
        if (i === 2) {
          location.hash = 'set'
          location.reload()
        }
      },
    )
  }

  async function begin(w: World, fresh: boolean) {
    ui.hideCard()
    world = w
    playing = true
    if (fresh) {
      busy = true
      audio.bgm('intro')
      for (const s of openingShots) await ui.shot(s, 2600)
      busy = false
    }
    scene.show(world, overlay(world), true)
    audio.bgm(bgmFor(world.map))
    refresh()
    await autorun()
  }

  function ending() {
    playing = false
    localStorage.removeItem(SAVE)
    ui.showCard(
      `<div class="tag">END OF THE COMMUTE</div><h1>The lobby doors</h1><p>Fish made it to the Crimson Moon Tower.</p><p class="small">${plural(world.ledger.length, 'thing')} accounted for · ${plural(Object.values(world.forms).reduce((a, b) => a + b, 0), 'Form')} carried · ${world.exp} EXP</p>`,
      [{ label: 'Back to title' }],
      () => title(),
    )
  }

  // --- Presenting a result ------------------------------------------------------
  async function present(r: Result) {
    const before = world
    world = r.w
    busy = true
    const changedMap = world.map !== before.map
    if (!changedMap) {
      scene.walkMs = dash ? DASH_MS : WALK_MS
      scene.show(world, overlay(world))
      scene.routes(r.beats, before.held)
      if (world.x !== before.x || world.y !== before.y) audio.footstep()
    }
    for (const b of r.beats) {
      switch (b.t) {
        case 'se':
          void audio.se(b.name, 0.9, (b.pitch ?? 100) / 100)
          break
        case 'me':
          void audio.me(b.name)
          break
        case 'bgm':
          void audio.bgm(b.name || bgmFor(world.map))
          break
        case 'pop':
          scene.pop(b.at, b.text, b.tone)
          break
        case 'shake':
          scene.shake(b.strength)
          break
        case 'balloon':
          scene.balloonIcon(b.icon)
          break
        case 'slide':
          break
        case 'say':
          refresh()
          await ui.say(b.line)
          break
        case 'ask': {
          const pick = await ui.ask(b.options)
          if (pick === 0 && b.then.startsWith('print:')) {
            busy = false
            await present(confirmPrint(world, b.then.slice(6)))
            busy = true
          }
          break
        }
        case 'transfer':
          await travel()
          break
        case 'end':
          busy = false
          return ending()
      }
    }
    busy = false
    refresh()
    if (changedMap) await autorun()
  }

  async function travel() {
    fade.classList.add('on')
    await wait(200)
    scene.show(world, overlay(world), true)
    void audio.bgm(bgmFor(world.map))
    save()
    fade.classList.remove('on')
    await wait(120)
  }

  // Map events that run on arrival, from the original project.
  async function autorun() {
    const m = maps[world.map]
    if (!m?.autorun || world.flags.includes(`auto:${world.map}`)) return
    busy = true
    world = { ...world, flags: [...world.flags, `auto:${world.map}`] }
    for (const line of m.autorun.say) await ui.say(line)
    busy = false
    if (world.map === 'intro') {
      const exit = m.transfers[0]
      world = { ...world, map: exit.to as MapKey, x: exit.tx, y: exit.ty, dir: 2 }
      await travel()
      refresh()
      await autorun()
    }
    save()
  }

  // --- Readouts ------------------------------------------------------------------
  function overlay(w: World): Overlay {
    if (!playing || w.map === 'intro') return { front: null, danger: [], path: [], bubble: false, combat: false }
    const intent = foeIntent(w)
    return {
      front: front(w),
      danger: intent?.kind === 'strike' ? intent.at : intent?.kind === 'review' || intent?.kind === 'bodyslam' ? intent.at : [],
      path: aimPreview(w),
      bubble: needsAccount(w),
      combat: !!w.combat,
    }
  }

  function refresh() {
    const live = playing && world.map !== 'intro'
    const fight = !!world.combat
    ui.status({
      hp: world.hp, mp: world.mp, tp: world.tp,
      expression: fieldExpression(world.hp / fishBase.hp, world.mp / fishBase.mp, fight),
      visible: live && (fight || world.hp < fishBase.hp || world.tp > 0),
    })
    if (live && fight) {
      const foe = world.places[world.map]?.npcs.find((n) => n.id === world.combat!.foe)
      const intent = foeIntent(world)
      const name = foe ? describe(world, foe) : ''
      ui.foePanel(`${name}<br><span class="next">Next: ${intent?.text ?? '...'}</span>`, foe?.id)
    } else ui.foePanel(null)
    const d = live ? describe(world, front(world)) : ''
    ui.nameplate(world.held ? `Holding ${propSpecs[world.held.kind].name.toLowerCase()}${d ? ` · facing ${d}` : ''}` : d)
    ui.verbBar(
      live
        ? [
            { key: 'Space', label: world.held ? 'Put down' : 'Use' },
            { key: 'F', label: world.held ? 'Throw' : 'Review' },
            { key: 'R', label: 'Account' },
            { key: 'G', label: 'Forms' },
            { key: 'B', label: fight ? 'Be Fish' : 'Wait' },
            ...(fight ? [{ key: 'X', label: 'Audit (10 TP)', off: world.tp < 10 }] : []),
            { key: 'Shift', label: 'Run' },
            { key: 'Esc', label: 'Menu' },
          ]
        : null,
    )
    touch.dataset.fight = fight ? '1' : ''
    scene.show(world, overlay(world))
  }

  // --- Commands --------------------------------------------------------------------
  function act(r: Result) {
    if (!playing || busy || world.ended) return
    void present(r)
  }
  function command(c: 'use' | 'review' | 'account' | 'wait' | 'audit' | 'throw') {
    if (!playing || busy || scene.moving() || world.map === 'intro') return
    if (c === 'use') act(interact(world))
    if (c === 'review') act(world.held ? throwHeld(world) : review(world))
    if (c === 'throw') act(throwHeld(world))
    if (c === 'account') act(accountFor(world))
    if (c === 'wait') act(beFish(world))
    if (c === 'audit') act(audit(world))
  }

  function formsMenu() {
    if (!playing || busy) return
    const ids = Object.keys(world.forms) as FormId[]
    const owned = ids.filter((f) => world.forms[f] > 0)
    if (!owned.length) {
      void present({ w: world, beats: [{ t: 'say', line: { face: 'Actor1', text: 'No Forms. I should find a printer.' } }] })
      return
    }
    const show = (i: number) => ui.formPanel(owned[i], world.forms[owned[i]])
    ui.openMenu(
      owned.map((f) => ({ label: `${f} ×${world.forms[f]}` })),
      (i) => {
        const f = owned[i]
        ui.openMenu(
          [{ label: 'File on Fish' }, { label: 'File on what is in front' }, { label: 'Cancel' }],
          (j) => {
            ui.closeMenus()
            if (j === 2) return
            act(useForm(world, f, j === 0 ? 'self' : 'front'))
          },
          () => ui.closeMenus(),
        )
        show(i)
      },
      () => ui.closeMenus(),
    )
    show(0)
  }

  function mainMenu() {
    if (!playing || busy) return
    const items = ['Forms', 'Ledger', 'Status', 'Controls', 'Save', `Screen warp: ${settings.warp ? 'On' : 'Off'}`, `Sound: ${settings.sound ? 'On' : 'Off'}`, 'Title']
    ui.openMenu(
      items.map((label) => ({ label, disabled: label === 'Screen warp: On' && !warp })),
      (i) => {
        if (i === 0) {
          ui.closeMenus()
          formsMenu()
        } else if (i === 1) ledger()
        else if (i === 2) statusPanel()
        else if (i === 3) controlsPanel()
        else if (i === 4) {
          save()
          ui.showPanel('<h2>Saved</h2><p>The commute is saved in this browser.</p>')
        } else if (i === 5) {
          settings.warp = !settings.warp
          storeSettings()
          applyWarpSetting()
          ui.closeMenus()
          mainMenu()
        } else if (i === 6) {
          settings.sound = !settings.sound
          storeSettings()
          audio.setMuted(!settings.sound)
          ui.closeMenus()
          mainMenu()
        } else if (i === 7) {
          ui.closeMenus()
          save()
          audio.stopBgm()
          title()
        }
      },
      () => ui.closeMenus(),
    )
  }
  function ledger() {
    const names = world.ledger.map((id) => {
      const [map, rest] = [id.split(':')[0], id.split(':').slice(1).join(' ')]
      return `<li>${id === 'fish' ? 'Fishbusinessman (man)' : `${rest.replace(/[0-9]+/g, '').trim() || 'entry'} · ${map}`}</li>`
    })
    ui.showPanel(`<h2>Ledger · ${world.ledger.length} accounted for</h2>${names.length ? `<ul>${names.join('')}</ul>` : '<p class="dim">Nothing on record yet. Face something and press R.</p>'}`)
  }
  function controlsPanel() {
    ui.showPanel(`<h2>Controls</h2>
      <p>Arrows / WASD · walk. Hold Shift to run. Hold C to turn in place.</p>
      <p>Space / E · use: talk, print, lift, put down. Walk into loose things to push them.</p>
      <p>F · Review: hit what is in front. While holding something, F throws it.</p>
      <p>R · Account: put what is in front on record. Things not on record can't be touched.</p>
      <p>G · Forms: file one on Fish or on what is in front.</p>
      <p>B · Be Fish (guard) · X · Audit (10 TP) in a fight. Esc · menu.</p>
      <p class="dim">Mouse or touch: tap a tile to walk there. Tap a neighbouring tile to face it, tap again to use.</p>
      <p class="dim">The white path shows where a hit or throw will send things. Red hatching is where the enemy will strike next.</p>`)
  }
  function statusPanel() {
    ui.showStatus(`<h2>Fishbusinessman</h2><p>Accountant · Lv 1 · ${world.exp} EXP</p><p>HP ${world.hp}/544 · MP ${world.mp}/41 · TP ${world.tp}/100</p><p class="dim">ATK 19 · DEF 17 · M.ATK 15 · M.DEF 17 · AGI 29 · LUK 27</p>`)
  }

  // --- Input -------------------------------------------------------------------------
  const keyDir: Record<string, Dir> = { ArrowUp: 8, KeyW: 8, ArrowDown: 2, KeyS: 2, ArrowLeft: 4, KeyA: 4, ArrowRight: 6, KeyD: 6 }
  const uiKey = (e: KeyboardEvent): Key | null => {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') return 'up'
    if (e.code === 'ArrowDown' || e.code === 'KeyS') return 'down'
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') return 'left'
    if (e.code === 'ArrowRight' || e.code === 'KeyD') return 'right'
    if (['Space', 'Enter', 'KeyE', 'KeyZ'].includes(e.code)) return 'ok'
    if (['Escape', 'KeyX', 'Backspace'].includes(e.code)) return 'cancel'
    return null
  }
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey) return
    audio.unlock()
    if (e.key === 'Shift') dash = true
    if (ui.busy()) {
      const k = uiKey(e)
      if (k && !e.repeat) ui.key(k)
      else if (k && (k === 'up' || k === 'down')) ui.key(k)
      e.preventDefault()
      return
    }
    if (e.code === 'KeyC') turning = true
    const d = keyDir[e.code]
    if (d) {
      e.preventDefault()
      // Hold C (or Alt) to face a direction without stepping.
      if (turning || e.altKey) {
        if (playing && !busy && !scene.moving() && world.dir !== d) act({ w: { ...world, dir: d }, beats: [] })
        return
      }
      held.add(d)
      lastDir = d
      if (!e.repeat) walkNow(d)
      return
    }
    if (e.repeat) return
    switch (e.code) {
      case 'Space':
      case 'Enter':
      case 'KeyE':
      case 'KeyZ':
        command('use')
        break
      case 'KeyF':
        command('review')
        break
      case 'KeyT':
        command('throw')
        break
      case 'KeyR':
        command('account')
        break
      case 'KeyG':
        formsMenu()
        break
      case 'KeyB':
        command('wait')
        break
      case 'KeyX':
        command('audit')
        break
      case 'Escape':
        mainMenu()
        break
      default:
        return
    }
    e.preventDefault()
  })
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') dash = false
    if (e.code === 'KeyC') turning = false
    const d = keyDir[e.code]
    if (d) {
      held.delete(d)
      if (lastDir === d) lastDir = [...held].pop() ?? null
    }
  })
  window.addEventListener('blur', () => {
    held.clear()
    lastDir = null
    dash = false
  })

  // A quick tap still takes one step; holding keeps walking.
  function walkNow(d: Dir) {
    walkTarget = null
    if (playing && !busy && !ui.busy() && !scene.moving() && world.map !== 'intro') act(step(world, d))
  }

  // Hold a direction to keep walking, the way RPG Maker does.
  function tick() {
    if (playing && !busy && !ui.busy() && lastDir && !scene.moving() && world.map !== 'intro') act(step(world, lastDir))
    else if (playing && !busy && walkTarget && !scene.moving() && !ui.busy()) followTap()
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)

  // Tap or click a tile: walk there, or act on what's beside Fish.
  let walkTarget: { x: number; y: number } | null = null
  warpCanvas.addEventListener('pointerdown', (e) => onTap(e))
  host.addEventListener('pointerdown', (e) => onTap(e))
  stage.addEventListener('pointerdown', (e) => {
    if (ui.busy() && (e.target as HTMLElement).closest('.c-message')) ui.key('ok')
  })
  function onTap(e: PointerEvent) {
    audio.unlock()
    if (!playing || busy || ui.busy()) return
    const r = stage.getBoundingClientRect()
    let u = (e.clientX - r.left) / r.width,
      v = (e.clientY - r.top) / r.height
    if (warp && settings.warp) [u, v] = unwarp(u, v, SCREEN_W / SCREEN_H)
    const cam = view.scene.cameras.main
    const tx = Math.floor((u * SCREEN_W + cam.scrollX) / TILE),
      ty = Math.floor((v * SCREEN_H + cam.scrollY) / TILE)
    const dx = tx - world.x,
      dy = ty - world.y
    if (Math.abs(dx) + Math.abs(dy) === 1) {
      const d: Dir = dx > 0 ? 6 : dx < 0 ? 4 : dy > 0 ? 2 : 8
      if (world.dir === d) command('use')
      else act({ w: { ...world, dir: d }, beats: [] })
      return
    }
    walkTarget = dx || dy ? { x: tx, y: ty } : null
  }
  function followTap() {
    if (!walkTarget) return
    const dx = walkTarget.x - world.x,
      dy = walkTarget.y - world.y
    if (!dx && !dy) {
      walkTarget = null
      return
    }
    const d: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 6 : 4) : dy > 0 ? 2 : 8
    const r = step(world, d)
    if (r.w.x === world.x && r.w.y === world.y && r.w.map === world.map) {
      // Blocked: try the other axis once, then give up.
      const alt: Dir = d === 6 || d === 4 ? (dy > 0 ? 2 : 8) : dx > 0 ? 6 : 4
      const r2 = dx && dy ? step(world, alt) : r
      walkTarget = null
      act(r2)
      return
    }
    if (r.w.map !== world.map) walkTarget = null
    act(r)
  }

  // Touch buttons.
  touch.addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest('button')
    if (!b) return
    e.preventDefault()
    audio.unlock()
    const k = b.dataset.k!
    if (ui.busy()) {
      const map: Record<string, Key> = { up: 'up', down: 'down', left: 'left', right: 'right', use: 'ok', menu: 'cancel', review: 'cancel' }
      if (map[k]) ui.key(map[k])
      return
    }
    const dirs: Record<string, Dir> = { up: 8, down: 2, left: 4, right: 6 }
    if (dirs[k]) {
      lastDir = dirs[k]
      held.add(dirs[k])
      walkNow(dirs[k])
      const stop = () => {
        held.delete(dirs[k])
        if (lastDir === dirs[k]) lastDir = null
        window.removeEventListener('pointerup', stop)
        window.removeEventListener('pointercancel', stop)
      }
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
      return
    }
    if (k === 'forms') formsMenu()
    else if (k === 'menu') mainMenu()
    else command(k as 'use' | 'review' | 'account' | 'wait' | 'audit')
  })

  // --- Saving ------------------------------------------------------------------------
  function save() {
    if (!playing || world.ended) return
    try {
      localStorage.setItem(SAVE, JSON.stringify(world))
    } catch {
      /* private mode */
    }
  }
  function loadSave(): World | null {
    try {
      const v = JSON.parse(localStorage.getItem(SAVE) ?? 'null')
      return isWorld(v) ? v : null
    } catch {
      return null
    }
  }
  function loadSettings() {
    try {
      return { warp: true, sound: true, ...JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') } as { warp: boolean; sound: boolean }
    } catch {
      return { warp: true, sound: true }
    }
  }
  function storeSettings() {
    try {
      localStorage.setItem(SETTINGS, JSON.stringify(settings))
    } catch {
      /* ignore */
    }
  }
  audio.setMuted(!settings.sound)

  // For automated playthroughs and debugging in the console.
  ;(window as unknown as { fbq: unknown }).fbq = {
    get world() {
      return world
    },
    get busy() {
      return busy || ui.busy() || scene.moving()
    },
    // Debug: fbq.goto('house6', 8, 7) jumps anywhere on the commute.
    goto(map: MapKey, x: number, y: number, dir: Dir = 2) {
      world = { ...world, map, x, y, dir, combat: null }
      scene.show(world, overlay(world), true)
      void audio.bgm(bgmFor(map))
      refresh()
    },
    give(form: FormId, n = 1) {
      world = { ...world, forms: { ...world.forms, [form]: world.forms[form] + n } }
      refresh()
    },
  }
}

function bgmFor(map: MapKey): string {
  return maps[map]?.bgm ?? ''
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function buildTouch(root: HTMLElement) {
  const t = document.createElement('div')
  t.className = 'c-touch'
  t.innerHTML = `<div class="c-pad">
      <span></span><button data-k="up" aria-label="Up">▲</button><span></span>
      <button data-k="left" aria-label="Left">◀</button><button data-k="use" aria-label="Use">●</button><button data-k="right" aria-label="Right">▶</button>
      <span></span><button data-k="down" aria-label="Down">▼</button><span></span>
    </div>
    <div class="c-acts">
      <button data-k="review">Review</button><button data-k="account">Account</button><button data-k="forms">Forms</button>
      <button data-k="wait">Be Fish</button><button data-k="audit">Audit</button><button data-k="menu">Menu</button>
    </div>`
  root.appendChild(t)
  return t
}
