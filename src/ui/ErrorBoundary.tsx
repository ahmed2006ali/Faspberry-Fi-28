import { Component, ReactNode } from 'react'

/** Keeps a render error from blanking the page; offers a recovery path instead. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error('PiBench crashed:', error) }
  render() {
    if (!this.state.error) return this.props.children
    const reset = (all: boolean) => { try { if (all) { localStorage.removeItem('pibench.bench'); localStorage.removeItem('pibench.editfile') } } catch { /* */ } location.reload() }
    return (
      <div className="crash">
        <h2>Something went wrong on the bench.</h2>
        <p>Your files on the virtual Pi are safe. Reload to continue; if it happens again, reset the bench wiring.</p>
        <pre>{this.state.error.message}</pre>
        <div className="row-wrap"><button className="btn primary" onClick={() => reset(false)}>Reload</button><button className="btn" onClick={() => reset(true)}>Reset bench wiring and reload</button></div>
      </div>
    )
  }
}
