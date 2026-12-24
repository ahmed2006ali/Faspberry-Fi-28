import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Power, Trash2, RotateCcw, RotateCw, FlipHorizontal2, CircleCheck, Circle, Lightbulb, FileCode2, Cable, TriangleAlert, Wrench, Eye, ChevronDown, PanelRightClose, PanelRightOpen, Maximize, Minimize } from 'lucide-react'
import { Canvas } from '../bench/Canvas'
import { PiTerminal, shellRef } from '../term/Terminal'
import { CodePane } from '../term/CodePane'
import { BenchCheck } from '../bench/BenchCheck'
import { enterFullscreen, exitFullscreen, isFullscreen } from '../ui/fullscreen'
import { useBench, WIRE_COLORS } from '../sim/store'
import { PART_META, PartType, Part, legsValid, legNodes } from '../sim/parts'
import { ROWS, BB, isPiRotated, rotatePi } from '../sim/layout'
import { PRESETS, CODE } from '../content/presets'
import { SCENARIOS, Scenario } from '../content/scenarios'
import { SOLUTIONS } from '../content/solutions'
import { HEADER } from '../sim/pins'

function FullscreenButton() {
  const [fs, setFs] = useState(isFullscreen())
  useEffect(() => { const h = () => setFs(isFullscreen()); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h) }, [])
  return <button className="icon-tool" onClick={() => (fs ? exitFullscreen() : enterFullscreen())} aria-pressed={fs} title={fs ? 'Exit full screen' : 'Full screen'} aria-label={fs ? 'Exit full screen' : 'Full screen'}>{fs ? <Minimize size={16} /> : <Maximize size={16} />}</button>
}

const COLOR_NAMES: Record<string, string> = { '#d9412b': 'Red', '#1f1f1f': 'Black', '#e8a33a': 'Orange', '#2f7de1': 'Blue', '#3fa34d': 'Green', '#f2f2ee': 'White', '#9056c9': 'Purple', '#e2c42f': 'Yellow' }

/** Small toolbar dropdown: closes on outside click or Escape. */
function Dropdown({ label, value, children }: { label: string; value: React.ReactNode; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="dd" ref={ref}>
      <button className="dd-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}><span className="tool-label">{label}</span>{value}<ChevronDown size={14} /></button>
      {open && <div className="dd-menu" role="menu">{children(() => setOpen(false))}</div>}
    </div>
  )
}

const LABS = [['lab6', 'Lab 6 · LED'], ['lab7', 'Lab 7 · 7-segment'], ['lab8', 'Lab 8 · Keypad'], ['lab9', 'Lab 9 · LCD']] as const

