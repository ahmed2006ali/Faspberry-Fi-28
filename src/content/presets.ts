import { Part } from '../sim/parts'
import { Wire } from '../sim/circuit'
import { WIRE_COLORS as W } from '../sim/store'
type Preset = { parts: Part[]; wires: Omit<Wire, 'id'>[] }
const [red, black, orange, blue, green, white, purple, yellow] = W
const w = (a: string, b: string, color: string) => ({ a, b, color })

export const PRESETS: Record<string, () => Preset> = {
  lab6: () => ({
    parts: [{ id: 'r1', type: 'resistor', col: 4, row: 'b', ohms: 330 }, { id: 'led1', type: 'led', col: 8, row: 'd' }],
    wires: [w('p:35', 'h:4:a', orange), w('h:9:a', 'p:39', black)],
  }),
  lab7: () => ({
    parts: [{ id: 'seg', type: 'seg7', col: 12, row: 'e' }],
    wires: [w('p:35', 'h:15:a', red), w('p:37', 'h:16:a', orange), w('p:38', 'h:15:j', yellow), w('p:36', 'h:13:j', green), w('p:32', 'h:12:j', blue),
      w('p:33', 'h:13:a', purple), w('p:31', 'h:12:a', white), w('p:40', 'h:16:j', '#8a8a8a'), w('h:14:b', 'p:39', black)],
  }),
  lab8: () => ({
    parts: [{ id: 'kp', type: 'keypad', col: 1, row: 'a' }],
    wires: [w('p:11', 't:keypad:0', red), w('p:13', 't:keypad:1', orange), w('p:15', 't:keypad:2', yellow), w('p:29', 't:keypad:3', green),
      w('p:12', 't:keypad:4', blue), w('p:16', 't:keypad:5', purple), w('p:18', 't:keypad:6', white), w('p:22', 't:keypad:7', '#8a8a8a')],
  }),
  lab9: () => ({
    parts: [{ id: 'lcd', type: 'lcd', col: 1, row: 'a' }],
    wires: [w('p:9', 't:lcd:0', black), w('p:2', 't:lcd:1', red), w('p:6', 't:lcd:2', black), w('p:16', 't:lcd:3', yellow), w('p:39', 't:lcd:4', black), w('p:18', 't:lcd:5', green),
      ...[11, 13, 15, 29, 31, 33, 35, 37].map((ph, i) => w(`p:${ph}`, `t:lcd:${6 + i}`, [blue, purple, white, orange, blue, purple, white, orange][i])),
      w('p:4', 't:lcd:14', red), w('p:34', 't:lcd:15', black)],
  }),
}

