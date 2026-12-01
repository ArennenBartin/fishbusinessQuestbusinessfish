import { businessStaff } from './business.ts'
import { towerGuests } from './tower.ts'

export const setResidents = { ...towerGuests, ...businessStaff }

// The walk sheet and dialogue portrait share a stem for each placed character.
export function residentArt(id: string): string {
  const area = businessStaff[id] ? 'business' : 'tower'
  return area + '/' + id.replace(':', '-')
}
