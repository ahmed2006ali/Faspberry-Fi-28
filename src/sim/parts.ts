import { holeId, ROWS, Row, BB } from './layout'

export type PartType = 'led' | 'resistor' | 'button' | 'seg7' | 'lcd' | 'keypad'
export interface Part { id: string; type: PartType; col: number; row: Row; flipped?: boolean; color?: string; ohms?: number }

export const PART_META: Record<PartType, { label: string; note: string; onBoard: boolean }> = {
  led: { label: 'LED 5 mm', note: 'Long leg = anode (+)', onBoard: true },
  resistor: { label: 'Resistor', note: '220 Ω – 330 Ω', onBoard: true },
  button: { label: 'Push button', note: 'Joins its legs while held', onBoard: true },
  seg7: { label: '7-segment', note: 'Common cathode, straddles gap', onBoard: true },
  lcd: { label: 'LCD 16×2', note: 'HD44780, 16-pin header', onBoard: false },
  keypad: { label: 'Keypad 4×4', note: 'R1–R4, C1–C4', onBoard: false },
}

/** leg offsets [dCol, row] relative to anchor; seg7 anchor must be row e */
export function legs(p: Part): { name: string; col: number; row: Row }[] {
  const r = p.row
  switch (p.type) {
    case 'led': { const l = [{ name: 'A', col: p.col, row: r }, { name: 'K', col: p.col + 1, row: r }]; return p.flipped ? [{ ...l[0], col: p.col + 1 }, { ...l[1], col: p.col }] : l }
    case 'resistor': return [{ name: '1', col: p.col, row: r }, { name: '2', col: p.col + 4, row: r }]
    case 'button': return [{ name: '1', col: p.col, row: r }, { name: '2', col: p.col + 2, row: r }]
    case 'seg7': {
      const top = ['g', 'f', 'com', 'a', 'b'], bot = ['e', 'd', 'com2', 'c', 'dp']
      return [...top.map((n, i) => ({ name: n, col: p.col + i, row: 'e' as Row })), ...bot.map((n, i) => ({ name: n, col: p.col + i, row: 'f' as Row }))]
    }
    default: return []
  }
}
export const legNodes = (p: Part) => legs(p).map(l => ({ name: l.name, node: holeId(l.col, l.row) }))
export function legsValid(p: Part) {
  return legs(p).every(l => l.col >= 1 && l.col <= BB.cols && ROWS.includes(l.row)) && (p.type !== 'seg7' || p.row === 'e')
}
export const LCD_PINS = ['VSS', 'VDD', 'VO', 'RS', 'RW', 'E', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'A', 'K']
export const KEYPAD_PINS = ['R1', 'R2', 'R3', 'R4', 'C1', 'C2', 'C3', 'C4']
export const KEYS = [['1', '2', '3', 'A'], ['4', '5', '6', 'B'], ['7', '8', '9', 'C'], ['*', '0', '#', 'D']]
