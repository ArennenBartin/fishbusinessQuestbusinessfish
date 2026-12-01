// DOM windows drawn over the warped world: messages, choices, menus, readouts.
import { fishBase, forms, type FormId, type Line } from './content.ts'
import { fishPortrait, linePortrait, npcPortrait, setPortraitImage, type FishExpression, type Portrait } from './portraits.ts'
import './portraits.css'
import type { Audio } from './audio.ts'
import { DIALOGUE_RATE } from './dialogue.ts'

const SPEECH_WAIT_MS = 1800

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  parent?.appendChild(e)
  return e
}

export type Key = 'up' | 'down' | 'left' | 'right' | 'ok' | 'cancel'

// A vertical list that works with keys, mouse and touch.
class List {
  index = 0
  constructor(
    public root: HTMLElement,
    private items: { label: string; disabled?: boolean }[],
    private pick: (i: number) => void,
    private audio: Audio,
  ) {
    root.classList.add('c-list')
    root.replaceChildren()
    items.forEach((it, i) => {
      const b = el('button', '', root)
      b.textContent = it.label
      b.disabled = !!it.disabled
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        if (it.disabled) return
        this.index = i
        this.paint()
        this.pick(i)
      })
    })
    this.index = Math.max(0, items.findIndex((i) => !i.disabled))
    this.paint()
  }
  paint() {
    ;[...this.root.children].forEach((c, i) => c.classList.toggle('sel', i === this.index))
  }
  key(k: Key) {
    const n = this.items.length
    if (k === 'up' || k === 'down') {
      for (let s = 1; s <= n; s++) {
        const i = (this.index + (k === 'down' ? s : n - s)) % n
        if (!this.items[i].disabled) {
          this.index = i
          break
        }
      }
      this.audio.se('Cursor3', 0.6)
      this.paint()
    } else if (k === 'ok' && !this.items[this.index]?.disabled) {
      this.audio.se('Decision2', 0.6)
      this.pick(this.index)
    }
  }
}

