import { useEffect, useMemo, useRef, useState } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { cpp } from '@codemirror/lang-cpp'
import { cHighlight } from './cmTheme'
import { EditorView, keymap } from '@codemirror/view'
import { Save, Hammer, Play, Square, FilePlus2, FileCode2, ChevronDown, Check } from 'lucide-react'
import { shellRef } from './Terminal'
import { useBench } from '../sim/store'
import { CODE } from '../content/presets'

const HOME = '/home/micro'
const theme = EditorView.theme({
  '&': { backgroundColor: 'var(--code-bg)', color: 'var(--code-fg)', height: '100%', fontSize: '13px' },
  '.cm-content': { fontFamily: 'IBM Plex Mono, monospace', caretColor: 'var(--signal)' },
  '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: 'var(--faint)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'var(--code-line)' }, '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--muted)' },
  '&.cm-focused': { outline: 'none' }, '&.cm-focused .cm-cursor': { borderLeftColor: 'var(--signal)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--code-sel) !important' },
})

function listC(): string[] {
  const out: string[] = []
  const walk = (node: any, path: string) => { if (!node || node.t !== 'd') return; for (const [k, v] of Object.entries<any>(node.c)) { if (k === 'WiringPi') continue; const p = `${path}/${k}`; if (v.t === 'd') walk(v, p); else if (k.endsWith('.c')) out.push(p) } }
  walk(shellRef.current.node(HOME), HOME); return out.sort()
}
const short = (p: string) => p.replace(HOME, '~')

