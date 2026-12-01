// The commute in 3D: title, the original opening, then home to the lobby doors in real time.
// Reuses the commute's windows, sound and screen warp.
import '../commute/commute.css'
import './set.css'
import { fishBase, GAME_NAME, openingShots, SCREEN_H, SCREEN_W, type FormId } from '../commute/content.ts'
import { createAudio } from '../commute/audio.ts'
import { CLEAR, createWarpClock } from '../commute/fx.ts'
import { fieldExpression, withSpeaker } from '../commute/portraits.ts'
import { createUi, type Key } from '../commute/ui.ts'
import { collectLunchPay, PAY, readout } from './cases.ts'
import { nextLevelAt, skillLevel } from './foes.ts'
import { BATTLE_BGM, BOSS_BGM, TITLE_BGM, opening, room as roomOf, roomBgm } from './maps.ts'
import { MARKER_DETAILS, questMarkers, type MarkerDetail } from './quests.ts'
import { BLURB, PRICES, STOCK } from './vending.ts'
import { stirFilingLines, stirNote } from './stirAudit.ts'
import { readPad } from './gamepad.ts'
import { turnInput } from './room.ts'
import { DT, FISH_SPEED, initPhysics, noInput, tasks, type Ev, type Input, type MovePace, type TaskId } from './sim.ts'
import { createView, warmModels, type FloorMarker, type View } from './view.ts'
import { DESK, isWorldSave, World, type CombatLesson } from './world.ts'

const SETTINGS = 'fbq.commute.settings'
const params = new URLSearchParams(location.search)
const crossingStart = params.get('crossing')
const streetStart = params.get('commute')
const streetPreview = streetStart === 'lane' || streetStart === 'parcel'
const atriumPreview = params.get('tower') === 'atrium'
const homePreview = params.get('home') === 'preview'
const afterLunch = params.get('checkpoint') === 'after-lunch'
const previewSlot = afterLunch ? 'after-lunch' : atriumPreview ? 'atrium' : streetPreview ? 'street' : crossingStart !== null ? 'crossing' : homePreview ? 'home' : null
const preview = previewSlot !== null
const SAVE = preview ? `fbq.set.${previewSlot}-preview` : 'fbq.set.v1'
const BUILD = import.meta.env.VITE_BUILD ?? 'dev build'

