import type { Line } from './content.ts'
import recordings from './dialogue-clips.json' with { type: 'json' }

export const DIALOGUE_RATE = 1.15
const recorded = new Set<string>(recordings)
const npcEffects = [
  { frequency: 610, boost: 6, delay: 0.031, wet: 0.43, speed: 4.2, depth: 0.009 },
  { frequency: 940, boost: -5, delay: 0.057, wet: 0.49, speed: 2.7, depth: 0.014 },
  { frequency: 1380, boost: 5, delay: 0.022, wet: 0.38, speed: 7.3, depth: 0.007 },
  { frequency: 440, boost: 6, delay: 0.103, wet: 0.36, speed: 1.9, depth: 0.012 },
  { frequency: 1760, boost: -5, delay: 0.039, wet: 0.50, speed: 5.6, depth: 0.010 },
  { frequency: 1080, boost: 4, delay: 0.072, wet: 0.44, speed: 3.3, depth: 0.015 },
]

function hashText(text: string) {
  let hash = 2166136261
  for (const c of text) hash = Math.imul(hash ^ c.codePointAt(0)!, 16777619)
  return hash >>> 0
}

// Each NPC uses three treatments drawn from the bank. The cast recording stays the same
// while repeat encounters cycle through that speaker's effects.
export function npcSpeechEffect(speaker: string, take: number) {
  const seed = hashText(speaker)
  const stride = seed & 8 ? 1 : 2
  return npcEffects[(seed + (take % 3) * stride) % npcEffects.length]
}

export function speechSpeaker(line: Line) {
  return line.face === 'Actor1' ? 'fish' : line.speaker || null
}

export function speechText(line: Line) {
  const text = line.text.trim().replace(/\s+/g, ' ')
  if (!/[\p{L}\p{N}]/u.test(text)) return null
  if (/^\*.*\*$/.test(text)) {
    if (/humm/i.test(text)) return 'Hmmmm.'
    if (/^\*yawn\*$/i.test(text)) return 'Ahhh.'
    return null
  }
  if (/^[—–]/.test(text)) return null
  return text
}

export function speechKey(line: Line) {
  const speaker = speechSpeaker(line)
  const text = speechText(line)
  if (!speaker || !text) return null
  return hashText(speaker + '\n' + text).toString(36)
}

export function speechClip(line: Line) {
  const key = speechKey(line)
  return key && recorded.has(key) ? `dialogue/${key}.mp3` : null
}
