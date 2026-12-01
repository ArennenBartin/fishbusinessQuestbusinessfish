import { residentArt, setResidents } from '../set/residents.ts'
import type { Line } from './content.ts'

export type FishExpression = 'neutral' | 'pleased' | 'skeptical' | 'startled' | 'worried' | 'hurt' | 'determined' | 'weary'
export type Portrait = { file: string; label: string }

// Event IDs stay distinct even when several residents share one original sprite or the same line.
const speakers: Record<string, [file: string, label: string]> = {
  'fishland:11': ['laundry', 'Walk voice'],
  'fishland:24': ['hum-violet', 'The face that hums'],
  'fishland:12': ['doorman', 'Door voice'],
  'fishland:6': ['clerk', 'Watchers'],
  'fishland:4': ['morning', 'Morning voice'],
  'fishland:17': ['hum-pink', 'Hummers'],
  'fishland2:19': ['hummer-classic', 'Hummers'],
  'fishland2:18': ['waiting', 'Waiting figure'],
  'fishland2:17': ['fornow', 'For now'],
  'fishland2:16': ['garden', 'Garden figure'],
  'fishland2:12': ['crossing-neighbor', 'Neighbor'],
  'fishland2:15': ['crossing-soul', 'Soul'],
  'fishland3:4': ['big-face', 'The big face'],
  'fishland4:3': ['giver', 'Lone hummer'],
  'fishland4:gift': ['receiver', 'Neighbour'],
  'house1:2': ['resident-normal', 'Resident'],
  'house2:2': ['resident-sensing', 'Resident'],
  'house4:2': ['resident-host', 'Resident'],
  'house5:2': ['resident-tower', 'Resident'],
  'house6:2': ['uhh', 'Uhh'],
  uhh: ['uhh', 'Uhh'],
}

// Every Eye shares one face, and every Hand (src/set/encounters.ts places them).
const FOE_FACE = /:(eye|hand):\d+$/

export function npcPortrait(id?: string | null, apron = false): Portrait | null {
  const foe = id?.match(FOE_FACE)
  if (foe) return { file: 'npcs/foes/' + foe[1], label: foe[1] === 'eye' ? 'Eye' : 'Hand' }
  const resident = id && setResidents[id]
  if (id && resident) return { file: 'npcs/' + residentArt(id), label: resident.name }
  const speaker = id && speakers[id]
  if (!speaker) return null
  const [file, label] = speaker
  return { file: 'npcs/' + (apron && id === 'fishland2:19' ? 'hummer-apron' : file), label }
}

export function fishPortrait(expression: FishExpression): Portrait {
  return { file: 'fish/' + expression, label: 'Fish, ' + expression }
}

export function portraitUrl(portrait: Portrait): string {
  return `${import.meta.env.BASE_URL}commute/portraits/${portrait.file}.webp`
}

// Carry the reacting character with the line even if Fish has turned away by the time it plays.
export function withSpeaker(line: Line, speaker?: string): Line {
  if (!speaker || line.face || line.speaker !== undefined) return line
  return { ...line, speaker }
}

const readings: Record<string, FishExpression> = {
  'Yeah, man!': 'pleased',
  'Yeah, man.': 'skeptical',
  'Thanks, man.': 'pleased',
  'I enjoy my routine. Commute is nice.': 'pleased',
  'Caught it.': 'startled',
  'Status: door.': 'startled',
  'It\'s classified as "empty".': 'skeptical',
  '...Probably.': 'skeptical',
  'Question mark accounted.': 'skeptical',
  'Still man.': 'skeptical',
  'That classification is accurate.': 'skeptical',
  'If I did, that other accountant...': 'worried',
  'They would probably find a way to get me fired.': 'worried',
  "Hey, man. I'm ok. Just been thinking some more lately.": 'worried',
  "Sorry. Didn't mean to put that all on you.": 'worried',
  "It's not like I have much to lose outside of work anyway...": 'weary',
  "But my man life isn't where it should be.": 'weary',
  'Gotta walk to work again.': 'weary',
  'But I like to be useful. I like to be productive.': 'determined',
  "I can't stop going to work though.": 'determined',
  'Status is unaccounted for. I will account.': 'determined',
  // The pool plant's case (src/set/cases.ts).
  'morning.': 'weary',
  'Yes. I could stretch legs.': 'pleased',
  'This is not Room 702.': 'skeptical',
  'It is wearing a swim ring.': 'skeptical',
  'Being here is not living here.': 'skeptical',
  'Not ready to file.': 'worried',
  'I should see it myself before I file.': 'determined',
  'Residence: established.': 'determined',
  'Residence: corroborated.': 'pleased',
  'Yes manager, I will do more field accounting.': 'determined',
  'In-tray: empty. For now.': 'weary',
  // Out to Lunch (src/set/outToLunch.ts).
  'His skin... so smooth...': 'startled',
  'I wish I could wear it.': 'pleased',
  'He wants me to audit him. Against himself.': 'skeptical',
  'I haven’t done anything yet.': 'startled',
  'For a second there, I was top accountant.': 'pleased',
  'You could’ve just let it count.': 'skeptical',
}

export function linePortrait(line: Line, field: FishExpression = 'neutral', apron = false): Portrait | null {
  if (line.face === 'Actor1') return fishPortrait(readings[line.text] ?? field)
  return npcPortrait(line.speaker, apron)
}

export function fieldExpression(hpFraction: number, mpFraction: number, fighting: boolean, hurt = false): FishExpression {
  if (hurt || hpFraction <= 0.25) return 'hurt'
  if (hpFraction < 0.5) return 'worried'
  if (fighting) return 'determined'
  if (mpFraction < 0.2) return 'weary'
  return 'neutral'
}

export function setPortraitImage(image: HTMLImageElement, portrait: Portrait | null) {
  image.hidden = !portrait
  if (!portrait) {
    image.removeAttribute('src')
    image.alt = ''
    return
  }
  const src = portraitUrl(portrait)
  if (image.getAttribute('src') !== src) image.setAttribute('src', src)
  image.alt = portrait.label
}
