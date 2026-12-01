// Directions follow the ordinary doors. Optional discoveries (including the face's
// secret chamber) never become a required shortcut to work.
//
// How much they say is the player's choice (the menu's Quest markers). 'doors', the default, leads
// to the rooms and to what a case names (the plant, Stir, the listing, Fish's desk) but never to a
// lead: which witness to ask or which thing to read is the player's to work out. 'all' marks the
// leads too; 'off' marks nothing.
import { correctionDue, inventoryDue, outToLunch, poolPlant } from './cases.ts'
import { WALL_LISTING } from './inventory.ts'
import { room } from './maps.ts'
import { STIR } from './stirAudit.ts'
import type { Box, Door, V3 } from './room.ts'
import type { Sim } from './sim.ts'

export type QuestMarker = { at: V3; label: string; lead?: true } // lead: evidence; marked only in 'all'.
export type MarkerDetail = 'doors' | 'all' | 'off'
export const MARKER_DETAILS: MarkerDetail[] = ['doors', 'all', 'off']
const exits = new Map<string, Door | null>()

function nextExit(from: string, destination: string): Door | null {
  const key = from + '/' + destination
  const cached = exits.get(key)
  if (cached !== undefined) return cached
  const seen = new Set([from])
  const queue = room(from).doors.map(door => ({ to: door.to, first: door }))
  let result: Door | null = null
  for (let i = 0; i < queue.length; i++) {
    const { to, first } = queue[i]
    if (to === destination) {
      result = first
      break
    }
    if (seen.has(to)) continue
    seen.add(to)
    for (const door of room(to).doors) queue.push({ to: door.to, first })
  }
  exits.set(key, result)
  return result
}

function above(box: Box, y: number): V3 {
  return { x: (box.min.x + box.max.x) / 2, y, z: (box.min.z + box.max.z) / 2 }
}

function exitMarker(sim: Sim, destination: string, label: string): QuestMarker[] {
  const door = nextExit(sim.room.key, destination)
  if (!door) return []
  if (sim.room.key === 'lobby' && door.to === 'pool') label = 'Pool · first gallery'
  if (sim.room.key === 'lobby' && door.to === 'diner') label = 'Diner · first gallery'
  if (destination === 'garden' && sim.room.key === 'lobby') label = 'Guest corridor · third gallery'
  if (door.to === 'garden') label = '703 · Spirits Garden'
  return [{ label, at: above(door.box, door.box.min.y + 1.65) }]
}

function deskMarker(sim: Sim, label: string): QuestMarker[] {
  const desk = sim.room.pieces.find(p => p.id === poolPlant.desk)
  return desk ? [{ label, at: above(desk, desk.max.y + 0.35) }] : []
}