export async function startSet(root: HTMLElement) {
  root.className = 'commute set'
  root.replaceChildren()
  const stage = document.createElement('div')
  stage.className = 'c-stage'
  root.appendChild(stage)
  const fade = document.createElement('div')
  fade.className = 'c-fade'
  stage.append(fade) // The view's two canvases go in under it once it exists.
  const menuButton = document.createElement('button')
  menuButton.className = 's-menu'
  menuButton.textContent = 'Menu'
  stage.appendChild(menuButton)
  // The quick strip: hold Q (on a phone, the Skills button by Jump) to pause and pick a skill or a Form.
  const stamp = document.createElement('div')
  stamp.className = 's-stamp'
  stage.appendChild(stamp)
  const strip = document.createElement('div')
  strip.className = 'c-win s-strip c-hidden'
  const stripOn = document.createElement('div')
  stripOn.className = 's-strip-on c-hidden'
  stage.append(strip, stripOn)
  const touch = buildTouch(root)
  const tasksButton = touch.querySelector<HTMLButtonElement>('.s-skills')!

  const audio = createAudio()
  const ui = createUi(stage, audio, crossingStart === 'apron')
  const combatTip = document.createElement('div')
  combatTip.className = 'c-win s-combat-tip c-hidden'
  combatTip.setAttribute('role', 'status')
  stage.append(combatTip)
  const touchControls = matchMedia('(pointer: coarse)').matches
  const combatTips = {
    evade: 'When the red warning appears, move or jump clear.',
    review: `Hit it three times in a row (${touchControls ? 'tap Hit' : 'left-click'}). The third blow sends it flying and fills 10 TP.`,
    audit: touchControls ? 'Face the enemy. Tap Skills, then Audit (10 TP).'
      : 'Face the enemy. Hold Q, press 1 for Audit, then release Q (10 TP).',
  }
  const settings = loadSettings()
  const markerName: Record<MarkerDetail, string> = { doors: 'Doors', all: 'All', off: 'Off' }
  audio.setMuted(!settings.sound)
  const warpClock = createWarpClock(() => audio.spectrum())
  const applyWarp = () => view?.setWarp(settings.warp ? warpClock : null, CLEAR)

  let resizeView: ((width: number) => void) | undefined
  function fit() {
    // In landscape the controls float beside the game (fixed), so they take no height.
    const beside = getComputedStyle(touch).position === 'fixed'
    const touchH = touch.offsetParent && !beside ? touch.offsetHeight : 0
    const width = matchMedia('(pointer: fine)').matches ? Math.round(SCREEN_H * 16 / 9) : SCREEN_W
    stage.style.width = width + 'px'
    resizeView?.(width)
    const s = Math.min(window.innerWidth / width, (window.innerHeight - touchH) / SCREEN_H)
    stage.style.transform = `scale(${s})`
    stage.style.margin = `${(SCREEN_H * (s - 1)) / 2}px ${(width * (s - 1)) / 2}px`
  }
  window.addEventListener('resize', fit)
  fit()

  ui.showCard(`<h1>${GAME_NAME}</h1><div class="small">Loading…</div>`)
  await Promise.all([initPhysics(), document.fonts.load('22px Yoster')])
  const view: View = await createView(crossingStart === 'apron')
  resizeView = view.resize
  fit()
  stage.prepend(view.canvas, view.frame)
  applyWarp()
  view.setInk(settings.ink)
  let world = new World(1)
  // Behind the title. If it can't load, the title still works, and starting says why.
  if (afterLunch) {
    const cases = world.book.cases
    cases['pool-plant'] = {
      accepted: true, found: true, verified: true, filed: true, inventory: true,
      leads: ['swimmer'], finding: { answer: 'lives at the pool', basis: ['swimmer'] },
    }
    Object.assign(cases['out-to-lunch'], { accepted: true, lunchSeen: true, chairTested: true, filed: true, seenGuy: true })
    world.book.paid = ['pay:pool-plant', 'pay:out-to-lunch']
    world.book.balance = PAY['pool-plant'] + PAY['out-to-lunch']
    world.combatLesson = 'done'
    world.go(DESK.key, null)
    world.sim.debugPlaceFish(DESK.at)
    world.sim.fish.facing = { ...DESK.facing }
  } else if (atriumPreview) {
    world.go('lobby', null)
  } else if (streetPreview) {
    const parcel = streetStart === 'parcel'
    world.go(parcel ? 'fishland4' : 'fishland', null)
    world.sim.debugPlaceFish({ x: parcel ? 7.5 : 14.2, y: 0.12, z: parcel ? 8.8 : 13.1 })
  } else if (crossingStart !== null) {
    world.go('fishland2', null)
    const [x, z] = crossingStart === 'quay' ? [17, 15.3] : crossingStart === 'waiting' ? [28.5, 11.1] : [30, 24.2]
    world.sim.debugPlaceFish({ x, y: 0.16, z })
    world.sim.fish.facing = { x: 1, z: 0 }
  } else if (!homePreview) await view.load(world.sim).catch(() => {})
  let atTitle = false
  let running = false
  let travelling = false

  // --- Input ------------------------------------------------------------------------------
  const keys = new Set<string>()
  const pressed = { jump: false, use: false, hit: false, account: false }
  const stick = { x: 0, z: 0 }
  let touchJump = false
  let controllerHints = false
  let controller: ReturnType<typeof readPad> | null = null
  let controllerIndex = -1
  let repeatAt = 0
  let padJump = false
  let padEdges = 0
  let padAllowed = true
  const mouseAvailable = matchMedia('(any-pointer: fine)')
  let mouseInput = false
  let fieldWantedMouse = false
  let lockPending = false
  const wantsMouse = () => mouseInput && mouseAvailable.matches && document.hasFocus() &&
    running && !travelling && !ui.busy() && !stripOpen

  function captureMouse() {
    if (!wantsMouse() || document.pointerLockElement || lockPending || !view.canvas.requestPointerLock) return
    lockPending = true
    try {
      // Older browsers report completion only through pointerlockchange/error.
      const result = view.canvas.requestPointerLock()
      result?.catch(() => { lockPending = false })
    } catch { lockPending = false }
  }
  document.addEventListener('pointerlockerror', () => { lockPending = false })
  document.addEventListener('pointerlockchange', () => {
    lockPending = false
    if (document.pointerLockElement === view.canvas && !wantsMouse()) document.exitPointerLock()
  })
  function syncMouse() {
    const wanted = wantsMouse()
    if (wanted && !fieldWantedMouse) captureMouse()
    if (!wanted && document.pointerLockElement === view.canvas) document.exitPointerLock()
    fieldWantedMouse = wanted
  }
  stage.addEventListener('pointerdown', (e) => {
    mouseInput = e.pointerType === 'mouse'
    controllerHints = false
    if (atTitle) audio.unlock()
  }, true)
  touch.addEventListener('pointerdown', () => { controllerHints = false }, true)

  function pollController(now: number) {
    if (!padAllowed) return
    let device: Gamepad | undefined
    try {
      device = Array.from(navigator.getGamepads?.() ?? []).find((p): p is Gamepad =>
        !!p && p.connected && p.mapping === 'standard')
    } catch {
      padAllowed = false // Embedded hosts can disable gamepads through Permissions Policy.
    }
    if (!device || document.hidden || (!atTitle && !document.hasFocus())) {
      controller = null
      padEdges = 0
      padJump = false
      controllerHints = false
      controllerIndex = -1
      return
    }
    const previous = controllerIndex === device.index ? controller : null
    const state = readPad(device)
    controller = state
    controllerIndex = device.index
    const edges = state.buttons & ~(previous?.buttons ?? 0)
    const tap = (i: number) => !!(edges & (1 << i))
    if (edges || state.x || state.z) {
      controllerHints = true
      mouseInput = false
    }
    if (edges) audio.unlock()
    const nav = state.direction && (state.direction !== previous?.direction || now >= repeatAt)
      ? state.direction : null
    if (nav) repeatAt = now + (state.direction === previous?.direction ? 150 : 350)
    padJump = padJump && !!(state.buttons & 1)
    if (ui.busy() || stripOpen || travelling || !running) {
      padEdges = 0
      padJump = false
      if (ui.busy()) {
        if (tap(0) || (atTitle && tap(9))) ui.key('ok')
        else if (tap(1) || tap(9)) ui.key('cancel')
        else if (nav) ui.key(nav)
      } else if (stripOpen) {
        if (tap(1) || tap(4)) closeStrip()
        else if (tap(0)) useSlot(stripSel)
        else if (nav === 'left' || nav === 'right') {
          const count = slots().length
          pickSlot((stripSel + count + (nav === 'left' ? -1 : 1)) % count)
        }
      }
      return
    }
    if (tap(9)) return mainMenu()
    if (tap(4)) return openStrip(false)
    if (tap(5)) return formsMenu()
    padEdges |= edges & 15
    if (tap(0)) padJump = true
  }

  function takeInput(): Input {
    const k = (...c: string[]) => c.some((x) => keys.has(x))
    let mx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0)
    let mz = (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0)
    let pace: MovePace = 'jog'
    if (k('ShiftLeft', 'ShiftRight')) pace = 'walk'
    else if (k('AltLeft', 'AltRight')) pace = 'run'
    const keyboardMove = mx !== 0 || mz !== 0
    if (!keyboardMove && (stick.x || stick.z)) {
      const walkFraction = FISH_SPEED.walk / FISH_SPEED.run
      const scale = walkFraction + (1 - walkFraction) * Math.hypot(stick.x, stick.z)
      mx = stick.x * scale
      mz = stick.z * scale
      pace = 'run'
    }
    if (!keyboardMove && !stick.x && !stick.z && controller) {
      mx = controller.x
      mz = controller.z
      pace = 'run'
    }
    // In a round room the stick turns with the camera: right walks him round.
    const sim = world?.sim
    if (sim?.room.camera.centre) ({ mx, mz } = turnInput(sim.room, sim.fish.pos, mx, mz, FISH_SPEED[pace]))
    const input: Input = { ...noInput(), mx, mz, pace, keyboardMove, jumpHeld: k('Space') || touchJump || padJump,
      jump: pressed.jump || !!(padEdges & 1), use: pressed.use || !!(padEdges & 2),
      hit: pressed.hit || !!(padEdges & 4), account: pressed.account || !!(padEdges & 8) }
    padEdges = 0
    pressed.jump = pressed.use = pressed.hit = pressed.account = false
    return input
  }

  const uiKey = (code: string): Key | null => {
    if (code === 'ArrowUp' || code === 'KeyW') return 'up'
    if (code === 'ArrowDown' || code === 'KeyS') return 'down'
    if (code === 'ArrowLeft' || code === 'KeyA') return 'left'
    if (code === 'ArrowRight' || code === 'KeyD') return 'right'
    if (['Space', 'Enter', 'KeyE', 'KeyZ'].includes(code)) return 'ok'
    if (['Escape', 'KeyX', 'Backspace'].includes(code)) return 'cancel'
    return null
  }
  window.addEventListener('keydown', (e) => {
    controllerHints = false
    if (e.metaKey || e.ctrlKey) return
    mouseInput = true
    if (e.code !== 'Escape' && !e.repeat) captureMouse()
    audio.unlock()
    if (ui.busy()) {
      const k = uiKey(e.code)
      if (k && (!e.repeat || k === 'up' || k === 'down')) ui.key(k)
      if (k) e.preventDefault()
      keys.add(e.code)
      return
    }
    keys.add(e.code)
    if (!running) return
    if (stripOpen) {
      const n = e.code.match(/^(?:Digit|Numpad)([0-9])$/)
      if (n && slots()[(+n[1] + 9) % 10]) pickSlot((+n[1] + 9) % 10)
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') pickSlot((stripSel + slots().length - 1) % slots().length)
      if (e.code === 'ArrowRight' || e.code === 'KeyD') pickSlot((stripSel + 1) % slots().length)
      if ((e.code === 'Enter' || e.code === 'KeyE') && !e.repeat) useSlot(stripSel)
      if (e.code === 'Escape') closeStrip()
      e.preventDefault()
      return
    }
    if (e.code === 'KeyQ' && !e.repeat) return openStrip(true)
    if (!e.repeat) {
      if (e.code === 'Space') pressed.jump = true
      if (e.code === 'KeyE' || e.code === 'Enter') pressed.use = true
      if (e.code === 'KeyJ') pressed.hit = true
      if (e.code === 'KeyR') pressed.account = true
      if (e.code === 'KeyG') formsMenu()
      if (e.code === 'Escape') mainMenu()
    }
    if (e.code.startsWith('Arrow') || e.code.startsWith('Alt') || e.code === 'Space') e.preventDefault()
  })
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (e.code === 'KeyQ' && stripOpen && stripByKey) useSlot(stripSel)
  })
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') audio.unlock()
  }, { passive: true })
  window.addEventListener('blur', () => {
    keys.clear()
    stick.x = stick.z = 0
    touchJump = false
  })

  // Touch: a stick on the left, four labelled buttons on the right.
  const pad = touch.querySelector<HTMLElement>('.s-stick')!
  const knob = touch.querySelector<HTMLElement>('.s-knob')!
  let stickId: number | null = null
  const moveStick = (e: PointerEvent) => {
    const r = pad.getBoundingClientRect()
    const dx = e.clientX - (r.left + r.width / 2),
      dy = e.clientY - (r.top + r.height / 2)
    const max = r.width / 2
    const len = Math.hypot(dx, dy)
    const k = len > max ? max / len : 1
    stick.x = (dx * k) / max
    stick.z = (dy * k) / max
    if (Math.hypot(stick.x, stick.z) < 0.18) stick.x = stick.z = 0
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`
  }
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    audio.unlock()
    stickId = e.pointerId
    pad.setPointerCapture(e.pointerId)
    moveStick(e)
  })
  pad.addEventListener('pointermove', (e) => e.pointerId === stickId && moveStick(e))
  const endStick = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return
    stickId = null
    stick.x = stick.z = 0
    knob.style.transform = ''
  }
  pad.addEventListener('pointerup', endStick)
  pad.addEventListener('pointercancel', endStick)

  touch.addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-k]')
    if (!b) return
    e.preventDefault()
    audio.unlock()
    if (ui.busy()) {
      ui.key('ok')
      return
    }
    const k = b.dataset.k as keyof typeof pressed
    pressed[k] = true
    if (k === 'jump') {
      touchJump = true
      const up = () => {
        touchJump = false
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', up)
      }
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
    }
  })
  tasksButton.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    audio.unlock()
    if (stripOpen) closeStrip()
    else openStrip(false)
  })
  strip.addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')
    if (!b) return
    e.preventDefault()
    useSlot(+b.dataset.i!)
  })
  menuButton.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    audio.unlock()
    if (!ui.busy()) mainMenu()
  })
  stage.addEventListener('pointerdown', (e) => {
    if (ui.busy()) {
      if ((e.target as HTMLElement).closest('.c-message')) ui.key('ok')
      return
    }
    if (running && !travelling && !stripOpen && e.pointerType === 'mouse' && e.button === 0 &&
        (e.target === view.canvas || e.target === view.frame)) {
      audio.unlock()
      captureMouse()
      pressed.hit = true
    }
  })

  // --- Events from the rules ------------------------------------------------------------
  const lines: Extract<Ev, { t: 'say' }>[] = []
  let talking = false
  let inCombat = false
  let pendingDoor: { to: string; at: Extract<Ev, { t: 'door' }>['at'] } | null = null
  let pendingFall = false
  function handle(events: Ev[]) {
    for (const ev of events) {
      switch (ev.t) {
        case 'se':
          void audio.se(ev.name, ev.vol ?? 0.9, ev.pitch ?? 1)
          break
        case 'me':
          void audio.me(ev.name, ev.seconds)
          break
        case 'combat':
          inCombat = ev.kind !== null
          void audio.combat(ev.kind === 'boss' ? BOSS_BGM : ev.kind === 'battle' ? BATTLE_BGM : null)
          if (inCombat && !world.combatLesson) {
            world.combatLesson = 'evade'
            save()
          }
          break
        case 'review':
          break
        case 'pop':
          view.pop(ev.at, ev.text, ev.tone)
          break
        case 'fx':
          view.fx(ev.fx)
          break
        case 'shake':
          view.shake(ev.s)
          break
        case 'impact':
          // The game holds still for a moment on a blow: longer for a finisher, longest when a foe goes down.
          holdUntil = Math.max(holdUntil, performance.now() + HITSTOP_MS[Math.min(4, Math.max(1, ev.power))])
          break
        case 'step':
          audio.footstep(ev.water)
          break
        case 'say':
          lines.push(ev)
          break
        case 'door':
          pendingDoor = { to: ev.to, at: ev.at }
          break
        case 'fall':
          pendingFall = true
          break
        case 'case':
          // Evidence and filing are saved as they happen, so a reload can't lose them or pay twice.
          save()
          break
        case 'shop':
          // After this batch of events (a purchase's own sounds and pop) has played.
          queueMicrotask(shopMenu)
          break
        case 'filed':
          if (ev.task === 'audit') passCombatLesson('audit')
          // The warp flicks its colours for half a second.
          stage.classList.remove('s-filed', 's-stamped')
          void stage.offsetWidth
          stage.classList.add('s-filed')
          if (ev.stamp) {
            // The skill's stamp punches the screen, rubber-stamp style, and lifts away.
            stamp.textContent = ev.stamp
            stamp.style.setProperty('--tilt', `${Math.round(Math.random() * 14 - 10)}deg`)
            stage.classList.add('s-stamped')
          }
          break
      }
    }
    if (lines.length && !talking) void talk()
  }
  // Lines pause the room while they are on screen. Doors and falls wait for them.
  async function talk() {
    talking = true
    while (lines.length) {
      audio.preloadSpeech(lines.slice(0, 4).map(({ line }) => line), 4)
      const { line } = lines.shift()!
      // Whoever's line it is acts it out; whoever Fish is talking to listens.
      view.speaking(line.face === 'Actor1' ? 'fish' : (line.speaker ?? null), line.cue)
      if (line.cue === 'begone') {
        world.sim.begone()
        view.shake(3)
        void audio.se('Blow1', 0.9, 0.7)
      }
      if (line.cue === 'lunch-pay') {
        const amount = collectLunchPay(world.book)
        if (amount) {
          const pos = world.sim.fish.pos
          view.pop({ ...pos, y: pos.y + 1.8 }, `+${amount}$`, 'ledger')
          void audio.se('Item3')
        }
        save()
      }
      await ui.say(line)
      if (line.cue === 'stir-ending') {
        view.speaking(null)
        talking = false
        save()
        endShift()
        return
      }
    }
    view.speaking(null)
    world.sim.auditSeat = null
    talking = false
    afterLines()
  }
  function afterLines() {
    if (talking || travelling) return
    if (pendingFall) {
      pendingFall = false
      void fall()
    } else if (pendingDoor) {
      const d = pendingDoor
      pendingDoor = null
      void travel(d.to, d.at)
    }
  }

  // Hit-stop: no sim steps until this time (performance.now()). Presses made meanwhile still count.
  const HITSTOP_MS = [0, 34, 70, 105, 150]
  let holdUntil = 0
  const nextLesson = { evade: 'review', review: 'audit', audit: 'done' } as const
  function passCombatLesson(step: Exclude<CombatLesson, 'done'>) {
    if (!inCombat || world.combatLesson !== step) return
    world.combatLesson = nextLesson[step]
    if (world.combatLesson === 'done') {
      const pos = world.sim.fish.pos
      view.pop({ ...pos, y: pos.y + 1.7 }, 'Training complete', 'ledger')
    }
    save()
  }

  function stepRoom(input: Input) {
    const sim = world.sim
    const fish = sim.fish
    const reacting = inCombat && world.combatLesson === 'evade' && (input.mx || input.mz || input.jump)
      && fish.stun <= 0 && fish.knock.t <= 0
      && [...sim.npcs.values()].some((npc) => npc.hostile && npc.state === 'windup')
    const before = reacting ? { ...fish.pos } : null
    const hp = fish.hp
    sim.step(input)
    if (before && fish.hp === hp && (Math.hypot(fish.pos.x - before.x, fish.pos.z - before.z) > 0.025 || fish.pos.y - before.y > 0.025)) {
      passCombatLesson('evade')
    }
    // The second lesson is over once he has the TP for an Audit, however he came by it.
    if (fish.tp >= 10) passCombatLesson('review')
    handle(sim.drain())
  }

  // Draw the room Fish is now in. If it can't be loaded, say so rather than sit on a black screen.
  // While Fish is in a room, the rooms behind its doors are fetched (not decoded), so going
  // through one doesn't wait on the network. Started a moment after arriving.
  function warmNeighbours() {
    const here = world.sim.room
    const next = new Set<string>()
    for (const d of here.doors) next.add(d.to)
    for (const s of here.spots) if (s.becomesDoor) next.add(s.becomesDoor.to)
    const models: string[] = []
    for (const key of next) {
      try {
        const m = roomOf(key).model
        if (m && m !== here.model && !models.includes(m)) models.push(m)
      } catch {
        /* a door to a room that isn't built */
      }
    }
    setTimeout(() => {
      if (world.sim.room === here) void warmModels(models).catch(() => {})
    }, 900)
  }

  async function show() {
    try {
      await view.load(world.sim)
      warmNeighbours()
      return true
    } catch (e) {
      fade.classList.remove('on')
      travelling = false
      running = true
      handle([{ t: 'say', line: { face: '', text: `This room didn't load. Reload the page to try again. (${(e as Error).message})` } }])
      return false
    }
  }

  function preloadRoomBgm() {
    const room = world.sim.room
    const theme = roomBgm(room)
    const tracks = theme ? [theme] : []
    if (room.key === 'pool') tracks.push(BOSS_BGM)
    audio.preload(tracks.map((name) => `bgm/${name}.ogg`))
    return theme
  }

  async function travel(to: string, at: Extract<Ev, { t: 'door' }>['at']) {
    travelling = true
    fade.classList.add('on')
    await wait(200)
    world.go(to, at)
    inCombat = false
    const theme = preloadRoomBgm()
    if (!(await show())) return
    void audio.bgm(theme)
    lastHud = ''
    save()
    fade.classList.remove('on')
    await wait(120)
    travelling = false
  }

  async function fall() {
    travelling = true
    await wait(400)
    fade.classList.add('on')
    await wait(300)
    const woke = world.wakeUp()
    inCombat = false
    if (!(await show())) return
    void audio.bgm(roomBgm(world.sim.room))
    lastHud = ''
    fade.classList.remove('on')
    await wait(150)
    travelling = false
    handle(
      woke.at === 'home'
        ? [
            { t: 'say', line: { face: 'Actor1', text: '...' } },
            { t: 'say', line: { face: 'Actor1', text: 'Gotta walk to work again.' } },
          ]
        : [
            { t: 'say', line: { face: 'Actor1', text: '...' } },
            { t: 'say', line: { face: 'Actor1', text: 'Fish status: at desk. Somebody filed me back here.' } },
            ...(woke.fined ? [{ t: 'say' as const, line: { face: '', text: `*${woke.fined}$ has been deducted from your account*`, speaker: null } }] : []),
          ],
    )
    save()
  }

  // --- Readouts ----------------------------------------------------------------------------
  const labels = {
    use: touch.querySelector<HTMLElement>('[data-k="use"] span')!,
    hit: touch.querySelector<HTMLElement>('[data-k="hit"] span')!,
    account: touch.querySelector<HTMLElement>('[data-k="account"] span')!,
    jump: touch.querySelector<HTMLElement>('[data-k="jump"] span')!,
  }
  const useBtn = touch.querySelector<HTMLButtonElement>('[data-k="use"]')!
  let lastHud = ''
  type TutorialHint = { text: string; marker?: FloorMarker }

  function homeFormHint(sim: World['sim']): TutorialHint | null {
    if (sim.room.key !== 'home' || !sim.pickups.some((p) => p.id === 'home:med' && !p.taken)) return null
    const table = sim.props.get('home:table')
    const fridge = sim.room.pieces.find((p) => p.id === 'home:fridge')
    if (!table || table.gone || !fridge) return null
    const { x: width, z: depth } = table.spec.size
    const spot = { x: (fridge.min.x + fridge.max.x) / 2, y: fridge.min.y, z: fridge.max.z + depth / 2 }
    const bounds = sim.propBox(table)
    const at = table.body.translation()
    const inFront = Math.abs(at.x - spot.x) <= 0.4 && Math.abs(at.z - spot.z) <= 0.25
    if (!inFront) return {
      text: 'MED-5 is on the fridge. Walk into the table from the door side to push it onto the floor mark.',
      marker: { at: spot, width, depth },
    }
    const f = sim.fish
    const onTable = Math.abs(f.pos.y - bounds.max.y) < 0.12
      && f.pos.x >= bounds.min.x && f.pos.x <= bounds.max.x
      && f.pos.z >= bounds.min.z && f.pos.z <= bounds.max.z
    return { text: onTable ? 'Face the fridge and jump across to the MED-5.' : 'Face the table and jump onto it.' }
  }

  function tutorialHint(): TutorialHint | null {
    if (!running || travelling || ui.busy()) return null
    const sim = world.sim
    const lesson = inCombat ? world.combatLesson : undefined
    if (controllerHints && lesson === 'review') return { text: 'Hit it three times in a row (X / □). The third blow sends it flying and fills 10 TP.' }
    if (controllerHints && lesson === 'audit') return { text: 'Face the enemy. Open Skills with LB / L1, select Audit, and confirm with A / × (10 TP).' }
    return lesson && lesson !== 'done' ? { text: combatTips[lesson] } : homeFormHint(sim)
  }

  function hud(hint: TutorialHint | null) {
    const sim = world.sim
    const f = sim.fish
    const v = sim.verbs()
    const foe = sim.focusFoe()
    const foeLine = foe ? `${foe.known ? `${foe.place.name} · ${foe.hp}/${foe.maxHp} HP` : `${foe.place.name} · not on record`}<br><span class="next">Next: ${sim.intentOf(foe)}</span>` : null
    // Room 702's Inventory: its listing is the bar, each line struck through as it goes.
    const card = sim.inventoryCard()
    const foeHtml = card
      ? `<span class="s-listing"><b>ROOM 702</b>${card.map((l) => (l.struck ? `<s>${l.text}</s>` : `<span>${l.text}</span>`)).join('')}</span>${foeLine ? `<br>${foeLine}` : ''}`
      : foeLine
    // Guy's desk: the bar is the attendance score, and whether the chair has anyone clocked in.
    const score = sim.attendanceCard()
    const scoreHtml = score ? `<span class="s-listing"><b>GUY’S DESK</b><span>ATTENDANCE SCORE: ${score.score}</span><span>${score.present ? 'CHAIR AT DESK · GUY: PRESENT' : 'CHAIR AWAY · GUY: ABSENT'}</span></span>${foe ? `<br><span class="next">Next: ${sim.intentOf(foe)}</span>` : ''}` : null
    const talkingNow = ui.messageOpen()
    const hold = sim.stirHold
    const tip = hold && !talkingNow ? (hold.gripped
      ? hold.beat >= 3
        ? 'He has stopped pulling. Ease off. Stay with him.'
        : `He pulls; lean the other way, along the arrow · box ${hold.beat + 1} of 3`
      : hold.freed
        ? `He pulled free! Catch him again · ${controllerHints ? 'B / ○' : touchControls ? 'Tap Use' : 'E'} beside him`
        : `Catch him before the gate · ${controllerHints ? 'B / ○' : touchControls ? 'Tap Use' : 'E'} beside him`) : hint?.text ?? ''
    if (combatTip.textContent !== tip) combatTip.textContent = tip
    combatTip.classList.toggle('c-hidden', !tip)
    combatTip.classList.toggle('s-tip-low', !!hint && !stripOpen
      && view.tutorialTipOverlaps(sim, foe, touchControls ? 122 : 108))
    const st = sim.stats
    const expression = fieldExpression(f.hp / st.hp, f.mp / st.mp, !!foe, f.invuln > 0)
    const key = [f.hp, f.mp, f.tp, st.level, expression, foe?.id, v.use, v.hit, v.account, v.jump, scoreHtml ?? foeHtml, sim.describe(), talkingNow, stripOpen, stripSel, controllerHints].join('|')
    if (key === lastHud) return
    lastHud = key
    ui.status({ hp: f.hp, mp: f.mp, tp: f.tp, visible: true, expression, maxHp: st.hp, maxMp: st.mp })
    ui.foePanel(scoreHtml ?? foeHtml, foe?.id)
    ui.nameplate(talkingNow || stripOpen ? '' : sim.describe())
    ui.verbBar(
      talkingNow
        ? null
        : stripOpen
          ? [
              { key: controllerHints ? '← →' : '1–8', label: 'Pick' },
              { key: controllerHints ? 'A / ×' : stripByKey ? 'Release Q' : 'Tap', label: 'Use' },
              { key: controllerHints ? 'B / ○' : 'Esc', label: 'Cancel' },
            ]
          : [
            { key: controllerHints ? 'A / ×' : 'Space', label: v.jump },
            { key: controllerHints ? 'B / ○' : 'E', label: v.use ?? 'Use', off: !v.use },
            { key: controllerHints ? 'X / □' : 'LMB', label: v.hit },
            { key: controllerHints ? 'Y / △' : 'R', label: v.account },
            { key: controllerHints ? 'LB / L1' : 'Q', label: 'Skills · Forms' },
            { key: controllerHints ? 'Menu' : 'Esc', label: 'Menu' },
          ],
    )
    labels.use.textContent = v.use ?? '—'
    useBtn.classList.toggle('off', !v.use)
    labels.hit.textContent = v.hit
    labels.account.textContent = v.account
    labels.jump.textContent = v.jump
  }

  let speechFocus: string | null = null
  function warmFocusedSpeech(sim: typeof world.sim) {
    const target = sim.target
    const focus = target ? `${sim.room.key}/${target.kind}/${target.id}` : null
    if (focus === speechFocus) return
    speechFocus = focus
    if (!target) return
    const source = target.kind === 'npc' ? sim.npcs.get(target.id)?.place
      : target.kind === 'spot' ? sim.spots.get(target.id)?.spot : undefined
    if (!source) return
    const speaker = 'speaker' in source ? source.speaker ?? target.id : target.id
    const likelyReplies = [...source.talk.slice(0, 2), ...source.known?.slice(0, 1) ?? [], ...source.account.slice(0, 1)]
    audio.preloadSpeech(likelyReplies.map((line) => withSpeaker(line, speaker)), 4)
  }

  // --- The quick strip ------------------------------------------------------------------------
  type Slot = { kind: 'task'; id: TaskId } | { kind: 'form'; id: FormId }
  const FORM_ORDER: FormId[] = ['MED-5', 'ART-f', 'DEF-a2', 'DEF-b2', 'MED-p']
  // The skills Fish has learned so far (foes.ts), then the Forms.
  const learnedTasks = () => (Object.keys(tasks) as TaskId[]).filter((id) => world.sim.stats.level >= skillLevel[id])
  const slots = (): Slot[] => [...learnedTasks().map((id) => ({ kind: 'task' as const, id })), ...FORM_ORDER.map((id) => ({ kind: 'form' as const, id }))]
  let stripOpen = false,
    stripByKey = false,
    stripSel = 0
  function openStrip(byKey: boolean) {
    if (!running || travelling || ui.busy() || stripOpen) return
    stripOpen = true
    stripByKey = byKey
    stage.classList.add('s-paused')
    drawStrip()
  }
  function closeStrip() {
    stripOpen = false
    world.sim.preview = null
    stage.classList.remove('s-paused')
    strip.classList.add('c-hidden')
    stripOn.classList.add('c-hidden')
    lastHud = ''
  }
  function pickSlot(i: number) {
    stripSel = i
    drawStrip()
  }
  function useSlot(i: number) {
    const s = slots()[i]
    closeStrip()
    if (!s) return
    const sim = world.sim
    if (s.kind === 'task') sim.task(s.id)
    else if (sim.forms[s.id] > 0) sim.fileForm(s.id, !sim.target)
    handle(sim.drain())
  }
  function drawStrip() {
    const sim = world.sim
    const list = slots()
    const cell = (s: Slot, i: number) => {
      const sel = i === stripSel ? ' sel' : ''
      if (s.kind === 'task') {
        const k = tasks[s.id]
        const no = sim.taskBlocked(s.id)
        return `<button class="s-slot${sel}${no ? ' no' : ''}" data-i="${i}"><b>${(i + 1) % 10}</b> ${k.name}<small>${k.tp ? `${k.tp} TP` : `${k.mp} MP`}</small></button>`
      }
      const n = sim.forms[s.id]
      return `<button class="s-slot${sel}${n ? '' : ' no'}" data-i="${i}"><b>${(i + 1) % 10}</b> ${s.id}<small>× ${n}</small></button>`
    }
    const split = learnedTasks().length
    strip.innerHTML = list.map((s, i) => (i === split ? '<span class="s-sep"></span>' : '') + cell(s, i)).join('')
    strip.classList.remove('c-hidden')
    const s = list[stripSel]
    const why = s.kind === 'task' ? sim.taskBlocked(s.id) : sim.forms[s.id] ? null : 'none left'
    const on = s.kind === 'task' && s.id === 'audit' ? '' : `on ${sim.target ? sim.targetName(true) || 'what is in front' : 'Fish'}`
    stripOn.textContent = [s.kind === 'task' ? tasks[s.id].about : on, why].filter(Boolean).join(' · ')
    stripOn.classList.remove('c-hidden')
    sim.preview = s.kind === 'task' ? sim.taskAim(s.id) : null
    lastHud = ''
  }

  // --- Menus ---------------------------------------------------------------------------------
  function formsMenu() {
    if (ui.busy() || !running) return
    const sim = world.sim
    const owned = (Object.keys(sim.forms) as FormId[]).filter((f) => sim.forms[f] > 0)
    if (!owned.length) return handle([{ t: 'say', line: { face: 'Actor1', text: 'No Forms. I should find a printer.' } }])
    const show = (i: number) => ui.formPanel(owned[i], sim.forms[owned[i]])
    ui.openMenu(
      owned.map((f) => ({ label: `${f} ×${sim.forms[f]}` })),
      (i) => {
        const f = owned[i]
        const front = sim.target ? `File on ${sim.targetName(true) || 'what is in front'}` : 'Nothing in front'
        ui.openMenu(
          [{ label: 'File on Fish' }, { label: front, disabled: !sim.target }, { label: 'Cancel' }],
          (j) => {
            ui.closeMenus()
            if (j === 2) return
            sim.fileForm(f, j === 0)
            handle(sim.drain())
          },
          () => ui.closeMenus(),
        )
        show(i)
      },
      () => ui.closeMenus(),
    )
    show(0)
  }

  // A Forms machine's window (vending.ts): what it sells, for how much, against Fish's balance.
  // Buying keeps the window open for another; a purchase he can't afford closes it with a line.
  function shopMenu() {
    if (ui.busy() || !running) return
    const sim = world.sim
    const rows = STOCK.map((f) => `<li><b>${f}</b> · ${PRICES[f]}$ <span class="dim">(have ${sim.forms[f]})</span><br><span class="dim">${BLURB[f]}</span></li>`).join('')
    ui.openMenu(
      [...STOCK.map((f) => ({ label: `${f} · ${PRICES[f]}$`, disabled: false })), { label: 'Leave', disabled: false }],
      (i) => {
        ui.closeMenus()
        if (i >= STOCK.length) return
        const ok = sim.buy(STOCK[i])
        handle(sim.drain())
        if (ok) shopMenu()
      },
      () => ui.closeMenus(),
    )
    ui.showPanel(`<h2>Forms machine · ${sim.book.balance}$ to spend</h2><ul>${rows}</ul>`)
  }

  function mainMenu() {
    if (ui.busy() || !running) return
    const items = ['Case', 'Forms', 'Ledger', 'Status', 'Controls', 'Save', `Quest markers: ${markerName[settings.quests]}`, `Screen warp: ${settings.warp ? 'On' : 'Off'}`, `Ink lines: ${settings.ink ? 'On' : 'Off'}`, `Sound: ${settings.sound ? 'On' : 'Off'}`, 'Title']
    ui.openMenu(
      items.map((label) => ({ label })),
      (i) => {
        const item = items[i]
        if (item === 'Forms') {
          ui.closeMenus()
          formsMenu()
        } else if (item === 'Case') casePanel()
        else if (item === 'Ledger') ledger()
        else if (item === 'Status') statusPanel()
        else if (item === 'Controls') controls()
        else if (item === 'Save') {
          save()
          ui.showPanel('<h2>Saved</h2><p>The commute is saved in this browser.</p>')
        } else if (item.startsWith('Quest markers')) {
          settings.quests = MARKER_DETAILS[(MARKER_DETAILS.indexOf(settings.quests) + 1) % MARKER_DETAILS.length]
          storeSettings()
          ui.closeMenus()
          mainMenu()
        } else if (item.startsWith('Screen warp')) {
          settings.warp = !settings.warp
          storeSettings()
          applyWarp()
          ui.closeMenus()
          mainMenu()
        } else if (item.startsWith('Ink lines')) {
          settings.ink = !settings.ink
          storeSettings()
          view.setInk(settings.ink)
          ui.closeMenus()
          mainMenu()
        } else if (item.startsWith('Sound')) {
          settings.sound = !settings.sound
          storeSettings()
          audio.setMuted(!settings.sound)
          ui.closeMenus()
          mainMenu()
        } else if (item === 'Title') {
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
    const names = world.sim.ledger.map((id) => `<li>${id === 'fish' ? 'Fishbusinessman (man)' : id.replace(/[:-][a-z]*\d+$/i, '').replace(/[:-]/g, ' · ')}</li>`)
    ui.showPanel(`<h2>Ledger · ${names.length} accounted for</h2>${names.length ? `<ul>${names.join('')}</ul>` : '<p class="dim">Nothing on record yet. Face something and use Account.</p>'}`)
  }
  // The open case: its question, what Fish knows, and whether it's ready to file. No waypoints.
  function casePanel() {
    const r = readout(world.book)
    if (!r) return ui.showPanel(`<h2>Case</h2><p class="dim">No case open. The in-tray is on Fish's desk, in the central office.</p>`)
    const known = r.known.map((k) => `<li${k.done ? '' : ' class="dim"'}>${k.done ? '✓ ' : ''}${k.text}</li>`).join('')
    ui.showPanel(`<h2>Case · ${r.title}</h2><p>${r.question}</p><ul>${known}</ul><p>${r.filing}</p>`)
  }
  function statusPanel() {
    const f = world.sim.fish
    const st = world.sim.stats
    const next = nextLevelAt(st.level)
    const skills = learnedTasks().map((id) => tasks[id].name).join(' · ')
    ui.showStatus(`<h2>Fishbusinessman</h2><p>Accountant · Lv ${st.level} · ${f.exp} EXP${next ? ` · next level at ${next}` : ' · top level'}</p><p>HP ${f.hp}/${st.hp} · MP ${f.mp}/${st.mp} · TP ${f.tp}/100</p><p>ATK ${st.atk} · DEF ${st.def} · MAT ${st.mat} · MDF ${st.mdf}</p><p>Skills: ${skills}</p><p>Account balance: ${world.book.balance}$</p>`)
  }
  function controls() {
    ui.showPanel(`<h2>Controls</h2>
      <p>WASD / arrows · jog. Hold Shift to walk or Alt / Option to run. Space · jump (hold for higher).</p>
      <p>E · use what is in front: talk, lift, put down, print, listen. On something not on record, E accounts for it.</p>
      <p>Left click or J · hit what Fish is facing. The same control throws a held object.</p>
      <p>Controller · left stick to move, farther to run. D-pad also moves. A / × jumps, B / ○ uses, X / □ hits, and Y / △ accounts.</p>
      <p>LB / L1 opens Skills, RB / R1 opens Forms, and Menu / Options pauses. In menus, use the stick or D-pad, A / × to confirm, and B / ○ to go back.</p>
      <p>R · account. G · Forms. Esc · menu.</p>
      <p class="dim">The bar at the bottom always says what each key will do right now. White dots show where a hit or throw will carry something. Red hatching is where someone is about to hit: get out, or jump.</p>`)
  }

  // --- Title, opening, ending ---------------------------------------------------------------------
  function hideField() {
    running = false
    lastHud = ''
    combatTip.classList.add('c-hidden')
    ui.status({ hp: 0, mp: 0, tp: 0, visible: false })
    ui.foePanel(null)
    ui.nameplate('')
    ui.verbBar(null)
  }

  function endShift() {
    hideField()
    void audio.bgm('light-in-my-heart')
    ui.showCard(
      `<section class="s-final-file" aria-label="Stir’s filed account">
         <figure class="s-final-photo"><img src="${import.meta.env.BASE_URL}commute/portraits/stir-ending.png" alt="Stir in his purple cap and blue jacket"><figcaption>Stir &nbsp;·&nbsp; Spirits Garden</figcaption></figure>
         <div class="s-final-page"><div class="s-final-record">Moon Tower &nbsp;/&nbsp; Reverse of statement</div>
           <h1>The End</h1>
           <blockquote>“${stirNote}”<cite>— Stir</cite></blockquote>
           <div class="s-final-signoff"><span>Filed by Fish</span><b>Filed</b></div>
         </div>
       </section>`,
      [{ label: 'Return to title' }], title,
    )
    fit()
  }

  function title() {
    atTitle = true
    hideField()
    void audio.bgm(TITLE_BGM)
    const saved = loadSave()
    const finished = saved && 'book' in saved && saved.book?.cases?.stir?.filed
    ui.showCard(
      `<h1>${GAME_NAME}</h1><div class="small dim">${BUILD}</div><p class="small">Controller · D-pad to choose · A / × or Start to select</p>`,
      [
        { label: 'New Game' },
        { label: finished ? 'View ending' : 'Continue', disabled: !saved },
      ],
      (i) => {
        audio.unlock()
        if (i === 0) void begin(new World((Math.random() * 2 ** 32) >>> 0), true)
        if (i === 1 && saved) void begin(new World(1, saved), false)
      },
    )
    fit()
  }

  async function begin(w: World, fresh: boolean) {
    atTitle = false
    ui.hideCard()
    world = w
    inCombat = false
    if (fresh) audio.preloadSpeech(opening.monologue, 4)
    // Decode the sound effects now, so the first use of each doesn't hitch.
    audio.preload(['Attack3', 'Blow1', 'Blow3', 'Knock', 'Push', 'Crash', 'Damage4', 'Equip1', 'Book1', 'Buzzer3', 'Move1', 'Item3', 'Collapse1', 'Recovery', 'walk_sound1', 'fish-jump', 'review-hit', 'water-splash'].map((n) => `se/${n}.ogg`))
    audio.preload([`bgm/${BATTLE_BGM}.ogg`])
    const theme = preloadRoomBgm()
    if (!(await show())) return
    if (fresh) {
      void audio.bgm('intro')
      for (const s of openingShots) await ui.shot(s, 2600)
      for (let i = 0; i < opening.monologue.length; i++) {
        audio.preloadSpeech(opening.monologue.slice(i, i + 4), 4)
        await ui.say(opening.monologue[i])
      }
    }
    void audio.bgm(theme)
    running = true
    save()
    if (world.book.cases.stir.filed) handle(stirFilingLines().map(line => ({ t: 'say', line })))
  }

  // --- Loop ---------------------------------------------------------------------------------------
  let last = performance.now(),
    acc = 0
  // Keeping it smooth: when frames keep arriving late, the 3D world is drawn with fewer pixels
  // (1.25, then 1, 0.75, and 0.5). Late means slower than the display's own pace, whatever that is,
  // so a phone holding itself to 30 a second in low power isn't taken for a slow one.
  const pace = { frames: 0, late: 0, refresh: Infinity }
  function keepPace(gap: number) {
    if (document.hidden || gap > 250 || gap < 4) return // A load or a tab switch, not the GPU.
    // The display's pace: the quickest frame yet (title and menus count), let drift a little
    // slower in case the display itself changed.
    pace.refresh = Math.min(pace.refresh, gap)
    if (!running || travelling) return
    pace.frames++
    if (gap > Math.max(pace.refresh * 1.6, 22)) pace.late++ // A missed frame; 60 a second on a 120 one is fine.
    if (pace.frames < 90) return
    if (pace.late > pace.frames * 0.25 && pace.refresh < 40) {
      const k = view.drawScale
    if (k > 0.5) view.setDrawScale(Math.max(0.5, k - 0.25))
    }
    pace.refresh *= 1.01
    pace.frames = pace.late = 0
  }
  let lastBetween = 1
  function frame(now: number) {
    pollController(now)
    keepPace(now - last)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    let between = 1 // How far into the next sim step this frame falls (1 when paused).
    if (running && !travelling && !ui.busy() && !stripOpen && now < holdUntil) {
      // Held on a blow: the picture stays exactly where it was.
      between = lastBetween
    } else if (running && !travelling && !ui.busy() && !stripOpen) {
      acc += dt
      while (acc >= DT) {
        stepRoom(takeInput())
        acc -= DT
        if (ui.busy() || pendingDoor || pendingFall) {
          acc = 0
          break
        }
      }
      if (!talking) afterLines()
      between = lastBetween = acc / DT
    } else acc = 0
    view.sync(world.sim, now, dt, between)
    if (running && !travelling && !talking) warmFocusedSpeech(world.sim)
    const hint = tutorialHint()
    const guidance = settings.quests !== 'off' && running && !travelling && !stripOpen && !ui.busy() && !inCombat
    view.render(world.sim, now, hint?.marker, guidance ? questMarkers(world.sim, settings.quests) : [])
    syncMouse()
    if (running) hud(hint)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  if (params.get('ending') === 'preview') endShift()
  else if (preview) await begin(world, false)
  else title()

  // --- Saving -------------------------------------------------------------------------------------
  function save() {
    if (!running) return
    try {
      localStorage.setItem(SAVE, JSON.stringify(world.save()))
    } catch {
      /* private mode */
    }
  }
  function loadSave() {
    try {
      const v = JSON.parse(localStorage.getItem(SAVE) ?? 'null')
      return isWorldSave(v) ? v : null
    } catch {
      return null
    }
  }
  type Settings = { warp: boolean; sound: boolean; ink: boolean; quests: MarkerDetail }
  function loadSettings(): Settings {
    const fresh: Settings = { warp: true, sound: true, ink: true, quests: 'doors' }
    try {
      const saved = { ...fresh, ...JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') }
      // Markers used to be on or off: on now means doors, the default.
      const q: unknown = saved.quests
      saved.quests = q === false ? 'off' : MARKER_DETAILS.includes(q as MarkerDetail) ? q : 'doors'
      return saved
    } catch {
      return fresh
    }
  }
  function storeSettings() {
    try {
      localStorage.setItem(SETTINGS, JSON.stringify(settings))
    } catch {
      /* private mode */
    }
  }

  // For automated playthroughs and the console.
  ;(window as unknown as { fbqSet: unknown }).fbqSet = {
    get sim() {
      return world.sim
    },
    get world() {
      return world
    },
    view,
    get busy() {
      return ui.busy() || travelling
    },
    // Jump to any room; with x and z, Fish is put exactly there rather than at the door.
    async go(to: string, x?: number, z?: number) {
      await travel(to, null)
      // Dropped from above, so he lands on whatever is there (a ledge, a terrace) rather than inside it.
      if (x !== undefined && z !== undefined) world.sim.debugPlaceFish({ x, y: 3.6, z })
    },
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function buildTouch(root: HTMLElement) {
  const t = document.createElement('div')
  t.className = 'c-touch s-touch'
  t.innerHTML = `<div class="s-stick" aria-label="Move"><div class="s-knob"></div></div>
    <div class="s-acts">
      <button data-k="account"><b>Account</b><span>Account self</span></button>
      <button data-k="use"><b>Use</b><span>—</span></button>
      <button data-k="hit"><b>Hit</b><span>Hit</span></button>
      <button data-k="jump" class="s-jump"><b>Jump</b><span>Jump</span></button>
      <button class="s-skills"><b>Skills</b><span>and Forms</span></button>
    </div>`
  root.appendChild(t)
  return t
}
