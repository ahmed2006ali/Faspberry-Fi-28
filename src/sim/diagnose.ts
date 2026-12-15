// Live "why is it (not) working?" explanations for every component on the bench.
import { HEADER } from './pins'
import { Part, legNodes, PART_META, KEYPAD_PINS, LCD_PINS } from './parts'
import { EvalResult, Gpio, Wire } from './circuit'
import { LcdState } from './lcd'

export type Status = 'ok' | 'idle' | 'fault'
export interface Diag { id: string; title: string; status: Status; state: string; reasons: string[] }

interface In { stuckRows?: string[]; ledToggles?: Record<string, number>; parts: Part[]; wires: Wire[]; result: EvalResult; gpio: Record<number, Gpio>; powered: boolean; running: string | null; lcd: LcdState }

/** Header pins electrically joined to a node, also looking through one resistor. */
function pinsFor(node: string, r: EvalResult, parts: Part[]) {
  const nets = new Set([r.netOf(node)])
  for (const p of parts.filter(x => x.type === 'resistor')) { const [a, b] = legNodes(p).map(l => r.netOf(l.node)); if (nets.has(a)) nets.add(b); else if (nets.has(b)) nets.add(a) }
  return HEADER.filter(h => nets.has(r.netOf(`p:${h.phys}`)))
}
const pinName = (h: typeof HEADER[number]) => (h.kind === 'gpio' ? `GPIO${h.bcm} (pin ${h.phys})` : `${h.name.toUpperCase()} (pin ${h.phys})`)

/** True when the running program still contains a template placeholder such as `//your code`. */
export const placeholderCheck: { fn: (running: string) => boolean } = { fn: () => false }