/** File menu: files grouped by lab folder, just the file name, the open one ticked. */
function FilePicker({ files, path, onPick }: { files: string[]; path: string; onPick: (f: string) => void }) {
  const [open, setOpen] = useState(false); const [up, setUp] = useState(false); const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    // open upwards when there isn't room below (the editor sits low on the page)
    const r = ref.current!.getBoundingClientRect(); setUp(innerHeight - r.bottom < 330 && r.top > innerHeight - r.bottom)
    const off = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', off, true); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', off, true); document.removeEventListener('keydown', esc) }
  }, [open])
  const folder = (f: string) => short(f).split('/').slice(1, -1).join('/') || '~'
  const label = (dir: string) => (/^lab\d+$/.test(dir) ? dir.replace('lab', 'Lab ') : dir === '~' ? 'Home' : dir)
  const groups = [...new Set(files.map(folder))].map(d => ({ dir: d, files: files.filter(f => folder(f) === d) }))
  const name = (f: string) => f.split('/').pop()!
  return (
    <div className="dd file-dd" ref={ref}>
      <button className="dd-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)} disabled={!files.length}>
        <FileCode2 size={14} />
        {path ? <><span className="fd-name">{name(path)}</span><span className="fd-dir">{label(folder(path))}</span></> : <span className="fd-dir">No .c files yet</span>}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className={`dd-menu${up ? ' up' : ''}`} role="menu">
          {groups.map(g => (
            <div key={g.dir} className="fd-group">
              <div className="fd-head">{label(g.dir)}</div>
              {g.files.map(f => (
                <button key={f} role="menuitemradio" aria-checked={f === path} className={f === path ? 'is-on' : ''} onClick={() => { setOpen(false); onPick(f) }}>
                  <span className="fd-check">{f === path ? <Check size={13} /> : null}</span>
                  <span className="fd-file">{name(f).replace(/_mine\.c$/, '.c')}</span>
                  {/_mine\.c$/.test(f) && <span className="fd-tag">your copy</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function CodePane() {
  const powered = useBench(s => s.powered); const running = useBench(s => s.running)
  const [files, setFiles] = useState<string[]>(listC)
  const [path, setPath] = useState<string>(() => { try { return localStorage.getItem('pibench.editfile') || '' } catch { return '' } })
  const [text, setText] = useState(''); const [saved, setSaved] = useState('')
  const [msg, setMsg] = useState('')
  const [rev, setRev] = useState(0)   // bumps on every load from disk → new editor, new undo history
  const dirty = text !== saved
  const activeLab = useBench(s => s.activeLab)
  // Live copy of the editor state: timers and listeners must never act on a stale snapshot,
  // or they can put one file's text into the editor while another file is selected.
  const cur = useRef({ path, text, saved }); cur.current = { path, text, saved }

  const load = (p: string) => {
    const n = shellRef.current.node(p); const t = n && n.t === 'f' ? n.data : ''
    cur.current = { path: p, text: t, saved: t }
    setPath(p); setText(t); setSaved(t); setRev(r => r + 1); try { localStorage.setItem('pibench.editfile', p) } catch { /* */ }
  }
  const openLab = (lab: keyof typeof CODE) => {
    const p = `${HOME}/${lab}/${CODE[lab].file}`
    if (cur.current.path === p) return
    if (!shellRef.current.node(`${HOME}/${lab}`)) shellRef.current.exec(`mkdir ${HOME}/${lab}`)
    if (!shellRef.current.node(p)) shellRef.current.writeFile(p, CODE[lab].starter)
    const c = cur.current; if (c.path && c.text !== c.saved) shellRef.current.writeFile(c.path, c.text)   // keep unsaved work
    setFiles(listC()); load(p); setMsg(`Opened ${short(p)} for ${lab.replace('lab', 'Lab ')}`)
  }
  // On first show: the loaded lab's file wins over the last file you had open
  useEffect(() => {
    const f = listC(); setFiles(f)
    const lab = useBench.getState().activeLab
    if (lab && lab in CODE) openLab(lab as keyof typeof CODE)
    else if (cur.current.path && f.includes(cur.current.path)) load(cur.current.path)
    else if (f[0]) load(f[0])
  }, []) // eslint-disable-line
  // When a lab or task is loaded, open that lab's program (creating it from the template if needed)
  useEffect(() => { if (activeLab && activeLab in CODE) openLab(activeLab as keyof typeof CODE) }, [activeLab]) // eslint-disable-line
  // Pick up files created in the terminal (nano, tasks) and edits made there to the open file
  useEffect(() => {
    const t = setInterval(() => {
      const f = listC(); setFiles(prev => (prev.join() === f.join() ? prev : f))
      const c = cur.current
      if (!c.path) { if (f[0]) load(f[0]); return }
      if (c.text !== c.saved) return                       // never overwrite unsaved typing
      const n = shellRef.current.node(c.path)
      if (n && n.t === 'f' && n.data !== c.saved) { cur.current = { path: c.path, text: n.data, saved: n.data }; setText(n.data); setSaved(n.data); setRev(r => r + 1) }
    }, 1000)
    return () => clearInterval(t)
  }, []) // eslint-disable-line

  const save = () => { if (!path) return false; shellRef.current.writeFile(path, text); setSaved(text); setMsg(`Saved ${short(path)}`); return true }
  const dir = path.slice(0, path.lastIndexOf('/')); const file = path.slice(path.lastIndexOf('/') + 1); const exe = file.replace(/\.c$/, '')
  const send = async (cmd: string) => {
    const st = useBench.getState()
    if (st.running) { setMsg('A program is still running — press Stop first'); return }
    if (!st.powered) {                                   // power the Pi on for the student instead of refusing
      setMsg('Powering on the Pi…'); if (!st.booting) st.setPower(true)
      for (let i = 0; i < 60 && !(useBench.getState().powered && shellRef.run); i++) await new Promise(r => setTimeout(r, 100))
      await new Promise(r => setTimeout(r, 250))
    }
    if (!shellRef.run?.(cmd)) setMsg('The terminal is busy — press Stop first'); else setMsg('')
  }
  const cd = `cd ${short(dir)} && `
  const actions = {
    compile: () => { save(); send(`${cd}gcc ${file} -o ${exe} -lwiringPi`) },
    run: () => { save(); send(`${cd}gcc ${file} -o ${exe} -lwiringPi && ./${exe}`) },
    stop: () => shellRef.interrupt?.(),
  }
  const keys = useMemo(() => keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => { document.dispatchEvent(new CustomEvent('pibench-save')); return true } }]), [])
  useEffect(() => { const h = () => save(); document.addEventListener('pibench-save', h); return () => document.removeEventListener('pibench-save', h) })
  // Watch-solution / task reset force-open a file even if the editor has unsaved text
  useEffect(() => { const h = (e: Event) => { setFiles(listC()); load((e as CustomEvent).detail) }; document.addEventListener('pibench-open', h); return () => document.removeEventListener('pibench-open', h) })

  const newFile = () => {
    const name = prompt('New C file (inside your home folder), e.g. lab6/blink.c', 'lab6/test.c'); if (!name) return
    const p = `${HOME}/${name.replace(/^~?\/?/, '')}`; const d = p.slice(0, p.lastIndexOf('/'))
    if (!shellRef.current.node(d)) shellRef.current.exec(`mkdir -p ${d}`)
    if (!shellRef.current.node(p)) shellRef.current.writeFile(p, '#include <wiringPi.h>\n#include <stdio.h>\n\nint main(void)\n{\n    wiringPiSetupGpio();\n\n    return 0;\n}\n')
    setFiles(listC()); load(p)
  }
  const starter = (lab: keyof typeof CODE) => { const p = `${HOME}/${lab}/${CODE[lab].file}`; if (!shellRef.current.node(`${HOME}/${lab}`)) shellRef.current.exec(`mkdir ${HOME}/${lab}`); if (!shellRef.current.node(p)) shellRef.current.writeFile(p, CODE[lab].starter); setFiles(listC()); load(p) }

  return (
    <div className="codepane">
      <div className="code-head">
        <FilePicker files={files} path={path} onPick={f => { if (f === path) return; if (dirty && !confirm('Discard unsaved changes?')) return; load(f) }} />
        <button className="icon-btn" onClick={newFile} title="New file" aria-label="New file"><FilePlus2 size={15} /></button>
        {dirty && <span className="dirty" title="Unsaved changes">●</span>}
        <div className="code-actions">
          <button className="tbtn" onClick={() => save()} disabled={!path} title="Save (Ctrl+S)"><Save size={14} /> Save</button>
          <button className="tbtn" onClick={actions.compile} disabled={!path} title="gcc file.c -o file -lwiringPi (powers the Pi on if needed)"><Hammer size={14} /> Compile</button>
          <button className="tbtn go" onClick={actions.run} disabled={!path} title="Compile, then ./file (powers the Pi on if needed)"><Play size={14} /> Run</button>
          <button className="tbtn stop" onClick={actions.stop} disabled={!running} title="Ctrl+C"><Square size={13} /> Stop</button>
        </div>
      </div>
      {path ? (
        <div className="code-editor"><CodeMirror key={`${path}#${rev}`} value={text} height="100%" theme={theme} extensions={[cpp(), cHighlight, keys]} basicSetup={{ foldGutter: false, autocompletion: true }} onChange={v => { setText(v); setMsg(''); if (useBench.getState().build !== 'none') useBench.setState({ build: 'none' }) }} /></div>
      ) : (
        <div className="code-empty"><p>Open a lab template to start writing:</p><div className="row-wrap">{(Object.keys(CODE) as (keyof typeof CODE)[]).map(l => <button key={l} className="chip" onClick={() => starter(l)}>{l}/{CODE[l].file}</button>)}</div><p className="muted">Or create one in the terminal with <code>nano blink.c</code>.</p></div>
      )}
      <div className={`code-foot${running ? ' is-running' : ''}`}>{running ? `● Running ${running} — press Stop (Ctrl+C) to end it` : msg || (powered ? 'Run types the real commands into the terminal → so you learn them too.' : 'Write your code here, then press Run — it saves, compiles and runs it on the Pi.')}</div>
    </div>
  )
}