function lunchMarkers(sim: Sim): QuestMarker[] {
  const c = sim.book.cases['out-to-lunch']
  if (c.trayChecked) {
    const report = sim.book.cases.stir
    if (report.filed) return []
    if (report.heard) {
      return sim.room.key === 'office' ? deskMarker(sim, 'File Stir’s account') : exitMarker(sim, 'office', 'Return to file')
    }
    if (sim.room.key !== 'garden') return exitMarker(sim, 'garden', 'To the Spirits Garden')
    if (sim.stirHold) return []
    const stir = sim.npcs.get(STIR)
    return stir ? [{ at: { ...stir.pos, y: stir.pos.y + stir.half * 2 + 0.25 }, label: report.introduced ? 'Stay with Stir' : 'Speak to the new arrival' }] : []
  }
  if (c.filed) {
    const label = c.awaitingPay ? 'Collect pay' : 'Check empty tray'
    return sim.room.key === 'office' ? deskMarker(sim, label) : exitMarker(sim, 'office', label)
  }
  if (correctionDue(c)) {
    // Both findings in: the correction is entered at Guy's desk, which starts the fight.
    if (sim.room.key !== 'office') return exitMarker(sim, 'office', 'Guy’s desk')
    if (sim.attendance) return []
    const desk = sim.room.pieces.find(p => p.id === outToLunch.desk)
    return desk ? [{ label: 'Enter the correction', at: above(desk, desk.max.y + 0.75) }] : []
  }
  if (!c.accepted || (c.lunchSeen && c.chairTested)) {
    const label = c.accepted ? 'File correction' : 'Read Guy’s request'
    return sim.room.key === 'office' ? deskMarker(sim, label) : exitMarker(sim, 'office', label)
  }

  const markers: QuestMarker[] = []
  if (!c.chairTested) {
    if (sim.room.key === 'office') {
      const chair = sim.props.get(outToLunch.chair)
      const seat = chair && sim.lunchChairAtDesk() ? sim.propBox(chair) : sim.room.pieces.find(p => p.id === outToLunch.desk)
      if (seat) markers.push({ label: 'Try Guy’s chair', at: above(seat, seat.max.y + 0.25), lead: true })
    } else markers.push(...exitMarker(sim, 'office', 'Guy’s desk'))
  }
  if (!c.lunchSeen) {
    if (sim.room.key === 'diner') {
      const guy = sim.npcs.get(outToLunch.guy)
      if (guy && guy.state !== 'gone') markers.push({ label: 'Catch Guy at lunch', at: { ...guy.pos, y: guy.pos.y + 1.86 }, lead: true })
      const counter = sim.room.spots.find(s => s.id === outToLunch.lunch)
      if (counter) markers.push({ label: 'Check lunch', at: above(counter.box, counter.box.max.y + 0.25), lead: true })
    } else {
      const [diner] = exitMarker(sim, 'diner', 'To the diner')
      const first = markers[0]
      if (first && diner && first.at.x === diner.at.x && first.at.y === diner.at.y && first.at.z === diner.at.z) {
        first.label = 'Out to Lunch'
      } else if (diner) markers.push(diner)
    }
  }
  return markers
}

export function questMarkers(sim: Sim, detail: MarkerDetail = 'doors'): QuestMarker[] {
  if (detail === 'off') return []
  const all = allMarkers(sim)
  return detail === 'all' ? all : all.filter(m => !m.lead)
}

function allMarkers(sim: Sim): QuestMarker[] {
  const c = sim.book.cases['pool-plant']
  if (c.filed) return lunchMarkers(sim)
  // Room 702 still lists the plant on the porch: up to check on its listing, which starts the fight.
  if (c.accepted && inventoryDue(c)) {
    if (sim.room.key !== 'porch') return exitMarker(sim, 'porch', 'Check on Room 702')
    const listing = sim.inventory ? undefined : sim.props.get(WALL_LISTING)
    if (!listing) return [] // The fight is on: no markers over it.
    const b = sim.propBox(listing)
    return [{ label: 'Check the listing', at: above(b, b.max.y + 0.25) }]
  }
  const destination = c.accepted && !(c.found && c.verified) ? 'pool' : 'office'
  if (sim.room.key !== destination) return exitMarker(sim, destination, destination === 'pool' ? 'To the pool' : c.accepted ? 'Return to file' : 'To work')
  if (destination === 'office') return deskMarker(sim, c.accepted ? 'File case' : 'Check in-tray')
  const markers: QuestMarker[] = []
  const prop = sim.props.get(c.found ? poolPlant.bucket : poolPlant.plant)
  if (prop && !prop.gone) {
    const b = sim.propBox(prop)
    markers.push(c.found ? { label: 'Account bucket', at: above(b, b.max.y + 0.25), lead: true } : { label: 'Examine plant', at: above(b, b.max.y + 0.25) })
  }
  if (c.found) {
    const n = sim.npcs.get(poolPlant.swimmer)
    if (n && n.state !== 'gone') markers.push({ label: 'Ask swimmer', at: { ...n.pos, y: n.pos.y + n.half * 2 + 0.25 }, lead: true })
  }
  return markers
}