export default function Bench() {
  const [sp, setSp] = useSearchParams()
  const s = useBench()
  const scenario = SCENARIOS.find(x => x.id === sp.get('task')) ?? null
  const [tab, setTab] = useState<'task' | 'parts' | 'inspect'>(scenario ? 'task' : 'parts')
  const [panelOpen, setPanelOpen] = useState(() => { try { return localStorage.getItem('pibench.panel') !== '0' } catch { return true } })
  const togglePanel = () => setPanelOpen(o => { try { localStorage.setItem('pibench.panel', o ? '0' : '1') } catch { /* */ } return !o })
  const [, force] = useState(0)
  useEffect(() => { const t = setInterval(() => force(x => x + 1), 500); return () => clearInterval(t) }, [])

  useEffect(() => {
    const lab = sp.get('lab')
    if (lab && PRESETS[lab] && sp.get('load') === '1') { s.load(PRESETS[lab]().parts, PRESETS[lab]().wires); useBench.setState({ activeLab: lab }); sp.delete('load'); setSp(sp, { replace: true }) }
    let last = ''; try { last = sessionStorage.getItem('pibench.task') ?? '' } catch { /* */ }
    if (scenario) useBench.setState({ activeLab: scenario.lab })
    if (scenario && last !== scenario.id && sp.get('mode') !== 'watch') { scenario.setup(); try { sessionStorage.setItem('pibench.task', scenario.id) } catch { /* */ } }
  }, []) // eslint-disable-line

  const startScenario = (sc: Scenario, mode: 'try' | 'watch' = 'try') => { if (mode === 'watch') { try { sessionStorage.setItem('pibench.task', sc.id) } catch { /* */ } setSp({ task: sc.id, mode: 'watch' }); setTab('task'); return } if (s.powered) s.setPower(false); sc.setup(); useBench.setState({ activeLab: sc.lab }); shellRef.current.outLog = ''; try { sessionStorage.setItem('pibench.task', sc.id) } catch { /* */ } setSp({ task: sc.id }); setTab('task'); s.toast('info', 'Task loaded. Files are in ~/' + sc.lab) }

  const addPart = (type: PartType) => {
    if (!PART_META[type].onBoard) { s.addPart({ type, col: 1, row: 'a' }); return }
    const rows = type === 'seg7' ? ['e'] : ROWS.filter(r => r.length === 1)
    const used = s.usedNodes()
    for (const row of rows) for (let col = 2; col <= BB.cols; col += 1) {
      const p = { id: 'x', type, col, row, ohms: type === 'resistor' ? 330 : undefined } as Part
      if (legsValid(p) && legNodes(p).every(l => !used.has(l.node))) { s.addPart({ type, col, row: row as Part['row'], ohms: p.ohms }); return }
    }
    s.toast('info', 'No room left on the breadboard.')
  }
  const selPart = s.parts.find(p => p.id === s.selected); const selWire = s.wires.find(w => w.id === s.selected)
  const activeLab = LABS.find(([id]) => id === s.activeLab)

  return (
    <div className="bench">
      <div className="toolbar">
        <div className="toolbar-left">
          <Dropdown label="" value={<span>{activeLab?.[1].split(' · ')[0] ?? 'Choose a lab…'}</span>}>
            {close => LABS.map(([id, label]) => <button key={id} role="menuitem" className={s.activeLab === id ? 'is-on' : ''} onClick={() => { close(); if (s.powered) s.setPower(false); s.load(PRESETS[id]().parts, PRESETS[id]().wires); useBench.setState({ activeLab: id }) }}>{label.split(' · ')[0]}</button>)}
          </Dropdown>
        </div>
        <div className="toolbar-title" aria-live="polite">{activeLab?.[1].split(' · ')[1] ?? 'Simulator'}</div>
        <div className="toolbar-right">
          <button className={`power-btn${s.powered ? ' on' : ''}${s.booting ? ' booting' : ''}`} onClick={() => s.setPower(!(s.powered || s.booting))} aria-pressed={s.powered} title="Plug / unplug the 5 V supply">
            <Power size={15} /> {s.powered ? 'On' : s.booting ? 'Booting…' : 'Off'}
          </button>
          <Dropdown label="Jumper" value={<><span className="swatch-dot" style={{ background: s.wireColor }} />{COLOR_NAMES[s.wireColor] ?? 'Colour'}</>}>
            {close => WIRE_COLORS.map(c => <button key={c} role="menuitemradio" aria-checked={s.wireColor === c} className={s.wireColor === c ? 'is-on' : ''} onClick={() => { useBench.setState({ wireColor: c }); close() }}><span className="swatch-dot" style={{ background: c }} />{COLOR_NAMES[c]}</button>)}
          </Dropdown>
          <button className="icon-tool" onClick={() => { rotatePi(); force(x => x + 1) }} aria-pressed={isPiRotated()} title={isPiRotated() ? 'Rotate Raspberry Pi back' : 'Rotate Raspberry Pi 90°'} aria-label={isPiRotated() ? 'Rotate Raspberry Pi back' : 'Rotate Raspberry Pi 90°'}><RotateCw size={16} /></button>
          <button className="icon-tool" onClick={() => { if (confirm('Remove every part and wire from the bench?')) s.clear() }} title="Clear bench" aria-label="Clear bench"><Trash2 size={16} /></button>
          <FullscreenButton />
          <button className="icon-tool" onClick={togglePanel} aria-pressed={panelOpen} aria-controls="bench-panel" title={panelOpen ? 'Hide sidebar' : 'Show sidebar'} aria-label={panelOpen ? 'Hide sidebar' : 'Show sidebar'}>
            {panelOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          </button>
        </div>
      </div>

      <div className={`bench-main${panelOpen ? '' : ' panel-hidden'}`}>
        <div className="bench-stage">
          <Canvas />
          <BenchCheck />
          <div className="toasts">{s.toasts.map(t => <div key={t.id} className={`toast ${t.kind}`}>{t.kind !== 'info' && <TriangleAlert size={15} />}{t.msg}</div>)}</div>
        </div>
        {panelOpen && <aside className="panel" id="bench-panel">
          <div className="tabs" role="tablist">
            {(['task', 'parts', 'inspect'] as const).map(t => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t === 'task' ? 'Exam tasks' : t === 'parts' ? 'Parts' : 'Inspect'}{t === 'inspect' && s.result.hazards.length > 0 && <span className="dot" />}</button>)}
          </div>
          {tab === 'task' && (scenario ? <TaskView sc={scenario} onBack={() => setSp({})} /> : (
            <div className="panel-body">
              <p className="muted">Practical-exam style tasks. Each one sets up the bench and the files in <code>~/labN</code>, then checks your result live.</p>
              {LABS.map(([lab, label]) => (
                <div key={lab} className="task-group"><h4>{label}</h4>
                  {SCENARIOS.filter(x => x.lab === lab).map(x => <div key={x.id} className="task-row"><button onClick={() => startScenario(x)}><Wrench size={14} />{x.title}</button><button className="watch-link" onClick={() => { startScenario(x, 'watch') }} title="Watch the solution"><Eye size={14} /> Solution</button></div>)}
                </div>))}
            </div>))}
          {tab === 'parts' && (
            <div className="panel-body">
              <div className="parts-grid">
                {(Object.keys(PART_META) as PartType[]).map(t => (
                  <button key={t} className="part-card" draggable onDragStart={e => { e.dataTransfer.setData("pibench/part", t); e.dataTransfer.effectAllowed = "copy" }} onClick={() => addPart(t)} title="Drag onto the breadboard, or click to drop it in a free spot">
                    <PartIcon t={t} /><span><b>{PART_META[t].label}</b><small>{PART_META[t].note}</small></span>
                  </button>))}
              </div>
              <p className="muted small">Drag a part onto the breadboard — or click it to drop it in the first free spot. Drag either metal lead on the LED or resistor to choose its hole.</p>
              <h4>Starter files</h4>
              <p className="muted">Copies the lab's template into <code>~/labN</code> so you can open it with nano.</p>
              <div className="row-wrap">{LABS.map(([lab]) => <button key={lab} className="chip" onClick={() => { const sh = shellRef.current; const dir = `/home/micro/${lab}`; if (!sh.node(dir)) sh.exec(`mkdir ${dir}`); sh.writeFile(`${dir}/${CODE[lab].file}`, CODE[lab].starter); s.toast('info', `~/${lab}/${CODE[lab].file} is ready`) }}><FileCode2 size={13} /> {CODE[lab].file}</button>)}</div>
              <h4>How to wire</h4>
              <ul className="howto">
                <li>Click a header pin, then a breadboard hole — that is one jumper.</li>
                <li>Drag a part body to move it; drag each LED or resistor lead to a free hole.</li>
                <li>Click a wire or part, then <kbd>Del</kbd> to unplug it. <kbd>R</kbd> flips an LED.</li>
                <li>Holes a–e in one column are joined; so are f–j. The gap splits them.</li>
              </ul>
            </div>)}
          {tab === 'inspect' && (
            <div className="panel-body">
              {s.result.hazards.length ? s.result.hazards.map((h, i) => <div key={i} className={`hazard ${h.level}`}><TriangleAlert size={15} />{h.msg}</div>) : <div className="ok-line"><CircleCheck size={15} /> No electrical problems detected.</div>}
              {selPart && (
                <div className="inspect-card"><h4>{PART_META[selPart.type].label}</h4>
                  {selPart.type === 'led' && <div className="row-wrap">
                    <button className="chip" onClick={() => s.updatePart(selPart.id, { flipped: !selPart.flipped })}><FlipHorizontal2 size={13} /> Flip legs</button>
                    {['#ff3d2e', '#2fd06a', '#ffcc33', '#3d8bff'].map(c => <button key={c} className={`swatch${(selPart.color ?? '#ff3d2e') === c ? ' is-on' : ''}`} style={{ background: c }} aria-label="LED colour" onClick={() => s.updatePart(selPart.id, { color: c })} />)}</div>}
                  {selPart.type === 'resistor' && <div className="row-wrap">{[220, 330, 1000, 10000].map(o => <button key={o} className={`chip${(selPart.ohms ?? 330) === o ? ' is-on' : ''}`} onClick={() => s.updatePart(selPart.id, { ohms: o })}>{o >= 1000 ? o / 1000 + 'k' : o} Ω</button>)}</div>}
                  <button className="ghost danger" onClick={() => s.remove(selPart.id)}><Trash2 size={14} /> Remove</button>
                </div>)}
              {selWire && <div className="inspect-card"><h4><Cable size={14} /> Jumper</h4><p className="muted">{describe(selWire.a)} → {describe(selWire.b)}</p><button className="ghost danger" onClick={() => s.remove(selWire.id)}><Trash2 size={14} /> Unplug</button></div>}
              <h4>Live GPIO</h4>
              <GpioTable />
            </div>)}
        </aside>}
      </div>
      <div className="bench-bottom"><CodePane /><div className="bench-term"><PiTerminal /></div></div>
    </div>
  )
}