export function createUi(stage: HTMLElement, audio: Audio, apronHummer = false) {
  const hud = el('div', 'c-win c-hud c-hidden', stage)
  hud.innerHTML = `<img class="c-mini" alt="Fish"><div class="c-bars">
    <span>HP</span><div class="c-bar hp"><i></i></div><span class="c-num" data-n="hp"></span>
    <span>MP</span><div class="c-bar mp"><i></i></div><span class="c-num" data-n="mp"></span>
    <span>TP</span><div class="c-bar tp"><i></i></div><span class="c-num" data-n="tp"></span></div>`
  const foe = el('div', 'c-win c-foe c-hidden', stage)
  const mini = hud.querySelector<HTMLImageElement>('.c-mini')!
  const foeFace = el('img', '', foe)
  const foeText = el('div', '', foe)
  const plate = el('div', 'c-win c-plate c-hidden', stage)
  const verbs = el('div', 'c-win c-verbs c-hidden', stage)
  const message = el('div', 'c-win c-message c-hidden', stage)
  const face = el('img', 'c-face', message)
  const text = el('div', 'c-text', message)
  const more = el('div', 'c-more', message)
  const choice = el('div', 'c-win c-choice c-hidden', stage)
  const menu = el('div', 'c-win c-menu c-hidden', stage)
  const panel = el('div', 'c-win c-panel c-hidden', stage)
  const card = el('div', 'c-card c-hidden', stage)

  let fieldMood: FishExpression = 'neutral'
  let speakingFish: Portrait | null = null
  let active: { key: (k: Key) => void } | null = null

  // --- Messages -----------------------------------------------------------------
  function say(line: Line): Promise<void> {
    return new Promise((resolve) => {
      message.classList.remove('c-hidden')
      const portrait = linePortrait(line, fieldMood, apronHummer)
      speakingFish = line.face === 'Actor1' ? portrait : null
      setPortraitImage(face, portrait)
      setPortraitImage(mini, speakingFish ?? fishPortrait(fieldMood))
      text.textContent = ''
      more.style.visibility = 'hidden'
      let i = 0
      let done = false
      let timer: number | undefined
      let waitForSpeech: number | undefined
      const speech = audio.speak(line)
      const chars = [...line.text]
      const finish = () => {
        if (timer === undefined) speech?.stop()
        window.clearTimeout(waitForSpeech)
        window.clearInterval(timer)
        text.textContent = line.text
        done = true
        more.style.visibility = 'visible'
      }
      const reveal = (seconds: number | null) => {
        if (done || timer !== undefined) return
        window.clearTimeout(waitForSpeech)
        if (!chars.length) return finish()
        const interval = seconds ? 33 / DIALOGUE_RATE : 33
        // Start with the voice and let longer readings carry the text reveal.
        const duration = Math.max(Math.ceil(chars.length / 2) * interval, (seconds ?? 0) * 800)
        const start = performance.now()
        timer = window.setInterval(() => {
          const next = seconds ? Math.ceil(chars.length * (performance.now() - start) / duration) : i + 2
          const end = Math.min(chars.length, next)
          if (!seconds && end % 4 < 2 && chars[end - 1]?.trim()) audio.blip()
          while (i < end) text.textContent += chars[i++]
          if (i >= chars.length) finish()
        }, interval)
      }
      active = {
        key(k) {
          if (k !== 'ok' && k !== 'cancel') return
          if (!done) return finish()
          speech?.stop()
          active = null
          speakingFish = null
          setPortraitImage(mini, fishPortrait(fieldMood))
          message.classList.add('c-hidden')
          resolve()
        },
      }
      if (speech) {
        const fallback = () => {
          speech.stop()
          reveal(null)
        }
        waitForSpeech = window.setTimeout(fallback, SPEECH_WAIT_MS)
        void speech.started.then(reveal, fallback)
      } else reveal(null)
    })
  }

  function ask(options: string[], keepMessage = true): Promise<number | null> {
    return new Promise((resolve) => {
      if (!keepMessage) message.classList.add('c-hidden')
      choice.classList.remove('c-hidden')
      const close = (v: number | null) => {
        choice.classList.add('c-hidden')
        active = null
        resolve(v)
      }
      const list = new List(choice, options.map((label) => ({ label })), (i) => close(i), audio)
      active = {
        key(k) {
          if (k === 'cancel') {
            audio.se('Cancel2', 0.6)
            close(null)
          } else list.key(k)
        },
      }
    })
  }

  // --- Menus --------------------------------------------------------------------
  function openMenu(items: { label: string; disabled?: boolean }[], onPick: (i: number) => void, onCancel: () => void, where = menu) {
    where.classList.remove('c-hidden')
    const list = new List(where, items, onPick, audio)
    active = {
      key(k) {
        if (k === 'cancel') {
          audio.se('Cancel2', 0.6)
          onCancel()
        } else list.key(k)
      },
    }
  }
  function closeMenus() {
    menu.classList.add('c-hidden')
    panel.classList.add('c-hidden')
    choice.classList.add('c-hidden')
    active = null
  }
  function showPanel(html: string) {
    panel.innerHTML = html
    panel.classList.remove('c-hidden')
  }
  function showStatus(html: string) {
    showPanel(html)
    const portrait = document.createElement('img')
    portrait.className = 'c-status-face'
    setPortraitImage(portrait, fishPortrait(fieldMood))
    panel.prepend(portrait)
  }
  function hidePanel() {
    panel.classList.add('c-hidden')
  }

  function formPanel(f: FormId, count: number) {
    showPanel(`<h2>${f} Form × ${count}</h2><p><span class="dim">In a fight:</span> ${forms[f].combat}</p><p><span class="dim">Anywhere:</span> ${forms[f].field}</p>`)
  }

  // --- Cards --------------------------------------------------------------------
  function showCard(html: string, options?: { label: string; disabled?: boolean }[], onPick?: (i: number) => void) {
    card.innerHTML = html
    card.classList.remove('c-hidden')
    if (options && onPick) {
      const holder = el('div', '', card)
      const list = new List(holder, options, onPick, audio)
      active = { key: (k) => list.key(k) }
    } else active = null
  }
  function hideCard() {
    card.classList.add('c-hidden')
    active = null
  }
  function shot(still: { image: string; caption: string }, ms: number): Promise<void> {
    return new Promise((resolve) => {
      showCard('')
      const image = el('img', 'c-opening-art', card)
      image.alt = still.caption
      image.src = `${import.meta.env.BASE_URL}commute/opening/${still.image}.webp`
      const caption = el('div', 'c-opening-caption', card)
      caption.textContent = still.caption
      const skip = el('button', 'c-opening-skip', card)
      skip.textContent = 'Next ›'
      let timer: number | undefined
      function done() {
        window.clearTimeout(timer)
        hideCard()
        resolve()
      }
      // Give slow connections the full reading time once the picture arrives.
      // The player can still advance immediately using touch, mouse, or keys.
      image.decode().catch(() => {}).then(() => {
        if (active === controls) timer = window.setTimeout(done, ms)
      })
      const controls = { key: (k: Key) => { if (k === 'ok' || k === 'cancel') done() } }
      active = controls
      skip.onclick = done
    })
  }

  // --- Field readouts -------------------------------------------------------------
  // maxHp, maxMp: Fish's at his level (the 3D game); the commute's own Fish is always level 1.
  function status(s: { hp: number; mp: number; tp: number; visible: boolean; expression?: FishExpression; maxHp?: number; maxMp?: number }) {
    fieldMood = s.expression ?? 'neutral'
    setPortraitImage(mini, speakingFish ?? fishPortrait(fieldMood))
    hud.classList.toggle('c-hidden', !s.visible)
    const set = (k: string, v: number, max: number) => {
      ;(hud.querySelector(`.c-bar.${k} i`) as HTMLElement).style.width = `${Math.round((100 * v) / max)}%`
      ;(hud.querySelector(`[data-n="${k}"]`) as HTMLElement).textContent = String(v)
    }
    set('hp', s.hp, s.maxHp ?? fishBase.hp)
    set('mp', s.mp, s.maxMp ?? fishBase.mp)
    set('tp', s.tp, 100)
  }
  function foePanel(html: string | null, npcId?: string) {
    foe.classList.toggle('c-hidden', !html)
    if (html) {
      foeText.innerHTML = html
      setPortraitImage(foeFace, npcPortrait(npcId, apronHummer))
    }
  }
  function nameplate(t: string) {
    plate.classList.toggle('c-hidden', !t)
    plate.textContent = t
  }
  function verbBar(items: { key: string; label: string; off?: boolean }[] | null) {
    verbs.classList.toggle('c-hidden', !items)
    if (items) verbs.innerHTML = items.map((v) => `<span class="${v.off ? 'off' : ''}"><b>${v.key}</b> ${v.label}</span>`).join('')
  }

  return {
    say,
    ask,
    shot,
    openMenu,
    closeMenus,
    showPanel,
    showStatus,
    hidePanel,
    formPanel,
    showCard,
    hideCard,
    status,
    foePanel,
    nameplate,
    verbBar,
    key(k: Key): boolean {
      if (!active) return false
      active.key(k)
      return true
    },
    busy: () => !!active,
    menuOpen: () => !menu.classList.contains('c-hidden') || !card.classList.contains('c-hidden'),
    messageOpen: () => !message.classList.contains('c-hidden'),
  }
}
export type Ui = ReturnType<typeof createUi>
