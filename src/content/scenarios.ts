import { useBench } from '../sim/store'
import { PRESETS, CODE } from './presets'
import { shellRef } from '../term/Terminal'
import { lcdLines } from '../sim/lcd'

export type Check = { label: string; ok: () => boolean }
export interface Scenario { id: string; lab: 'lab6' | 'lab7' | 'lab8' | 'lab9'; title: string; brief: string; hint: string; setup: () => void; checks: Check[] }

const DIGITS: Record<string, number> = { '1111110': 0, '0110000': 1, '1101101': 2, '1111001': 3, '0110011': 4, '1011011': 5, '1011111': 6, '1110000': 7, '1111111': 8, '1111011': 9 }
export const segDigits = () => {
  const fr = useBench.getState().segFrames.map(x => { const [f, t] = x.split('|'); return { f, t: +t } }); const out: number[] = []
  fr.forEach((x, i) => { const held = (fr[i + 1]?.t ?? performance.now()) - x.t; const d = DIGITS[x.f.slice(0, 7)]; if (held > 150 && d !== undefined && out[out.length - 1] !== d) out.push(d) })
  return out
}
const S = () => useBench.getState()
/** digits appear in this order (brief in-between frames while segments switch are ignored) */
const inOrder = (want: string) => { const got = segDigits().join(''); let i = 0; for (const c of got) if (c === want[i]) i++; return i === want.length }
const noDanger = { label: 'No short circuits or 5 V on a GPIO', ok: () => !S().result.hazards.some(h => h.level === 'danger') }
const blinks = (n = 4) => ({ label: `LED blinks (seen ${n}+ on/off changes)`, ok: () => Object.values(S().ledToggles).some(t => t >= n) })
const file = (lab: keyof typeof CODE, content: string, dir = `/home/micro/${lab}`) => {
  const sh = shellRef.current; if (!sh) return
  if (!sh.node(dir)) { const { dir: d, name } = sh.parent(dir); if (d?.t === 'd') d.c[name] = { t: 'd', c: {} } }
  sh.writeFile(`${dir}/${CODE[lab].file}`, content)
}
const fresh = () => { S().load([], []); S().resetGpio() }
const out = (s: string) => (shellRef.current?.outLog ?? '').includes(s)
const lcdText = () => lcdLines(S().lcd).join('\n')