function describe(n: string) { const [k, a, b] = n.split(':'); if (k === 'p') { const h = HEADER[+a - 1]; return `pin ${a} (${h.kind === 'gpio' ? 'GPIO' + h.bcm : h.name})` } if (k === 'h') return `hole ${b.toUpperCase()}${a}`; return `${a.toUpperCase()} pin ${+b + 1}` }

function GpioTable() {
  const gpio = useBench(s => s.gpio)
  const used = Object.entries(gpio)
  if (!used.length) return <p className="muted">No pins configured yet. Run a program or <code>gpio -g mode 19 out</code>.</p>
  return <table className="gpio-table"><thead><tr><th>BCM</th><th>Phys</th><th>Mode</th><th>V</th></tr></thead><tbody>
    {used.sort((a, b) => +a[0] - +b[0]).map(([b, g]) => <tr key={b}><td>{b}</td><td>{HEADER.find(h => h.bcm === +b)?.phys}</td><td>{g.mode}</td><td className={g.mode === 'OUT' && g.value ? 'hi' : ''}>{g.mode === 'OUT' ? g.value : useBench.getState().result.readBcm(+b).v}</td></tr>)}
  </tbody></table>
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const NEEDS: Record<string, PartType[]> = { lab6: ['resistor', 'led'], lab7: ['seg7'], lab8: ['keypad'], lab9: ['lcd'] }
const wiredOk = (lab: string) => { const st = useBench.getState(); return NEEDS[lab].every(t => st.parts.some(p => p.type === t)) && st.wires.length >= (lab === 'lab6' ? 2 : 8) }

/** One-click add for the parts a task needs but the bench doesn't have yet. */
function NeedParts({ lab }: { lab: string }) {
  const parts = useBench(s => s.parts)
  const missing = NEEDS[lab].filter(t => !parts.some(p => p.type === t))
  if (!missing.length) return null
  const add = (t: PartType) => {
    const st = useBench.getState()
    if (!PART_META[t].onBoard) { st.addPart({ type: t, col: 1, row: 'a' }); return }
    const ref = PRESETS[lab]?.().parts.find(p => p.type === t)   // same spot as the lab diagram, if free
    if (ref && st.addPart({ type: t, col: ref.col, row: ref.row, ohms: ref.ohms })) return
    const used = st.usedNodes(); const rows = t === 'seg7' ? ['e'] : ['b', 'c', 'd']
    for (const row of rows) for (let col = 3; col <= BB.cols; col++) { const p = { id: 'x', type: t, col, row, ohms: t === 'resistor' ? 330 : undefined } as Part; if (legsValid(p) && legNodes(p).every(l => !used.has(l.node))) { st.addPart({ type: t, col, row: row as Part['row'], ohms: p.ohms }); return } }
  }
  return <div className="need"><span>Parts you need:</span>{missing.map(t => <button key={t} className="chip" onClick={() => add(t)}>+ {PART_META[t].label}</button>)}</div>
}

/** Set up the solved bench, put the full code in the editor, power on and run it — narrated in the panel. */
export async function watchSolution(sc: Scenario) {
  const sol = SOLUTIONS[sc.id]; const st = useBench.getState(); const sh = shellRef.current
  shellRef.interrupt?.(); await sleep(150)
  st.setPower(false)
  const dir = `/home/micro/${sc.lab}`; const f = `${dir}/${CODE[sc.lab].file}`; const exe = CODE[sc.lab].file.replace('.c', '')
  if (!sh.node(dir)) await sh.exec(`mkdir ${dir}`)
  const cur = sh.node(f); if (cur && cur.t === 'f' && cur.data.trim() && cur.data !== sol.code) sh.writeFile(f.replace('.c', '_mine.c'), cur.data)
  sh.writeFile(f, sol.code)
  const w = sol.wiring(); st.load(w.parts, w.wires)
  useBench.setState({ activeLab: sc.lab, ledToggles: {}, segFrames: [] }); sh.outLog = ''
  document.dispatchEvent(new CustomEvent('pibench-open', { detail: f }))
  st.setPower(true); await sleep(1900)
  for (let i = 0; i < 20 && !shellRef.run; i++) await sleep(100)
  shellRef.run?.(`cd ~/${sc.lab} && gcc ${CODE[sc.lab].file} -o ${exe} -lwiringPi && ./${exe}`)
}

function TaskView({ sc, onBack }: { sc: Scenario; onBack: () => void }) {
  const [sp, setSp] = useSearchParams()
  const mode = sp.get('mode') === 'watch' ? 'watch' : 'try'
  const [hint, setHint] = useState(false); const [showCode, setShowCode] = useState(false)
  const sol = SOLUTIONS[sc.id]
  const results = sc.checks.map(c => ({ ...c, pass: (() => { try { return c.ok() } catch { return false } })() }))
  const all = results.every(r => r.pass)
  const setMode = (m: 'try' | 'watch') => {
    const n = new URLSearchParams(sp); n.set('mode', m); setSp(n, { replace: true })
    if (m === 'watch') watchSolution(sc)
    else { shellRef.interrupt?.(); useBench.getState().setPower(false); sc.setup(); useBench.setState({ activeLab: sc.lab, ledToggles: {}, segFrames: [] }); document.dispatchEvent(new CustomEvent('pibench-open', { detail: `/home/micro/${sc.lab}/${CODE[sc.lab].file}` })) }
  }
  useEffect(() => { if (mode === 'watch') watchSolution(sc) }, [sc.id]) // eslint-disable-line
  return (
    <div className="panel-body">
      <button className="link-btn" onClick={onBack}>← All tasks</button>
      <h3 className="task-title">{sc.title}</h3>
      <div className="seg-ctl" role="tablist" aria-label="Task mode">
        <button role="tab" aria-selected={mode === 'try'} onClick={() => setMode('try')}><Wrench size={13} /> Try it myself</button>
        <button role="tab" aria-selected={mode === 'watch'} onClick={() => setMode('watch')}><Eye size={13} /> Watch solution</button>
      </div>
      {mode === 'try' ? <>
        <p>{sc.brief}</p>
        <NeedParts lab={sc.lab} />
        <ol className="how">
          <li className={wiredOk(sc.lab) ? 'done' : ''}><b>Wire</b> the circuit with the Pi unplugged{sc.lab === 'lab6' ? ' (pin 35 → resistor → LED → pin 39)' : ''}.</li>
          <li><b>Write</b> or fix the code in the editor below.</li>
          <li><b>Run</b> — it saves, compiles and runs. Bench check tells you what's wrong.</li>
        </ol>
        <ul className="checks">{results.map(r => <li key={r.label} className={r.pass ? 'pass' : ''}>{r.pass ? <CircleCheck size={16} /> : <Circle size={16} />}{r.label}</li>)}</ul>
        {all && <div className="done-banner">Task complete. Show it to the examiner.</div>}
        <div className="row-wrap">
          <button className="chip" onClick={() => setHint(h => !h)}><Lightbulb size={13} /> {hint ? 'Hide hint' : 'Show hint'}</button>
          <button className="chip" onClick={() => setMode('try')}><RotateCcw size={13} /> Reset task</button>
          <Link className="chip" to={`/lab/${sc.lab}`}>Open lesson</Link>
        </div>
        {hint && <p className="hint-box">{sc.hint}</p>}
      </> : <>
        <p className="muted small">The bench below is now wired correctly, the full code is in the editor, and the commands are typed into the terminal for you.</p>
        <h4>What to do</h4>
        <ol className="sol-steps">{sol.fix.map((f, i) => <li key={i}>{f}</li>)}</ol>
        <h4>Commands</h4>
        <pre className="sol-cmd">{`cd ~/${sc.lab}\ngcc ${CODE[sc.lab].file} -o ${CODE[sc.lab].file.replace('.c', '')} -lwiringPi\n./${CODE[sc.lab].file.replace('.c', '')}`}</pre>
        <h4>What you should see</h4>
        <p className="expect">{sol.expect}</p>
        {sol.interact && <p className="hint-box">{sol.interact}</p>}
        <ul className="checks">{results.map(r => <li key={r.label} className={r.pass ? 'pass' : ''}>{r.pass ? <CircleCheck size={16} /> : <Circle size={16} />}{r.label}</li>)}</ul>
        <div className="row-wrap">
          <button className="chip" onClick={() => watchSolution(sc)}><RotateCcw size={13} /> Replay</button>
          <button className="chip" onClick={() => setShowCode(v => !v)}><FileCode2 size={13} /> {showCode ? 'Hide code' : 'Show full code'}</button>
          <button className="chip is-on" onClick={() => setMode('try')}><Wrench size={13} /> Now try it myself</button>
        </div>
        {showCode && <pre className="sol-code">{sol.code}</pre>}
        <p className="muted small">Your own attempt (if any) was saved as <code>~/{sc.lab}/{CODE[sc.lab].file.replace('.c', '_mine.c')}</code>.</p>
      </>}
    </div>
  )
}

function PartIcon({ t }: { t: PartType }) {
  const c = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden>
    {t === 'led' && <><path {...c} d="M11 18v-6a5 5 0 0 1 10 0v6zM9.5 18h13M13 18v9M19 18v6" /></>}
    {t === 'resistor' && <><path {...c} d="M3 16h6M23 16h6" /><rect {...c} x="9" y="12" width="14" height="8" rx="3" /><path {...c} d="M13 12v8M16 12v8M19 12v8" /></>}
    {t === 'button' && <><rect {...c} x="7" y="10" width="18" height="14" rx="2" /><circle {...c} cx="16" cy="17" r="4" /><path {...c} d="M10 24v4M22 24v4" /></>}
    {t === 'seg7' && <><rect {...c} x="7" y="4" width="18" height="24" rx="2" /><path {...c} d="M12 9h8M21 10v5M21 18v5M12 24h8M11 18v5M11 10v5M12 16h8" /></>}
    {t === 'lcd' && <><rect {...c} x="3" y="8" width="26" height="16" rx="2" /><rect {...c} x="6" y="11" width="20" height="10" /><path {...c} d="M8 5v3M12 5v3M16 5v3M20 5v3M24 5v3" /></>}
    {t === 'keypad' && <><rect {...c} x="6" y="3" width="20" height="22" rx="2" />{[0, 1, 2, 3].map(r => [0, 1, 2, 3].map(k => <rect key={`${r}${k}`} x={8.5 + k * 4.2} y={5.5 + r * 4.6} width="2.6" height="2.6" fill="currentColor" />))}<path {...c} d="M12 25v5M20 25v5" /></>}
  </svg>
}
