import { useEffect, useRef, useState } from 'react'
import { SmallScreenNotice } from './ui/SmallScreenNotice'
import { enterFullscreen, exitFullscreen, isFullscreen } from './ui/fullscreen'
import { Sun, Moon, ChevronDown } from 'lucide-react'
import { Routes, Route, NavLink, Link, useLocation } from 'react-router-dom'
import Home from './pages/Home'
import Lesson from './pages/Lesson'
import Bench from './pages/Bench'
import { LESSONS } from './content/lessons'

export default function App() {
  const loc = useLocation()
  // Opening the simulator goes fullscreen: on the click that leads there, or on the first click once there
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement)?.closest('a') as HTMLAnchorElement | null
      if (a && new URL(a.href, location.href).pathname.startsWith('/bench')) enterFullscreen()
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])
  useEffect(() => {
    if (!loc.pathname.startsWith('/bench')) { exitFullscreen(); return }
    if (isFullscreen()) return
    const first = () => enterFullscreen()
    document.addEventListener('pointerdown', first, { once: true, capture: true })
    return () => document.removeEventListener('pointerdown', first, { capture: true })
  }, [loc.pathname])
  const labsRef = useRef<HTMLDetailsElement>(null)
  // Close the Labs menu on outside click, Escape, focus leaving it, or navigation
  useEffect(() => {
    const close = () => labsRef.current?.removeAttribute('open')
    const down = (e: Event) => { if (labsRef.current && !labsRef.current.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const focus = (e: FocusEvent) => { if (labsRef.current && !labsRef.current.contains(e.target as Node)) close() }
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key); document.addEventListener('focusin', focus)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key); document.removeEventListener('focusin', focus) }
  }, [])
  useEffect(() => { labsRef.current?.removeAttribute('open') }, [loc.pathname])
  const [theme, setTheme] = useState<'light' | 'dark'>(() => { try { const t = localStorage.getItem('pibench.theme'); if (t === 'light' || t === 'dark') return t } catch { /* */ } return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark' })
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('pibench.theme', theme) } catch { /* */ } }, [theme])
  return (
    <div className={`app${loc.pathname.startsWith('/bench') ? ' is-bench' : ''}`}>
      <header className="topbar">
        <Link to="/" className="brand" aria-label="faspberry-fi home">
          <span>faspberry-fi</span>
        </Link>
        <nav className="topnav" aria-label="Main navigation">
          <details ref={labsRef} className={`nav-dropdown${loc.pathname.startsWith('/lab/') ? ' is-active' : ''}`}>
            <summary>Labs <ChevronDown size={14} aria-hidden="true" /></summary>
            <div className="nav-menu">
              {LESSONS.map(l => <NavLink key={l.id} to={`/lab/${l.id}`} onClick={e => e.currentTarget.closest('details')?.removeAttribute('open')}>
                <span>{l.num}</span><small>{l.title}</small>
              </NavLink>)}
            </div>
          </details>
          <NavLink to="/bench" className="nav-bench">Simulator</NavLink>
        </nav>
        <button className="theme-btn" onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
      </header>
      <SmallScreenNotice />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/lab/:id" element={<Lesson />} />
        <Route path="/bench" element={<Bench />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </div>
  )
}
