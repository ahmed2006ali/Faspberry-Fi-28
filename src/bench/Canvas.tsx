import { useEffect, useMemo, useRef, useState } from 'react'
import '@wokwi/elements'
import { useBench } from '../sim/store'
import { HEADER } from '../sim/pins'
import { Mod, modulePos, setModulePos, saveLayout, applySavedLayout, resetLayout, isDefaultLayout, isPiRotated, piTransform, PI, MM, HDR, PITCH, BB, BB_W, BB_H, ROWS, Row, VIEW, headerXY, holeXY, holeId, nodeXY, nearestHole, LCD_POS, KEYPAD_POS, lcdPinXY, keypadPinXY, isRail } from '../sim/layout'
import { Part, legs, movePartTo, moveTerminalPin, LCD_PINS, KEYPAD_PINS } from '../sim/parts'
import { lcdLines } from '../sim/lcd'
import { diagnose } from '../sim/diagnose'

const PIN_FILL: Record<string, string> = { '3v3': '#e08a2e', '5v': '#d63a2f', gnd: '#2a2a2a', gpio: '#3f9a5a' }

export function Canvas() {
  const s = useBench()
  const svg = useRef<SVGSVGElement>(null)
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null)
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; col: number; row: Row } | null>(null)
  const [leadDrag, setLeadDrag] = useState<{ id: string; name: string; col: number; row: Row } | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  useState(() => { applySavedLayout(); return 0 })        // restore your module positions before the first draw
  const [, bumpLayout] = useState(0)
  const modDrag = useRef<{ m: Mod; sx: number; sy: number; ox: number; oy: number } | null>(null)
  const startModDrag = (e: React.PointerEvent, m: Mod) => { e.stopPropagation(); const p = pt(e); const o = modulePos(m); modDrag.current = { m, sx: p.x, sy: p.y, ox: o.x, oy: o.y }; useBench.setState({ pending: null }) }
  const [cam, setCam] = useState({ x: -20, y: -10, k: 1 })
  const hasLcd = s.parts.some(p => p.type === 'lcd'), hasKeypad = s.parts.some(p => p.type === 'keypad')
  const fit = () => {
    const piW = isPiRotated() ? PI.h : PI.w, piH = isPiRotated() ? PI.w : PI.h
    const boxes = [[PI.x, PI.y, PI.x + piW, PI.y + piH + (isPiRotated() ? 0 : 100)], [BB.x, BB.y, BB.x + BB_W, BB.y + BB_H]]
    if (hasLcd) boxes.push([LCD_POS.x - 24, LCD_POS.y - 10, LCD_POS.x + 340, LCD_POS.y + 190])
    if (hasKeypad) boxes.push([KEYPAD_POS.x - 24, KEYPAD_POS.y - 10, KEYPAD_POS.x + 270, KEYPAD_POS.y + 375])
    const x0 = Math.min(...boxes.map(b => b[0])) - 20, y0 = Math.min(...boxes.map(b => b[1])) - 10, x1 = Math.max(...boxes.map(b => b[2])) + 20, y1 = Math.max(...boxes.map(b => b[3])) + 10
    const k = Math.min(VIEW.w / (x1 - x0), VIEW.h / (y1 - y0)) / 1.04
    animateTo({ k, x: (x0 + x1) / 2 - VIEW.w / k / 2, y: (y0 + y1) / 2 - VIEW.h / k / 2 })
  }
  useEffect(fit, [hasLcd, hasKeypad]) // eslint-disable-line
  // The camera lives in a ref and is written straight to the SVG viewBox while zooming/panning,
  // so the board isn't re-rendered by React on every animation frame. React state is committed when motion ends.
  const camRef = useRef(cam)
  const zoomLabel = useRef<HTMLButtonElement>(null)
  const vb = (c: { x: number; y: number; k: number }) => `${c.x} ${c.y} ${VIEW.w / c.k} ${VIEW.h / c.k}`
  const applyCam = (c: { x: number; y: number; k: number }) => {
    camRef.current = c
    svg.current?.setAttribute('viewBox', vb(c))
    if (zoomLabel.current) zoomLabel.current.textContent = `${Math.round(c.k * 100)}%`
  }
  const pan = useRef<{ sx: number; sy: number; cx: number; cy: number; moved: boolean } | null>(null)

  // ---- Smooth camera: zoom/fit set a target; each frame eases the view toward it (critically damped).
  type Cam = { x: number; y: number; k: number }
  const target = useRef<Cam | null>(null); const raf = useRef(0); const lastT = useRef(0)
  const clampK = (k: number) => Math.min(4, Math.max(0.4, k))
  const nextFrame = () => {
    let fired = false
    raf.current = requestAnimationFrame(t => { fired = true; step(t) })
    setTimeout(() => { if (!fired && target.current) { cancelAnimationFrame(raf.current); step(performance.now()) } }, 50)
  }
  const step = (t: number) => {
    const tg = target.current; if (!tg) { raf.current = 0; return }
    const dt = Math.min(64, t - (lastT.current || t)); lastT.current = t
    const a = 1 - Math.exp(-dt / 110)                      // ~110 ms time constant: soft, no overshoot
    const c = camRef.current
    // interpolate scale in log space so zoom speed feels even at any level
    const k = Math.exp(Math.log(c.k) + (Math.log(tg.k) - Math.log(c.k)) * a)
    const next = { k, x: c.x + (tg.x - c.x) * a, y: c.y + (tg.y - c.y) * a }
    const done = Math.abs(Math.log(tg.k / k)) < 0.002 && Math.abs(tg.x - next.x) < 0.3 && Math.abs(tg.y - next.y) < 0.3
    applyCam(done ? tg : next); if (done) setCam(tg)
    if (done) { target.current = null; raf.current = 0; lastT.current = 0 } else nextFrame()
  }
  const animateTo = (t: Cam) => {
    target.current = { ...t, k: clampK(t.k) }
    if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { applyCam(target.current); setCam(target.current); target.current = null; return }
    if (!raf.current) { lastT.current = 0; nextFrame() }
  }
  const stopAnim = () => { target.current = null; if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; lastT.current = 0 }
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current) }, [])
  /** Zoom by factor f keeping the point at viewport fraction (fx, fy) fixed — chains smoothly while animating. */
  const zoomAtFrac = (fx: number, fy: number, f: number) => {
    const base = target.current ?? camRef.current
    const k = clampK(base.k * f)
    const wx = base.x + fx * VIEW.w / base.k, wy = base.y + fy * VIEW.h / base.k
    animateTo({ k, x: wx - fx * VIEW.w / k, y: wy - fy * VIEW.h / k })
  }
  const zoomAt = (px: number, py: number, f: number) => { const c = camRef.current; zoomAtFrac((px - c.x) / (VIEW.w / c.k), (py - c.y) / (VIEW.h / c.k), f) }
  useEffect(() => {
    const el = svg.current!
    const w = (e: WheelEvent) => {
      e.preventDefault()
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY
      // trackpad pinch arrives as ctrl+wheel with small deltas; mouse wheels send ~100 per notch
      const f = Math.exp(-dy * (e.ctrlKey ? 0.011 : 0.0013))
      const p = pt(e); zoomAt(p.x, p.y, Math.min(1.6, Math.max(0.6, f)))
    }
    el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w)
  }, []) // eslint-disable-line

  const pt = (e: { clientX: number; clientY: number }) => {
    const m = svg.current!.getScreenCTM()!.inverse(); const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: p.x, y: p.y }
  }
  const startLeadDrag = (e: React.PointerEvent, p: Part, name: string) => {
    e.stopPropagation(); e.preventDefault()
    const leg = legs(p).find(l => l.name === name); if (!leg) return
    useBench.setState({ selected: p.id, pending: null })
    setLeadDrag({ id: p.id, name, col: leg.col, row: leg.row })
    ;(e.currentTarget as SVGElement).setPointerCapture(e.pointerId)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('.xterm, .cm-editor, input, textarea')) return
      const st = useBench.getState()
      const mod = e.ctrlKey || e.metaKey
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); st.undo(); return }
      if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); st.redo(); return }
      if (e.key === 'Escape') useBench.setState({ pending: null, selected: null })
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected) st.remove(st.selected)
      if ((e.key === 'r' || e.key === 'R') && st.selected) { const p = st.parts.find(x => x.id === st.selected); if (p?.type === 'led') st.updatePart(p.id, { flipped: !p.flipped }) }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])

  const covered = useMemo(() => { const c = new Set<string>(); s.parts.forEach(p => legs(p).forEach(l => c.add(holeId(l.col, l.row)))); return c }, [s.parts])
  const wired = useMemo(() => { const c = new Set<string>(); s.wires.forEach(w => { c.add(w.a); c.add(w.b) }); return c }, [s.wires])

  const onMove = (e: React.PointerEvent) => {
    if (leadDrag) { const p = pt(e); const h = nearestHole(p.x, p.y); if (h) setLeadDrag({ ...leadDrag, col: h.col, row: h.row }); return }
    if (modDrag.current) { const p = pt(e); const d = modDrag.current; setModulePos(d.m, d.ox + p.x - d.sx, d.oy + p.y - d.sy); bumpLayout(n => n + 1); return }
    if (pan.current) {
      const u = 1 / svg.current!.getScreenCTM()!.a; const dx = (e.clientX - pan.current.sx) * u, dy = (e.clientY - pan.current.sy) * u
      if (Math.abs(dx) + Math.abs(dy) > 3) pan.current.moved = true
      if (pan.current.moved) { stopAnim(); const nx = pan.current.cx - dx, ny = pan.current.cy - dy; applyCam({ ...camRef.current, x: nx, y: ny }) }
      return
    }
    const p = pt(e); setMouse(p)
    if (drag) { const h = nearestHole(p.x - drag.dx, p.y - drag.dy); if (h) setDrag({ ...drag, col: h.col, row: h.row }) }
  }
  const onUp = () => {
    if (leadDrag) { const ok = s.moveTerminal(leadDrag.id, leadDrag.name, leadDrag.col, leadDrag.row); if (!ok) s.toast('info', 'Choose a free hole with enough space for the component.'); setLeadDrag(null); return }
    if (pan.current?.moved) setCam(camRef.current); if (modDrag.current) { modDrag.current = null; saveLayout(); bumpLayout(n => n + 1) } if (pan.current) { if (!pan.current.moved) useBench.setState({ selected: null, pending: null }); pan.current = null } if (drag) { const ok = s.movePart(drag.id, drag.col, drag.row); if (!ok) s.toast('info', 'Those holes are taken or off the board — the part went back.'); setDrag(null) }
  }
  const startDrag = (e: React.PointerEvent, p: Part) => {
    e.stopPropagation(); useBench.setState({ selected: p.id, pending: null })
    const a = holeXY(p.col, p.row); const m = pt(e); setDrag({ id: p.id, dx: m.x - a.x, dy: m.y - a.y, col: p.col, row: p.row })
  }
  const node = (id: string, x: number, y: number, label: string, cls = 'node') => (
    <rect key={id} className={`${cls}${s.pending === id ? ' is-pending' : ''}${wired.has(id) ? ' is-wired' : ''}`} x={x - 4} y={y - 4} width={8} height={8} rx={1.2}
      onPointerDown={e => { e.stopPropagation(); s.clickNode(id) }} onPointerEnter={() => setHover(label)} onPointerLeave={() => setHover(null)} />
  )
  const diagMap = useMemo(() => Object.fromEntries(diagnose(s).map(d => [d.id, d.status])), [s.parts, s.wires, s.result, s.gpio, s.powered, s.running, s.lcd, s.ledToggles]) // eslint-disable-line
  const pendingXY = s.pending ? nodeXY(s.pending) : null
  const lcd = s.parts.find(p => p.type === 'lcd'); const keypad = s.parts.find(p => p.type === 'keypad')
  const selectedPart = s.parts.find(p => p.id === s.selected)

  return (
    <div className="canvas-wrap" onDragOver={e => { if (e.dataTransfer.types.includes('pibench/part')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDrop={e => {
        const t = e.dataTransfer.getData('pibench/part') as Part['type']; if (!t) return; e.preventDefault()
        if (t === 'lcd' || t === 'keypad') { s.addPart({ type: t, col: 1, row: 'a' }); return }
        const p = pt(e); let best: { col: number; row: Row; d: number } | null = null
        for (const row of ROWS) for (let col = 1; col <= BB.cols; col++) { const q = holeXY(col, row); const d = Math.hypot(q.x - p.x, q.y - p.y); if (!best || d < best.d) best = { col, row, d } }
        const row = t === 'seg7' ? 'e' : best!.row
        if (!best || best.d > 60 || !s.addPart({ type: t, col: best.col, row, ohms: t === 'resistor' ? 330 : undefined })) s.toast('info', 'Drop it on free breadboard holes — every leg needs its own hole.')
      }}>
      <svg ref={svg} className={`canvas${pan.current?.moved ? ' is-panning' : ''}`} viewBox={vb(camRef.current)} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => { setMouse(null); pan.current = null }}
        onPointerDown={e => { pan.current = { sx: e.clientX, sy: e.clientY, cx: camRef.current.x, cy: camRef.current.y, moved: false } }}>
        <BenchDefs />
        <rect x={-3000} y={-3000} width={8000} height={8000} fill="var(--mat)" />
        <rect x={-3000} y={-3000} width={8000} height={8000} fill="url(#mat)" />
        <rect x={-3000} y={-3000} width={8000} height={8000} fill="url(#mat5)" />

        <PiBoard powered={s.powered} booting={s.booting} running={!!s.running} onPower={() => s.setPower(!(s.powered || s.booting))} onDragStart={e => startModDrag(e, 'pi')} />
        {HEADER.map(h => { const { x, y } = headerXY(h.phys); return (
          <g key={h.phys}>
            <rect x={x - 3.4} y={y - 2.6} width={6.8} height={6.8} rx={.6} fill="#000" opacity=".45" />
            <path d={`M${x - 3} ${y - 3}h6v6h-6z`} fill="#9a7426" />
            <path d={`M${x - 3} ${y - 3}h6l-1.6 1.6h-2.8z`} fill="#f7df92" /><path d={`M${x - 3} ${y - 3}l1.6 1.6v2.8L${x - 3} ${y + 3}z`} fill="#d8b04e" />
            <rect x={x - 1.4} y={y - 1.4} width={2.8} height={2.8} fill="url(#gold)" />
            {node(`p:${h.phys}`, x, y, `Pin ${h.phys} · ${h.kind === 'gpio' ? `GPIO${h.bcm} · wPi ${h.wpi}` : h.name.toUpperCase()}`, `node pin pin-${h.kind}`)}
          </g>) })}
        <g pointerEvents="none">
          
          </g>

        <Breadboard onDragStart={e => startModDrag(e, 'bb')} />
        {ROWS.map(r => Array.from({ length: BB.cols }, (_, i) => { const c = i + 1; const id = holeId(c, r); if (covered.has(id)) return null; const { x, y } = holeXY(c, r); return node(id, x, y, `${isRail(r) ? (r.endsWith('p') ? '+ rail' : '− rail') : `Row ${r.toUpperCase()}, column ${c}`}`, 'node hole') }))}

        {lcd && <LcdModule id={lcd.id} onDragStart={e => startModDrag(e, 'lcd')} />}
        {lcd && LCD_PINS.map((n, i) => { const { x, y } = lcdPinXY(i); return <g key={n}><rect x={x - 6} y={y - 6} width={12} height={12} fill="#141414" />{node(`t:lcd:${i}`, x, y, `LCD pin ${i + 1} · ${n}`, 'node pin')}</g> })}
        {keypad && <KeypadModule id={keypad.id} onDragStart={e => startModDrag(e, 'keypad')} />}
        {keypad && KEYPAD_PINS.map((n, i) => { const { x, y } = keypadPinXY(i); return <g key={n}><rect x={x - 6} y={y - 6} width={12} height={12} fill="#141414" /><text x={x} y={y + 18} className="silk dark" textAnchor="middle">{n}</text>{node(`t:keypad:${i}`, x, y, `Keypad ${n} (pin ${i + 1})`, 'node pin')}</g> })}

        {s.parts.filter(p => p.type !== 'lcd' && p.type !== 'keypad').map(p => {
          let pp = drag?.id === p.id ? movePartTo(p, drag.col, drag.row) : p
          if (leadDrag?.id === p.id) pp = moveTerminalPin(pp, leadDrag.name, leadDrag.col, leadDrag.row)
          return <PartView key={p.id} p={pp} selected={s.selected === p.id} dragging={drag?.id === p.id} onDown={e => startDrag(e, p)}
            onLeadDown={(e, name) => startLeadDrag(e, p, name)}
            on={s.result.leds[p.id]?.on} over={s.result.leds[p.id]?.overcurrent} segs={s.result.seg7[p.id]}
            pressed={s.pressed.has(p.id)} onPress={d => s.press(p.id, d)} tag={!s.powered ? undefined : p.type === 'led' && diagMap[p.id] === 'ok' ? (s.result.leds[p.id]?.on ? 'ok' : 'idle') : diagMap[p.id]} />
        })}

        {s.wires.map(w => { const isMod = (id: string) => id.startsWith('t:'); const flip = isMod(w.a); const a = nodeXY(flip ? w.b : w.a), b = nodeXY(flip ? w.a : w.b), below = isMod(flip ? w.a : w.b); return (
          <g key={w.id} className={`wire${s.selected === w.id ? ' is-selected' : ''}`} onPointerDown={e => { e.stopPropagation(); useBench.setState({ selected: w.id, pending: null }) }}>
            <path d={wirePath(a, b, below)} stroke="#0008" strokeWidth={6} fill="none" transform="translate(0 2)" />
            <path d={wirePath(a, b, below)} stroke={w.color} strokeWidth={4.2} fill="none" strokeLinecap="round" />
            <path d={wirePath(a, b, below)} stroke="#fff3" strokeWidth={1.2} fill="none" transform="translate(-0.8 -0.8)" />
            {[[w.a, a], [w.b, b]].map(([id, p]: any, i) => (id as string).startsWith('h:')
              ? <g key={i}><rect x={p.x - 3.2} y={p.y - 9} width={6.4} height={9} rx={1} fill={w.color} /><rect x={p.x - 3.2} y={p.y - 9} width={6.4} height={9} rx={1} fill="#000" opacity=".25" /><rect x={p.x - 1} y={p.y - 2} width={2} height={3} fill="#cfd3d6" /></g>
              : <g key={i}><rect x={p.x - 4.6} y={p.y - 7.4} width={9.2} height={11} rx={1} fill="#000" opacity=".35" transform="translate(1 2)" /><rect x={p.x - 4.6} y={p.y - 7.4} width={9.2} height={11} rx={1} fill="#151515" /><rect x={p.x - 4.6} y={p.y - 7.4} width={9.2} height={2.2} rx={1} fill="#3a3a3a" /><rect x={p.x - 1.4} y={p.y - 1.4} width={2.8} height={2.8} fill="#050505" /><rect x={p.x - 4.6} y={p.y + 2.2} width={9.2} height={1.4} fill={w.color} /></g>)}
          </g>) })}
        {pendingXY && mouse && <path d={wirePath(pendingXY, mouse)} stroke={s.wireColor} strokeWidth={4} strokeDasharray="6 5" fill="none" pointerEvents="none" opacity={.85} />}
      </svg>
      {s.running && <div className="run-badge" role="status"><span className="run-dot" />Running <code>{s.running}</code><button onClick={() => (window as any).__pibInterrupt?.()}>Stop · Ctrl+C</button></div>}
      {!isDefaultLayout() && <button className="layout-reset" onPointerDown={e => e.stopPropagation()} onClick={() => { resetLayout(); bumpLayout(n => n + 1); setTimeout(fit, 0) }}>Reset layout</button>}
      <div className="zoom-ctl" onPointerDown={e => e.stopPropagation()}>
        <button aria-label="Zoom out" onClick={() => zoomAtFrac(0.5, 0.5, 1 / 1.25)}>−</button>
        <button ref={zoomLabel} className="zoom-val" aria-label="Fit bench to view" title="Fit to view" onClick={fit}>{Math.round(camRef.current.k * 100)}%</button>
        <button aria-label="Zoom in" onClick={() => zoomAtFrac(0.5, 0.5, 1.25)}>+</button>
      </div>
      <div className="canvas-hud" aria-live="polite">{hover ?? (leadDrag ? 'Drop the component lead into a free breadboard hole' : s.pending ? 'Now click where the other end goes · Esc cancels' : selectedPart && (selectedPart.type === 'led' || selectedPart.type === 'resistor') ? 'Drag either metal lead to a free hole · drag the body to move both leads' : 'Click a pin or hole to start a jumper · drag parts · drag empty space to pan · scroll to zoom · Del removes · R flips LED')}</div>
    </div>
  )
}

export function wirePath(a: { x: number; y: number }, b: { x: number; y: number }, bBelow = false) {
  if (bBelow) { const d = Math.max(30, Math.abs(b.y - a.y) * 0.5); return `M${a.x} ${a.y} C${a.x} ${a.y - d} ${b.x} ${b.y + d} ${b.x} ${b.y}` }
  const d = Math.hypot(b.x - a.x, b.y - a.y)
  if (Math.abs(b.y - a.y) > 120) return `M${a.x} ${a.y} C${a.x} ${a.y - 45} ${b.x} ${b.y - 80} ${b.x} ${b.y}`
  const lift = Math.min(90, 18 + d * 0.22)
  return `M${a.x} ${a.y} C${a.x} ${a.y - lift} ${b.x} ${b.y - lift} ${b.x} ${b.y}`
}

// Passives laid out in tidy rows/columns the way pick-and-place puts them, plus vias and traces
const SMD: [number, number, number, number][] = [
  ...Array.from({ length: 8 }, (_, i) => [21.5 + i * 1.7, 38.4, 0, 1] as [number, number, number, number]),
  ...Array.from({ length: 6 }, (_, i) => [37.4, 24 + i * 2, 1, i % 2] as [number, number, number, number]),
  ...Array.from({ length: 5 }, (_, i) => [20, 24 + i * 2.4, 1, 1] as [number, number, number, number]),
  ...Array.from({ length: 6 }, (_, i) => [51 + i * 1.8, 34.4, 0, i % 3 ? 1 : 0] as [number, number, number, number]),
  ...Array.from({ length: 4 }, (_, i) => [63, 25 + i * 2, 1, 1] as [number, number, number, number]),
  ...Array.from({ length: 6 }, (_, i) => [9 + (i % 3) * 2, 21 + Math.floor(i / 3) * 2, 0, 1] as [number, number, number, number]),
  ...Array.from({ length: 5 }, (_, i) => [16 + i * 1.6, 47.5, 0, i % 2] as [number, number, number, number]),
  ...Array.from({ length: 4 }, (_, i) => [41 + i * 1.6, 15, 0, 1] as [number, number, number, number]),
]
const VIAS: [number, number][] = [[18, 22], [19, 27], [19, 31], [38.5, 21], [40, 31], [43, 27], [48, 30], [50, 24], [61, 22], [61, 36], [27, 40], [33, 40], [12, 36], [14, 40], [46, 20], [30, 19], [24, 19], [58, 16], [64, 19], [44, 36]]
const TRACES: [number, number][][] = [
  [[36, 29], [44, 29], [47, 26], [52.5, 26]], [[36, 31], [43, 31], [46, 34], [52.5, 32]], [[61.5, 27], [66, 27], [68, 25], [70, 25]],
  [[61.5, 31], [66, 31], [68, 33], [70, 33]], [[61.5, 29], [64, 29], [66, 31.5], [66, 40]], [[29, 37], [29, 41], [32, 44], [32, 45.5]],
  [[22, 30], [15, 30], [13, 28], [13, 19]], [[26, 23], [26, 14], [28, 12]], [[33, 23], [33, 17], [35, 15], [44, 15]], [[22, 34], [10, 34], [8, 36], [8, 40]],
]

export function PiBoard({ powered, booting, onPower, running, onDragStart }: { powered: boolean; booting: boolean; onPower: () => void; running?: boolean; onDragStart?: (e: React.PointerEvent) => void }) {
  // Drawn from the Raspberry Pi 3 Model B mechanical drawing (85 × 56 mm, header along the top edge)
  const { x, y, w, h } = PI
  const X = (mm: number) => x + mm * MM, Y = (mm: number) => y + mm * MM, L = (mm: number) => mm * MM
  const on = powered || booting
  const R = (mx: number, my: number, mw: number, mh: number, fill: string, rx = 0.3, extra: { key?: string | number } & Record<string, unknown> = {}) => { const { key, ...rest } = extra; return <rect key={key} x={X(mx)} y={Y(my)} width={L(mw)} height={L(mh)} rx={L(rx)} fill={fill} {...rest} /> }
  return (
    <g className={onDragStart ? "movable" : undefined} onPointerDown={onDragStart} transform={piTransform()}>
      <rect x={x + 4} y={y + 9} width={w} height={h} rx={L(3)} fill="#000" opacity=".35" filter="url(#bloom)" />
      {/* SD card peeking out of the underside slot */}
      {R(-2.6, 22, 4, 11.5, '#1f3f86', 0.8)}{R(-2.6, 22, 1.2, 11.5, '#16306a', 0.4)}
      <rect x={x} y={y} width={w} height={h} rx={L(3)} fill="url(#pcb)" />
      <rect x={x} y={y} width={w} height={h} rx={L(3)} fill="#000" filter="url(#grain)" opacity=".18" />
      <rect x={x} y={y} width={w} height={h} rx={L(3)} fill="url(#sheen)" />
      <rect x={x + .5} y={y + .5} width={w - 1} height={h - 1} rx={L(3)} fill="none" stroke="#7fe0a8" strokeOpacity=".3" />
      <rect x={x + 2} y={y + 2} width={w - 4} height={h - 4} rx={L(2.8)} fill="none" stroke="#0a3a1d" strokeOpacity=".25" strokeWidth="3" />
      {VIAS.map(([vx, vy], i) => <g key={'v' + i}><circle cx={X(vx)} cy={Y(vy)} r={L(.38)} fill="#c9b36a" opacity=".55" /><circle cx={X(vx)} cy={Y(vy)} r={L(.16)} fill="#0b3a1e" /></g>)}
      <g stroke="#2fae64" strokeOpacity=".55" strokeWidth="1" fill="none" strokeLinejoin="round">
        {TRACES.map((d, i) => <path key={i} d={d.map(([mx, my], j) => `${j ? 'L' : 'M'}${X(mx)} ${Y(my)}`).join(' ')} />)}
        <path d={`M${X(36)} ${Y(30)} H${X(52)} V${Y(24)} H${X(68)}`} /><path d={`M${X(36)} ${Y(33)} H${X(50)} V${Y(44)} H${X(64)}`} />
        <path d={`M${X(29)} ${Y(37)} V${Y(46)}`} /><path d={`M${X(22)} ${Y(30)} H${X(8)} V${Y(38)}`} /><path d={`M${X(26)} ${Y(23)} V${Y(9)}`} /><path d={`M${X(33)} ${Y(23)} V${Y(12)} H${X(44)}`} />
      </g>
      {/* mounting holes */}
      {[[3.5, 3.5], [61.5, 3.5], [3.5, 52.5], [61.5, 52.5]].map(([mx, my], i) => <g key={i}><circle cx={X(mx)} cy={Y(my)} r={L(3.1)} fill="#f2d36b" /><circle cx={X(mx)} cy={Y(my)} r={L(3.1)} fill="url(#gold)" opacity=".6" /><circle cx={X(mx)} cy={Y(my)} r={L(1.375)} fill="var(--mat)" /></g>)}
      {/* 40-pin header plastic (pins are drawn on top by the canvas) */}
      <rect x={X(6.7)} y={Y(0.95)} width={L(50.9)} height={L(5.08)} rx={L(0.3)} fill="url(#plastic)" />
      {Array.from({ length: 19 }, (_, i) => <line key={i} x1={X(9.27 + i * 2.54)} x2={X(9.27 + i * 2.54)} y1={Y(1)} y2={Y(6)} stroke="#000" strokeOpacity=".55" />)}
      <text x={X(7.2)} y={Y(8.7)} className="silk faint">J8</text>
      {/* BCM2837 SoC + PoP RAM look */}
      {R(22, 23, 14, 14, '#0e0e0f', 0.6)}{R(22.6, 23.6, 12.8, 12.8, 'url(#chip)', 0.5)}
      <path d={`M${X(22.6)} ${Y(23.6)} h${L(12.8)} l${-L(12.8)} ${L(6)}z`} fill="#fff" opacity=".045" />
      <text x={X(29)} y={Y(28.8)} className="chip">BROADCOM</text><text x={X(29)} y={Y(30.8)} className="chip">BCM2837</text><text x={X(29)} y={Y(32.8)} className="chip faint">RBIF09 · 1GB</text>
      {/* LAN9514 USB/Ethernet controller */}
      {R(52.5, 24.5, 9, 9, 'url(#chip)', 0.4)}<text x={X(57)} y={Y(29.4)} className="chip faint">LAN9514</text>
      {/* BCM43438 wireless module + chip antenna */}
      {R(9, 13, 7, 6, 'url(#steel)', 0.4)}<text x={X(12.5)} y={Y(16.6)} className="chip dark">WiFi/BT</text>
      {R(1.2, 45.5, 2.4, 6.5, '#eae6da', 0.3)}
      {/* passives around SoC */}
      {Array.from({ length: 9 }, (_, i) => R(21 + i * 1.7, 38.6, 0.9, 0.55, '#bda06b', 0.1, { key: 'c' + i }))}
      {Array.from({ length: 6 }, (_, i) => R(37.6, 24 + i * 2, 0.55, 0.9, '#8d6c3b', 0.1, { key: 'r' + i }))}
      {R(44, 14, 3.4, 3.4, '#2a2a2c', 0.3)}{R(15, 32, 3, 4, '#3a3a3c', 0.2)}
      {/* DSI display connector (left) and CSI camera connector (between HDMI and audio) */}
      {R(1, 15.5, 4, 21, '#efebe2', 0.3)}{R(2.6, 16.2, 0.9, 19.6, '#232323', 0.1)}
      {R(43.5, 33.5, 4, 21, '#efebe2', 0.3)}{R(45.1, 34.2, 0.9, 19.6, '#232323', 0.1)}
      <text x={X(46)} y={Y(32.7)} className="silk faint" textAnchor="middle">CAMERA</text><text x={X(6)} y={Y(14.6)} className="silk faint">DISPLAY</text>
      {/* USB ×2 stacked — top view of the steel shells with stamped ribs and spring tabs */}
      {[2.5, 20.5].map(my => <g key={my}>
        {R(69.6, my + .4, 17.8, 13, '#000', .6, { opacity: .35, transform: 'translate(3 4)' })}
        {R(69.6, my, 17.8, 13, 'url(#steelTop)', .5)}
        {R(69.6, my, 1.2, 13, '#8f959b', .3)}{R(86.6, my, 0.8, 13, '#6f757b', .2)}
        {[2.2, 5, 8, 10.8].map(t => R(72, my + t, 13.5, .45, '#9aa0a6', .2, { key: t }))}
        {R(75.5, my + 3.2, 2.2, 1.2, '#5d6369', .3)}{R(75.5, my + 8.6, 2.2, 1.2, '#5d6369', .3)}{R(82, my + 3.2, 2.2, 1.2, '#5d6369', .3)}{R(82, my + 8.6, 2.2, 1.2, '#5d6369', .3)}
        <path d={`M${X(87.4)} ${Y(my + .8)}v${L(5.2)}M${X(87.4)} ${Y(my + 7)}v${L(5.2)}`} stroke="#1a1a1a" strokeWidth={L(.6)} />
      </g>)}
      {R(65.6, 38.2, 21.8, 16, '#000', .6, { opacity: .35, transform: 'translate(3 4)' })}
      {R(65.6, 37.8, 21.8, 16, 'url(#steelTop)', .6)}{R(65.6, 37.8, 1.2, 16, '#8f959b', .3)}
      {[2.5, 5.5, 10.5, 13.5].map(t => R(68.5, 37.8 + t, 16.5, .45, '#9aa0a6', .2, { key: t }))}
      {R(72, 44.4, 9, 2.8, '#5d6369', .4)}
      <path d={`M${X(87.4)} ${Y(38.6)}v${L(14.4)}`} stroke="#1a1a1a" strokeWidth={L(.6)} />
      <circle cx={X(86.7)} cy={Y(39.6)} r={L(.7)} fill={on ? '#ffcf33' : '#5a4a1a'} /><circle cx={X(86.7)} cy={Y(52)} r={L(.7)} fill={powered ? '#3ddc66' : '#1d4a2a'} className={powered ? 'blink-slow' : ''} />
      {/* bottom edge: HDMI and 3.5 mm audio */}
      {R(24.5, 46, 15, 11, '#000', .5, { opacity: .3, transform: 'translate(2 3)' })}
      {R(24.5, 45.5, 15, 11.2, 'url(#steelTop)', .5)}{[2, 4.5, 7].map(t => R(26.5, 45.5 + t, 11, .4, '#9aa0a6', .2, { key: t }))}{R(25.6, 55.2, 12.8, 1.6, '#111', .2)}
      {R(50, 41.2, 7, 15, '#000', .8, { opacity: .3, transform: 'translate(2 3)' })}
      {R(50, 41, 7, 15, 'url(#jack)', .8)}{R(50.6, 42, 5.8, 1.2, '#3a3a3a', .2)}<circle cx={X(53.5)} cy={Y(56.3)} r={L(3)} fill="#141414" /><circle cx={X(53.5)} cy={Y(56.3)} r={L(1.3)} fill="#050505" />
      {/* Faspberry Fi logo: a mango outline in silkscreen */}
      <g transform={`translate(${X(18.6)} ${Y(9.8)}) scale(${L(.11)})`} fill="none" stroke="#f1f3ee" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity=".92">
        <path d="M-1 -9C7 -11 13 -3 11 6C9 14 0 18 -6 15C-12 12 -12 3 -9 -3C-7 -7 -4 -8 -1 -9Z" />
        <path d="M-6 9C-3 12 2 12 5 9" opacity=".7" />
        <path d="M0 -9C0 -12 1 -14 3 -15" />
        <path d="M2 -14C6 -19 12 -18 14 -15C10 -12 5 -12 2 -14Z" />
      </g>
      {/* silkscreen */}
      <text x={X(23)} y={Y(9.6)} className="silk">Faspberry Fi 3 Model B V1.2</text>
      <text x={X(23)} y={Y(11.9)} className="silk">© Faspberry Fi 2028</text>
      {/* surface-mount scatter */}
      {SMD.map(([mx, my, vw, c], i) => <rect key={i} x={X(mx)} y={Y(my)} width={L(vw ? 0.6 : 1.1)} height={L(vw ? 1.1 : 0.6)} rx={L(.1)} fill={c ? '#c8a870' : '#2b2b2b'} />)}
      {/* PWR (red) and ACT (green) LEDs on the left edge */}
      {on && <circle cx={X(2.4)} cy={Y(40.6)} r={10} fill="#ff3b2f" opacity=".75" filter="url(#bloom)" />}
      {R(1.4, 40, 2, 1.2, on ? '#ff4b3f' : '#4a1a16', 0.2)}{R(1.4, 42.4, 2, 1.2, booting || running ? '#4cff7a' : '#173a22', 0.2, { className: booting || running ? 'blink' : '' })}
      <text x={X(4)} y={Y(41)} className="silk faint">PWR</text><text x={X(4)} y={Y(43.4)} className="silk faint">ACT</text>
      {/* micro-USB power socket + cable */}
      <g className="power-port" onPointerDown={e => { e.stopPropagation(); onPower() }} role="button" aria-label={on ? 'Unplug power' : 'Plug in power'}>
        {R(6.6, 51.2, 8, 5.6, 'url(#steel)', 0.8)}{R(7.8, 54.6, 5.6, 1.4, '#222', 0.3)}
        <g transform={on ? '' : `translate(0 ${L(6)})`} style={{ transition: 'transform .35s cubic-bezier(.16,1,.3,1)' }}>
          {R(7.6, 56.4, 6, 2.6, 'url(#steel)', 0.3)}{R(6.4, 58.6, 8.4, 9, 'url(#plastic)', 1.2)}
          <path d={`M${X(10.6)} ${Y(67.6)} C ${X(10.6)} ${Y(78)}, ${X(-6)} ${Y(74)}, ${X(-3)} ${Y(95)}`} stroke="#141414" strokeWidth={L(2.6)} fill="none" strokeLinecap="round" />
        </g>
        {!on && <text x={X(17)} y={Y(66)} className="hint">click the plug to power on (5 V)</text>}
      </g>
    </g>
  )
}

export function Breadboard({ onDragStart }: { onDragStart?: (e: React.PointerEvent) => void } = {}) {
  const x = BB.x, y = BB.y
  const cols = Array.from({ length: BB.cols }, (_, i) => i + 1)
  return (
    <g className={onDragStart ? "movable" : undefined} pointerEvents={onDragStart ? undefined : "none"} onPointerDown={onDragStart}>
      <rect x={x + 3} y={y + 7} width={BB_W} height={BB_H} rx={9} fill="#000" opacity=".3" filter="url(#bloom)" />
      <rect x={x} y={y} width={BB_W} height={BB_H} rx={9} fill="url(#bb)" />
      <rect x={x + .5} y={y + .5} width={BB_W - 1} height={BB_H - 1} rx={8.5} fill="none" stroke="#fff" strokeOpacity=".8" />
      <rect x={x} y={y + 52} width={BB_W} height={2} fill="#ddd8cb" /><rect x={x} y={y + 252} width={BB_W} height={2} fill="#ddd8cb" />
      <rect x={x + 6} y={y + 148} width={BB_W - 12} height={12} rx={3} fill="url(#groove)" />
      {[[y + 12, '#d8433a'], [y + 48, '#3a6fd8'], [y + 260, '#d8433a'], [y + 296, '#3a6fd8']].map(([yy, c], i) => <line key={i} x1={x + 26} x2={x + BB_W - 14} y1={yy as number} y2={yy as number} stroke={c as string} strokeWidth={2.2} />)}
      {[['+', y + 22, '#d8433a'], ['−', y + 38, '#3a6fd8'], ['+', y + 270, '#d8433a'], ['−', y + 286, '#3a6fd8']].map(([t, yy, c], i) => <text key={i} x={x + 14} y={(yy as number) + 4} className="bb-label strong" fill={c as string}>{t}</text>)}
      {(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as Row[]).map(r => <g key={r}><text x={x + 16} y={holeXY(1, r).y + 3.5} className="bb-label row">{r.toUpperCase()}</text><text x={x + BB_W - 12} y={holeXY(1, r).y + 3.5} className="bb-label row">{r.toUpperCase()}</text></g>)}
      {cols.filter(c => c === 1 || c % 5 === 0).map(c => <g key={c}><text x={holeXY(c, 'a').x} y={y + 64} className="bb-label" textAnchor="middle">{c}</text><text x={holeXY(c, 'j').x} y={y + 249} className="bb-label" textAnchor="middle">{c}</text></g>)}
    </g>
  )
}

export function PartView({ p, selected, dragging, onDown, onLeadDown, on, over, segs, pressed, onPress, tag }: { p: Part; selected: boolean; dragging: boolean; onDown: (e: React.PointerEvent) => void; onLeadDown: (e: React.PointerEvent, name: string) => void; on?: boolean; over?: boolean; segs?: boolean[]; pressed: boolean; onPress: (d: boolean) => void; tag?: 'ok' | 'idle' | 'fault' }) {
  const L = legs(p).map(l => ({ ...l, ...holeXY(l.col, l.row) }))
  const cls = `part${selected ? ' is-selected' : ''}${dragging ? ' is-dragging' : ''}`
  if (p.type === 'led') {
    const color = p.color ?? '#ff3d2e'
    const raw = p.pins?.length === 2 ? p.pins : [{ col: p.col, row: p.row }, { col: p.col + 1, row: p.row }]
    const p0 = holeXY(raw[0].col, raw[0].row), p1 = holeXY(raw[1].col, raw[1].row)
    const dx = p1.x - p0.x, dy = p1.y - p0.y, dist = Math.hypot(dx, dy)
    const angle = Math.atan2(dy, dx) * 180 / Math.PI, mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2
    const ax = p.flipped ? dist / 2 : -dist / 2, kx = -ax
    return (
      <g className={cls} onPointerDown={onDown} style={{ color }} transform={`translate(${mx} ${my}) rotate(${angle})`}>
        <rect x={ax - 1} y={-20} width={2} height={20} fill="url(#leg)" />
        <path d={`M${kx} 0 V-12 L${kx - 2} -16 V-20`} stroke="url(#leg)" strokeWidth={2} fill="none" />
        {on && <circle cx={0} cy={-34} r={over ? 46 : 38} fill={color} opacity=".55" filter="url(#bloom)" className="led-halo" />}
        {on && <circle cx={0} cy={-34} r={18} fill={color} opacity=".9" filter="url(#bloom)" />}
        <path d="M-10 -20 V-36 a10 10 0 0 1 20 0 V-20 z" fill={color} />
        {!on && <path d="M-10 -20 V-36 a10 10 0 0 1 20 0 V-20 z" fill="#000" opacity=".55" />}
        <path d="M-10 -20 V-36 a10 10 0 0 1 20 0 V-20 z" fill="url(#domeHi)" />
        {on && <ellipse cx={0} cy={-34} rx={6.5} ry={8} fill="#fff" opacity=".85" />}
        <rect x={-12} y={-21} width={24} height={4} rx={1} fill={color} />
        <rect x={-12} y={-21} width={24} height={4} rx={1} fill="#000" opacity=".25" />
        <rect x={9} y={-21} width={3} height={4} fill="#000" opacity=".35" />
        <text x={ax} y={13} className="leg-label" textAnchor="middle">+</text><text x={kx} y={13} className="leg-label" textAnchor="middle">−</text>
        {tag && <g pointerEvents="none"><rect x={-15} y={18} width={30} height={12} rx={6} className={`ptag ${tag}`} /><text x={0} y={26.5} className={`ptag-t ${tag}`} textAnchor="middle">{tag === 'ok' ? 'ON' : tag === 'fault' ? 'FIX' : 'OFF'}</text></g>}
        {[['A', ax], ['K', kx]].map(([name, x]) => <circle key={name as string} className={`lead-handle${selected ? ' is-visible' : ''}`} cx={x as number} cy={0} r={9} onPointerDown={e => onLeadDown(e, name as string)} />)}
      </g>)
  }
  if (p.type === 'resistor') {
    const [a, b] = L; const ohms = p.ohms ?? 330
    const bands = ohms === 220 ? ['#d33', '#d33', '#7a4a1f'] : ohms === 1000 ? ['#7a4a1f', '#111', '#d33'] : ohms === 10000 ? ['#7a4a1f', '#111', '#e8862a'] : ['#e8862a', '#e8862a', '#7a4a1f']
    const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy), angle = Math.atan2(dy, dx) * 180 / Math.PI
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, left = -dist / 2, right = dist / 2, l = -21, r = 21, by = -14
    return (
      <g className={cls} onPointerDown={onDown} transform={`translate(${mx} ${my}) rotate(${angle})`}>
        <path d={`M${left} 0 V${by} H${l} M${right} 0 V${by} H${r}`} stroke="url(#leg)" strokeWidth={1.8} fill="none" />
        <path d={`M${l} ${by - 6} q5 -2 10 0 h${r - l - 20} q5 -2 10 0 q3 6 0 12 q-5 2 -10 0 h-${r - l - 20} q-5 2 -10 0 q-3 -6 0 -12z`} fill="url(#resBody)" stroke="#8a6d3d" strokeWidth=".6" />
        {bands.map((c, i) => <rect key={i} x={l + 9 + i * 7} y={by - 6.5} width={3.6} height={13} fill={c} />)}
        <rect x={r - 12} y={by - 6.5} width={3.6} height={13} fill="#c9a23a" />
        <path d={`M${l + 4} ${by - 3.5} H${r - 4}`} stroke="#fff" strokeOpacity=".45" strokeWidth="1.4" strokeLinecap="round" />
        <text x={0} y={15} className="leg-label" textAnchor="middle">{ohms >= 1000 ? ohms / 1000 + 'k' : ohms} Ω</text>
        {[['1', left], ['2', right]].map(([name, x]) => <circle key={name as string} className={`lead-handle${selected ? ' is-visible' : ''}`} cx={x as number} cy={0} r={9} onPointerDown={e => onLeadDown(e, name as string)} />)}
      </g>)
  }
  if (p.type === 'button') {
    const [a, b] = L; const cx = (a.x + b.x) / 2
    return (
      <g className={cls} onPointerDown={onDown}>
        <rect x={a.x - 4} y={a.y - 26} width={b.x - a.x + 8} height={24} rx={3} fill="#2a2a2a" />
        <circle cx={cx} cy={a.y - 14} r={7} fill={pressed ? '#9a2c22' : '#d0453a'} stroke="#0006" className="btn-cap"
          onPointerDown={e => { e.stopPropagation(); onPress(true); const up = () => { onPress(false); window.removeEventListener('pointerup', up) }; window.addEventListener('pointerup', up) }} />
      </g>)
  }
  if (p.type === 'seg7') {
    const top = L[0], x0 = top.x - 6, y0 = top.y - 6 - 0, w = 4 * PITCH + 12
    const s = segs ?? []; const on = (i: number) => (s[i] ? '#ff3b2a' : '#3a1512')
    const sx = x0 + 18, sy = y0 + 2, W = w - 36, H = 30
    return (
      <g className={cls} onPointerDown={onDown}>
        <rect x={x0} y={y0} width={w} height={48} rx={3} fill="#232323" stroke="#000" />
        <g strokeWidth={4.4} strokeLinecap="round">
          <line x1={sx + 3} y1={sy + 2} x2={sx + W - 3} y2={sy + 2} stroke={on(0)} />
          <line x1={sx + W} y1={sy + 5} x2={sx + W - 1} y2={sy + H / 2 - 2} stroke={on(1)} />
          <line x1={sx + W - 1} y1={sy + H / 2 + 3} x2={sx + W - 2} y2={sy + H - 3} stroke={on(2)} />
          <line x1={sx + 1} y1={sy + H} x2={sx + W - 5} y2={sy + H} stroke={on(3)} />
          <line x1={sx - 1} y1={sy + H / 2 + 3} x2={sx - 2} y2={sy + H - 3} stroke={on(4)} />
          <line x1={sx} y1={sy + 5} x2={sx - 1} y2={sy + H / 2 - 2} stroke={on(5)} />
          <line x1={sx + 2} y1={sy + H / 2} x2={sx + W - 4} y2={sy + H / 2} stroke={on(6)} />
        </g>
        <circle cx={sx + W + 7} cy={sy + H + 1} r={2.6} fill={on(7)} />
        {L.map(l => <text key={l.name} x={l.x} y={l.row === 'e' ? l.y - 9 : l.y + 13} className="leg-label light" textAnchor="middle">{l.name.replace('com2', 'com')}</text>)}
      </g>)
  }
  return null
}

