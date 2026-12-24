import { ReactNode, useState } from 'react'
import { Copy, Check } from 'lucide-react'
import { CODE } from './presets'

export const Fig = ({ src, cap, wide }: { src: string; cap: string; wide?: boolean }) => (
  <figure className={`fig${wide ? ' wide' : ''}`}><img src={`/labs/${src}.webp`} alt={cap} loading="lazy" /><figcaption>{cap}</figcaption></figure>
)
export function Code({ children, title }: { children: string; title?: string }) {
  const [ok, setOk] = useState(false)
  return <div className="code"><div className="code-bar"><span>{title ?? 'terminal'}</span><button onClick={() => { navigator.clipboard?.writeText(children.replace(/^\$ /gm, '')); setOk(true); setTimeout(() => setOk(false), 1200) }} aria-label="Copy">{ok ? <Check size={14} /> : <Copy size={14} />}</button></div><pre>{children}</pre></div>
}
const T = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => <div className="tbl"><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
const Note = ({ kind = 'info', title, children }: { kind?: 'info' | 'warn'; title: string; children: ReactNode }) => <div className={`note ${kind}`}><b>{title}</b><div>{children}</div></div>
export function Quiz({ items }: { items: [string, string][] }) {
  return <div className="quiz">{items.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
}
function Solution({ lab }: { lab: keyof typeof CODE }) {
  const [open, setOpen] = useState(false)
  return <div className="solution">{open ? <Code title={CODE[lab].file}>{CODE[lab].solution}</Code> : <button className="reveal" onClick={() => setOpen(true)}>Show the reference solution — try it yourself first</button>}</div>
}

export interface Lesson { id: string; num: string; title: string; summary: string; videoUrl: string; sections: { id: string; title: string; body: ReactNode }[]; world: { title: string; text: string }[]; parts: string[]; tasks: string[] }

export const LESSONS: Lesson[] = [
  {
    id: 'lab6', num: 'Lab 6', title: 'Your first C program on the Pi', summary: 'SSH into the Pi, read the GPIO header, install wiringPi, and blink an LED on GPIO19 from C.', videoUrl: 'https://youtu.be/Lrf8xVT8wFg',
    parts: ['Raspberry Pi 3 + 5 V supply', 'LED (5 mm)', 'Resistor 220–330 Ω', 'Breadboard', '2 jumper wires'],
    tasks: ['blink-zero', 'dead-led', 'always-on', 'move-26', 'wpi-numbers', 'gcc-errors'],
    world: [
      { title: 'Status lights', text: 'Every router, printer and charger drives its status LED exactly like this: one GPIO, one resistor, one LED.' },
      { title: 'Headless servers', text: 'SSH is how engineers manage Pis inside kiosks, weather stations and factory gateways that have no screen.' },
      { title: 'Relays & buzzers', text: 'The same digitalWrite that lights the LED switches a relay driver or buzzer — through a transistor, never straight from the pin.' },
    ],
    sections: [
      { id: 'pi', title: 'Microcontroller vs. Raspberry Pi', body: <>
        <p>The Pi is a complete Linux computer built around a microprocessor. Your C program is one Linux process among many — and it can still switch real pins on and off.</p>
        <T head={['', 'Arduino Uno', 'Raspberry Pi 3']} rows={[
          ['Chip', 'ATmega328P · 8-bit AVR · 16 MHz', 'BCM2837 · 64-bit quad Cortex-A53 · 1.2 GHz'],
          ['Memory', '32 KB Flash, 2 KB RAM', '1 GB RAM + microSD'],
          ['OS', 'None (bare-metal) or RTOS', 'Raspberry Pi OS (Linux)'],
          ['Programming', 'Compile on PC, flash the chip', 'Write, compile and run on the Pi'],
          ['Timing', 'Hard real-time', 'Shared with Linux'],
          ['I/O level', '5 V', <b>3.3 V — 5 V on a GPIO destroys it</b>]]} />
        <Fig src="pi3" cap="Raspberry Pi 3 — the 40-pin GPIO header runs along the top edge." wide />
        <p><b>Cortex-A</b> = application (runs Linux, has an MMU) · <b>Cortex-R</b> = real-time (brakes, disk controllers) · <b>Cortex-M</b> = microcontroller (STM32, IoT). The Pi uses Cortex-A53, which is why it runs gcc and SSH.</p>
      </> },
      { id: 'ssh', title: 'Get connected over SSH', body: <>
        <p>In the lab the OS is already on the SD card with SSH enabled. You connect from a laptop on the same network using MobaXterm: <i>Session → SSH → Remote host</i> = the Pi's IP (or <code>raspberrypi.local</code>), tick <i>Specify username</i>, port 22.</p>
        <Fig src="mobaxterm" cap="MobaXterm: SFTP file browser on the left, the Pi's terminal on the right." />
        <p>The prompt <code>micro@raspberrypi:~ $</code> means: user <b>micro</b>, host <b>raspberrypi</b>, folder <b>~</b> (home), ready for a command. The password is invisible while you type — that's normal.</p>
        <T head={['Command', 'Does', 'Example']} rows={[
          ['pwd', 'Print current folder', 'pwd'], ['ls', 'List files', 'ls -l'], ['cd', 'Change folder (.. up, ~ home)', 'cd lab6'], ['mkdir', 'Make a folder', 'mkdir lab6'],
          ['nano', 'Edit a file', 'nano blink.c'], ['cat', 'Print a file', 'cat blink.c'], ['sudo', 'Run as administrator', 'sudo apt update'], ['hostname -I', "Show the Pi's IP", 'hostname -I'], ['Ctrl + C', 'Stop the running program', '—']]} />
        <Note kind="warn" title="Always shut down before unplugging">Run <code>sudo shutdown -h now</code>. Pulling power can corrupt the SD card.</Note>
      </> },
      { id: 'gpio', title: 'GPIO and the three pin numbers', body: <>
        <p>GPIO pins are set by your program as <b>OUTPUT</b> (HIGH = 3.3 V, LOW = 0 V) or <b>INPUT</b> (≈3.3 V reads 1, ≈0 V reads 0). Limits: 3.3 V logic, about 16 mA per pin.</p>
        <p>Every pin has three names. The setup function you call decides which one your code uses:</p>
        <T head={['Scheme', 'Our LED pin', 'Setup call']} rows={[['Physical (1–40 on the header)', '35', 'wiringPiSetupPhys()'], ['BCM / GPIO (chip number)', '19', <b>wiringPiSetupGpio() ← used in the labs</b>], ['wiringPi (wPi column)', '24', 'wiringPiSetup()']]} />
        <Fig src="pinout" cap="Pin 1 (3.3 V) is the square pad at the SD-card end. Odd pins are on the inner row." wide />
        <Fig src="readall" cap="gpio readall: read across a row to convert BCM ↔ wPi ↔ Physical." wide />
        <Note kind="warn" title="Safety rules">Power OFF before wiring · check every wire twice · never 5 V on a GPIO · never power to GND · always a resistor with an LED · never connect two pins together.</Note>
      </> },
      { id: 'wiringpi', title: 'Installing wiringPi', body: <>
        <p>wiringPi hides the BCM2837 registers behind Arduino-style functions. The lab Pis — and the Pi in this simulator — already have it installed (check with <code>gpio -v</code>). On a fresh SD card you install it once:</p>
        <Code>{`$ sudo apt update
$ sudo apt install git -y
$ git clone https://github.com/WiringPi/WiringPi.git
$ cd WiringPi
$ ./build
$ gpio -v
$ gpio readall`}</Code>
        <Fig src="build" cap='The build ends with "All Done." and a reminder to add -lwiringPi when compiling.' />
        <T head={['Function', 'What it does', 'Example']} rows={[
          ['wiringPiSetupGpio()', 'Start wiringPi with BCM numbers — call first', 'wiringPiSetupGpio();'], ['pinMode(pin, mode)', 'OUTPUT or INPUT', 'pinMode(19, OUTPUT);'],
          ['digitalWrite(pin, v)', 'HIGH (3.3 V) or LOW (0 V)', 'digitalWrite(19, HIGH);'], ['digitalRead(pin)', 'Returns 1 or 0', 'int b = digitalRead(26);'],
          ['delay(ms)', 'Wait milliseconds', 'delay(500);'], ['pullUpDnControl(pin, pud)', 'Internal pull-up / pull-down', 'pullUpDnControl(26, PUD_UP);']]} />
        <p className="muted">OUTPUT = 1, INPUT = 0, HIGH = 1, LOW = 0 — <code>pinMode(19, 1)</code> is the same as <code>pinMode(19, OUTPUT)</code>.</p>
      </> },
      { id: 'workflow', title: 'Write → compile → run → stop', body: <>
        <Code>{`$ mkdir lab6 && cd lab6
$ nano blink.c                       # Ctrl+O, Enter to save · Ctrl+X to exit
$ gcc blink.c -o blink -lwiringPi    # no output = success
$ ./blink                            # ./ = "in this folder"
^C                                   # Ctrl+C stops it`}</Code>
        <T head={['Part', 'Meaning']} rows={[['gcc', 'The GNU C compiler'], ['blink.c', 'Your source file'], ['-o blink', 'Name of the program to create (default a.out)'], ['-lwiringPi', 'Link the library. Forget it → undefined reference to `digitalWrite`']]} />
        <p>If gcc prints errors, read the <b>first</b> one — it gives file:line:column.</p>
      </> },
      { id: 'circuit', title: 'Hands-on: the LED circuit', body: <>
        <p>The LED's <b>long leg is the anode (+)</b> and goes towards the GPIO; the short leg / flat edge is the cathode (−) and goes to GND. Backwards = no light (no damage).</p>
        <p>The resistor limits the current: <code>I = (3.3 V − 2.0 V) / 330 Ω ≈ 4 mA</code> — well under the 16 mA pin limit.</p>
        <div className="fig-row"><Fig src="leds" cap="Long leg = anode (+)." /><Fig src="breadboard" cap="Columns of 5 are joined; the centre gap splits them; rails run the full length." /></div>
        <T head={['#', 'From', 'To']} rows={[['1', 'Pi pin 35 (GPIO19)', 'Resistor — one end'], ['2', 'Resistor — other end', 'LED long leg (+)'], ['3', 'LED short leg (−)', 'Pi pin 39 (GND)']]} />
        <Fig src="setup" cap="The finished circuit in the lab." />
        <Code title="blink.c">{CODE.lab6.solution}</Code>
        <Note title="LED stays on after Ctrl+C?">Normal — the pin keeps its last value. <code>gpio -g write 19 0</code> switches it off.</Note>
      </> },
      { id: 'debug', title: 'Troubleshooting', body: <>
        <T head={['Symptom', 'Cause', 'Fix']} rows={[
          ['fatal error: wiringPi.h: No such file', 'wiringPi not installed', 'Run the install steps (./build)'],
          ['undefined reference to `digitalWrite`', 'Library not linked', 'Add -lwiringPi at the end of gcc'],
          ['bash: blink: command not found', 'Missing ./', 'Run ./blink'],
          ['LED never lights', 'LED backwards, wrong pin, or wrong numbering', 'Flip the LED · check pin 35 · wiringPiSetupGpio()'],
          ['LED always on', 'Wire on a 3.3 V pin', 'Move it to physical pin 35'],
          ['SSH refused / timed out', 'SSH disabled or wrong IP', 'raspi-config → SSH · hostname -I']]} />
        <p><b>Wiring or code?</b> Drive the pin directly — if this blinks the LED, the wiring is fine:</p>
        <Code>{`$ gpio -g mode 19 out
$ gpio -g write 19 1
$ gpio -g write 19 0`}</Code>
        <Quiz items={[
          ['Why do we put a resistor in series with the LED?', 'An LED has almost no resistance once on; the resistor limits current (≈4 mA with 330 Ω) to protect the LED and the GPIO pin.'],
          ['What happens if you remove -lwiringPi from gcc?', 'Compilation succeeds but linking fails: "undefined reference to `wiringPiSetupGpio`" … collect2: error: ld returned 1 exit status.'],
          ['Physical pin 35 is GPIO19. What is its wiringPi number?', '24.'],
          ['Why does the Pi need an OS while the ATmega328P does not?', 'The Cortex-A53 is an application processor with an MMU, lots of RAM and storage; it runs Linux to manage processes, files, networking (SSH) and the compiler. The ATmega runs one bare-metal program.'],
        ]} />
      </> },
    ],
  },
  {
    id: 'lab7', num: 'Lab 7', title: 'Seven-segment display', summary: 'Drive a common-cathode 7-segment display from eight GPIOs and count 0 → 9 with bit masks.', videoUrl: 'https://youtu.be/wBPplDAFZlI',
    parts: ['7-segment, common cathode', '9 jumper wires', '(optional) 8 × 330 Ω'],
    tasks: ['seg-count', 'seg-down', 'seg-swap'],
    world: [
      { title: 'Appliance displays', text: 'Microwave timers, fuel pumps and lift floor indicators are 7-segment digits driven exactly this way.' },
      { title: 'Lookup tables', text: 'Storing the pattern of each digit in an array (numbers[]) is the same trick used for fonts and LCD characters.' },
      { title: 'Multiplexing', text: 'Clocks with 4 digits share the 8 segment lines and switch the common pins fast — your eye sees all digits at once.' },
    ],
    sections: [
      { id: 'what', title: 'How the display works', body: <>
        <p>Seven LEDs named <b>a–g</b> plus a decimal point <b>dp</b>. In a <b>common-cathode</b> display all cathodes join at <b>com</b> → connect com to GND, then a segment lights when its pin is HIGH.</p>
        <div className="fig-row"><Fig src="7seg" cap="Segment names a–g and dp; pins 3 and 8 are com." /><Fig src="7seg-table" cap="Hex codes for each digit, common anode vs common cathode." /></div>
        <p>Each digit is one byte: bit 0 = a, bit 1 = b … bit 6 = g, bit 7 = dp. Example: <b>0x06</b> = 0000 0110 → b and c → shows “1”. <b>0x3F</b> = a b c d e f → “0”.</p>
        <T head={['Digit', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']} rows={[['Hex', '3F', '06', '5B', '4F', '66', '6D', '7D', '07', '7F', '6F']]} />
      </> },
      { id: 'wire', title: 'Wiring (BCM numbers)', body: <>
        <T head={['Segment', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp', 'com']} rows={[['BCM', '19', '26', '20', '16', '12', '13', '6', '21', 'GND'], ['Physical', '35', '37', '38', '36', '32', '33', '31', '40', '39']]} />
        <Fig src="7seg-wiring" cap="Lab wiring: top pins g f com a b, bottom pins e d com c dp." wide />
        <Note title="On the breadboard">The display straddles the centre gap so the top and bottom pins are not shorted together.</Note>
      </> },
      { id: 'code', title: 'Hands-on: count 0 → 9', body: <>
        <p>Loop over the 8 bits: AND the digit's byte with a mask (0x01, 0x02 … 0x80). Zero → write LOW, otherwise HIGH.</p>
        <Code title="the idea">{`for (i = 0; i < 8; i++)
    digitalWrite(seg[i], (Number & mask_Array[i]) ? 1 : 0);`}</Code>
        <Solution lab="lab7" />
        <Fig src="7seg-output" cap="Expected output: the digit changes once per second." />
        <Quiz items={[
          ['Why is com connected to GND?', 'Common cathode: all segment cathodes are joined, so com must be at 0 V for current to flow when a segment pin is HIGH.'],
          ['What would you change for a common-anode display?', 'Connect com to 3.3 V and invert the logic: a segment lights when its pin is LOW (use ~Number, or the CA hex table).'],
          ['Which hex code shows 7?', '0x07 (a, b, c).'],
          ['inttialization() loops i < 7 — which segment is not set as output?', 'dp (seg[7], BCM21). It still works because it is never needed, but i < 8 would be correct.'],
        ]} />
      </> },
    ],
  },
  {
    id: 'lab8', num: 'Lab 8', title: '4×4 keypad scanning', summary: 'Read 16 keys with only 8 pins by driving rows and reading columns.', videoUrl: 'https://youtu.be/Ekve1bmT9CM',
    parts: ['4×4 membrane keypad', '8 jumper wires (female–male)'],
    tasks: ['keypad-scan', 'keypad-col'],
    world: [
      { title: 'Door locks & ATMs', text: 'PIN pads in alarms, safes and vending machines are matrix keypads scanned row by row.' },
      { title: 'Computer keyboards', text: 'Your laptop keyboard is a bigger matrix scanned thousands of times per second.' },
      { title: 'Saving pins', text: 'A matrix needs rows + columns pins instead of one pin per key: 8 pins for 16 keys.' },
    ],
    sections: [
      { id: 'matrix', title: 'Matrix scanning', body: <>
        <p>Each key sits where a row line crosses a column line. Pressing it connects that row to that column.</p>
        <div className="fig-row"><Fig src="keypad-pins" cap="Connector order: R1 R2 R3 R4 C1 C2 C3 C4." /><Fig src="keypad-scan" cap="Rows are outputs, columns are inputs." /></div>
        <ol className="steps"><li>Set all rows as OUTPUT, all columns as INPUT.</li><li>Drive one row HIGH.</li><li>Read every column — the one that reads 1 is joined to this row by a pressed key.</li><li>Drive the row LOW again and move to the next row.</li><li>Look the key up in <code>key_val[row][col]</code>.</li></ol>
        <Note title="Why columns read 0 when nothing is pressed">BCM 18, 23, 24, 25 have internal pull-downs at reset, so an open column reads 0. For safety you can add <code>pullUpDnControl(columns[i], PUD_DOWN)</code>.</Note>
      </> },
      { id: 'wire', title: 'Wiring', body: <T head={['Keypad', 'R1', 'R2', 'R3', 'R4', 'C1', 'C2', 'C3', 'C4']} rows={[['BCM', '17', '27', '22', '5', '18', '23', '24', '25'], ['Physical', '11', '13', '15', '29', '12', '16', '18', '22'], ['Mode', 'OUT', 'OUT', 'OUT', 'OUT', 'IN', 'IN', 'IN', 'IN']]} /> },
      { id: 'code', title: 'Hands-on: Scan_Keypad()', body: <>
        <Code title="core loop">{`for (row = 0; row < 4; row++)
  for (col = 0; col < 4; col++) {
    digitalWrite(rows[row], 1);
    key = digitalRead(columns[col]);
    digitalWrite(rows[row], 0);
    if (key == 1) {
      while (digitalRead(columns[col]) == 1) { } // wait for release
      return key_val[row][col];
    }
  }
return 'N';`}</Code>
        <Solution lab="lab8" />
        <Quiz items={[
          ['Why do we need only 8 pins for 16 keys?', 'Keys are arranged in a 4×4 matrix; each key is identified by a (row, column) pair: 4 + 4 = 8 lines.'],
          ['What does the function return when nothing is pressed?', "'N' — main() only prints when the key is not 'N'."],
          ['Why the while loop after a key is found?', 'To wait for the key to be released, so one press prints once (simple debouncing).'],
        ]} />
      </> },
    ],
  },
  {
    id: 'lab9', num: 'Lab 9', title: '16×2 LCD in 8-bit mode', summary: 'Send commands and characters to an HD44780 LCD over RS, E and eight data lines.', videoUrl: 'https://youtu.be/d_p4DcECEa4',
    parts: ['16×2 LCD (HD44780)', '16 jumper wires', '(optional) 10 kΩ pot for contrast'],
    tasks: ['lcd-hello', 'lcd-row2', 'lcd-blank'],
    world: [
      { title: 'Instrument panels', text: '3D printers, lab power supplies and parking machines use this exact HD44780 module.' },
      { title: 'Command vs. data', text: 'The RS line telling a device "this byte is a command, that one is data" appears in many displays and chips.' },
      { title: 'Strobe signals', text: 'E (enable) is a strobe: data is set up first, then a pulse tells the chip to latch it — the same idea as clocked buses.' },
    ],
    sections: [
      { id: 'pins', title: 'The LCD pins', body: <>
        <Fig src="lcd-pins" cap="16-pin header: power, contrast, RS, RW, E, D0–D7, backlight." wide />
        <T head={['Pin', 'Name', 'Function', 'Connect to']} rows={[
          ['1', 'VSS', 'Ground', 'GND (pin 9)'], ['2', 'VDD', '+5 V', '5 V (pin 2)'], ['3', 'VO', 'Contrast', 'GND / pot wiper'], ['4', 'RS', '0 = command, 1 = data', 'BCM23 (pin 16)'], ['5', 'RW', '0 = write', 'GND (pin 39)'],
          ['6', 'E', 'Enable — latches on 1 → 0', 'BCM24 (pin 18)'], ['7–14', 'D0–D7', 'Data byte', 'BCM 17, 27, 22, 5, 6, 13, 19, 26 (pins 11, 13, 15, 29, 31, 33, 35, 37)'], ['15', 'A', 'Backlight +', '5 V (pin 4)'], ['16', 'K', 'Backlight −', 'GND (pin 34)']]} />
        <Fig src="lcd-wiring" cap="Lab wiring sheet." wide />
      </> },
      { id: 'cmds', title: 'Commands', body: <>
        <T head={['Hex', 'Command']} rows={[['0x38', '8-bit mode, 2 lines, 5×7 font'], ['0x01', 'Clear screen'], ['0x0C', 'Display ON, cursor OFF'], ['0x0E', 'Display ON, cursor ON'], ['0x80', 'Cursor to start of row 1'], ['0xC0', 'Cursor to start of row 2'], ['0x06', 'Increment cursor after each char'], ['0x02', 'Return home']]} />
        <Fig src="lcd-commands" cap="Full HD44780 command table from the lab." />
      </> },
      { id: 'code', title: 'Hands-on: Hello World', body: <>
        <ol className="steps"><li>Put RS = 0 for a command or 1 for a character.</li><li>Put each bit of the byte on D0–D7 (mask with 0x01 … 0x80).</li><li>Pulse E: HIGH, wait, LOW, wait. The LCD reads the byte on the falling edge.</li><li>Init sequence: 0x38, 0x01, 0x0C, 0x80, 0x06 — then send characters.</li></ol>
        <Solution lab="lab9" />
        <Fig src="lcd-output" cap="Expected output." />
        <Note kind="warn" title="Text but no characters?">Backlight on but blank: check E (no latch), RS, or the contrast pin VO. Black boxes on row 1 = powered but not initialised.</Note>
        <Quiz items={[
          ['What does RS do?', 'Register Select: 0 → the byte is a command (instruction register), 1 → the byte is a character (data register).'],
          ['Why is RW tied to GND?', 'We only write to the LCD; RW = 0 selects write mode.'],
          ['Which command moves the cursor to row 2?', '0xC0 (set DDRAM address 0x40).'],
          ["Why does lcdwrite_string stop at '.'?", "The lab's string ends with '.', used as a terminator. Using the real terminator '\\0' (while (data[i])) is the cleaner way."],
        ]} />
      </> },
    ],
  },
]
