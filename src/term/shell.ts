import { compile, run, Exit, Hw } from '../cinterp/c'
import { useBench } from '../sim/store'
import { HEADER, toBcm, Scheme, BCM_TO_WPI } from '../sim/pins'

type F = { t: 'f'; data: string; exec?: string } | { t: 'd'; c: Record<string, F> }
const USER = 'micro', HOME = `/home/${USER}`
const C = { g: '\x1b[1;32m', b: '\x1b[1;34m', r: '\x1b[1;31m', m: '\x1b[1;35m', y: '\x1b[33m', c: '\x1b[36m', d: '\x1b[2m', x: '\x1b[0m', B: '\x1b[1m' }

function initialFs(): F {
  return { t: 'd', c: { home: { t: 'd', c: { [USER]: { t: 'd', c: { Desktop: { t: 'd', c: {} }, Documents: { t: 'd', c: {} }, Downloads: { t: 'd', c: {} } } } } }, usr: { t: 'd', c: { bin: { t: 'd', c: {} }, include: { t: 'd', c: { 'stdio.h': { t: 'f', data: '' } } } } }, tmp: { t: 'd', c: {} } } }
}
const load = () => { try { const s = JSON.parse(localStorage.getItem('pibench.fs') || 'null'); if (s?.root) { if (!s.v2) { s.wp = true; s.v2 = true } return s } } catch { /* */ } return { root: initialFs(), wp: true, v2: true, cwd: HOME } }

export interface ShellIO { write(s: string): void; openNano(path: string, content: string, save: (s: string) => void): Promise<void>; clear(): void }

export class Shell {
  st = load()
  history: string[] = (() => { try { return JSON.parse(localStorage.getItem('pibench.hist') || '[]') } catch { return [] } })()
  running = false; abort = false; runId = 0; outLog = ""
  constructor(public io: ShellIO) {}
  save() { try { localStorage.setItem('pibench.fs', JSON.stringify(this.st)); localStorage.setItem('pibench.hist', JSON.stringify(this.history.slice(-200))) } catch { /* */ } }
  reset() { this.st = { root: initialFs(), wp: true, v2: true, cwd: HOME }; this.save() }
  get cwd(): string { return this.st.cwd }
  prompt() { const p = this.cwd === HOME ? '~' : this.cwd.startsWith(HOME + '/') ? '~' + this.cwd.slice(HOME.length) : this.cwd; return `${C.g}${USER}@raspberrypi${C.x}:${C.b}${p} $${C.x} ` }
  resolve(p: string) {
    if (!p) return this.cwd
    let parts = (p.startsWith('/') ? p : p.startsWith('~') ? HOME + p.slice(1) : this.cwd + '/' + p).split('/')
    const out: string[] = []; for (const x of parts) { if (!x || x === '.') continue; if (x === '..') out.pop(); else out.push(x) }
    parts = out; return '/' + parts.join('/')
  }
  node(abs: string): F | undefined { let n: F = this.st.root; for (const x of abs.split('/').filter(Boolean)) { if (n.t !== 'd') return; n = n.c[x]; if (!n) return } return n }
  parent(abs: string) { const i = abs.lastIndexOf('/'); return { dir: this.node(abs.slice(0, i) || '/'), name: abs.slice(i + 1) } }
  names(prefix: string): string[] {
    const slash = prefix.lastIndexOf('/'); const dirPart = slash >= 0 ? prefix.slice(0, slash + 1) : ''
    const d = this.node(this.resolve(dirPart || '.'))
    if (!d || d.t !== 'd') return []
    return Object.entries(d.c).filter(([k]) => k.startsWith(prefix.slice(slash + 1))).map(([k, v]) => dirPart + k + (v.t === 'd' ? '/' : ''))
  }
  writeFile(abs: string, data: string, exec?: string) { const { dir, name } = this.parent(abs); if (dir?.t === 'd') { dir.c[name] = exec ? { t: 'f', data, exec } : { t: 'f', data }; this.save(); return true } return false }

