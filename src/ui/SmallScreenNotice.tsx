import { useEffect, useRef, useState } from 'react'
import { Laptop } from 'lucide-react'

/** On phones / small screens: suggest a laptop, once per visit. */
export function SmallScreenNotice() {
  const small = () => window.matchMedia('(max-width: 900px)').matches || window.matchMedia('(pointer: coarse) and (max-width: 1100px)').matches
  const [open, setOpen] = useState(() => { try { return small() && sessionStorage.getItem('pibench.smallok') !== '1' } catch { return small() } })
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (open) btn.current?.focus() }, [open])
  if (!open) return null
  const close = () => { try { sessionStorage.setItem('pibench.smallok', '1') } catch { /* */ } setOpen(false) }
  return (
    <div className="ssn-backdrop" role="presentation" onKeyDown={e => e.key === 'Escape' && close()}>
      <div className="ssn" role="dialog" aria-modal="true" aria-labelledby="ssn-title">
        <Laptop size={30} aria-hidden />
        <h2 id="ssn-title">Best on a laptop</h2>
        <p>The simulator needs room for the board, the code editor and the terminal side by side. Open Faspberry Fi on a laptop or desktop for the full lab experience.</p>
        <p className="ssn-sub">You can still read the lessons here.</p>
        <button ref={btn} className="btn primary" onClick={close}>Continue anyway</button>
      </div>
    </div>
  )
}
