import { ClaseConDia } from '../types'

// Franjas base de 90 min (bloque de 80 + 10 de recreo): 08:00, 09:30, ... 18:30
export const BASE_SLOTS = ['08:00', '09:30', '11:00', '12:30', '14:00', '15:30', '17:00', '18:30']

export function hhmmToMin(s: string): number {
  const [h, m] = s.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function padHora(s: string): string {
  return s.length === 4 ? `0${s}` : s
}

// Une las franjas base con las horas de inicio reales, para que cualquier horario encaje
export function buildSlots(horario: Pick<ClaseConDia, 'hora_inicio'>[]): string[] {
  const set = new Set(BASE_SLOTS)
  for (const c of horario) set.add(padHora(c.hora_inicio))
  return Array.from(set).sort((a, b) => hhmmToMin(a) - hhmmToMin(b))
}

export function buildSlotMins(horario: Pick<ClaseConDia, 'hora_inicio'>[]): number[] {
  return buildSlots(horario).map(hhmmToMin)
}
