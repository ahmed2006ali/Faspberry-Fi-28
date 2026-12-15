// A small C interpreter for the subset used in the Pi labs (wiringPi + stdio).
type Tok = { t: 'num' | 'str' | 'chr' | 'id' | 'op' | 'eof'; v: string; n?: number; line: number; col: number }
export class CError extends Error { constructor(msg: string, public line: number, public col: number, public kind: 'error' | 'warning' = 'error') { super(msg) } }

export interface Pre { code: string; includes: string[]; defines: Record<string, string> }
export function preprocess(src: string): Pre {
  const includes: string[] = []; const defines: Record<string, string> = {}
  // strip comments, keep newlines
  let s = src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, '')
  s = s.split('\n').map(line => {
    const m = line.match(/^\s*#\s*(\w+)\s*(.*)$/)
    if (!m) return line
    if (m[1] === 'include') { const f = m[2].match(/[<"]([^>"]+)[>"]/); if (f) includes.push(f[1]) }
    else if (m[1] === 'define') { const d = m[2].match(/^(\w+)\s*(.*)$/); if (d) defines[d[1]] = d[2].trim() }
    return ''
  }).join('\n')
  return { code: s, includes, defines }
}

const OPS = ['<<=', '>>=', '...', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', ...'{}[]();,<>+-*/%&|^!~?:=.'.split('')]
function lex(code: string, defines: Record<string, string>): Tok[] {
  const out: Tok[] = []; let i = 0, line = 1, lineStart = 0
  const push = (t: Tok['t'], v: string, n?: number, at = i) => out.push({ t, v, n, line, col: at - lineStart + 1 })
  const esc = (c: string) => ({ n: 10, t: 9, r: 13, '0': 0, '\\': 92, "'": 39, '"': 34 } as any)[c] ?? c.charCodeAt(0)
  while (i < code.length) {
    const c = code[i]
    if (c === '\n') { line++; i++; lineStart = i; continue }
    if (/\s/.test(c)) { i++; continue }
    const st = i
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(code[i + 1]))) {
      const m = code.slice(i).match(/^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d*\.?\d+(?:[eE][-+]?\d+)?)[uUlLfF]*/)!
      const raw = m[1]; i += m[0].length
      push('num', raw, raw.startsWith('0x') || raw.startsWith('0X') ? parseInt(raw, 16) : /^0[bB]/.test(raw) ? parseInt(raw.slice(2), 2) : Number(raw), st); continue
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = code.slice(i).match(/^\w+/)![0]; i += m.length
      if (defines[m] !== undefined && defines[m] !== '') { for (const t of lex(defines[m], {}).slice(0, -1)) out.push({ ...t, line, col: st - lineStart + 1 }) }
      else push('id', m, undefined, st)
      continue
    }
    if (c === '"') { let s = ''; i++; while (i < code.length && code[i] !== '"') { if (code[i] === '\n') throw new CError('missing terminating " character', line, st - lineStart + 1); if (code[i] === '\\') { i++; s += String.fromCharCode(esc(code[i])) } else s += code[i]; i++ } i++; push('str', s, undefined, st); continue }
    if (c === "'") { i++; let v: number; if (code[i] === '\\') { i++; v = esc(code[i]) } else v = code.charCodeAt(i); i++; if (code[i] !== "'") throw new CError("missing terminating ' character", line, st - lineStart + 1); i++; push('chr', String.fromCharCode(v), v, st); continue }
    const op = OPS.find(o => code.startsWith(o, i))
    if (!op) throw new CError(`stray '${c}' in program`, line, i - lineStart + 1)
    i += op.length; push('op', op, undefined, st)
  }
  out.push({ t: 'eof', v: 'end of input', line, col: 1 }); return out
}

