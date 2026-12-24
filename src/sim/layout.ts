// Bench geometry (SVG user units). One pitch = 0.1" spacing.
export const PITCH = 16
export const VIEW = { w: 1500, h: 820 }
export const MM = PITCH / 2.54 // px per millimetre — the whole Pi is drawn to scale
export const PI = { x: 24, y: 40, w: 85 * (16 / 2.54), h: 56 * (16 / 2.54) }
let piRotation: 0 | 90 = 0
export const isPiRotated = () => piRotation === 90
export function rotatePi() { piRotation = piRotation === 0 ? 90 : 0; saveLayout() }
export const piTransform = () => piRotation === 90 ? `translate(${PI.x + PI.h} ${PI.y}) rotate(90) translate(${-PI.x} ${-PI.y})` : undefined
const orientPiPoint = (x: number, y: number) => piRotation === 90
  ? { x: PI.x + PI.h - (y - PI.y), y: PI.y + (x - PI.x) }
  : { x, y }
// Pin 1 sits 8 mm in from the left edge; the two rows are 2.23 mm and 4.77 mm from the top edge
export const HDR = { x: PI.x + 8 * (16 / 2.54), yEven: PI.y + 2.23 * (16 / 2.54), yOdd: PI.y + 4.77 * (16 / 2.54) }
export const headerXY = (phys: number) => {
  const i = Math.floor((phys - 1) / 2)
  return orientPiPoint(HDR.x + i * PITCH, phys % 2 ? HDR.yOdd : HDR.yEven)
}

export const BB = { x: 640, y: 40, cols: 30 }
export const ROWS = ['tp', 'tn', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'bp', 'bn'] as const
export type Row = typeof ROWS[number]
const ROW_Y: Record<Row, number> = { tp: 22, tn: 38, a: 72, b: 88, c: 104, d: 120, e: 136, f: 172, g: 188, h: 204, i: 220, j: 236, bp: 270, bn: 286 }
export const BB_W = 40 + BB.cols * PITCH + 16
export const BB_H = 306
export const holeXY = (col: number, row: Row) => ({ x: BB.x + 34 + (col - 1) * PITCH, y: BB.y + ROW_Y[row] })
export const holeId = (col: number, row: Row) => `h:${col}:${row}`
export const parseHole = (id: string) => { const [, c, r] = id.split(':'); return { col: +c, row: r as Row } }
export const isRail = (r: Row) => r.length === 2

// Off-board modules
// LCD sits above the Pi with its header on the bottom edge, facing the GPIO header
export const LCD_POS = { x: 50, y: -210 }
// Keypad sits above the Pi, its 8-pin connector facing the GPIO pins it uses
export const KEYPAD_POS = { x: 70, y: -372 }
export const lcdPinXY = (i: number) => ({ x: LCD_POS.x + 36 + i * PITCH, y: LCD_POS.y + 168 }) // i 0..15, under the module
export const keypadPinXY = (i: number) => ({ x: KEYPAD_POS.x + 72 + i * PITCH, y: KEYPAD_POS.y + 352 }) // i 0..7

export function nodeXY(id: string): { x: number; y: number } {
  const [k, a, b] = id.split(':')
  if (k === 'p') return headerXY(+a)
  if (k === 'h') return holeXY(+a, b as Row)
  if (k === 't') return a === 'lcd' ? lcdPinXY(+b) : keypadPinXY(+b)
  return { x: 0, y: 0 }
}
export function nearestHole(x: number, y: number) {
  let best: { col: number; row: Row; d: number } | null = null
  for (const row of ROWS) for (let col = 1; col <= BB.cols; col++) {
    const p = holeXY(col, row); const d = Math.hypot(p.x - x, p.y - y)
    if (!best || d < best.d) best = { col, row, d }
  }
  return best && best.d < 14 ? best : null
}

// ---- Movable modules: the Pi, breadboard, LCD and keypad can be dragged around the bench.
// Positions live in the objects above (mutated in place) so every pin/hole/wire follows instantly.
export type Mod = 'pi' | 'bb' | 'lcd' | 'keypad'
const DEFAULT_POS: Record<Mod, { x: number; y: number }> = { pi: { x: 24, y: 40 }, bb: { x: 640, y: 40 }, lcd: { x: 50, y: -210 }, keypad: { x: 70, y: -372 } }
const target = (m: Mod) => (m === 'pi' ? PI : m === 'bb' ? BB : m === 'lcd' ? LCD_POS : KEYPAD_POS)
export const modulePos = (m: Mod) => ({ x: target(m).x, y: target(m).y })
export function setModulePos(m: Mod, x: number, y: number) {
  const t = target(m); t.x = Math.round(x); t.y = Math.round(y)
  if (m === 'pi') { HDR.x = PI.x + 8 * MM; HDR.yEven = PI.y + 2.23 * MM; HDR.yOdd = PI.y + 4.77 * MM }
}
export function saveLayout() {
  try { localStorage.setItem('pibench.layout', JSON.stringify({ ...Object.fromEntries((Object.keys(DEFAULT_POS) as Mod[]).map(m => [m, modulePos(m)])), piRotation })) } catch { /* */ }
}
export function resetLayout() { for (const m of Object.keys(DEFAULT_POS) as Mod[]) setModulePos(m, DEFAULT_POS[m].x, DEFAULT_POS[m].y); piRotation = 0; saveLayout() }
export const isDefaultLayout = () => piRotation === 0 && (Object.keys(DEFAULT_POS) as Mod[]).every(m => { const p = modulePos(m); return p.x === DEFAULT_POS[m].x && p.y === DEFAULT_POS[m].y })
/** The simulator uses your saved layout; the homepage preview always uses the default one. */
export function applySavedLayout() {
  for (const m of Object.keys(DEFAULT_POS) as Mod[]) setModulePos(m, DEFAULT_POS[m].x, DEFAULT_POS[m].y)
  try {
    const saved = JSON.parse(localStorage.getItem('pibench.layout') || 'null')
    if (saved) {
      if (saved.piRotation === 90) piRotation = 90
      for (const m of Object.keys(DEFAULT_POS) as Mod[]) if (saved[m] && Number.isFinite(saved[m].x) && Number.isFinite(saved[m].y)) setModulePos(m, saved[m].x, saved[m].y)
    }
  } catch { /* */ }
}
export function applyDefaultLayout() { for (const m of Object.keys(DEFAULT_POS) as Mod[]) setModulePos(m, DEFAULT_POS[m].x, DEFAULT_POS[m].y); piRotation = 0 }
applySavedLayout()
