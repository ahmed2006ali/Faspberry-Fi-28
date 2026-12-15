import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Stethoscope } from 'lucide-react'
import { useBench } from '../sim/store'
import { diagnose } from '../sim/diagnose'

/** Floating live diagnosis: what each part is doing and why. */
export function BenchCheck() {
  const s = useBench()
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('pibench.check') !== '0' } catch { return true } })
  const ref = useRef<HTMLDivElement>(null)
  // Collapse when you click elsewhere, press Escape or move focus away
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const out = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('pointerdown', out, true); document.addEventListener('focusin', out); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('focusin', out); document.removeEventListener('keydown', key) }
  }, [open])
  const diags = useMemo(() => diagnose(s), [s.parts, s.wires, s.result, s.gpio, s.powered, s.running, s.lcd, s.ledToggles, s.stuckRows]) // eslint-disable-line
  if (!diags.length) return null
  const faults = diags.filter(d => d.status === 'fault').length
  const toggle = () => { setOpen(o => { try { localStorage.setItem('pibench.check', o ? '0' : '1') } catch { /* */ } return !o }) }
  return (
    <div ref={ref} className={`bench-check${open ? ' is-open' : ''}`} onPointerDown={e => e.stopPropagation()}>
      <button className="bc-head" onClick={toggle} aria-expanded={open}>
        <Stethoscope size={14} /> Bench check
        <span className={`bc-sum ${faults ? 'fault' : 'ok'}`}>{faults ? `${faults} problem${faults > 1 ? 's' : ''}` : 'no faults'}</span>
        {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </button>
      {open && <ul>{diags.map(d => (
        <li key={d.id} className={d.status} onClick={() => useBench.setState({ selected: d.id })}>
          <div className="bc-row"><span className="bc-dot" /><b>{d.title}</b><span className="bc-state">{d.state}</span></div>
          {d.status !== 'ok' && d.reasons.map((r, i) => <p key={i}>{r}</p>)}
          {d.status === 'ok' && <p className="okline">{d.reasons[0]}</p>}
        </li>))}</ul>}
    </div>
  )
}
