import { useEffect, useState } from 'react'
import { Sun, Moon } from 'lucide-react'
import { Routes, Route, NavLink, Link, useLocation } from 'react-router-dom'
import Home from './pages/Home'
import Lesson from './pages/Lesson'
import Bench from './pages/Bench'
import { LESSONS } from './content/lessons'

export default function App() {
  const loc = useLocation()
  const [theme, setTheme] = useState<'light' | 'dark'>(() => { try { const t = localStorage.getItem('pibench.theme'); if (t === 'light' || t === 'dark') return t } catch { /* */ } return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark' })
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('pibench.theme', theme) } catch { /* */ } }, [theme])
  return (
    <div className={`app${loc.pathname.startsWith('/bench') ? ' is-bench' : ''}`}>
      <header className="topbar">
        <Link to="/" className="brand" aria-label="PiBench home">
          <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden><rect width="32" height="32" rx="6" fill="var(--pcb)" /><g fill="var(--gold)">{[10, 16, 22].map(x => [11, 21].map(y => <circle key={`${x}${y}`} cx={x} cy={y} r="2.4" />))}</g></svg>
          <span>PiBench</span>
        </Link>
        <nav className="topnav">
          {LESSONS.map(l => <NavLink key={l.id} to={`/lab/${l.id}`}>{l.num}</NavLink>)}
          <NavLink to="/bench" className="nav-bench">Lab bench</NavLink>
        </nav>
        <button className="theme-btn" onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
      </header>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/lab/:id" element={<Lesson />} />
        <Route path="/bench" element={<Bench />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </div>
  )
}
