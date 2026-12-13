import { useEffect, useRef, useState } from 'react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import CodeMirror from '@uiw/react-codemirror'
import { cpp } from '@codemirror/lang-cpp'
import { cHighlight } from './cmTheme'
import { EditorView } from '@codemirror/view'
import { Shell, ShellIO } from './shell'
import { useBench } from '../sim/store'
import { placeholderCheck } from '../sim/diagnose'

const io: ShellIO = { write: () => {}, clear: () => {}, openNano: async () => {} }
export const shellRef: { current: Shell; type?: (s: string) => void; run?: (cmd: string) => boolean; interrupt?: () => void } = { current: new Shell({ write: s => io.write(s), clear: () => io.clear(), openNano: (a, b, c) => io.openNano(a, b, c) }) }
const COMMANDS = ['ls', 'cd', 'pwd', 'mkdir', 'nano', 'cat', 'gcc', 'gpio', 'sudo', 'clear', 'rm', 'cp', 'mv', 'touch', 'echo', 'hostname', 'history', 'help', 'git', 'apt', 'shutdown', 'reboot']

const editorTheme = EditorView.theme({
  '&': { backgroundColor: '#0c0f0d', color: '#d7dfd8', height: '100%', fontSize: '13px' },
  '.cm-content': { fontFamily: 'IBM Plex Mono, monospace', caretColor: '#7cf29a' },
  '.cm-gutters': { backgroundColor: '#0c0f0d', color: '#4e5b52', border: 'none' },
  '.cm-activeLine': { backgroundColor: '#ffffff08' }, '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#8fa395' },
  '&.cm-focused .cm-cursor': { borderLeftColor: '#7cf29a' }, '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: '#2d5a3c !important' },
}, { dark: true })