function LcdModule({ id, onDragStart }: { id: string; onDragStart: (e: React.PointerEvent) => void }) {
  const ref = useRef<any>(null)
  const lcd = useBench(s => s.lcd); const lv = useBench(s => s.result.lcdLevels); const sel = useBench(s => s.selected === id)
  const powered = lv?.[0] === 0 && lv?.[1] === 1
  const backlight = powered && lv?.[14] === 1 && lv?.[15] === 0
  useEffect(() => {
    const el = ref.current; if (!el) return
    const [l1, l2] = lcdLines(lcd)
    const visible = powered && lcd.display
    const contrastBlocks = powered && !lcd.display && lcd.lastE !== null ? '' : ''
    void contrastBlocks
    el.characters = new Uint8Array([...(visible ? l1 : ' '.repeat(16))].map(c => c.charCodeAt(0)).concat([...(visible ? l2 : ' '.repeat(16))].map(c => c.charCodeAt(0))))
    el.backlight = backlight
    el.cursor = visible && lcd.cursor; el.blink = visible && lcd.blink
    const a = lcd.addr >= 0x40 ? lcd.addr - 0x40 : lcd.addr; el.cursorX = a % 16; el.cursorY = lcd.addr >= 0x40 ? 1 : 0
  }, [lcd, powered, backlight])
  return (
    <g>
      {LCD_PINS.map((n, i) => { const p = lcdPinXY(i); return <text key={n} x={p.x} y={p.y + 15} className="pin-tiny" textAnchor="middle">{n}</text> })}
      <foreignObject className="movable" x={LCD_POS.x} y={LCD_POS.y} width={340} height={150} onPointerDown={e => { useBench.setState({ selected: id }); onDragStart(e) }}>
        <div className={`lcd-host${sel ? ' is-selected' : ''}`}>
          {/* @ts-ignore */}
          <wokwi-lcd1602 ref={ref} pins="none" color="black" background="green" />
        </div>
      </foreignObject>
      {powered && !lcd.display && <text x={LCD_POS.x + 170} y={LCD_POS.y - 8} className="hint dark" textAnchor="middle">Powered · waiting for 0x0C (display ON)</text>}
    </g>
  )
}

