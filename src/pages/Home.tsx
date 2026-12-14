import { Link } from 'react-router-dom'
import { ArrowRight, Terminal, Cable, ClipboardCheck } from 'lucide-react'
import { LESSONS } from '../content/lessons'
import { SCENARIOS } from '../content/scenarios'
import { HeroBench } from './HeroBench'

export default function Home() {
  return (
    <main className="home">
      <section className="home-head">
        <div>
          <h1>The Raspberry Pi lab, on your laptop.</h1>
          <p className="lede">Microprocessors &amp; Interfacing, Labs 6–9. Read the lesson, wire the circuit on a real-scale breadboard, write the C in nano, compile with gcc and watch the hardware respond — the same steps you'll do in the practical exam.</p>
          <div className="row-wrap">
            <Link to="/lab/lab6" className="btn primary">Start with Lab 6 <ArrowRight size={16} /></Link>
            <Link to="/bench?task=blink-zero" className="btn">Try an exam task</Link>
          </div>
        </div>
        <HeroBench />
      </section>

      <section className="home-labs" aria-label="Labs">
        {LESSONS.map(l => (
          <article key={l.id} className="lab-row">
            <span className="lab-num">{l.num}</span>
            <div className="lab-text"><h2><Link to={`/lab/${l.id}`}>{l.title}</Link></h2><p>{l.summary}</p></div>
            <div className="lab-actions">
              <Link to={`/lab/${l.id}`} className="btn small">Lesson</Link>
              <Link to={`/bench?lab=${l.id}&load=1`} className="btn small">Simulator</Link>
            </div>
          </article>))}
      </section>

      <section className="home-how">
        <div><Cable size={18} /><h3>Wire it</h3><p>Click a header pin, click a breadboard hole. Re-plug, flip LEDs, short something by mistake — the bench tells you what would burn.</p></div>
        <div><Terminal size={18} /><h3>Type it</h3><p>A real SSH-style terminal: nano, gcc with genuine error messages, ./program, Ctrl+C, gpio readall.</p></div>
        <div><ClipboardCheck size={18} /><h3>Get checked</h3><p>{SCENARIOS.length} exam-style tasks — broken wiring, wrong pins, compile errors — checked live as you work.</p></div>
      </section>
      <footer className="foot">
        <p className="foot-blessing" lang="ar" dir="rtl">اللهم صلِّ وسلم على نبينا محمد ﷺ</p>
        <div className="foot-bottom">
          <span>Built for the Microprocessors &amp; Interfacing practical. Progress and files stay in this browser.</span>
          <span className="foot-credit">Unofficial <span aria-hidden="true">·</span> For FCIS 2028</span>
        </div>
      </footer>
    </main>
  )
}
