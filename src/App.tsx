import { useEffect, useState } from 'react'
import { Sun, Moon, ChevronDown } from 'lucide-react'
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
        <Link to="/" className="brand" aria-label="faspberry-fi home">
          <span>faspberry-fi</span>
        </Link>
        <nav className="topnav" aria-label="Main navigation">
          <details className={`nav-dropdown${loc.pathname.startsWith('/lab/') ? ' is-active' : ''}`}>
            <summary>Labs <ChevronDown size={14} aria-hidden="true" /></summary>
            <div className="nav-menu">
              {LESSONS.map(l => <NavLink key={l.id} to={`/lab/${l.id}`} onClick={e => e.currentTarget.closest('details')?.removeAttribute('open')}>
                <span>{l.num}</span><small>{l.title}</small>
              </NavLink>)}
            </div>
          </details>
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
