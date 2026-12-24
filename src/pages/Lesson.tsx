import { useParams, Link, Navigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Wrench, Package, Eye, ChevronLeft, ChevronRight, Presentation as PresentationIcon, Play, ExternalLink, X } from 'lucide-react'
import { LESSONS } from '../content/lessons'
import { SCENARIOS } from '../content/scenarios'

export default function Lesson() {
  const { id } = useParams(); const l = LESSONS.find(x => x.id === id)
  const [active, setActive] = useState('')
  const [presenting, setPresenting] = useState(false)
  const [slide, setSlide] = useState(0)
  const launchRef = useRef<HTMLButtonElement>(null)
  const presentationRef = useRef<HTMLDivElement>(null)
  const wasPresenting = useRef(false)
  const slideCount = l ? l.sections.length + 2 : 2
  useEffect(() => {
    if (!l) return
    window.scrollTo(0, 0)
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && setActive(e.target.id)), { rootMargin: '-20% 0px -70% 0px' })
    l.sections.forEach(s => { const el = document.getElementById(s.id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [l])
  useEffect(() => {
    if (!presenting) {
      if (wasPresenting.current) launchRef.current?.focus()
      wasPresenting.current = false
      return
    }
    wasPresenting.current = true
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    presentationRef.current?.focus()
    return () => { document.body.style.overflow = previousOverflow }
  }, [presenting])
  useEffect(() => {
    if (!presenting) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setPresenting(false); return }
      const target = e.target as HTMLElement | null
      const spaceOnControl = e.code === 'Space' && (target?.closest('button, a, input, textarea, select, [contenteditable="true"]'))
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.code === 'Space' && !spaceOnControl)) {
        e.preventDefault(); setSlide(n => Math.min(slideCount - 1, n + 1))
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault(); setSlide(n => Math.max(0, n - 1))
      } else if (e.key === 'Home') { e.preventDefault(); setSlide(0) }
      else if (e.key === 'End') { e.preventDefault(); setSlide(slideCount - 1) }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [presenting, slideCount])
  if (!l) return <Navigate to="/" />
  const idx = LESSONS.indexOf(l); const next = LESSONS[idx + 1]
  const isThanks = slide === l.sections.length + 1
  const currentSection = slide > 0 && !isThanks ? l.sections[slide - 1] : null
  const endPresentation = () => setPresenting(false)
  return (
    <main className="lesson">
      <nav className="toc" aria-label="On this page">
        <span className="toc-head">{l.num}</span>
        {l.sections.map(s => <a key={s.id} href={`#${s.id}`} className={active === s.id ? 'on' : ''}>{s.title}</a>)}
        <a className="toc-video" href={l.videoUrl} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${l.num} explanation on YouTube`}><Play size={16} /> <span>Watch on YouTube</span><ExternalLink size={13} /></a>
      </nav>
      <article className="prose">
        <div className="lesson-intro">
          <div><h1>{l.title}</h1><p className="lede">{l.summary}</p></div>
          <button ref={launchRef} className="present-launch" onClick={() => { setSlide(0); setPresenting(true) }}><PresentationIcon size={16} /> Present</button>
        </div>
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
      {presenting && <div className="present-overlay" role="dialog" aria-modal="true" aria-labelledby="present-title" ref={presentationRef} tabIndex={-1}>
        <div className="present-progress" aria-hidden="true"><span style={{ width: `${((slide + 1) / slideCount) * 100}%` }} /></div>
        <header className="present-header">
          <span className="present-brand">{l.num} <span aria-hidden="true">·</span> Lesson presentation</span>
          <button className="present-exit" onClick={endPresentation}><X size={16} /> Exit <kbd>Esc</kbd></button>
        </header>
        <section className={`present-slide${slide === 0 ? ' is-cover' : ''}${isThanks ? ' is-thanks' : ''}`} key={`${l.id}-${slide}`}>
          <div className="present-slide-scroll">
            <p className="present-kicker">{slide === 0 ? 'MICROPROCESSORS & INTERFACING' : isThanks ? `${l.num}  /  THANK YOU` : `${l.num}  /  ${String(slide).padStart(2, '0')}`}</p>
            <h1 id="present-title">{isThanks ? 'Thank you for learning with us.' : currentSection?.title ?? l.title}</h1>
            {slide === 0 ? <p className="present-summary">{l.summary}</p> : isThanks ? <><p className="present-summary">Ready to put this lesson into practice? Open the {l.num} simulator and try the circuit yourself.</p><Link className="present-simulator" to={`/bench?lab=${l.id}&load=1`} onClick={endPresentation}>Open {l.num} simulator <ArrowRight size={18} /></Link></> : <div className="present-body">{currentSection?.body}</div>}
          </div>
        </section>
        <footer className="present-controls">
          <button className="present-nav" onClick={() => setSlide(n => Math.max(0, n - 1))} disabled={slide === 0}><ChevronLeft size={18} /> Previous</button>
          <div className="present-position"><span>{String(slide + 1).padStart(2, '0')} <i>/</i> {String(slideCount).padStart(2, '0')}</span><b>{isThanks ? 'Thank you' : currentSection?.title ?? 'Introduction'}</b></div>
          <button className="present-nav next" onClick={() => slide < slideCount - 1 ? setSlide(n => n + 1) : endPresentation()}>{slide === slideCount - 1 ? 'Finish' : 'Next'} <ChevronRight size={18} /></button>
        </footer>
        <p className="present-hint">Use ← → or Space to move · Esc to exit</p>
      </div>}
    </main>
  )
}