  async exec(line: string) {
    const w = (s: string) => this.io.write(s.replace(/\n/g, '\r\n'))
    line = line.trim(); if (!line) return
    this.history.push(line); this.save()
    if (line.includes('&&')) { for (const part of line.split('&&')) { const ok = await this.exec1(part.trim(), w); if (!ok) break } return }
    await this.exec1(line, w)
  }

  private async exec1(line: string, w: (s: string) => void): Promise<boolean> {
    let redirect: string | null = null
    const rm = line.match(/^(.*?)\s*>\s*(\S+)$/); if (rm && !line.startsWith('gcc')) { line = rm[1]; redirect = rm[2] }
    const args = (line.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(a => a.replace(/^["']|["']$/g, ''))
    let cmd = args.shift()!; let sudo = false
    if (cmd === 'sudo') { sudo = true; cmd = args.shift() ?? ''; if (!cmd) { w('usage: sudo command\n'); return false } }
    const err = (m: string) => { w(m + '\n'); return false }
    const bench = useBench.getState()
    switch (cmd) {
      case 'pwd': w(this.cwd + '\n'); return true
      case 'whoami': w((sudo ? 'root' : USER) + '\n'); return true
      case 'clear': this.io.clear(); return true
      case 'hostname': w(args[0] === '-I' ? '192.168.1.42 \n' : 'raspberrypi\n'); return true
      case 'uname': w(args[0] === '-a' ? 'Linux raspberrypi 6.6.51+rpt-rpi-v8 #1 SMP PREEMPT Debian 1:6.6.51-1+rpt3 aarch64 GNU/Linux\n' : 'Linux\n'); return true
      case 'date': w(new Date().toString() + '\n'); return true
      case 'echo': { const s = args.join(' ') + '\n'; if (redirect) { this.writeFile(this.resolve(redirect), s); return true } w(s); return true }
      case 'history': this.history.forEach((h, i) => w(`${String(i + 1).padStart(5)}  ${h}\n`)); return true
      case 'ls': {
        const long = args.some(a => a.startsWith('-') && a.includes('l')), all = args.some(a => a.startsWith('-') && a.includes('a'))
        const target = args.find(a => !a.startsWith('-')); const n = this.node(this.resolve(target ?? '.'))
        if (!n) return err(`ls: cannot access '${target}': No such file or directory`)
        if (n.t === 'f') { w(target + '\n'); return true }
        let names = Object.keys(n.c).sort(); if (all) names = ['.', '..', ...names]
        if (!names.length) return true
        const fmt = (k: string) => { const f = n.c[k]; return !f || f.t === 'd' ? `${C.b}${k}${C.x}` : f.exec ? `${C.g}${k}${C.x}` : k }
        if (long) { w(`total ${names.length * 4}\n`); for (const k of names) { const f = n.c[k]; const d = !f || f.t === 'd'; const ex = f && f.t === 'f' && f.exec; w(`${d ? 'drwxr-xr-x' : ex ? '-rwxr-xr-x' : '-rw-r--r--'} 1 ${USER} ${USER} ${String(d ? 4096 : ex ? 70880 : (f as any).data.length).padStart(5)} Dec 14 10:21 ${fmt(k)}\n`) } }
        else w(names.map(fmt).join('  ') + '\n')
        return true
      }
      case 'cd': {
        const p = this.resolve(args[0] ?? '~'); const n = this.node(p)
        if (!n) return err(`bash: cd: ${args[0]}: No such file or directory`)
        if (n.t !== 'd') return err(`bash: cd: ${args[0]}: Not a directory`)
        this.st.cwd = p; this.save(); return true
      }
      case 'mkdir': {
        const ps = args.filter(a => !a.startsWith('-')); if (!ps.length) return err('mkdir: missing operand')
        for (const a of ps) { const abs = this.resolve(a); if (this.node(abs)) return err(`mkdir: cannot create directory '${a}': File exists`); const { dir, name } = this.parent(abs); if (dir?.t !== 'd') return err(`mkdir: cannot create directory '${a}': No such file or directory`); dir.c[name] = { t: 'd', c: {} } }
        this.save(); return true
      }
      case 'touch': for (const a of args) { const abs = this.resolve(a); if (!this.node(abs)) this.writeFile(abs, '') } return true
      case 'rm': case 'rmdir': {
        const rec = args.some(a => /^-\w*r/.test(a)); const ps = args.filter(a => !a.startsWith('-'))
        if (!ps.length) return err(`${cmd}: missing operand`)
        for (const a of ps) { const abs = this.resolve(a); const n = this.node(abs); if (!n) return err(`${cmd}: cannot remove '${a}': No such file or directory`); if (n.t === 'd' && cmd === 'rm' && !rec) return err(`rm: cannot remove '${a}': Is a directory`); const { dir, name } = this.parent(abs); if (dir?.t === 'd') delete dir.c[name] }
        this.save(); return true
      }
      case 'cp': case 'mv': {
        const [a, b] = args.filter(x => !x.startsWith('-')); if (!a || !b) return err(`${cmd}: missing file operand`)
        const src = this.node(this.resolve(a)); if (!src) return err(`${cmd}: cannot stat '${a}': No such file or directory`)
        let dst = this.resolve(b); const dn = this.node(dst); if (dn?.t === 'd') dst += '/' + a.split('/').pop()
        const { dir, name } = this.parent(dst); if (dir?.t !== 'd') return err(`${cmd}: cannot create '${b}': No such file or directory`)
        dir.c[name] = JSON.parse(JSON.stringify(src)); if (cmd === 'mv') { const p = this.parent(this.resolve(a)); if (p.dir?.t === 'd') delete p.dir.c[p.name] }
        this.save(); return true
      }
      case 'cat': {
        if (!args.length) return err('cat: missing file operand')
        for (const a of args) { const n = this.node(this.resolve(a)); if (!n) return err(`cat: ${a}: No such file or directory`); if (n.t === 'd') return err(`cat: ${a}: Is a directory`); w(n.exec ? '\x7fELF\x02\x01\x01...(binary)\n' : n.data + (n.data.endsWith('\n') || !n.data ? '' : '\n')) }
        return true
      }
      case 'nano': case 'geany': case 'vi': case 'vim': {
        if (cmd !== 'nano') { w(`${C.d}(this lab uses nano — opening nano)${C.x}\n`) }
        const f = args.find(a => !a.startsWith('-')); if (!f) return err('nano: please give a file name, e.g. nano blink.c')
        const abs = this.resolve(f); const n = this.node(abs)
        if (n?.t === 'd') return err(`nano: ${f}: Is a directory`)
        const { dir } = this.parent(abs); if (dir?.t !== 'd') return err(`[ Directory '${abs.slice(0, abs.lastIndexOf('/'))}' does not exist ]`)
        await this.io.openNano(abs, n?.t === 'f' && !n.exec ? n.data : '', s => this.writeFile(abs, s))
        return true
      }
      case 'chmod': return true
      case 'man': w(`${C.d}No manual entry in the simulator. Try: help${C.x}\n`); return true
      case 'help': w(HELP); return true
      case 'ping': w(`PING ${args.pop() ?? 'google.com'} (142.250.180.14) 56(84) bytes of data.\n64 bytes from 142.250.180.14: icmp_seq=1 ttl=117 time=18.4 ms\n64 bytes from 142.250.180.14: icmp_seq=2 ttl=117 time=17.9 ms\n--- 2 packets transmitted, 2 received, 0% packet loss\n`); return true
      case 'raspi-config': w(`${C.d}raspi-config → Interface Options → SSH → Enable (already enabled on this Pi).${C.x}\n`); return true
      case 'ssh': w(`${C.d}You are already connected over SSH (MobaXterm session to raspberrypi.local).${C.x}\n`); return true
      case 'exit': case 'logout': w('logout\n'); return true
      case 'shutdown': case 'poweroff': case 'reboot': case 'halt': {
        if (!sudo) return err(`${C.r}Call with sudo: sudo ${cmd} ${args.join(' ')}${C.x}`)
        w(`\nBroadcast message from root@raspberrypi:\nThe system will ${cmd === 'reboot' || args.includes('-r') ? 'reboot' : 'power off'} now!\n\nConnection to raspberrypi.local closed.\n`)
        setTimeout(() => { bench.setPower(false); if (cmd === 'reboot' || args.includes('-r')) setTimeout(() => useBench.getState().setPower(true), 600) }, 500)
        return true
      }
      case 'apt': case 'apt-get': {
        if (!sudo) return err('E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)\nE: Unable to acquire the dpkg frontend lock, are you root?')
        if (args[0] === 'update') { await this.slow(w, ['Hit:1 http://deb.debian.org/debian bookworm InRelease', 'Get:2 http://archive.raspberrypi.com/debian bookworm InRelease [39.0 kB]', 'Fetched 39.0 kB in 2s (19.5 kB/s)', 'Reading package lists... Done', 'Building dependency tree... Done', 'All packages are up to date.']); return true }
        if (args[0] === 'install') { const p = args.filter(a => a !== '-y' && a !== 'install').join(' '); await this.slow(w, ['Reading package lists... Done', 'Building dependency tree... Done', `${p} is already the newest version.`, '0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.']); return true }
        return err('E: Invalid operation ' + (args[0] ?? ''))
      }
      case 'git': {
        if (args[0] !== 'clone' || !args[1]) return err('usage: git clone <repository>')
        const name = args[2] ?? args[1].split('/').pop()!.replace(/\.git$/, '')
        const abs = this.resolve(name); if (this.node(abs)) return err(`fatal: destination path '${name}' already exists and is not an empty directory.`)
        if (!/github\.com\/WiringPi\/WiringPi/i.test(args[1])) return err(`Cloning into '${name}'...\nfatal: repository '${args[1]}' not found`)
        await this.slow(w, [`Cloning into '${name}'...`, 'remote: Enumerating objects: 2913, done.', 'remote: Counting objects: 100% (812/812), done.', 'Receiving objects: 100% (2913/2913), 1.30 MiB | 4.10 MiB/s, done.', 'Resolving deltas: 100% (1903/1903), done.'])
        const { dir } = this.parent(abs); if (dir?.t === 'd') dir.c[name] = { t: 'd', c: { build: { t: 'f', data: '#!/bin/sh', exec: 'build' }, 'README.md': { t: 'f', data: '# WiringPi\nGPIO Interface library for the Raspberry Pi.\n' }, wiringPi: { t: 'd', c: {} }, gpio: { t: 'd', c: {} }, examples: { t: 'd', c: {} } } }
        this.save(); return true
      }
      case 'gcc': case 'cc': { const ok = this.gcc(args, w); useBench.setState({ build: ok ? 'ok' : 'error' }); return ok }
      case 'gpio': return this.gpio(args, w)
      case 'python': case 'python3': w(`${C.d}Python is outside this lab — we write C with wiringPi.${C.x}\n`); return true
    }
    if (cmd.includes('/')) {
      const abs = this.resolve(cmd); const n = this.node(abs)
      if (!n) return err(`bash: ${cmd}: No such file or directory`)
      if (n.t === 'd') return err(`bash: ${cmd}: Is a directory`)
      if (!n.exec) return err(`bash: ${cmd}: Permission denied`)
      if (n.exec === 'build') return this.build(w)
      ;(globalThis as any).__pibRunName = cmd; return this.runProgram(n.exec, w, sudo)
    }
    const local = this.node(this.resolve(cmd))
    return err(`bash: ${cmd}: command not found` + (local?.t === 'f' && local.exec ? `\n${C.y}hint:${C.x} programs in this folder need ./ — run ./${cmd}` : ''))
  }

  async slow(w: (s: string) => void, lines: string[], ms = 260) { for (const l of lines) { w(l + '\n'); await new Promise(r => setTimeout(r, ms)) } }

  async build(w: (s: string) => void) {
    if (!this.cwd.endsWith('WiringPi')) return (w('./build: run it inside the WiringPi folder.\n'), false)
    await this.slow(w, ['wiringPi Build script', '=====================', '', 'WiringPi Library', '[UnInstall]', '[Compile] wiringPi.c', '[Compile] wiringSerial.c', '[Compile] softPwm.c', '[Link (Dynamic)]', '[Install Headers]', '[Install Dynamic Lib]', '', 'GPIO Utility', '[Compile] gpio.c', '[Link]', '[Install]', '', 'All Done.', '', `NOTE: To compile programs with wiringPi, you need to add:`, `    -lwiringPi`, `  to your compile line(s).`], 150)
    this.st.wp = true; this.save(); return true
  }

  gcc(args: string[], w: (s: string) => void): boolean {
    const files = args.filter(a => a.endsWith('.c'))
    if (!files.length) { w(`${C.B}gcc:${C.x} ${C.r}fatal error:${C.x} no input files\ncompilation terminated.\n`); return false }
    const oi = args.indexOf('-o'); const out = oi >= 0 ? args[oi + 1] : 'a.out'
    if (oi >= 0 && (!out || out.endsWith('.c'))) { w(`${C.r}error:${C.x} -o needs an output name that is not your .c file\n`); return false }
    const libs = args.filter(a => a.startsWith('-l'))
    const badLib = libs.find(l => l !== '-lwiringPi' && l !== '-lm' && l !== '-lpthread' && l !== '-lcrypt' && l !== '-lrt')
    if (badLib || (libs.includes('-lwiringPi') && !this.st.wp)) { w(`/usr/bin/ld: cannot find ${badLib ?? '-lwiringPi'}: No such file or directory\ncollect2: error: ld returned 1 exit status\n`); if (!badLib) w(`${C.y}hint:${C.x} wiringPi is not installed on this Pi. Install it once: git clone https://github.com/WiringPi/WiringPi.git && cd WiringPi && ./build\n`); return false }
    const f = files[0]; const n = this.node(this.resolve(f))
    if (!n || n.t !== 'f') { w(`cc1: fatal error: ${f}: No such file or directory\ncompilation terminated.\n`); return false }
    const r = compile(n.data, f, { linkWiringPi: libs.includes('-lwiringPi'), wiringPiInstalled: this.st.wp, wall: args.includes('-Wall') })
    const lines = n.data.split('\n')
    if (r.diags.length) {
      const fnAt = (line: number) => { let name = ''; lines.slice(0, line).forEach(l => { const m = l.match(/^\s*\w[\w\s\*]*?\b(\w+)\s*\([^;]*$/); if (m && !/^\s*(if|while|for|switch)\b/.test(l)) name = m[1] }); return name }
      let lastFn = ''
      for (const d of r.diags) {
        const fn = fnAt(d.line); if (fn && fn !== lastFn) { w(`${C.B}${f}:${C.x} In function '${C.B}${fn}${C.x}':\n`); lastFn = fn }
        const [first, ...rest] = d.msg.split('\n')
        w(`${C.B}${f}:${d.line}:${d.col}:${C.x} ${d.kind === 'error' ? C.r + 'error:' : C.m + 'warning:'}${C.x} ${first}\n`)
        const src = lines[d.line - 1]; if (src !== undefined) { w(`${String(d.line).padStart(5)} | ${src}\n      | ${' '.repeat(Math.max(0, d.col - 1))}${C.g}^${C.x}\n`) }
        rest.forEach(x => w(`${x.startsWith('note') ? C.c + 'note:' + C.x + x.slice(5) : x}\n`))
      }
    }
    if (r.diags.some(d => d.kind === 'error')) return false
    if (r.linkErrors.length) { w(r.linkErrors.some(e => e.includes('`main')) ? `/usr/bin/ld: /usr/lib/gcc/aarch64-linux-gnu/12/../../../aarch64-linux-gnu/Scrt1.o: in function \`_start':\n` : `/usr/bin/ld: /tmp/ccq3VxLk.o: in function \`main':\n`); r.linkErrors.forEach((e, i) => w(`${f.replace('.c', '')}.c:(.text+0x${(16 + i * 12).toString(16)}): ${e}\n`)); w('collect2: error: ld returned 1 exit status\n'); return false }
    this.writeFile(this.resolve(out), '', n.data)
    return true
  }

  async runProgram(src: string, w: (s: string) => void, _sudo: boolean): Promise<boolean> {
    const bench = useBench.getState()
    const r = compile(src, 'prog.c', { linkWiringPi: true, wiringPiInstalled: true })
    if (!r.program) return false
    let scheme: Scheme = null
    const myRun = ++this.runId; const stopped = () => this.abort || myRun !== this.runId  // a newer run always ends older ones
    this.running = true; this.abort = false; useBench.setState({ running: (globalThis as any).__pibRunName || './program', stuckRows: [], runStartedAt: performance.now() })
    const pinToBcm = (pin: number) => toBcm(pin, scheme)
    const hw: Hw = {
      write: s => { this.outLog = (this.outLog + s).slice(-4000); w(s) },
      sleep: ms => new Promise(res => {
        // Rows still HIGH when the program pauses were left on by the scan (see Bench check)
        if (ms >= 20) { const st = useBench.getState(); const kp = st.parts.find(p => p.type === 'keypad'); if (kp && st.running) { const found: string[] = []; for (let i = 0; i < 4; i++) { const h = HEADER.find(x => x.kind === 'gpio' && st.result.netOf(`p:${x.phys}`) === st.result.netOf(`t:keypad:${i}`)); if (h && st.gpio[h.bcm!]?.mode === 'OUT' && st.gpio[h.bcm!]?.value === 1 && (st.highSince[h.bcm!] ?? 0) >= st.runStartedAt && ![...st.pressed].some(k => k.startsWith(`key:${i}:`))) found.push(`R${i + 1} (GPIO${h.bcm})`) } if (found.some(f => !st.stuckRows.includes(f))) useBench.setState({ stuckRows: [...new Set([...st.stuckRows, ...found])] }) } }
        const end = performance.now() + ms; const loop = () => { if (stopped() || performance.now() >= end) res(); else setTimeout(loop, Math.min(20, end - performance.now())) }; loop()
      }),
      setup: s => { scheme = s },
      isSetup: () => scheme !== null,
      aborted: () => stopped(),
      pinMode: (pin, mode) => { const b = pinToBcm(pin); if (b !== undefined) useBench.getState().setGpio(b, { mode: mode === 1 ? 'OUT' : 'IN' }) },
      digitalWrite: (pin, v) => { const b = pinToBcm(pin); if (b !== undefined) useBench.getState().setGpio(b, { value: v ? 1 : 0 }) },
      digitalRead: pin => { const b = pinToBcm(pin); if (b === undefined) return 0; const g = useBench.getState().gpio[b]; if (g?.mode === 'OUT') return g.value; return useBench.getState().result.readBcm(b).v },
      pud: (pin, v) => { const b = pinToBcm(pin); if (b !== undefined) useBench.getState().setGpio(b, { pud: v === 2 ? 'up' : v === 1 ? 'down' : 'off' }) },
    }
    void bench
    let ok = true
    try { const code = await run(r.program, hw); ok = code === 0 }
    catch (e) {
      if (e instanceof Exit) { if (e.code === 130) w('^C\n'); else if (e.msg) w(e.msg + '\n'); ok = false }
      else { w(`${C.r}simulator error:${C.x} ${(e as Error).message}\n`); ok = false }
    }
    if (myRun === this.runId) { this.running = false; useBench.setState({ running: null }) }
    return ok
  }

  gpio(args: string[], w: (s: string) => void): boolean {
    if (!this.st.wp) { w('bash: gpio: command not found\n'); return false }
    const b = useBench.getState()
    if (args[0] === '-v') { w('gpio version: 3.10\nCopyright (c) 2012-2024 Gordon Henderson and contributors\nThis is free software with ABSOLUTELY NO WARRANTY.\n\nRaspberry Pi Details:\n  Type: Pi 3B, Revision: 02, Memory: 1024MB, Maker: Sony\n  * Device tree is enabled.\n  * This Raspberry Pi supports user-level GPIO access.\n'); return true }
    if (args[0] === 'readall') { w(readall()); return true }
    const g = args[0] === '-g'; const a = g ? args.slice(1) : args
    const [op, pinS, val] = a
    const bcm = toBcm(Number(pinS), g ? 'bcm' : 'wpi')
    if (!op || pinS === undefined) { w('Usage: gpio [-g] <mode|read|write> <pin> [value]\n       gpio readall\n       gpio -v\n'); return false }
    if (bcm === undefined) { w(`gpio: invalid pin ${pinS}\n`); return false }
    if (op === 'mode') {
      const m = { out: 'OUT', output: 'OUT', in: 'IN', input: 'IN' }[val as string]
      if (m) b.setGpio(bcm, { mode: m as any })
      else if (val === 'up' || val === 'down' || val === 'tri') b.setGpio(bcm, { pud: val === 'tri' ? 'off' : val })
      else { w(`gpio: Invalid mode: ${val}. Should be in/out/up/down/tri\n`); return false }
      return true
    }
    if (op === 'write') { b.setGpio(bcm, { value: val === '1' || val === 'high' || val === 'on' ? 1 : 0 }); return true }
    if (op === 'read' || op === 'toggle') {
      if (op === 'toggle') { b.setGpio(bcm, { value: b.gpio[bcm]?.value ? 0 : 1 }); return true }
      const gs = b.gpio[bcm]; w(String(gs?.mode === 'OUT' ? gs.value : b.result.readBcm(bcm).v) + '\n'); return true
    }
    w(`gpio: Unknown command: ${op}\n`); return false
  }
}

export function readall(): string {
  const b = useBench.getState()
  const cell = (phys: number) => {
    const h = HEADER[phys - 1]
    if (h.kind !== 'gpio') return { bcm: '', wpi: '', name: h.name, mode: '', v: '' }
    const g = b.gpio[h.bcm!]; const alt = [2, 3, 10, 11, 14, 15].includes(h.bcm!) && !g
    const mode = g?.mode ?? (alt ? ([14, 15].includes(h.bcm!) ? 'ALT5' : 'ALT0') : 'IN')
    const v = g?.mode === 'OUT' ? g.value : b.result.readBcm(h.bcm!).v
    return { bcm: String(h.bcm), wpi: String(BCM_TO_WPI[h.bcm!]), name: h.name, mode, v: String(v) }
  }
  const head = ' +-----+-----+---------+------+---+---Pi 3B--+---+------+---------+-----+-----+\n | BCM | wPi |   Name  | Mode | V | Physical | V | Mode | Name    | wPi | BCM |\n +-----+-----+---------+------+---+----++----+---+------+---------+-----+-----+\n'
  let s = head
  for (let i = 1; i <= 40; i += 2) {
    const L = cell(i), R = cell(i + 1)
    s += ` | ${L.bcm.padStart(3)} | ${L.wpi.padStart(3)} | ${L.name.padStart(7)} | ${L.mode.padStart(4)} | ${L.v.padStart(1)} | ${String(i).padStart(2)} || ${String(i + 1).padEnd(2)} | ${R.v.padEnd(1)} | ${R.mode.padEnd(4)} | ${R.name.padEnd(7)} | ${R.wpi.padEnd(3)} | ${R.bcm.padEnd(3)} |\n`
  }
  return s + ' +-----+-----+---------+------+---+----++----+---+------+---------+-----+-----+\n | BCM | wPi |   Name  | Mode | V | Physical | V | Mode | Name    | wPi | BCM |\n +-----+-----+---------+------+---+---Pi 3B--+---+------+---------+-----+-----+\n'
}

const HELP = `${C.B}Commands available on this Pi${C.x}
  ${C.c}pwd ls cd mkdir rm cp mv cat touch echo clear history${C.x}   files & folders
  ${C.c}nano <file.c>${C.x}                     edit (Ctrl+O save, Ctrl+X exit)
  ${C.c}gcc blink.c -o blink -lwiringPi${C.x}   compile
  ${C.c}./blink${C.x}   run  ·  ${C.c}Ctrl+C${C.x} stop
  ${C.c}gpio -v | readall | -g mode 19 out | -g write 19 1 | -g read 26${C.x}
  ${C.c}sudo apt update · git clone https://github.com/WiringPi/WiringPi.git · ./build${C.x}
  ${C.c}hostname -I · sudo shutdown -h now · sudo reboot${C.x}
`
