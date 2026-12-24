import { holeId, holeXY, ROWS, Row, BB } from './layout'

export type PartType = 'led' | 'resistor' | 'button' | 'seg7' | 'lcd' | 'keypad'
export type PartPin = { col: number; row: Row }
export interface Part { id: string; type: PartType; col: number; row: Row; pins?: PartPin[]; flipped?: boolean; color?: string; ohms?: number }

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
    case 'led': {
      const pins = p.pins?.length === 2 ? p.pins : [{ col: p.col, row: r }, { col: p.col + 1, row: r }]
      return p.flipped ? [{ name: 'A', ...pins[1] }, { name: 'K', ...pins[0] }] : [{ name: 'A', ...pins[0] }, { name: 'K', ...pins[1] }]
    }
    case 'resistor': {
      const pins = p.pins?.length === 2 ? p.pins : [{ col: p.col, row: r }, { col: p.col + 4, row: r }]
      return [{ name: '1', ...pins[0] }, { name: '2', ...pins[1] }]
    }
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
  const all = legs(p)
  const valid = all.every(l => l.col >= 1 && l.col <= BB.cols && ROWS.includes(l.row)) && new Set(all.map(l => holeId(l.col, l.row))).size === all.length
  if (!valid || (p.type === 'seg7' && p.row !== 'e')) return false
  if ((p.type === 'led' || p.type === 'resistor') && p.pins?.length === 2) {
    const [a, b] = p.pins.map(pin => holeXY(pin.col, pin.row))
    const distance = Math.hypot(b.x - a.x, b.y - a.y)
    return distance >= (p.type === 'resistor' ? 44 : 15)
  }
  return true
}

export function partPins(p: Part): PartPin[] {
  if (p.pins?.length === 2) return p.pins
  if (p.type === 'led') return [{ col: p.col, row: p.row }, { col: p.col + 1, row: p.row }]
  if (p.type === 'resistor') return [{ col: p.col, row: p.row }, { col: p.col + 4, row: p.row }]
  return []
}

export function movePartTo(p: Part, col: number, row: Row): Part {
  if ((p.type !== 'led' && p.type !== 'resistor') || !p.pins?.length) return { ...p, col, row }
  const dy = holeXY(1, row).y - holeXY(1, p.row).y
  const pins = p.pins.map(pin => {
    const y = holeXY(1, pin.row).y + dy
    const nextRow = ROWS.reduce((best, r) => Math.abs(holeXY(1, r).y - y) < Math.abs(holeXY(1, best).y - y) ? r : best, ROWS[0])
    return { col: pin.col + col - p.col, row: nextRow }
  })
  return { ...p, col, row, pins }
}

export function moveTerminalPin(p: Part, name: string, col: number, row: Row): Part {
  if (p.type !== 'led' && p.type !== 'resistor') return p
  const pins = partPins(p).map(pin => ({ ...pin }))
  const i = p.type === 'led' ? (p.flipped ? (name === 'A' ? 1 : 0) : (name === 'A' ? 0 : 1)) : (name === '1' ? 0 : 1)
  if (!pins[i]) return p
  pins[i] = { col, row }
  return { ...p, col: pins[0].col, row: pins[0].row, pins }
}
export const LCD_PINS = ['VSS', 'VDD', 'VO', 'RS', 'RW', 'E', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'A', 'K']
export const KEYPAD_PINS = ['R1', 'R2', 'R3', 'R4', 'C1', 'C2', 'C3', 'C4']
export const KEYS = [['1', '2', '3', 'A'], ['4', '5', '6', 'B'], ['7', '8', '9', 'C'], ['*', '0', '#', 'D']]