function KeypadModule({ id, onDragStart }: { id: string; onDragStart: (e: React.PointerEvent) => void }) {
  const ref = useRef<any>(null); const press = useBench(s => s.press); const sel = useBench(s => s.selected === id)
  useEffect(() => {
    const el = ref.current; if (!el) return
    // The lab program scans every 200 ms, so hold each click for at least 300 ms or quick taps fall between scans
    const down = new Map<string, number>()
    const d = (e: any) => { const k = `key:${e.detail.row}:${e.detail.column}`; down.set(k, performance.now()); press(k, true) }
    const u = (e: any) => { const k = `key:${e.detail.row}:${e.detail.column}`; const held = performance.now() - (down.get(k) ?? 0); setTimeout(() => press(k, false), Math.max(0, 300 - held)) }
    el.addEventListener('button-press', d); el.addEventListener('button-release', u)
    return () => { el.removeEventListener('button-press', d); el.removeEventListener('button-release', u) }
  }, [press])
  return (
    <foreignObject className="movable" x={KEYPAD_POS.x} y={KEYPAD_POS.y} width={270} height={330} onPointerDown={e => { e.stopPropagation(); useBench.setState({ selected: id }); const onKey = e.nativeEvent.composedPath().some(n => (n as HTMLElement).dataset?.keyName); if (!onKey) onDragStart(e) }}>
      <div className={`keypad-host${sel ? ' is-selected' : ''}`}>
        {/* @ts-ignore */}
        <wokwi-membrane-keypad ref={ref} connector="false" />
      </div>
    </foreignObject>
  )
}

