import { HEADER, defaultPull } from './pins'
import { BB, ROWS, holeId, isRail } from './layout'
import { Part, legNodes, LCD_PINS, KEYPAD_PINS } from './parts'

export interface Wire { id: string; a: string; b: string; color: string }
export interface Gpio { mode: 'IN' | 'OUT' | 'ALT'; value: 0 | 1; pud?: 'up' | 'down' | 'off' }
export type Level = 'H' | 'L' | null
export interface Hazard { level: 'danger' | 'warn'; msg: string; nodes?: string[] }
export interface EvalResult {
  leds: Record<string, { on: boolean; overcurrent: boolean }>
  seg7: Record<string, boolean[]> // a..g,dp
  lcdLevels: (0 | 1 | null)[] | null
  levelOf: (node: string) => Level
  netOf: (node: string) => string
  readBcm: (bcm: number) => { v: 0 | 1; floating: boolean }
  hazards: Hazard[]
}

class UF { p = new Map<string, string>(); f(x: string): string { let r = this.p.get(x) ?? x; if (r !== x) { r = this.f(r); this.p.set(x, r) } return r } u(a: string, b: string) { const x = this.f(a), y = this.f(b); if (x !== y) this.p.set(x, y) } }

export function evaluate(parts: Part[], wires: Wire[], gpio: Record<number, Gpio>, powered: boolean, pressed: Set<string>): EvalResult {
  const uf = new UF()
  // breadboard internal strips
  for (let c = 1; c <= BB.cols; c++) {
    for (const r of ['b', 'c', 'd', 'e']) uf.u(holeId(c, 'a'), holeId(c, r as any))
    for (const r of ['g', 'h', 'i', 'j']) uf.u(holeId(c, 'f'), holeId(c, r as any))
  }
  for (const r of ROWS.filter(isRail)) for (let c = 2; c <= BB.cols; c++) uf.u(holeId(1, r), holeId(c, r))
  for (const w of wires) uf.u(w.a, w.b)
  for (const p of parts) {
    const ln = legNodes(p)
    if (p.type === 'button' && pressed.has(p.id)) uf.u(ln[0].node, ln[1].node)
    if (p.type === 'seg7') uf.u(ln.find(l => l.name === 'com')!.node, ln.find(l => l.name === 'com2')!.node)
  }
  const keypad = parts.find(p => p.type === 'keypad')
  if (keypad) for (const k of pressed) if (k.startsWith('key:')) { const [, r, c] = k.split(':'); uf.u(`t:keypad:${r}`, `t:keypad:${4 + +c}`) }

  const hazards: Hazard[] = []
  type Src = { kind: string; phys: number }
  const srcs = new Map<string, Src[]>()
  if (powered) for (const h of HEADER) {
    let kind: string | null = h.kind === 'gpio' ? null : h.kind
    if (h.kind === 'gpio') { const g = gpio[h.bcm!]; if (g?.mode === 'OUT') kind = g.value ? 'hi' : 'lo' }
    const n = uf.f(`p:${h.phys}`)
    if (!srcs.has(n)) srcs.set(n, [])
    srcs.get(n)!.push({ kind: kind ?? 'in', phys: h.phys })
  }
  const strong = new Map<string, Level>()
  for (const [n, list] of srcs) {
    const k = new Set(list.map(s => s.kind)); const phys = list.map(s => `p:${s.phys}`)
    const hi = k.has('3v3') || k.has('5v') || k.has('hi'), lo = k.has('gnd') || k.has('lo')
    if ((k.has('3v3') || k.has('5v')) && k.has('gnd')) hazards.push({ level: 'danger', msg: 'Short circuit: a power pin is wired straight to GND.', nodes: phys })
    else if (hi && lo) hazards.push({ level: 'danger', msg: 'Two pins are fighting: one drives HIGH, the other LOW on the same wire.', nodes: phys })
    if (k.has('5v') && list.some(s => s.kind === 'hi' || s.kind === 'lo' || s.kind === 'in')) hazards.push({ level: 'danger', msg: '5 V is reaching a GPIO pin. GPIO is 3.3 V only — this destroys the pin.', nodes: phys })
    if (k.has('3v3') && k.has('5v')) hazards.push({ level: 'danger', msg: '3.3 V and 5 V rails are tied together.', nodes: phys })
    if (list.filter(s => s.kind === 'hi' || s.kind === 'lo').length > 1 && !(hi && lo)) hazards.push({ level: 'warn', msg: 'Two GPIO outputs share one wire. Never connect two pins together.', nodes: phys })
    strong.set(n, hi && !lo ? 'H' : lo && !hi ? 'L' : hi && lo ? 'L' : null)
  }
  // weak propagation through resistors
  const weak = new Map<string, Level>()
  const lvl = (n: string): Level => strong.get(n) ?? weak.get(n) ?? null
  const resistors = parts.filter(p => p.type === 'resistor').map(p => legNodes(p).map(l => uf.f(l.node)))
  for (let it = 0; it < 6; it++) for (const [a, b] of resistors) {
    if (lvl(a) && !lvl(b)) weak.set(b, lvl(a)); else if (lvl(b) && !lvl(a)) weak.set(a, lvl(b))
  }
  const levelOf = (node: string) => lvl(uf.f(node))
  const isStrong = (node: string) => strong.get(uf.f(node)) != null

  const leds: EvalResult['leds'] = {}
  for (const p of parts.filter(p => p.type === 'led')) {
    const [a, k] = legNodes(p).map(l => l.node)
    const on = levelOf(a) === 'H' && levelOf(k) === 'L'
    const over = on && isStrong(a) && isStrong(k)
    if (over) hazards.push({ level: 'danger', msg: 'LED has no series resistor — too much current for the LED and the GPIO pin.', nodes: [a, k] })
    leds[p.id] = { on, overcurrent: over }
  }
  const seg7: EvalResult['seg7'] = {}
  for (const p of parts.filter(p => p.type === 'seg7')) {
    const m = Object.fromEntries(legNodes(p).map(l => [l.name, l.node]))
    const comLow = levelOf(m.com) === 'L'
    seg7[p.id] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'].map(s => comLow && levelOf(m[s]) === 'H')
  }
  let lcdLevels: EvalResult['lcdLevels'] = null
  if (parts.some(p => p.type === 'lcd')) {
    lcdLevels = LCD_PINS.map((_, i) => { const l = levelOf(`t:lcd:${i}`); return l === 'H' ? 1 : l === 'L' ? 0 : null })
    if (levelOf('t:lcd:1') === 'H' && isStrong('t:lcd:1') && !srcs.get(uf.f('t:lcd:1'))?.some(s => s.kind === '5v')) hazards.push({ level: 'warn', msg: 'LCD VDD is not on 5 V — the HD44780 needs 5 V (pin 2 or 4).' })
  }
  void KEYPAD_PINS
  const readBcm = (bcm: number) => {
    const h = HEADER.find(x => x.bcm === bcm)!
    const n = uf.f(`p:${h.phys}`)
    const others = (srcs.get(n) ?? []).filter(s => s.phys !== h.phys && s.kind !== 'in')
    const hi = others.some(s => ['3v3', '5v', 'hi'].includes(s.kind)), lo = others.some(s => ['gnd', 'lo'].includes(s.kind))
    if (lo) return { v: 0 as const, floating: false }
    if (hi) return { v: 1 as const, floating: false }
    const w = weak.get(n); if (w) return { v: (w === 'H' ? 1 : 0) as 0 | 1, floating: false }
    const pud = gpio[bcm]?.pud ?? defaultPull(bcm)
    if (pud === 'off') return { v: 0 as const, floating: true }
    return { v: (pud === 'up' ? 1 : 0) as 0 | 1, floating: false }
  }
  const dedup = hazards.filter((h, i) => hazards.findIndex(x => x.msg === h.msg) === i)
  return { leds, seg7, lcdLevels, levelOf, netOf: n => uf.f(n), readBcm, hazards: dedup }
}