const TYPEWORDS = new Set(['int', 'char', 'void', 'float', 'double', 'long', 'short', 'unsigned', 'signed', 'const', 'static', 'volatile', 'bool', 'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'size_t', 'register'])
export type Node = any

function parse(toks: Tok[]) {
  let p = 0
  const pk = (o = 0) => toks[p + o]
  const is = (v: string) => pk().t === 'op' && pk().v === v
  const isId = (v: string) => pk().t === 'id' && pk().v === v
  const err = (msg: string, t = pk()): never => { throw new CError(msg, t.line, t.col) }
  const expect = (v: string, ctx?: string) => {
    if (is(v)) return toks[p++]
    const prev = toks[p - 1]
    if (v === ';' && prev) throw new CError(`expected ';' before '${pk().v}'`, prev.line, prev.col + prev.v.length)
    return err(`expected '${v}'${ctx ? ' ' + ctx : ''} before '${pk().v}'`)
  }
  const isType = () => pk().t === 'id' && TYPEWORDS.has(pk().v)
  const parseType = () => { const words: string[] = []; while (isType()) words.push(toks[p++].v); let ptr = 0; while (is('*')) { p++; ptr++ } return { words, ptr } }

  const prog: Node[] = []
  while (pk().t !== 'eof') {
    if (!isType()) err(`expected identifier or '(' before '${pk().v}'`)
    const startTok = pk(); const type = parseType()
    if (pk().t !== 'id') err(`expected identifier before '${pk().v}'`)
    const name = toks[p++]
    if (is('(')) {
      p++; const params: Node[] = []; const emptyParens = is(')')
      if (isId('void') && pk(1).v === ')') p++
      while (!is(')')) {
        const pt = parseType(); const pn = pk().t === 'id' ? toks[p++].v : `_${params.length}`
        let arr = 0; while (is('[')) { p++; while (!is(']')) p++; p++; arr++ }
        params.push({ name: pn, type: pt, arr: arr + pt.ptr }); if (is(',')) p++; else if (!is(')')) err(`expected ';', ',' or ')' before '${pk().v}'`)
      }
      p++
      if (is(';')) { p++; prog.push({ k: 'proto', name: name.v }); continue } // prototype
      if (!is('{')) err(`expected '{' before '${pk().v}'`)
      prog.push({ k: 'fn', name: name.v, params, type, body: block(), line: startTok.line, oldStyle: emptyParens })
    } else { p--; prog.push(declRest(type)); expect(';') }
  }
  return prog

  function declRest(type: any): Node {
    const items: Node[] = []
    do {
      const nt = pk(); if (nt.t !== 'id') err(`expected identifier before '${nt.v}'`); p++
      let ptr = type.ptr; while (is('*')) { p++; ptr++ }
      const dims: (Node | null)[] = []
      while (is('[')) { p++; dims.push(is(']') ? null : expr()); expect(']') }
      let init: Node = null
      if (is('=')) { p++; init = is('{') ? initList() : assign() }
      items.push({ name: nt.v, dims, init, ptr, line: nt.line, col: nt.col })
    } while (is(',') && ++p)
    return { k: 'decl', type, items, line: items[0].line }
  }
  function initList(): Node { expect('{'); const els: Node[] = []; while (!is('}')) { els.push(is('{') ? initList() : assign()); if (is(',')) p++; else break } expect('}'); return { k: 'list', els } }
  function block(): Node { const t = expect('{'); const body: Node[] = []; while (!is('}')) { if (pk().t === 'eof') err('expected declaration or statement at end of input'); body.push(stmt()) } const end = toks[p++]; return { k: 'block', body, line: t.line, endLine: end.line } }
  function stmt(): Node {
    const t = pk()
    if (is('{')) return block()
    if (is(';')) { p++; return { k: 'empty' } }
    if (t.t === 'id') {
      switch (t.v) {
        case 'if': { p++; expect('('); const c = expr(); expect(')'); const a = stmt(); let b = null; if (isId('else')) { p++; b = stmt() } return { k: 'if', c, a, b, line: t.line } }
        case 'while': { p++; expect('('); const c = expr(); expect(')'); return { k: 'while', c, body: stmt(), line: t.line } }
        case 'do': { p++; const body = stmt(); if (!isId('while')) err("expected 'while'"); p++; expect('('); const c = expr(); expect(')'); expect(';'); return { k: 'do', c, body } }
        case 'for': { p++; expect('('); let init = null; if (isType()) init = declRest(parseType()); else if (!is(';')) init = { k: 'expr', e: expr() }; expect(';'); const c = is(';') ? null : expr(); expect(';'); const step = is(')') ? null : expr(); expect(')'); return { k: 'for', init, c, step, body: stmt(), line: t.line } }
        case 'return': { p++; const e = is(';') ? null : expr(); expect(';'); return { k: 'ret', e, line: t.line } }
        case 'break': p++; expect(';'); return { k: 'break' }
        case 'continue': p++; expect(';'); return { k: 'cont' }
        case 'switch': {
          p++; expect('('); const c = expr(); expect(')'); expect('{'); const cases: Node[] = []
          while (!is('}')) {
            if (isId('case')) { p++; const v = cond(); expect(':'); cases.push({ v, body: [] }) }
            else if (isId('default')) { p++; expect(':'); cases.push({ v: null, body: [] }) }
            else { if (!cases.length) err('statement outside case'); cases[cases.length - 1].body.push(stmt()) }
          }
          p++; return { k: 'switch', c, cases, line: t.line }
        }
      }
      if (isType()) { const d = declRest(parseType()); expect(';'); return d }
    }
    const e = expr(); expect(';'); return { k: 'expr', e, line: t.line }
  }
  function expr(): Node { let e = assign(); while (is(',')) { p++; e = { k: 'comma', a: e, b: assign() } } return e }
  function assign(): Node {
    const l = cond()
    if (pk().t === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(pk().v)) {
      const op = toks[p++]; if (!['id', 'idx', 'deref'].includes(l.k)) throw new CError('lvalue required as left operand of assignment', op.line, op.col)
      return { k: 'assign', op: op.v, l, r: assign(), line: op.line }
    }
    return l
  }
  function cond(): Node { const c = bin(0); if (is('?')) { p++; const a = expr(); expect(':'); return { k: 'tern', c, a, b: cond() } } return c }
  function bin(lvl: number): Node {
    const LV = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']]
    if (lvl >= LV.length) return unary()
    let l = bin(lvl + 1)
    while (pk().t === 'op' && LV[lvl].includes(pk().v)) { const op = toks[p++]; l = { k: 'bin', op: op.v, l, r: bin(lvl + 1), line: op.line, col: op.col } }
    return l
  }
  function unary(): Node {
    const t = pk()
    if (t.t === 'op' && ['!', '~', '-', '+', '&', '*'].includes(t.v)) { p++; const e = unary(); return t.v === '*' ? { k: 'deref', e, line: t.line } : t.v === '&' ? { k: 'addr', e } : { k: 'un', op: t.v, e } }
    if (t.t === 'op' && (t.v === '++' || t.v === '--')) { p++; return { k: 'pre', op: t.v, e: unary(), line: t.line } }
    if (t.t === 'id' && t.v === 'sizeof') { p++; expect('('); let n = 4; if (isType()) { const ty = parseType(); n = ty.words.includes('char') ? 1 : 4 } else { const e = expr(); return (expect(')'), { k: 'sizeof', e }) } expect(')'); return { k: 'num', v: n } }
    if (is('(') && pk(1).t === 'id' && TYPEWORDS.has(pk(1).v)) { p++; const ty = parseType(); expect(')'); return { k: 'cast', ty, e: unary() } }
    return postfix()
  }
  function postfix(): Node {
    let e = primary()
    for (;;) {
      if (is('[')) { const t = toks[p++]; const i = expr(); expect(']'); e = { k: 'idx', a: e, i, line: t.line, col: t.col } }
      else if (is('(')) {
        const t = toks[p++]; const args: Node[] = []
        while (!is(')')) { args.push(assign()); if (is(',')) p++; else if (!is(')')) err(`expected ')' before '${pk().v}'`) }
        p++; if (e.k !== 'id') err('called object is not a function', t); e = { k: 'call', name: e.name, args, line: e.line, col: e.col }
      } else if (is('++') || is('--')) { const t = toks[p++]; e = { k: 'post', op: t.v, e, line: t.line } }
      else return e
    }
  }
  function primary(): Node {
    const t = pk()
    if (t.t === 'num') { p++; return { k: 'num', v: t.n } }
    if (t.t === 'chr') { p++; return { k: 'num', v: t.n } }
    if (t.t === 'str') { p++; let s = t.v; while (pk().t === 'str') s += toks[p++].v; return { k: 'str', v: s } }
    if (t.t === 'id') { p++; return { k: 'id', name: t.v, line: t.line, col: t.col } }
    if (is('(')) { p++; const e = expr(); expect(')'); return e }
    return err(`expected expression before '${t.v}' token`)
  }
}

export const WIRINGPI_FNS = ['wiringPiSetup', 'wiringPiSetupGpio', 'wiringPiSetupPhys', 'pinMode', 'digitalWrite', 'digitalRead', 'pullUpDnControl', 'delay', 'delayMicroseconds', 'millis', 'micros']
const WP_CONST: Record<string, number> = { HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, PUD_OFF: 0, PUD_DOWN: 1, PUD_UP: 2 }
const STD_FNS: Record<string, string> = { printf: 'stdio.h', puts: 'stdio.h', putchar: 'stdio.h', fflush: 'stdio.h', scanf: 'stdio.h', getchar: 'stdio.h', exit: 'stdlib.h', abs: 'stdlib.h', rand: 'stdlib.h', srand: 'stdlib.h', sleep: 'unistd.h', usleep: 'unistd.h', strlen: 'string.h', time: 'time.h' }
const ARITY: Record<string, number> = { wiringPiSetup: 0, wiringPiSetupGpio: 0, wiringPiSetupPhys: 0, pinMode: 2, digitalWrite: 2, digitalRead: 1, pullUpDnControl: 2, delay: 1, delayMicroseconds: 1, millis: 0, micros: 0, putchar: 1, puts: 1, exit: 1, abs: 1, srand: 1, sleep: 1, usleep: 1, strlen: 1, rand: 0 }
const STD_CONST: Record<string, number> = { NULL: 0, true: 1, false: 0, stdout: 1, EXIT_SUCCESS: 0, EXIT_FAILURE: 1 }

function suggest(name: string, pool: string[]) {
  const d = (a: string, b: string) => { const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) m[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return m[a.length][b.length] }
  let best = '', bd = 3; for (const p of pool) { const x = d(name, p); if (x < bd) { bd = x; best = p } } return best
}
const baseRet = (t: any) => (t.ptr ? 'ptr' : t.words.filter((w: string) => !['static', 'const', 'unsigned', 'signed', 'volatile'].includes(w)).join(' ') || 'int')
export interface Diag { file: string; line: number; col: number; kind: 'error' | 'warning'; msg: string }
export interface CompileResult { ok: boolean; diags: Diag[]; linkErrors: string[]; program?: { ast: Node[]; pre: Pre } }

export function compile(src: string, file: string, opts: { linkWiringPi: boolean; wiringPiInstalled: boolean; wall?: boolean }): CompileResult {
  const diags: Diag[] = []; const linkErrors: string[] = []
  let pre: Pre
  try { pre = preprocess(src) } catch (e: any) { return { ok: false, diags: [{ file, line: 1, col: 1, kind: 'error', msg: e.message }], linkErrors } }
  for (const inc of pre.includes) {
    if (inc === 'wiringPi.h' && !opts.wiringPiInstalled) return { ok: false, diags: [{ file, line: src.split('\n').findIndex(l => l.includes('wiringPi.h')) + 1, col: 10, kind: 'error', msg: 'wiringPi.h: No such file or directory\ncompilation terminated.' }], linkErrors }
    if (!['wiringPi.h', 'stdio.h', 'stdlib.h', 'unistd.h', 'string.h', 'time.h', 'stdint.h', 'stdbool.h', 'math.h'].includes(inc)) return { ok: false, diags: [{ file, line: 1, col: 10, kind: 'error', msg: `${inc}: No such file or directory\ncompilation terminated.` }], linkErrors }
  }
  const hasWP = pre.includes.includes('wiringPi.h')
  let ast: Node[]
  try { ast = parse(lex(pre.code, pre.defines)) } catch (e: any) {
    if (e instanceof CError) return { ok: false, diags: [{ file, line: e.line, col: e.col, kind: 'error', msg: e.message }], linkErrors }
    throw e
  }
  // semantic pass: undeclared identifiers, implicit functions
  const fns = new Set(ast.filter(n => n.k === 'fn').map(n => n.name))
  const globals = new Set<string>(); ast.filter(n => n.k === 'decl').forEach(d => d.items.forEach((i: any) => globals.add(i.name)))
  const usedWP = new Set<string>(); const implicit = new Set<string>(); const reported = new Set<string>()
  const hasLib = (n: string) => n in ARITY && ((WIRINGPI_FNS.includes(n) && hasWP) || (n in STD_FNS && pre.includes.includes(STD_FNS[n])))
  const known = (n: string) => (hasWP && n in WP_CONST) || n in STD_CONST
  const walk = (n: Node, sc: Set<string>[], fname: string) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) { n.forEach(x => walk(x, sc, fname)); return }
    switch (n.k) {
      case 'block': { const s2 = [...sc, new Set<string>()]; n.body.forEach((x: Node) => walk(x, s2, fname)); return }
      case 'for': { const s2 = [...sc, new Set<string>()]; walk(n.init, s2, fname); walk(n.c, s2, fname); walk(n.step, s2, fname); walk(n.body, s2, fname); return }
      case 'decl': n.items.forEach((i: any) => { walk(i.init, sc, fname); i.dims.forEach((d: Node) => walk(d, sc, fname)); sc[sc.length - 1].add(i.name) }); return
      case 'id': {
        if (sc.some(s => s.has(n.name)) || globals.has(n.name) || known(n.name) || fns.has(n.name)) return
        const key = fname + n.name
        if (!reported.has(key)) { reported.add(key); diags.push({ file, line: n.line, col: n.col, kind: 'error', msg: `'${n.name}' undeclared (first use in this function)` + (n.name in WP_CONST && !hasWP ? `\nnote: '${n.name}' is defined in header '<wiringPi.h>'; did you forget to '#include <wiringPi.h>'?` : '') }) }
        return
      }
      case 'call': {
        n.args.forEach((a: Node) => walk(a, sc, fname))
        // gcc: calling with the wrong number of arguments is an error
        {
          const def = ast.find(f => f.k === 'fn' && f.name === n.name)
          const want = def ? def.params.length : (hasLib(n.name) ? ARITY[n.name] : undefined)
          if (want !== undefined && n.args.length !== want && !(def && def.oldStyle)) diags.push({ file, line: n.line, col: n.col, kind: 'error', msg: `too ${n.args.length > want ? 'many' : 'few'} arguments to function '${n.name}'; expected ${want}, have ${n.args.length}` + (def ? `\nnote: declared here (line ${def.line})` : '') })
        }
        if (fns.has(n.name)) {
          if (!declared.has(n.name) && !implicit.has(n.name)) {
            implicit.add(n.name); diags.push({ file, line: n.line, col: n.col, kind: 'warning', msg: `implicit declaration of function '${n.name}' [-Wimplicit-function-declaration]` })
            const def = ast.find(f => f.k === 'fn' && f.name === n.name)
            if (def && baseRet(def.type) !== 'int') diags.push({ file, line: def.line, col: 1, kind: 'error', msg: `conflicting types for '${n.name}'; have '${def.type.words.join(' ')}(…)'\nnote: previous implicit declaration of '${n.name}' with type 'int()' — define '${n.name}' above the function that calls it, or add a prototype` })
          }
          return
        }
        if (WIRINGPI_FNS.includes(n.name)) { usedWP.add(n.name); if (!hasWP && !implicit.has(n.name)) { implicit.add(n.name); diags.push({ file, line: n.line, col: n.col, kind: 'warning', msg: `implicit declaration of function '${n.name}' [-Wimplicit-function-declaration]` }) } return }
        if (n.name in STD_FNS) { if (!pre.includes.includes(STD_FNS[n.name]) && !implicit.has(n.name)) { implicit.add(n.name); diags.push({ file, line: n.line, col: n.col, kind: 'warning', msg: `implicit declaration of function '${n.name}'\nnote: include '<${STD_FNS[n.name]}>' or provide a declaration of '${n.name}'` }) } return }
        if (!implicit.has(n.name)) { implicit.add(n.name); const near = suggest(n.name, [...fns, ...WIRINGPI_FNS, ...Object.keys(STD_FNS)]); diags.push({ file, line: n.line, col: n.col, kind: 'warning', msg: `implicit declaration of function '${n.name}'` + (near ? `; did you mean '${near}'?` : '') }); linkErrors.push(`undefined reference to \`${n.name}'`) }
        return
      }
    }
    for (const k in n) if (k !== 'k' && typeof n[k] === 'object') walk(n[k], sc, fname)
  }
  const declared = new Set<string>()
  for (const f of ast) { if (f.k === 'proto') { declared.add(f.name); continue } if (f.k === 'fn') { declared.add(f.name); walk(f.body, [new Set(f.params.map((p: any) => p.name))], f.name) } else walk(f, [new Set()], '') }
  if (opts.wall) for (const f of ast.filter(n => n.k === 'fn' && n.name !== 'main' && baseRet(n.type) !== 'void')) {
    const last = f.body.body[f.body.body.length - 1]
    const endsWithReturn = (s: Node): boolean => !!s && (s.k === 'ret' || (s.k === 'block' && endsWithReturn(s.body[s.body.length - 1])) || (s.k === 'if' && !!s.b && endsWithReturn(s.a) && endsWithReturn(s.b)) || ((s.k === 'while' || s.k === 'for') && (s.k === 'while' ? s.c?.k === 'num' && s.c.v : !s.c)))
    if (!endsWithReturn(last)) diags.push({ file, line: f.body.endLine ?? f.line, col: 1, kind: 'warning', msg: 'control reaches end of non-void function [-Wreturn-type]' })
  }
  if (!fns.has('main')) linkErrors.push("undefined reference to `main'")
  if (!opts.linkWiringPi) for (const f of usedWP) linkErrors.push(`undefined reference to \`${f}'`)
  const ok = !diags.some(d => d.kind === 'error') && linkErrors.length === 0
  return { ok, diags, linkErrors, program: { ast, pre } }
}

