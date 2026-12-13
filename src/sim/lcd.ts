// Minimal HD44780 in 8-bit mode, latched on the falling edge of E.
export interface LcdState { ddram: number[]; addr: number; display: boolean; cursor: boolean; blink: boolean; inc: boolean; eightBit: boolean; twoLine: boolean; lastE: 0 | 1 | null; log: string[] }
export const lcdInit = (): LcdState => ({ ddram: Array(80).fill(32), addr: 0, display: false, cursor: false, blink: false, inc: true, eightBit: true, twoLine: false, lastE: null, log: [] })

export function lcdTick(s: LcdState, lv: (0 | 1 | null)[]): LcdState | null {
  const powered = lv[0] === 0 && lv[1] === 1
  if (!powered) return s.lastE === null ? null : lcdInit()
  const e = lv[5] ?? 0
  const prev = s.lastE
  if (prev === e) return null
  const n: LcdState = { ...s, lastE: e as 0 | 1 }
  if (prev === 1 && e === 0) {
    if (lv[4] === 1) return n // RW high = read, ignored
    let b = 0; for (let i = 0; i < 8; i++) if (lv[6 + i] === 1) b |= 1 << i
    const rs = lv[3] === 1
    n.ddram = [...s.ddram]
    const hex = '0x' + b.toString(16).padStart(2, '0').toUpperCase()
    if (rs) { n.ddram[n.addr % 80] = b; n.addr = (n.addr + (n.inc ? 1 : 79)) % 80; n.log = [...s.log.slice(-40), `DATA ${hex} '${String.fromCharCode(b)}'`] }
    else {
      n.log = [...s.log.slice(-40), `CMD  ${hex}`]
      if (b & 0x80) n.addr = b & 0x7f
      else if (b & 0x40) { /* CGRAM ignored */ }
      else if (b & 0x20) { n.eightBit = !!(b & 0x10); n.twoLine = !!(b & 0x08) }
      else if (b & 0x10) { if (!(b & 0x08)) n.addr = (n.addr + (b & 0x04 ? 1 : 79)) % 80 }
      else if (b & 0x08) { n.display = !!(b & 4); n.cursor = !!(b & 2); n.blink = !!(b & 1) }
      else if (b & 0x04) n.inc = !!(b & 2)
      else if (b & 0x02) n.addr = 0
      else if (b & 0x01) { n.ddram = Array(80).fill(32); n.addr = 0 }
    }
  }
  return n
}
export function lcdLines(s: LcdState): [string, string] {
  const row = (start: number) => s.ddram.slice(start, start + 16).map(c => (c >= 32 && c < 127 ? String.fromCharCode(c) : ' ')).join('')
  return [row(0), row(0x40)]
}