export function diagnose({ parts, result: r, gpio, powered, running, lcd, ledToggles = {}, stuckRows = [] }: In): Diag[] {
  const out: Diag[] = []
  const unfinished = running && placeholderCheck.fn(running) ? ' Your program still has an empty "//your code" part from the template — write that function, then Stop and Run again (or use the task\'s reference solution).' : ''
  const notRunning = !running ? ' No program is running — run it with ./name (or the Run button).' : ''
  const progFor: Record<string, string> = { led: 'blink', seg7: 'seg', lcd: 'lcd', keypad: 'keypad' }
  const wrongProg = (t: string) => running && !running.includes(progFor[t]) && Object.values(progFor).some(n => running.includes(n)) ? ` Note: ${running} is running — is that the right program for this circuit?` : ''
  for (const p of parts.filter(x => ['led', 'seg7', 'lcd', 'keypad'].includes(x.type))) {
    const title = PART_META[p.type].label
    if (!powered) { out.push({ id: p.id, title, status: 'idle', state: 'No power', reasons: ['The Pi is unplugged — click the micro-USB plug or the power button.'] }); continue }

    if (p.type === 'led') {
      const [a, k] = legNodes(p).map(l => l.node); const la = r.levelOf(a), lk = r.levelOf(k)
      const src = pinsFor(a, r, parts), gnd = pinsFor(k, r, parts)
      const gp = src.find(h => h.kind === 'gpio'); const g = gp ? gpio[gp.bcm!] : undefined
      if (running && (ledToggles[p.id] ?? 0) >= 2 && !r.leds[p.id]?.overcurrent) { out.push({ id: p.id, title, status: 'ok', state: 'Blinking', reasons: [`Your program is switching ${gp ? pinName(gp) : 'it'} on and off.`] }); continue }
      if (r.leds[p.id]?.on) { out.push({ id: p.id, title, status: r.leds[p.id].overcurrent ? 'fault' : 'ok', state: 'ON', reasons: r.leds[p.id].overcurrent ? ['No resistor in series — add 220–330 Ω between the GPIO and the LED.'] : [`Lit by ${src.map(pinName).join(', ') || 'a HIGH pin'}.`] }); continue }
      const reasons: string[] = []
      const reversed = (la === 'L' && lk === 'H') || (src.some(h => h.kind === 'gnd') && !src.some(h => h.kind !== 'gnd') && gnd.some(h => h.kind !== 'gnd'))
      if (reversed) reasons.push('The LED is backwards: its + (long) leg is on the LOW side. Select it and press R.')
      else {
        if (!src.length) reasons.push('The + (long) leg is not connected to any Pi pin. Wire the resistor/LED column to a GPIO.')
        if (!gnd.some(h => h.kind === 'gnd') && lk !== 'L') reasons.push('The − (short) leg does not reach GND. Wire its column to a GND pin (e.g. pin 39).')
        if (gp && g?.mode !== 'OUT') reasons.push(`${pinName(gp)} is not an OUTPUT yet — pinMode(${gp.bcm}, OUTPUT) runs when your program starts.${notRunning}`)
        else if (gp && g?.mode === 'OUT' && !g.value) reasons.push(`${pinName(gp)} is LOW right now.${running ? (unfinished || ' If it never turns on, check the digitalWrite(…, HIGH) line and the pin number.') : notRunning}`)
        if (src.length && !gp && la !== 'H') reasons.push(`It is wired to ${src.map(pinName).join(', ')}, which is not a GPIO that can turn it on.`)
      }
      out.push({ id: p.id, title, status: reasons.some(x => /backwards|not connected|does not reach|not a GPIO/.test(x)) ? 'fault' : 'idle', state: 'OFF', reasons: reasons.length ? reasons : ['Nothing is driving it HIGH.'] })
    }

    if (p.type === 'seg7') {
      const m = Object.fromEntries(legNodes(p).map(l => [l.name, l.node]))
      const segs = r.seg7[p.id] ?? []; const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp']
      const reasons: string[] = []
      if (r.levelOf(m.com) !== 'L') reasons.push('com is not connected to GND — common cathode needs com (middle pin) on a GND pin.')
      const loose = names.filter(n => !pinsFor(m[n], r, parts).some(h => h.kind === 'gpio'))
      if (loose.length) reasons.push(`Segment${loose.length > 1 ? 's' : ''} ${loose.join(', ')} ${loose.length > 1 ? 'are' : 'is'} not wired to a GPIO.`)
      const lit = names.filter((_, i) => segs[i])
      if (!lit.length && !reasons.length) reasons.push(`All segments are LOW.${notRunning}${unfinished}`)
      if (wrongProg('seg7')) reasons.push(wrongProg('seg7').trim())
      out.push({ id: p.id, title, status: reasons.some(x => /com|not wired/.test(x)) ? 'fault' : lit.length ? 'ok' : 'idle', state: lit.length ? `Lit: ${lit.join(' ')}` : 'Dark', reasons: reasons.length ? reasons : ['Segments follow your program.'] })
    }

    if (p.type === 'lcd') {
      const lv = r.lcdLevels ?? []; const reasons: string[] = []
      const wired = (i: number) => pinsFor(`t:lcd:${i}`, r, parts).length > 0
      if (lv[0] !== 0) reasons.push('VSS (pin 1) must go to GND.')
      if (lv[1] !== 1) reasons.push('VDD (pin 2) must go to 5 V.')
      if (lv[4] !== 0) reasons.push('RW (pin 5) must go to GND so the LCD is in write mode.')
      if (!wired(3)) reasons.push('RS (pin 4) is not wired — it should go to GPIO23 (pin 16).')
      if (!wired(5)) reasons.push('E (pin 6) is not wired — without the enable pulse nothing is latched. GPIO24 (pin 18).')
      const missing = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => !wired(6 + i)).map(i => 'D' + i)
      if (missing.length) reasons.push(`${missing.join(', ')} not wired to GPIOs.`)
      if (lv[14] !== 1 || lv[15] !== 0) reasons.push('Backlight off: A (pin 15) to 5 V and K (pin 16) to GND.')
      const text = lcd.ddram.slice(0, 16).concat(lcd.ddram.slice(64, 80)).some(c => c !== 32)
      if (wrongProg('lcd')) reasons.push(wrongProg('lcd').trim())
      if (!reasons.length && !lcd.display) reasons.push(`Powered but not initialised — your program must send 0x38, 0x01, 0x0C, 0x80, 0x06.${notRunning}${unfinished}`)
      const fault = reasons.some(x => /must|not wired/.test(x))
      out.push({ id: p.id, title, status: fault ? 'fault' : text && lcd.display ? 'ok' : 'idle', state: lv[0] === 0 && lv[1] === 1 ? (lcd.display ? (text ? 'Showing text' : 'On, empty') : 'Powered') : 'No power', reasons: reasons.length ? reasons : ['Wiring looks right.'] })
      void LCD_PINS
    }

    if (p.type === 'keypad') {
      const reasons: string[] = []
      const loose = KEYPAD_PINS.filter((_, i) => !pinsFor(`t:keypad:${i}`, r, parts).some(h => h.kind === 'gpio'))
      if (loose.length) reasons.push(`${loose.join(', ')} not wired to GPIOs.`)
      const rowsOut = [0, 1, 2, 3].every(i => { const h = pinsFor(`t:keypad:${i}`, r, parts).find(x => x.kind === 'gpio'); return h && gpio[h.bcm!]?.mode === 'OUT' })
      if (!loose.length && !rowsOut) reasons.push(`Rows are not outputs yet — pinMode(rows[i], 1) runs when your program starts.${notRunning}`)
      if (unfinished && running) reasons.push(unfinished.trim())
      if (stuckRows.length) reasons.push(`${stuckRows.join(', ')} stayed HIGH after Scan_Keypad() returned — set the row LOW before return. Keys will usually still print correctly (the next scan resets the row about 0.2 s later), but a key pressed in that row before then is read as a key in another row (e.g. 4 is read as 1). The same happens on the real Pi, so fix it before the exam.`)
      out.push({ id: p.id, title, status: loose.length || stuckRows.length ? 'fault' : rowsOut && running ? 'ok' : 'idle', state: running ? 'Scanning' : 'Idle', reasons: reasons.length ? reasons : ['Press keys — the scan reads them.'] })
    }
  }
  return out
}
