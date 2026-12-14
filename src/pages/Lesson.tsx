import { useParams, Link, Navigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { ArrowRight, Wrench, Package, Eye } from 'lucide-react'
import { LESSONS } from '../content/lessons'
import { SCENARIOS } from '../content/scenarios'

export default function Lesson() {
  const { id } = useParams(); const l = LESSONS.find(x => x.id === id)
  const [active, setActive] = useState('')
  useEffect(() => {
    if (!l) return
    window.scrollTo(0, 0)
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && setActive(e.target.id)), { rootMargin: '-20% 0px -70% 0px' })
    l.sections.forEach(s => { const el = document.getElementById(s.id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [l])
  if (!l) return <Navigate to="/" />
  const idx = LESSONS.indexOf(l); const next = LESSONS[idx + 1]
  return (
    <main className="lesson">
      <nav className="toc" aria-label="On this page">
        <span className="toc-head">{l.num}</span>
        {l.sections.map(s => <a key={s.id} href={`#${s.id}`} className={active === s.id ? 'on' : ''}>{s.title}</a>)}
      </nav>
      <article className="prose">
        <h1>{l.title}</h1>
        <p className="lede">{l.summary}</p>
        {l.sections.map(s => <section key={s.id} id={s.id}><h2>{s.title}</h2>{s.body}</section>)}
        {next && <Link className="next" to={`/lab/${next.id}`}>Next: {next.num} · {next.title} <ArrowRight size={16} /></Link>}
      </article>
      <aside className="rail">
        <div className="rail-block">
          <h3>Try it in the simulator</h3>
          <Link className="btn primary block" to={`/bench?lab=${l.id}&load=1`}>Open simulator with {l.num} wiring</Link>
          <ul className="rail-tasks">{SCENARIOS.filter(s => s.lab === l.id).map(s => <li key={s.id}><Link to={`/bench?task=${s.id}&mode=try`}><Wrench size={13} />{s.title}</Link><Link className="rail-watch" to={`/bench?task=${s.id}&mode=watch`} title="Watch the worked solution"><Eye size={13} /></Link></li>)}</ul>
        </div>
        <div className="rail-block"><h3><Package size={14} /> Components used</h3><ul className="rail-parts">{l.parts.map(p => <li key={p}>{p}</li>)}</ul></div>
        <div className="rail-block world"><h3>Where it's used</h3>{l.world.map(w => <div key={w.title} className="world-item"><b>{w.title}</b><p>{w.text}</p></div>)}</div>
      </aside>
    </main>
  )
}