export function PiTerminal() {
  const host = useRef<HTMLDivElement>(null)
  const powered = useBench(s => s.powered); const booting = useBench(s => s.booting)
  const [nano, setNano] = useState<null | { path: string; text: string; dirty: boolean; ask: boolean; msg: string; done: () => void; save: (s: string) => void }>(null)
  const nanoRef = useRef(nano); nanoRef.current = nano
  const termRef = useRef<XTerm | null>(null)
  const intRef = useRef<() => void>(() => {})

  useEffect(() => {
    if (!powered) return
    const term = new XTerm({ fontFamily: '"IBM Plex Mono", ui-monospace, monospace', fontSize: 13, lineHeight: 1.25, cursorBlink: true, allowProposedApi: true,
      theme: { background: '#0c0f0d', foreground: '#d7dfd8', cursor: '#7cf29a', selectionBackground: '#2d5a3c', green: '#59d47f', brightGreen: '#7cf29a', blue: '#6aa7ff', brightBlue: '#82b6ff', red: '#ff6b5e', brightRed: '#ff7a6e', magenta: '#d38cff', brightMagenta: '#e0a6ff', cyan: '#5fd0d6', yellow: '#e8c35a', black: '#0c0f0d' } })
    const fit = new FitAddon(); term.loadAddon(fit); term.open(host.current!); termRef.current = term
    if (import.meta.env.DEV) (window as any).__term = term
    const ro = new ResizeObserver(() => { try { fit.fit() } catch { /* */ } }); ro.observe(host.current!); setTimeout(() => fit.fit(), 30)
    const sh = shellRef.current
    io.write = s => term.write(s); io.clear = () => term.clear()
    io.openNano = (path, content, save) => new Promise<void>(done => setNano({ path, text: content, dirty: false, ask: false, msg: content ? `[ Read ${content.split('\n').length} lines ]` : '[ New File ]', done, save }))
    let buf = '', cur = 0, hi = sh.history.length, busy = false
    const redraw = () => { term.write('\r\x1b[K' + sh.prompt() + buf); const back = buf.length - cur; if (back) term.write(`\x1b[${back}D`) }
    term.write(`\x1b[2mMobaXterm · SSH session to raspberrypi.local\x1b[0m\r\nLinux raspberrypi 6.6.51+rpt-rpi-v8 aarch64\r\n\r\nThe programs included with the Debian GNU/Linux system are free software.\r\nLast login: ${new Date().toDateString()} from 192.168.1.17\r\n\x1b[2mType help for the commands this Pi understands.\x1b[0m\r\n\r\n`)
    term.write(sh.prompt())
    const submit = async (line: string) => {
      term.write('\r\n'); busy = true; buf = ''; cur = 0
      await sh.exec(line)
      busy = false; hi = sh.history.length
      if (useBench.getState().powered) term.write(sh.prompt())
      const nx = queue.shift()
      if (nx) { buf = nx.text; cur = buf.length; term.write(buf); if (nx.go) submit(buf) }
    }
    const queue: { text: string; go: boolean }[] = []
    shellRef.type = (s: string) => { if (busy) return; buf = s; cur = s.length; redraw(); term.focus() }
    const interrupt = () => { if (busy && sh.running) { sh.abort = true } else if (!busy) { term.write('^C\r\n' + sh.prompt()); buf = ''; cur = 0 } }
    intRef.current = () => { interrupt(); term.focus() }
    shellRef.interrupt = interrupt; (window as any).__pibInterrupt = interrupt
    shellRef.run = (cmd: string) => { if (busy || nanoRef.current) return false; buf = cmd; cur = cmd.length; redraw(); submit(cmd); return true }
    term.attachCustomKeyEventHandler(e => { if (e.type === 'keydown' && e.ctrlKey && (e.key === 'c' || e.key === 'C') && !term.hasSelection()) { if (!nanoRef.current) interrupt(); e.preventDefault(); return false } return true })
    const disp = term.onData(d => {
      if (nanoRef.current) return
      if (d === '\x03') { interrupt(); return }
      if (busy) return
      if (d === '\r') { submit(buf); return }
      if (d === '\x7f') { if (cur > 0) { buf = buf.slice(0, cur - 1) + buf.slice(cur); cur--; redraw() } return }
      if (d === '\x0c') { term.clear(); redraw(); return }
      if (d === '\x1b[A') { if (hi > 0) { hi--; buf = sh.history[hi]; cur = buf.length; redraw() } return }
      if (d === '\x1b[B') { if (hi < sh.history.length) { hi++; buf = sh.history[hi] ?? ''; cur = buf.length; redraw() } return }
      if (d === '\x1b[D') { if (cur > 0) { cur--; term.write(d) } return }
      if (d === '\x1b[C') { if (cur < buf.length) { cur++; term.write(d) } return }
      if (d === '\t') {
        const parts = buf.slice(0, cur).split(' '); const word = parts[parts.length - 1]
        const opts = parts.length === 1 && !word.includes('/') ? COMMANDS.filter(c => c.startsWith(word)) : sh.names(word)
        if (opts.length === 1) { const add = opts[0].slice(word.length) + (opts[0].endsWith('/') ? '' : parts.length === 1 ? ' ' : ''); buf = buf.slice(0, cur) + add + buf.slice(cur); cur += add.length; redraw() }
        else if (opts.length > 1) { let p = opts[0]; for (const o of opts) while (!o.startsWith(p)) p = p.slice(0, -1); if (p.length > word.length) { const add = p.slice(word.length); buf = buf.slice(0, cur) + add + buf.slice(cur); cur += add.length; redraw() } else { term.write('\r\n' + opts.map(o => o.split('/').filter(Boolean).pop() + (o.endsWith('/') ? '/' : '')).join('  ') + '\r\n'); redraw() } }
        return
      }
      if (d.startsWith('\x1b')) return
      if (d.length > 1 && /[\r\n]/.test(d)) {
        const lines = d.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
        const first = buf + lines.shift()!
        lines.forEach((l, i) => { if (i < lines.length - 1 || l) queue.push({ text: l, go: i < lines.length - 1 }) })
        buf = first; cur = buf.length; redraw(); if (busy) return; submit(buf); return
      }
      const clean = d
      buf = buf.slice(0, cur) + clean + buf.slice(cur); cur += clean.length; redraw()
    })
    term.focus()
    return () => { disp.dispose(); ro.disconnect(); sh.abort = true; io.write = () => {}; term.dispose(); termRef.current = null }
  }, [powered])

  const closeNano = (save: boolean | null) => {
    const n = nanoRef.current; if (!n) return
    if (save === null && n.dirty) { setNano({ ...n, ask: true }); return }
    if (save) n.save(n.text)
    setNano(null); n.done(); setTimeout(() => termRef.current?.focus(), 10)
  }
  const onNanoKey = (e: React.KeyboardEvent) => {
    const n = nanoRef.current; if (!n) return
    if (n.ask) { const k = e.key.toLowerCase(); e.preventDefault(); if (k === 'y') closeNano(true); else if (k === 'n') closeNano(false); else if (e.ctrlKey && k === 'c') setNano({ ...n, ask: false, msg: '[ Cancelled ]' }); return }
    if (e.ctrlKey && (e.key === 'o' || e.key === 'O' || e.key === 's')) { e.preventDefault(); n.save(n.text); setNano({ ...n, dirty: false, msg: `[ Wrote ${n.text.split('\n').length} lines ]` }) }
    if (e.ctrlKey && (e.key === 'x' || e.key === 'X')) { e.preventDefault(); closeNano(null) }
  }

  return (
    <div className="term">
      <div className="term-bar"><span className="term-dot" data-on={powered} />{powered ? 'micro@raspberrypi — SSH' : booting ? 'Booting Raspberry Pi OS…' : 'No connection'}{powered && <button className="term-int" onClick={() => intRef.current()} title="Stop the running program">Ctrl+C</button>}</div>
      {!powered && <div className="term-off">{booting ? <span className="boot">Starting kernel · mounting /dev/mmcblk0p2 · sshd ready…</span> : <><b>The Pi is unplugged.</b><span>Plug in the 5 V supply on the board (bottom-left micro-USB) or use the power switch in the toolbar. Then the SSH session opens here.</span></>}</div>}
      <div ref={host} className="term-host" style={{ display: powered ? 'block' : 'none' }} />
      {nano && (
        <div className="nano" onKeyDownCapture={onNanoKey}>
          <div className="nano-top"><span>GNU nano 7.2</span><span>{nano.path.split('/').pop()}{nano.dirty ? ' *' : ''}</span><span /></div>
          <div className="nano-body"><CodeMirror value={nano.text} autoFocus height="100%" theme={editorTheme} extensions={[cpp(), cHighlight]} basicSetup={{ foldGutter: false, highlightActiveLine: true, autocompletion: false }}
            onChange={v => setNano(n => (n ? { ...n, text: v, dirty: true, msg: '' } : n))} /></div>
          <div className="nano-msg">{nano.ask ? 'Save modified buffer?  Y Yes   N No   ^C Cancel' : nano.msg}</div>
          <div className="nano-keys">
            <button onClick={() => { nano.save(nano.text); setNano({ ...nano, dirty: false, msg: `[ Wrote ${nano.text.split('\n').length} lines ]` }) }}><kbd>^O</kbd> Write Out</button>
            <button onClick={() => closeNano(null)}><kbd>^X</kbd> Exit</button>
            {nano.ask && <><button onClick={() => closeNano(true)}><kbd>Y</kbd> Yes</button><button onClick={() => closeNano(false)}><kbd>N</kbd> No</button></>}
            <span className="nano-hint">Ctrl+O saves · Ctrl+X exits</span>
          </div>
        </div>
      )}
    </div>
  )
}
// Lets Bench check see whether the running program is still an unfinished template
placeholderCheck.fn = (running: string) => { const n = shellRef.current.node(shellRef.current.resolve(running)); return !!n && n.t === 'f' && !!n.exec && /\/\/\s*your\s+code/i.test(n.exec) }
if (import.meta.env.DEV) (window as any).__pib = { shellRef, useBench }
