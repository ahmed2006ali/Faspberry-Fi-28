export type PinKind = '3v3' | '5v' | 'gnd' | 'gpio'
export interface HeaderPin { phys: number; kind: PinKind; bcm?: number; wpi?: number; name: string }

const BCM: Record<number, number> = { 3:2,5:3,7:4,8:14,10:15,11:17,12:18,13:27,15:22,16:23,18:24,19:10,21:9,22:25,23:11,24:8,26:7,27:0,28:1,29:5,31:6,32:12,33:13,35:19,36:16,37:26,38:20,40:21 }
export const BCM_TO_WPI: Record<number, number> = { 17:0,18:1,27:2,22:3,23:4,24:5,25:6,4:7,2:8,3:9,8:10,7:11,10:12,9:13,11:14,14:15,15:16,0:30,1:31,5:21,6:22,13:23,19:24,26:25,12:26,16:27,20:28,21:29 }
const NAMES: Record<number,string> = { 2:'SDA.1',3:'SCL.1',14:'TxD',15:'RxD',10:'MOSI',9:'MISO',11:'SCLK',8:'CE0',7:'CE1',0:'SDA.0',1:'SCL.0' }
const GND = [6,9,14,20,25,30,34,39]

export const HEADER: HeaderPin[] = Array.from({ length: 40 }, (_, i) => {
  const phys = i + 1
  if (phys === 1 || phys === 17) return { phys, kind: '3v3', name: '3.3v' }
  if (phys === 2 || phys === 4) return { phys, kind: '5v', name: '5v' }
  if (GND.includes(phys)) return { phys, kind: 'gnd', name: '0v' }
  const bcm = BCM[phys]
  const wpi = BCM_TO_WPI[bcm]
  return { phys, kind: 'gpio', bcm, wpi, name: NAMES[bcm] ?? `GPIO.${wpi}` }
})
export const byPhys = (n: number) => HEADER[n - 1]
export const physOfBcm = (bcm: number) => HEADER.find(p => p.bcm === bcm)?.phys
export const bcmOfWpi = (w: number) => Number(Object.keys(BCM_TO_WPI).find(k => BCM_TO_WPI[+k] === w) ?? -1)

export type Scheme = 'bcm' | 'wpi' | 'phys' | null
export function toBcm(pin: number, scheme: Scheme): number | undefined {
  if (scheme === 'bcm') return HEADER.some(p => p.bcm === pin) ? pin : undefined
  if (scheme === 'wpi') { const b = bcmOfWpi(pin); return b >= 0 ? b : undefined }
  if (scheme === 'phys') return byPhys(pin)?.bcm
  return undefined
}
/** default pull at reset: BCM 0-8 pull-up, others pull-down */
export const defaultPull = (bcm: number) => (bcm <= 8 ? 'up' : 'down') as 'up' | 'down'
