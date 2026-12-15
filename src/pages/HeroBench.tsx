import { useEffect, useState } from 'react'
import { BenchDefs, PiBoard, Breadboard, PartView, wirePath } from '../bench/Canvas'
import { HEADER } from '../sim/pins'
import { headerXY, nodeXY, holeXY, ROWS, BB, applyDefaultLayout } from '../sim/layout'
import { PRESETS } from '../content/presets'

const lab = PRESETS.lab6()
const PIN = { '3v3': '#e08a2e', '5v': '#d63a2f', gnd: '#2a2a2a', gpio: '#3f9a5a' } as const

/** A live, non-interactive render of the Lab 6 bench using the same parts as the simulator. */
export function HeroBench() {
  applyDefaultLayout()   // the preview always shows the standard layout
  const [on, setOn] = useState(true); const [lines, setLines] = useState(0)
  useEffect(() => { const t = setInterval(() => setOn(v => !v), 500); const l = setInterval(() => setLines(n => Math.min(n + 1, 4)), 700); return () => { clearInterval(t); clearInterval(l) } }, [])
  const cmds = ['$ nano blink.c', '$ gcc blink.c -o blink -lwiringPi', '$ ./blink', 'Blinking... press Ctrl+C to stop']
  return (
    <div className="hero-bench" aria-label="Simulator preview: Raspberry Pi 3 blinking an LED on GPIO19">
      <svg viewBox="10 20 1180 540" role="img">
        <BenchDefs />
        <rect x={0} y={0} width={1200} height={600} fill="url(#mat)" />
        <PiBoard powered booting={false} onPower={() => {}} />
        {HEADER.map(h => { const { x, y } = headerXY(h.phys); return <g key={h.phys}><rect x={x - 2.8} y={y - 2.8} width={5.6} height={5.6} fill="url(#gold)" /><rect x={x - 3} y={h.phys % 2 ? y + 10 : y - 12} width={6} height={2} rx={1} fill={PIN[h.kind]} /></g> })}
        <Breadboard />
        {ROWS.map(r => Array.from({ length: BB.cols }, (_, i) => { const { x, y } = holeXY(i + 1, r); return <rect key={r + i} x={x - 2.9} y={y - 2.9} width={5.8} height={5.8} rx={.8} fill="#47433b" /> }))}
        {lab.parts.map(p => <PartView key={p.id} p={p} selected={false} dragging={false} onDown={() => {}} on={p.type === 'led' && on} pressed={false} onPress={() => {}} />)}
        {lab.wires.map((w, i) => { const a = nodeXY(w.a), b = nodeXY(w.b); return <g key={i}><path d={wirePath(a, b)} stroke="#0007" strokeWidth={6} fill="none" transform="translate(0 2)" /><path d={wirePath(a, b)} stroke={w.color} strokeWidth={4.2} fill="none" strokeLinecap="round" /></g> })}
      </svg>
      <div className="hero-term">{cmds.slice(0, lines).map((c, i) => <div key={i} className={c.startsWith('$') ? '' : 'out'}>{c.startsWith('$') ? <><span className="p">micro@raspberrypi:~/lab6</span> {c}</> : c}</div>)}<span className="cursor" /></div>
    </div>
  )
}