export const SCENARIOS: Scenario[] = [
  { id: 'blink-zero', lab: 'lab6', title: 'Blink from an empty bench', hint: 'Power off → resistor + LED on the breadboard → pin 35 to resistor, LED short leg to pin 39 → nano blink.c → gcc … -lwiringPi → ./blink',
    brief: 'The exam classic. Build the LED circuit on GPIO19 (physical 35) from nothing, write blink.c yourself, compile and run it. ON 0.5 s, OFF 0.5 s, forever.',
    setup: fresh, checks: [{ label: 'A resistor is in series with the LED', ok: () => !S().result.hazards.some(h => h.msg.includes('series resistor')) && S().parts.some(p => p.type === 'resistor') }, blinks(), noDanger] },
  { id: 'dead-led', lab: 'lab6', title: 'The LED never lights', hint: 'Look at the + and − marks under the LED legs. Select the LED and press R (or the Flip button) to turn it around.',
    brief: 'Your partner wired the circuit and the code compiles, but the LED stays dark. Find the fault on the bench and fix it without changing the code.',
    setup: () => { const p = PRESETS.lab6(); p.parts[1].flipped = true; S().load(p.parts, p.wires); file('lab6', CODE.lab6.solution) }, checks: [blinks(), noDanger] },
  { id: 'always-on', lab: 'lab6', title: 'LED stuck ON', hint: 'An orange pin is 3.3 V, not a GPIO. Hover header pins to read their names. GPIO19 is physical pin 35.',
    brief: 'The LED is on before the program even runs, and it never blinks. Re-plug the jumper so the program controls it.',
    setup: () => { const p = PRESETS.lab6(); p.wires[0].a = 'p:1'; S().load(p.parts, p.wires); file('lab6', CODE.lab6.solution) }, checks: [blinks(), noDanger] },
  { id: 'move-26', lab: 'lab6', title: 'Move the LED to GPIO26', hint: 'GPIO26 is physical pin 37. Change the wire AND the #define in blink.c, then recompile.',
    brief: 'The examiner asks you to move the LED from GPIO19 to GPIO26. Change both the wiring and the code.',
    setup: () => { const p = PRESETS.lab6(); S().load(p.parts, p.wires); file('lab6', CODE.lab6.solution) },
    checks: [{ label: 'GPIO26 (pin 37) is an output', ok: () => S().gpio[26]?.mode === 'OUT' }, { label: 'Physical pin 37 feeds the LED circuit', ok: () => S().wires.some(w => w.a === 'p:37' || w.b === 'p:37') }, blinks(), noDanger] },
  { id: 'wpi-numbers', lab: 'lab6', title: 'Rewrite with wiringPiSetup()', hint: 'In wiringPi numbering GPIO19 is 24. Check with gpio readall (wPi column).',
    brief: 'Same circuit, but use wiringPiSetup() (wiringPi numbering) instead of wiringPiSetupGpio(). The LED must still blink on physical pin 35.',
    setup: () => { const p = PRESETS.lab6(); S().load(p.parts, p.wires); file('lab6', CODE.lab6.solution) },
    checks: [{ label: 'Code uses wiringPiSetup()', ok: () => { const n = shellRef.current?.node('/home/micro/lab6/blink.c'); return !!n && n.t === 'f' && /wiringPiSetup\s*\(\s*\)/.test(n.data) } }, blinks(), noDanger] },
  { id: 'gcc-errors', lab: 'lab6', title: 'Make it compile', hint: 'Read the FIRST gcc error: file:line:col. Missing ; … then the linker needs -lwiringPi.',
    brief: 'blink.c in ~/lab6 has mistakes and the build line people use is wrong. Fix the code, compile, and run it.',
    setup: () => { const p = PRESETS.lab6(); S().load(p.parts, p.wires); file('lab6', CODE.lab6.solution.replace('pinMode(LED_PIN, OUTPUT);', 'pinMode(LED_PIN, OUTPUT)').replace('delay(500);                   // wait 0.5 s\n    }', 'dealy(500);                   // wait 0.5 s\n    }')) },
    checks: [blinks(), noDanger] },
  { id: 'seg-count', lab: 'lab7', title: 'Count 0 → 9', hint: 'Mask each bit of numbers[i] with mask_Array[j] and write it to seg[j]. Common cathode → com to GND, segment HIGH = on.',
    brief: 'Complete _7_seg() in ~/lab7/seg.c so the common-cathode display counts 0 to 9, one digit per second.',
    setup: () => { const p = PRESETS.lab7(); S().load(p.parts, p.wires); file('lab7', CODE.lab7.starter) },
    checks: [{ label: 'Display showed 0,1,2 … 9 in order', ok: () => inOrder('0123456789') }, noDanger] },
  { id: 'seg-down', lab: 'lab7', title: 'Count down 9 → 0', hint: 'Change only the loop in main: for (i = 9; i >= 0; i--).',
    brief: 'Same circuit — make the display count down from 9 to 0.',
    setup: () => { const p = PRESETS.lab7(); S().load(p.parts, p.wires); file('lab7', CODE.lab7.solution) },
    checks: [{ label: 'Display showed 9,8 … 0 in order', ok: () => inOrder('9876543210') }, noDanger] },
  { id: 'seg-swap', lab: 'lab7', title: 'Digits look wrong', hint: 'Compare each wire with seg[] = {19,26,20,16,12,13,6,21} for a,b,c,d,e,f,g,dp. Hover the display legs.',
    brief: 'The program is correct but "2" looks broken. Two segment wires were swapped while re-plugging. Fix the wiring.',
    setup: () => { const p = PRESETS.lab7(); const a = p.wires[0].b; p.wires[0].b = p.wires[1].b; p.wires[1].b = a; S().load(p.parts, p.wires); file('lab7', CODE.lab7.solution) },
    checks: [{ label: 'Display counts 0 → 9 correctly', ok: () => inOrder('0123456789') }, noDanger] },
  { id: 'keypad-scan', lab: 'lab8', title: 'Scan the 4×4 keypad', hint: 'Drive one row HIGH, read each column; a 1 means that key joins them. Return key_val[row][col].',
    brief: 'Complete Scan_Keypad() in ~/lab8/keypad.c. Run it and press 5, then D on the keypad — both must print in the terminal.',
    setup: () => { const p = PRESETS.lab8(); S().load(p.parts, p.wires); file('lab8', CODE.lab8.starter); if (shellRef.current) shellRef.current.outLog = '' },
    checks: [{ label: 'Pressed 5 printed', ok: () => out('5 ') }, { label: 'Pressed D printed', ok: () => out('D ') }, noDanger] },
  { id: 'keypad-col', lab: 'lab8', title: 'One column is dead', hint: 'Keys 3, 6, 9, # are on C3 → BCM24 → physical pin 18.',
    brief: 'Keys 3, 6, 9 and # never print. The code is the reference solution. Find the wiring fault.',
    setup: () => { const p = PRESETS.lab8(); p.wires.splice(6, 1); S().load(p.parts, p.wires); file('lab8', CODE.lab8.solution); if (shellRef.current) shellRef.current.outLog = '' },
    checks: [{ label: 'Pressed 9 printed', ok: () => out('9 ') }, noDanger] },
  { id: 'lcd-hello', lab: 'lab9', title: 'Hello World on the LCD', hint: 'lcdwrite(select, data): RS = select, D0–D7 = bits of data, then pulse E 1 → 0.',
    brief: 'Write lcdwrite, lcdwrite_data, lcdwrite_cmd and lcdwrite_string in ~/lab9/lcd.c so the LCD shows "hello world".',
    setup: () => { const p = PRESETS.lab9(); S().load(p.parts, p.wires); file('lab9', CODE.lab9.starter) },
    checks: [{ label: 'LCD row 1 shows hello world', ok: () => lcdText().toLowerCase().startsWith('hello world') }, noDanger] },
  { id: 'lcd-row2', lab: 'lab9', title: 'Your name on row 2', hint: 'Command 0xC0 moves the cursor to the start of the second row.',
    brief: 'Keep "hello world" on row 1 and print your name on row 2.',
    setup: () => { const p = PRESETS.lab9(); S().load(p.parts, p.wires); file('lab9', CODE.lab9.solution) },
    checks: [{ label: 'Row 1 still says hello world', ok: () => lcdText().toLowerCase().startsWith('hello world') }, { label: 'Row 2 has text', ok: () => lcdLines(S().lcd)[1].trim().length > 1 }, noDanger] },
  { id: 'lcd-blank', lab: 'lab9', title: 'LCD stays blank', hint: 'Without E nothing is latched. E is BCM24 = physical pin 18 → LCD pin 6.',
    brief: 'The LCD lights up but no text ever appears. The program is the reference solution. Find what is missing on the bench.',
    setup: () => { const p = PRESETS.lab9(); p.wires = p.wires.filter(w => w.b !== 't:lcd:5'); S().load(p.parts, p.wires); file('lab9', CODE.lab9.solution) },
    checks: [{ label: 'LCD shows hello world', ok: () => lcdText().toLowerCase().startsWith('hello world') }, noDanger] },
]