export function BenchDefs() {
  return (
    <defs>
          <pattern id="mat" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="var(--mat-dot)" /></pattern>
          <pattern id="mat5" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M80 0H0V80" fill="none" stroke="var(--mat-line)" strokeWidth="1" /></pattern>
          <linearGradient id="pcb" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stopColor="#27b85a" /><stop offset=".55" stopColor="#1fa64e" /><stop offset="1" stopColor="#188f42" /></linearGradient>
          <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbe7a6" /><stop offset=".45" stopColor="#d9ad4f" /><stop offset="1" stopColor="#8f6a22" /></linearGradient>
          <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eef0f2" /><stop offset=".5" stopColor="#b9bec4" /><stop offset="1" stopColor="#8d939a" /></linearGradient>
          <linearGradient id="plastic" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2c2c2e" /><stop offset="1" stopColor="#0d0d0e" /></linearGradient>
          <linearGradient id="chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3b3d40" /><stop offset=".5" stopColor="#232426" /><stop offset="1" stopColor="#16171a" /></linearGradient>
          <linearGradient id="bb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#f1f1ee" /></linearGradient>
          <linearGradient id="groove" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c9c3b4" /><stop offset=".5" stopColor="#ded9cc" /><stop offset="1" stopColor="#f0ece2" /></linearGradient>
          <linearGradient id="resBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f0dcb0" /><stop offset=".45" stopColor="#d8bb82" /><stop offset="1" stopColor="#a98a52" /></linearGradient>
          <linearGradient id="leg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8c9196" /><stop offset=".5" stopColor="#e4e7ea" /><stop offset="1" stopColor="#8c9196" /></linearGradient>
          <radialGradient id="domeHi" cx=".35" cy=".3" r=".6"><stop offset="0" stopColor="#fff" stopOpacity=".75" /><stop offset=".4" stopColor="#fff" stopOpacity=".12" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
          <linearGradient id="steelTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f4f6f8" /><stop offset=".35" stopColor="#d3d7db" /><stop offset=".7" stopColor="#c0c5ca" /><stop offset="1" stopColor="#a3a9af" /></linearGradient>
          <linearGradient id="jack" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#0f0f10" /><stop offset=".45" stopColor="#2e2e30" /><stop offset="1" stopColor="#111" /></linearGradient>
          <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".09" /><stop offset=".4" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".12" /></linearGradient>
          <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" /><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .9 -.35" /><feComposite in2="SourceGraphic" operator="in" /></filter>
          <filter id="bloom" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="7" /></filter>
          <radialGradient id="glow"><stop offset="0" stopColor="currentColor" stopOpacity=".85" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
          <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="4" floodOpacity=".35" /></filter>
    </defs>
  )
}
