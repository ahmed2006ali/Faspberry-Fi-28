import { create } from 'zustand'
import { Part, legNodes, legsValid, movePartTo, moveTerminalPin } from './parts'
import { Wire, Gpio, evaluate, EvalResult } from './circuit'
import { LcdState, lcdInit, lcdTick } from './lcd'

export const WIRE_COLORS = ['#d9412b', '#1f1f1f', '#e8a33a', '#2f7de1', '#3fa34d', '#f2f2ee', '#9056c9', '#e2c42f']
let uid = 0; const nid = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`

type Snap = { parts: Part[]; wires: Wire[] }
interface Toast { id: number; kind: 'danger' | 'warn' | 'info'; msg: string }
interface BenchState {
  parts: Part[]; wires: Wire[]; powered: boolean; booting: boolean
  gpio: Record<number, Gpio>; pressed: Set<string>; lcd: LcdState
  wireColor: string; pending: string | null; selected: string | null
  ledToggles: Record<string, number>; segFrames: string[]
  toasts: Toast[]; result: EvalResult; running: string | null; activeLab: string | null; build: 'none' | 'ok' | 'error'; highSince: Record<number, number>; stuckRows: string[]; runStartedAt: number
  // actions
  recompute(): void
  addPart(p: Omit<Part, 'id'>): string | null
  movePart(id: string, col: number, row: Part['row']): boolean
  moveTerminal(id: string, name: string, col: number, row: Part['row']): boolean
  updatePart(id: string, patch: Partial<Part>): void
  remove(id: string): void
  clickNode(node: string): void
  setPower(on: boolean): void
  setGpio(bcm: number, g: Partial<Gpio>): void
  resetGpio(): void
  press(key: string, down: boolean): void
  load(parts: Part[], wires: Omit<Wire, 'id'>[]): void
  clear(): void
  past: Snap[]; future: Snap[]
  snap(): void
  undo(): void
  redo(): void
  toast(kind: Toast['kind'], msg: string): void
  usedNodes(): Set<string>
}

const saved = (() => { try { return JSON.parse(localStorage.getItem('pibench.bench') || 'null') } catch { return null } })()
const persist = (s: { parts: Part[]; wires: Wire[] }) => { try { localStorage.setItem('pibench.bench', JSON.stringify({ parts: s.parts, wires: s.wires })) } catch { /* ignore */ } }

export const useBench = create<BenchState>((set, get) => ({
  parts: saved?.parts ?? [], wires: saved?.wires ?? [], powered: false, booting: false,
  gpio: {}, pressed: new Set(), lcd: lcdInit(), wireColor: WIRE_COLORS[0], pending: null, selected: null,
  ledToggles: {}, segFrames: [], toasts: [], running: null, activeLab: null, build: 'none', highSince: {}, stuckRows: [], runStartedAt: 0,
  result: evaluate(saved?.parts ?? [], saved?.wires ?? [], {}, false, new Set()),

  past: [], future: [],
  // Undo history for the bench: call snap() right before any change to parts or wires
  snap() { const s = get(); set({ past: [...s.past.slice(-99), { parts: s.parts, wires: s.wires }], future: [] }) },
  undo() {
    const s = get(); const prev = s.past[s.past.length - 1]; if (!prev) return
    set({ parts: prev.parts, wires: prev.wires, past: s.past.slice(0, -1), future: [...s.future, { parts: s.parts, wires: s.wires }], pending: null, selected: null })
    persist(get()); get().recompute()
  },
  redo() {
    const s = get(); const next = s.future[s.future.length - 1]; if (!next) return
    set({ parts: next.parts, wires: next.wires, future: s.future.slice(0, -1), past: [...s.past, { parts: s.parts, wires: s.wires }], pending: null, selected: null })
    persist(get()); get().recompute()
  },
  recompute() {
    const s = get()
    const r = evaluate(s.parts, s.wires, s.gpio, s.powered, s.pressed)
    const ledToggles = { ...s.ledToggles }
    for (const id in r.leds) if (s.result.leds[id] && s.result.leds[id].on !== r.leds[id].on) ledToggles[id] = (ledToggles[id] ?? 0) + 1
    let segFrames = s.segFrames
    for (const id in r.seg7) { const f = r.seg7[id].map(Number).join(''); if (segFrames[segFrames.length - 1]?.split('|')[0] !== f) segFrames = [...segFrames.slice(-400), `${f}|${performance.now()}`] }
    let lcd = s.lcd
    if (r.lcdLevels) { const n = lcdTick(lcd, r.lcdLevels); if (n) lcd = n }
    for (const h of r.hazards) if (!s.result.hazards.some(x => x.msg === h.msg)) get().toast(h.level, h.msg)
    set({ result: r, ledToggles, segFrames, lcd })
  },
  usedNodes() {
    const s = get(); const u = new Set<string>()
    s.wires.forEach(w => { if (!w.a.startsWith('h:') || true) { u.add(w.a); u.add(w.b) } })
    s.parts.forEach(p => legNodes(p).forEach(l => u.add(l.node)))
    return u
  },
  addPart(p) {
    const s = get()
    if ((p.type === 'lcd' || p.type === 'keypad') && s.parts.some(x => x.type === p.type)) { get().toast('info', 'Only one of those fits on the bench.'); return null }
    const part = { ...p, id: nid(p.type) } as Part
    if (p.type !== 'lcd' && p.type !== 'keypad') {
      const used = get().usedNodes()
      if (!legsValid(part) || legNodes(part).some(l => used.has(l.node))) return null
    }
    if (s.powered) get().toast('warn', 'Power OFF before adding parts — unplug the Pi first.')
    get().snap(); set({ parts: [...s.parts, part], selected: part.id }); persist(get()); get().recompute(); return part.id
  },
  movePart(id, col, row) {
    const s = get(); const p = s.parts.find(x => x.id === id); if (!p) return false
    const np = movePartTo(p, col, row)
    const used = new Set<string>(); s.wires.forEach(w => { used.add(w.a); used.add(w.b) }); s.parts.filter(x => x.id !== id).forEach(x => legNodes(x).forEach(l => used.add(l.node)))
    if (!legsValid(np) || legNodes(np).some(l => used.has(l.node))) return false
    if (s.powered) get().toast('warn', 'You are re-plugging while the Pi is powered.')
    get().snap(); set({ parts: s.parts.map(x => (x.id === id ? np : x)) }); persist(get()); get().recompute(); return true
  },
  moveTerminal(id, name, col, row) {
    const s = get(); const p = s.parts.find(x => x.id === id); if (!p) return false
    const old = legNodes(p).find(l => l.name === name)?.node
    const target = `h:${col}:${row}`
    if (old === target) return true
    const np = moveTerminalPin(p, name, col, row)
    const used = new Set<string>()
    s.wires.forEach(w => { used.add(w.a); used.add(w.b) })
    s.parts.filter(x => x.id !== id).forEach(x => legNodes(x).forEach(l => used.add(l.node)))
    if (!legsValid(np) || used.has(target)) return false
    if (s.powered) get().toast('warn', 'You are re-plugging while the Pi is powered.')
    get().snap(); set({ parts: s.parts.map(x => (x.id === id ? np : x)) }); persist(get()); get().recompute(); return true
  },
  updatePart(id, patch) { get().snap(); set({ parts: get().parts.map(x => (x.id === id ? { ...x, ...patch } : x)) }); persist(get()); get().recompute() },
  remove(id) {
    get().snap()
    const s = get()
    const p = s.parts.find(x => x.id === id)
    let wires = s.wires.filter(w => w.id !== id)
    if (p && (p.type === 'lcd' || p.type === 'keypad')) wires = wires.filter(w => !w.a.startsWith(`t:${p.type}`) && !w.b.startsWith(`t:${p.type}`))
    set({ parts: s.parts.filter(x => x.id !== id), wires, selected: null }); persist(get()); get().recompute()
  },
  clickNode(node) {
    const s = get()
    if (!s.pending) {
      const taken = s.wires.find(w => (w.a === node || w.b === node) && !node.startsWith('h:'))
      if (taken && (node.startsWith('p:') || node.startsWith('t:'))) { get().toast('info', 'A jumper is already on that pin. Click the wire and press Delete to unplug it.'); return }
      set({ pending: node, selected: null }); return
    }
    if (s.pending === node) { set({ pending: null }); return }
    const used = get().usedNodes()
    if (used.has(node) && !node.startsWith('h:')) { get().toast('info', 'That pin already has a jumper on it.'); return }
    if (node.startsWith('h:') && used.has(node)) { get().toast('info', 'That hole is occupied. Use another hole in the same column.'); return }
    if (s.powered) get().toast('warn', 'Wiring while powered is how pins die. Unplug the Pi first.')
    get().snap()
    const w: Wire = { id: nid('w'), a: s.pending, b: node, color: s.wireColor }
    set({ wires: [...s.wires, w], pending: null }); persist(get()); get().recompute()
  },
  setPower(on) {
    if (!on) { set({ powered: false, booting: false, gpio: {}, lcd: lcdInit(), running: null, highSince: {}, stuckRows: [] }); get().recompute(); return }
    set({ booting: true })
    setTimeout(() => { if (get().booting) { set({ powered: true, booting: false }); get().recompute() } }, 1600)
  },
  setGpio(bcm, g) {
    const prev = get().gpio[bcm]; const next = { mode: 'IN' as const, value: 0 as const, ...prev, ...g }
    const highSince = { ...get().highSince }
    if (next.mode === 'OUT' && next.value === 1) { if (!(prev?.mode === 'OUT' && prev.value === 1)) highSince[bcm] = performance.now() } else delete highSince[bcm]
    set({ gpio: { ...get().gpio, [bcm]: next }, highSince }); get().recompute()
  },
  resetGpio() { set({ gpio: {}, highSince: {}, stuckRows: [] }); get().recompute() },
  press(key, down) { const p = new Set(get().pressed); down ? p.add(key) : p.delete(key); set({ pressed: p }); get().recompute() },
  load(parts, wires) {
    get().snap()
    set({ build: 'none', parts, wires: wires.map(w => ({ ...w, id: nid('w') })), pending: null, selected: null, ledToggles: {}, segFrames: [], lcd: lcdInit() })
    persist(get()); get().recompute()
  },
  clear() { get().snap(); set({ parts: [], wires: [], pending: null, selected: null }); persist(get()); get().recompute() },
  toast(kind, msg) {
    const id = Date.now() + Math.random()
    set({ toasts: [...get().toasts.filter(t => t.msg !== msg).slice(-3), { id, kind, msg }] })
    setTimeout(() => set({ toasts: get().toasts.filter(t => t.id !== id) }), kind === 'danger' ? 7000 : 4500)
  },
}))