// ---------------- runtime ----------------
export interface Hw {
  write(s: string): void
  sleep(ms: number): Promise<void>
  setup(scheme: 'bcm' | 'wpi' | 'phys'): void
  pinMode(pin: number, mode: number): void
  digitalWrite(pin: number, v: number): void
  digitalRead(pin: number): number
  pud(pin: number, v: number): void
  isSetup(): boolean
  aborted(): boolean
}
class Ret { constructor(public v: any) {} }
class Brk {} class Cont {}
export class Exit { constructor(public code: number, public msg?: string) {} }
type Ref = { arr: any[]; elem: string; unsigned?: boolean }
type Var = { v: any; ty: string; uns?: boolean }

function cvt(v: any, ty: string, uns?: boolean) {
  if (typeof v !== 'number') return v
  if (ty === 'float' || ty === 'double') return v
  v = Math.trunc(v)
  if (ty === 'char') return uns ? v & 0xff : (v << 24) >> 24
  if (ty === 'short') return uns ? v & 0xffff : (v << 16) >> 16
  return uns ? v >>> 0 : v | 0
}
const baseTy = (w: string[]) => w.includes('char') || w.includes('uint8_t') || w.includes('int8_t') ? 'char' : w.includes('float') ? 'float' : w.includes('double') ? 'double' : w.includes('short') ? 'short' : 'int'
const isUns = (w: string[]) => w.includes('unsigned') || w.some(x => x.startsWith('uint'))
const strArr = (s: string): Ref => ({ arr: [...s].map(c => c.charCodeAt(0)).concat(0), elem: 'char' })
const refStr = (r: any): string => { if (!r || !r.arr) return '(null)'; let s = ''; for (let i = r.off ?? 0; i < r.arr.length && r.arr[i]; i++) s += String.fromCharCode(r.arr[i]); return s }