export const CODE: Record<string, { file: string; starter: string; solution: string }> = {
  lab6: {
    file: 'blink.c',
    starter: `#include <wiringPi.h>   // GPIO functions
#include <stdio.h>      // printf

#define LED_PIN 19      // BCM GPIO19 = physical pin 35

int main(void)
{
    // 1. start wiringPi with BCM numbers
    // 2. make the pin an output
    // 3. loop forever: HIGH, wait 500 ms, LOW, wait 500 ms
    return 0;
}
`,
    solution: `#include <wiringPi.h>   // GPIO functions
#include <stdio.h>      // printf

#define LED_PIN 19      // BCM GPIO19 = physical pin 35

int main(void)
{
    wiringPiSetupGpio();          // 1. start wiringPi, BCM numbers
    pinMode(LED_PIN, OUTPUT);     // 2. make the pin an output
    printf("Blinking... press Ctrl+C to stop\\n");

    while (1)                     // 3. repeat forever
    {
        digitalWrite(LED_PIN, HIGH);  // LED ON (3.3 V)
        delay(500);                   // wait 0.5 s
        digitalWrite(LED_PIN, LOW);   // LED OFF (0 V)
        delay(500);                   // wait 0.5 s
    }
    return 0;
}
`,
  },
  lab7: {
    file: 'seg.c',
    starter: `#include <wiringPi.h>
#include <stdio.h>
#define nums 10
//          a  b  c  d  e  f  g dp
int seg[8]={19,26,20,16,12,13,6,21};
int numbers [10]={0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f};
void inttialization(int arr[],int mode)
{
    int i;
    for(i=0;i<7;i++){
        pinMode(arr[i],mode);
    }
}

void _7_seg (int Number)
{
    //your Code
}

int main(void){
    wiringPiSetupGpio();
    inttialization(seg,1);
    int i;
    for(i=0;i<10;i++)
    {
        _7_seg(numbers[i]);
        delay(1000);
    }
    return 0;
}
`,
    solution: `#include <wiringPi.h>
#include <stdio.h>
#define nums 10
//          a  b  c  d  e  f  g dp
int seg[8]={19,26,20,16,12,13,6,21};
int numbers [10]={0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f};
int mask_Array[8]={0x1,0x2,0x4,0x8,0x10,0x20,0x40,0x80};

void inttialization(int arr[],int mode)
{
    int i;
    for(i=0;i<7;i++){
        pinMode(arr[i],mode);
    }
}

void _7_seg (int Number)
{
    int i;
    for(i=0;i<8;i++)
    {
        int mask_res= Number & mask_Array[i];
        if(mask_res==0)
        {
            digitalWrite(seg[i],0);
        }
        else
        {
            digitalWrite(seg[i],1);
        }
    }
}

int main(void){
    wiringPiSetupGpio();
    inttialization(seg,1);
    int i;
    for(i=0;i<nums;i++)
    {
        _7_seg(numbers[i]);
        delay(1000);
    }
    return 0;
}
`,
  },
  lab8: {
    file: 'keypad.c',
    starter: `#include <wiringPi.h>
#include <stdio.h>
int rows[4]={17,27,22,5};
int columns[4]={18,23,24,25};
void inttialization()
{
    int i;
    for(i=0;i<4;i++){
        pinMode(rows[i],1);
        pinMode(columns[i],0);
    }
}
const unsigned char key_val [4][4]=
        {//c1  c2  c3  c4
        {'1','2','3','A'},
        {'4','5','6','B'},
        {'7','8','9','C'},
        {'*','0','#','D'}
        };

unsigned char Scan_Keypad ()
{
    //your code
    return 'N';
}

int main(void){
    wiringPiSetupGpio();
    inttialization();
    while(1==1)
    {
        delay(200);
        char KeyP=Scan_Keypad();
        if (KeyP!='N')
        {
            printf("%c \\n",KeyP);
        }
    }
    return 0;
}
`,
    solution: `#include <wiringPi.h>
#include <stdio.h>
int rows[4]={17,27,22,5};
int columns[4]={18,23,24,25};
void inttialization()
{
    int i;
    for(i=0;i<4;i++){
        pinMode(rows[i],1);
        pinMode(columns[i],0);
    }
}
const unsigned char key_val [4][4]=
        {//c1  c2  c3  c4
        {'1','2','3','A'},
        {'4','5','6','B'},
        {'7','8','9','C'},
        {'*','0','#','D'}
        };

unsigned char Scan_Keypad ()
{
    unsigned int row,col,key=0;

    for(row=0;row<4;row++)
    {
        for(col=0;col<4;col++)
        {
            digitalWrite(rows[row],1);
            if(digitalRead(columns[col])==1)
            {
                key=1;
            }
            if(digitalRead(columns[col])==0)
            {
                key=0;
            }
            digitalWrite(rows[row],0);
            if (key == 1)
            {
                while(digitalRead(columns[col])==1)
                {
                    //wait
                }
                return key_val[row][col];
            }
        }
    }
    return 'N';
}

int main(void){
    wiringPiSetupGpio();
    inttialization();
    while(1==1)
    {
        delay(200);
        char KeyP=Scan_Keypad();
        if (KeyP!='N')
        {
            printf("%c \\n",KeyP);
        }
    }
    return 0;
}
`,
  },
  lab9: {
    file: 'lcd.c',
    starter: `#include <wiringPi.h>
//             RS  E  D0 D1 D2 D3 D4 D5 D6 D7
int lcd_pins[10] ={23,24,17,27,22,5, 6, 13,19,26};
int mask_Array [8] ={0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80};

void lcdpins_init()
{
    int i;
    for (i=0;i<10;i++)
    {
        pinMode(lcd_pins[i],1);
    }
}

//your code: lcdwrite, lcdwrite_data, lcdwrite_cmd, lcdwrite_string

void lcd_init()
{
    lcdpins_init();
    lcdwrite_cmd(0x38); // Data bits from D0 to D7
    delay(15);
    lcdwrite_cmd(0x01); // clear screen
    delay(15);
    lcdwrite_cmd(0x0C); // Display ON & Cursor OFF
    delay(15);
    lcdwrite_cmd(0x80); // Cursor beginning of 1st row
    delay(15);
    lcdwrite_cmd(0x06); // Auto increment cursor
    delay(15);
}

int main(void)
{
    wiringPiSetupGpio();
    lcd_init();

    char* arr ="hello world.";
    lcdwrite_string(arr);
    return 0;
}
`,
    solution: `#include <wiringPi.h>
//             RS  E  D0 D1 D2 D3 D4 D5 D6 D7
int lcd_pins[10] ={23,24,17,27,22,5, 6, 13,19,26};
int mask_Array [8] ={0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80};

void lcdpins_init()
{
    int i;
    for (i=0;i<10;i++)
    {
        pinMode(lcd_pins[i],1);
    }
}

void lcdwrite(int select, char data)
{
    digitalWrite(lcd_pins[0], select);   // RS: 0 = command, 1 = data
    int i , set_val ;
    for (i=2;i<10;i++)
    {
        set_val =data&mask_Array[i-2];
        if(set_val == 0)
            digitalWrite(lcd_pins[i],0);
        else
            digitalWrite(lcd_pins[i],1);
    }
    digitalWrite(lcd_pins[1], 1);        // E pulse: HIGH ...
    delay(15);
    digitalWrite(lcd_pins[1], 0);        // ... then LOW latches the byte
    delay(15);
}

void lcdwrite_data(char data)
{
    lcdwrite(1, data);
}
void lcdwrite_cmd(char cmd)
{
    lcdwrite(0, cmd);
}
void lcdwrite_string(char* data)
{
    int i=0;
    while(data[i] != '.')
    {
        lcdwrite_data(data[i]);
        i++;
    }
}

void lcd_init()
{
    lcdpins_init();
    lcdwrite_cmd(0x38); // Data bits from D0 to D7
    delay(15);
    lcdwrite_cmd(0x01); // clear screen
    delay(15);
    lcdwrite_cmd(0x0C); // Display ON & Cursor OFF
    delay(15);
    lcdwrite_cmd(0x80); // Cursor beginning of 1st row
    delay(15);
    lcdwrite_cmd(0x06); // Auto increment cursor
    delay(15);
}

int main(void)
{
    wiringPiSetupGpio();
    lcd_init();

    char* arr ="hello world.";
    lcdwrite_string(arr);
    return 0;
}
`,
  },
}
