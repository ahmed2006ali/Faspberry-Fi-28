// Worked solutions for every exam task: the fix, the final wiring + code, and what you should see.
import { PRESETS, CODE } from './presets'
import { Part } from '../sim/parts'
import { Wire } from '../sim/circuit'

export interface Solution {
  fix: string[]                       // what was wrong / what to do, in order
  wiring: () => { parts: Part[]; wires: Omit<Wire, 'id'>[] }
  code: string
  expect: string                      // what you should see when it runs
  interact?: string                   // something the student has to do while it runs
}
const L6 = CODE.lab6.solution, L7 = CODE.lab7.solution, L8 = CODE.lab8.solution, L9 = CODE.lab9.solution
const table6 = 'Pin 35 (GPIO19) → resistor → LED long leg (+); LED short leg (−) → pin 39 (GND).'

export const SOLUTIONS: Record<string, Solution> = {
  'blink-zero': {
    fix: ['Unplug the Pi before wiring.', 'Put the 330 Ω resistor and the LED on the breadboard so one resistor leg and the LED long leg share a column.', table6, 'Write blink.c: wiringPiSetupGpio(), pinMode(19, OUTPUT), then HIGH / delay(500) / LOW / delay(500) forever.', 'Compile with gcc blink.c -o blink -lwiringPi and run ./blink.'],
    wiring: PRESETS.lab6, code: L6, expect: 'The LED turns on for 0.5 s and off for 0.5 s, forever. The terminal prints "Blinking... press Ctrl+C to stop".',
  },
  'dead-led': {
    fix: ['The code and wires were fine — the LED was in backwards.', 'An LED only conducts from + (long leg, anode) to − (short leg, cathode).', 'Select the LED and press R (or Flip legs) so the long leg is on the resistor side.'],
    wiring: PRESETS.lab6, code: L6, expect: 'The LED blinks once per second.',
  },
  'always-on': {
    fix: ['The jumper was on physical pin 1, which is a fixed 3.3 V supply — always HIGH, the program cannot switch it.', 'Move that jumper to physical pin 35 (GPIO19). Hover a pin to read its name.'],
    wiring: PRESETS.lab6, code: L6, expect: 'The LED is off until the program runs, then blinks.',
  },
  'move-26': {
    fix: ['Move the jumper from pin 35 (GPIO19) to pin 37 (GPIO26).', 'In blink.c change #define LED_PIN 19 to #define LED_PIN 26.', 'Recompile — the old ./blink still uses pin 19.'],
    wiring: () => { const p = PRESETS.lab6(); p.wires[0].a = 'p:37'; return p },
    code: L6.replace('#define LED_PIN 19      // BCM GPIO19 = physical pin 35', '#define LED_PIN 26      // BCM GPIO26 = physical pin 37'),
    expect: 'Same blink, now driven by GPIO26. gpio readall shows BCM 26 as OUT.',
  },
  'wpi-numbers': {
    fix: ['wiringPiSetup() uses wiringPi numbers, not BCM.', 'GPIO19 (BCM) = wiringPi 24 — read it from the wPi column of gpio readall.', 'Change the setup call and the pin number together, then recompile.'],
    wiring: PRESETS.lab6,
    code: L6.replace('wiringPiSetupGpio();          // 1. start wiringPi, BCM numbers', 'wiringPiSetup();              // 1. start wiringPi, wiringPi numbers').replace('#define LED_PIN 19      // BCM GPIO19 = physical pin 35', '#define LED_PIN 24      // wiringPi 24 = GPIO19 = physical pin 35'),
    expect: 'The LED on physical pin 35 blinks exactly as before.',
  },
  'gcc-errors': {
    fix: ['Read the FIRST gcc error: blink.c:9: expected \';\' — add the missing semicolon after pinMode(LED_PIN, OUTPUT).', 'Next: implicit declaration of \'dealy\' / undefined reference to `dealy` — it is a typo for delay.', 'Always compile with -lwiringPi at the end, otherwise every wiringPi call is an undefined reference.'],
    wiring: PRESETS.lab6, code: L6, expect: 'gcc prints nothing (success) and the LED blinks.',
  },
  'seg-count': {
    fix: ['numbers[i] holds the segment pattern of digit i: bit 0 = a … bit 7 = dp.', 'In _7_seg(), loop over the 8 bits: AND the pattern with mask_Array[i] (0x01, 0x02 … 0x80).', 'Result 0 → digitalWrite(seg[i], 0); otherwise → digitalWrite(seg[i], 1).', 'Common cathode: com goes to GND, a HIGH segment pin lights that segment.'],
    wiring: PRESETS.lab7, code: L7, expect: 'The display shows 0, 1, 2 … 9 — one digit per second — then stops on 9.',
  },
  'seg-down': {
    fix: ['Only main() changes: count from 9 down to 0.', 'for (i = 9; i >= 0; i--) instead of for (i = 0; i < nums; i++).'],
    wiring: PRESETS.lab7, code: L7.replace('for(i=0;i<nums;i++)', 'for(i=9;i>=0;i--)'), expect: 'The display shows 9, 8, 7 … 0.',
  },
  'seg-swap': {
    fix: ['Segments a and b had their jumpers swapped: "1" lit a and c instead of b and c.', 'Check every wire against seg[] = {19,26,20,16,12,13,6,21} for a,b,c,d,e,f,g,dp.', 'a → GPIO19 (pin 35), b → GPIO26 (pin 37).'],
    wiring: PRESETS.lab7, code: L7, expect: 'Every digit 0–9 has the right shape.',
  },
  'keypad-scan': {
    fix: ['Rows are outputs, columns are inputs.', 'For each row: drive it HIGH, read all 4 columns, drive it LOW.', 'A column reading 1 means the key at (row, col) is pressed → return key_val[row][col].', 'Return \'N\' when nothing is pressed.'],
    wiring: PRESETS.lab8, code: L8, expect: 'Each key you press is printed in the terminal (it repeats while you hold it).', interact: 'Press keys on the keypad now.',
  },
  'keypad-col': {
    fix: ['Keys 3, 6, 9 and # are all in column C3.', 'C3 must go to BCM24 = physical pin 18 — that jumper was missing.'],
    wiring: PRESETS.lab8, code: L8, expect: 'All 16 keys print, including 3, 6, 9 and #.', interact: 'Press 3, 6, 9 or # on the keypad.',
  },
  'lcd-hello': {
    fix: ['lcdwrite(select, data): RS = select (0 = command, 1 = character).', 'Put each bit of data on D0–D7 using data & mask_Array[i-2].', 'Pulse E: HIGH, delay, LOW, delay — the LCD latches on the falling edge.', 'lcdwrite_cmd(c) = lcdwrite(0, c); lcdwrite_data(d) = lcdwrite(1, d); lcdwrite_string sends characters until \'.\'.'],
    wiring: PRESETS.lab9, code: L9, expect: 'Row 1 of the LCD shows: hello world',
  },
  'lcd-row2': {
    fix: ['Command 0xC0 moves the cursor to the start of row 2.', 'After printing row 1: lcdwrite_cmd(0xC0); then lcdwrite_string("your name.");'],
    wiring: PRESETS.lab9, code: L9.replace('    lcdwrite_string(arr);', '    lcdwrite_string(arr);\n    lcdwrite_cmd(0xC0);              // cursor to row 2\n    lcdwrite_string("Pi Lab rocks.");'),
    expect: 'Row 1: hello world · Row 2: Pi Lab rocks',
  },
  'lcd-blank': {
    fix: ['The backlight was on but nothing was latched: the E (enable) jumper was missing.', 'Connect LCD pin 6 (E) to BCM24 = physical pin 18.'],
    wiring: PRESETS.lab9, code: L9, expect: 'Row 1 of the LCD shows: hello world',
  },
}