export function cformat(fmt: string, args: any[]) {
  let ai = 0
  return fmt.replace(/%([-+ 0#]*)(\d*)(?:\.(\d+))?(hh|h|ll|l)?([diucsxXfp%])/g, (_m, flags, w, prec, _len, c) => {
    if (c === '%') return '%'
    const a = args[ai++]; let s: string
    switch (c) {
      case 'd': case 'i': s = String(Math.trunc(Number(a) || 0)); break
      case 'u': s = String(Math.trunc(Number(a) || 0) >>> 0); break
      case 'c': s = String.fromCharCode(Number(a) & 0xff); break
      case 's': s = typeof a === 'object' ? refStr(a) : String(a); break
      case 'x': s = (Math.trunc(Number(a)) >>> 0).toString(16); break
      case 'X': s = (Math.trunc(Number(a)) >>> 0).toString(16).toUpperCase(); break
      case 'f': s = Number(a).toFixed(prec ? +prec : 6); break
      default: s = String(a)
    }
    const width = +w || 0
    if (s.length < width) s = flags.includes('-') ? s.padEnd(width) : s.padStart(width, flags.includes('0') && c !== 's' ? '0' : ' ')
    return s
  })
}

export async function run(prog: { ast: Node[]; pre: Pre }, hw: Hw): Promise<number> {
  const fns = new Map<string, Node>(); prog.ast.filter(n => n.k === 'fn').forEach(f => fns.set(f.name, f))
  const globals = new Map<string, Var>()
  let steps = 0; const t0 = performance.now()
  const tick = async () => { if (hw.aborted()) throw new Exit(130); if (++steps % 4000 === 0) await new Promise(r => setTimeout(r, 0)) }
  const segv = () => { throw new Exit(139, 'Segmentation fault') }
  const needSetup = () => { if (!hw.isSetup()) throw new Exit(1, 'wiringPi: You have not called one of the wiringPiSetup\n  functions, so I am aborting your program.\n  See: https://github.com/WiringPi/WiringPi') }

  function buildArr(dims: number[], init: Node, ty: string, uns: boolean, ev: (n: Node) => any): any[] {
    const [d, ...rest] = dims
    const out: any[] = []
    const src = init?.k === 'list' ? init.els : init?.k === 'str' ? [...init.v].map(c => ({ k: 'num', v: c.charCodeAt(0) })).concat({ k: 'num', v: 0 }) : []
    const n = d ?? src.length
    for (let i = 0; i < n; i++) out.push(rest.length ? { arr: buildArr(rest, src[i], ty, uns, ev), elem: ty, unsigned: uns } : cvt(src[i] ? ev(src[i]) : 0, ty, uns))
    return out
  }
  async function declare(d: Node, scope: Map<string, Var>, evA: (n: Node) => Promise<any>) {
    const ty = baseTy(d.type.words), uns = isUns(d.type.words)
    for (const it of d.items) {
      if (it.dims.length) {
        const dims: number[] = []; for (const x of it.dims) dims.push(x ? await evA(x) : (undefined as any))
        // pre-evaluate initializer values
        const vals = new Map<Node, any>()
        const pe = async (n: Node) => { if (!n) return; if (n.k === 'list') { for (const e of n.els) await pe(e) } else if (n.k !== 'str') vals.set(n, await evA(n)) }
        await pe(it.init)
        scope.set(it.name, { v: { arr: buildArr(dims, it.init, ty, uns, n => vals.get(n) ?? 0), elem: ty, unsigned: uns }, ty: 'arr' })
      } else if (it.ptr) {
        const v = it.init ? await evA(it.init) : null
        scope.set(it.name, { v: typeof v === 'object' ? v : null, ty: 'ptr' })
      } else scope.set(it.name, { v: cvt(it.init ? await evA(it.init) : 0, ty, uns), ty, uns })
    }
  }

  async function callFn(name: string, args: any[], line: number): Promise<any> {
    const f = fns.get(name)
    if (f) {
      const scope = new Map<string, Var>()
      f.params.forEach((p: any, i: number) => { const ty = baseTy(p.type.words); scope.set(p.name, p.arr ? { v: args[i], ty: 'ptr' } : { v: cvt(args[i] ?? 0, ty, isUns(p.type.words)), ty, uns: isUns(p.type.words) }) })
      try { await exec(f.body, [scope]) } catch (e) { if (e instanceof Ret) return e.v; throw e }
      return 0
    }
    const n = (i: number) => Number(args[i]) || 0
    switch (name) {
      case 'wiringPiSetup': hw.setup('wpi'); return 0
      case 'wiringPiSetupGpio': hw.setup('bcm'); return 0
      case 'wiringPiSetupPhys': hw.setup('phys'); return 0
      case 'pinMode': needSetup(); hw.pinMode(n(0), n(1)); return 0
      case 'digitalWrite': needSetup(); hw.digitalWrite(n(0), n(1)); return 0
      case 'digitalRead': needSetup(); return hw.digitalRead(n(0))
      case 'pullUpDnControl': needSetup(); hw.pud(n(0), n(1)); return 0
      case 'delay': await hw.sleep(n(0)); return 0
      case 'delayMicroseconds': await hw.sleep(n(0) / 1000); return 0
      case 'usleep': await hw.sleep(n(0) / 1000); return 0
      case 'sleep': await hw.sleep(n(0) * 1000); return 0
      case 'millis': return Math.floor(performance.now() - t0)
      case 'micros': return Math.floor((performance.now() - t0) * 1000)
      case 'printf': { const s = cformat(typeof args[0] === 'object' ? refStr(args[0]) : String(args[0]), args.slice(1)); hw.write(s); return s.length }
      case 'puts': hw.write(refStr(args[0]) + '\n'); return 0
      case 'putchar': hw.write(String.fromCharCode(n(0))); return n(0)
      case 'fflush': case 'srand': case 'time': return 0
      case 'rand': return Math.floor(Math.random() * 2147483647)
      case 'abs': return Math.abs(n(0))
      case 'strlen': return refStr(args[0]).length
      case 'exit': throw new Exit(n(0))
      case 'scanf': case 'getchar': throw new Exit(1, 'scanf/getchar input is not supported in this simulator.')
    }
    throw new Exit(127, `${name}: symbol lookup error (line ${line})`)
  }

  const lookup = (name: string, sc: Map<string, Var>[]) => { for (let i = sc.length - 1; i >= 0; i--) if (sc[i].has(name)) return sc[i].get(name)!; return globals.get(name) }

  async function lref(n: Node, sc: Map<string, Var>[]): Promise<{ get(): any; set(v: any): any }> {
    if (n.k === 'id') { const v = lookup(n.name, sc)!; return { get: () => v.v, set: x => (v.v = v.ty === 'arr' || v.ty === 'ptr' ? x : cvt(x, v.ty, v.uns)) } }
    if (n.k === 'idx' || n.k === 'deref') {
      const base = await ev(n.k === 'idx' ? n.a : n.e, sc); const i = n.k === 'idx' ? Number(await ev(n.i, sc)) : 0
      if (!base || !base.arr) segv()
      const j = (base.off ?? 0) + i; if (j < 0 || j >= base.arr.length + 8) segv()
      return { get: () => base.arr[j] ?? 0, set: x => (base.arr[j] = typeof x === 'object' ? x : cvt(x, base.elem, base.unsigned)) }
    }
    throw new Exit(1, 'bad lvalue')
  }

  async function ev(n: Node, sc: Map<string, Var>[]): Promise<any> {
    await tick()
    switch (n.k) {
      case 'num': return n.v
      case 'str': return strArr(n.v)
      case 'id': {
        const v = lookup(n.name, sc); if (v) return v.v
        if (n.name in WP_CONST) return WP_CONST[n.name]; if (n.name in STD_CONST) return STD_CONST[n.name]
        throw new Exit(1, `'${n.name}' undeclared`)
      }
      case 'idx': case 'deref': return (await lref(n, sc)).get()
      case 'addr': return ev(n.e, sc)
      case 'sizeof': { const v = await ev(n.e, sc); return v?.arr ? v.arr.length * (v.elem === 'char' ? 1 : 4) : 4 }
      case 'cast': { const v = await ev(n.e, sc); return n.ty.ptr ? v : cvt(v, baseTy(n.ty.words), isUns(n.ty.words)) }
      case 'comma': await ev(n.a, sc); return ev(n.b, sc)
      case 'tern': return (await ev(n.c, sc)) ? ev(n.a, sc) : ev(n.b, sc)
      case 'un': { const v = Number(await ev(n.e, sc)); return n.op === '!' ? +!v : n.op === '~' ? ~v : n.op === '-' ? -v : v }
      case 'pre': case 'post': {
        const r = await lref(n.e, sc); const old = r.get()
        if (typeof old === 'object' && old) { const nv = { ...old, off: (old.off ?? 0) + (n.op === '++' ? 1 : -1) }; r.set(nv); return n.k === 'pre' ? nv : old }
        const nv = r.set(old + (n.op === '++' ? 1 : -1)); return n.k === 'pre' ? nv : old
      }
      case 'assign': {
        const r = await lref(n.l, sc); let v = await ev(n.r, sc)
        if (n.op !== '=') v = binop(n.op.slice(0, -1), r.get(), v, n)
        return r.set(v)
      }
      case 'bin': {
        if (n.op === '&&') return (await ev(n.l, sc)) && (await ev(n.r, sc)) ? 1 : 0
        if (n.op === '||') return (await ev(n.l, sc)) || (await ev(n.r, sc)) ? 1 : 0
        return binop(n.op, await ev(n.l, sc), await ev(n.r, sc), n)
      }
      case 'call': { const args: any[] = []; for (const a of n.args) args.push(await ev(a, sc)); return callFn(n.name, args, n.line) }
    }
    throw new Exit(1, `unsupported expression ${n.k}`)
  }
  function binop(op: string, a: any, b: any, n: Node) {
    if (typeof a === 'object' && a && (op === '+' || op === '-')) return { ...a, off: (a.off ?? 0) + (op === '+' ? b : -b) }
    a = Number(a); b = Number(b)
    switch (op) {
      case '+': return a + b; case '-': return a - b; case '*': return a * b
      case '/': if (b === 0) throw new Exit(136, 'Floating point exception'); return Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b
      case '%': if (b === 0) throw new Exit(136, 'Floating point exception'); return a % b
      case '&': return a & b; case '|': return a | b; case '^': return a ^ b; case '<<': return a << b; case '>>': return a >> b
      case '==': return +(a === b); case '!=': return +(a !== b); case '<': return +(a < b); case '>': return +(a > b); case '<=': return +(a <= b); case '>=': return +(a >= b)
    }
    throw new Exit(1, `bad operator ${op} (line ${n.line})`)
  }
  async function exec(n: Node, sc: Map<string, Var>[]): Promise<void> {
    await tick()
    switch (n.k) {
      case 'block': { const s2 = [...sc, new Map()]; for (const x of n.body) await exec(x, s2); return }
      case 'decl': return declare(n, sc[sc.length - 1], x => ev(x, sc))
      case 'expr': await ev(n.e, sc); return
      case 'empty': return
      case 'if': if (await ev(n.c, sc)) await exec(n.a, sc); else if (n.b) await exec(n.b, sc); return
      case 'while': while (await ev(n.c, sc)) { try { await exec(n.body, sc) } catch (e) { if (e instanceof Brk) break; if (!(e instanceof Cont)) throw e } } return
      case 'do': do { try { await exec(n.body, sc) } catch (e) { if (e instanceof Brk) break; if (!(e instanceof Cont)) throw e } } while (await ev(n.c, sc)); return
      case 'for': {
        const s2 = [...sc, new Map()]
        if (n.init) await exec(n.init, s2)
        while (!n.c || (await ev(n.c, s2))) { try { await exec(n.body, s2) } catch (e) { if (e instanceof Brk) break; if (!(e instanceof Cont)) throw e } if (n.step) await ev(n.step, s2) }
        return
      }
      case 'switch': {
        const v = await ev(n.c, sc); let hit = n.cases.findIndex((c: any) => c.v && 0) // placeholder
        hit = -1
        for (let i = 0; i < n.cases.length; i++) if (n.cases[i].v && (await ev(n.cases[i].v, sc)) === v) { hit = i; break }
        if (hit < 0) hit = n.cases.findIndex((c: any) => !c.v)
        if (hit < 0) return
        try { for (let i = hit; i < n.cases.length; i++) for (const s of n.cases[i].body) await exec(s, sc) } catch (e) { if (!(e instanceof Brk)) throw e }
        return
      }
      case 'ret': throw new Ret(n.e ? await ev(n.e, sc) : 0)
      case 'break': throw new Brk()
      case 'cont': throw new Cont()
    }
  }
  for (const d of prog.ast) if (d.k === 'decl') await declare(d, globals, x => ev(x, []))
  const code = await callFn('main', [], 0)
  return Number(code) || 0
}
