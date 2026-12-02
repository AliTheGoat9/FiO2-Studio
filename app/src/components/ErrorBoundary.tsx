import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** Changing this key clears the error (e.g. the route path). */
  resetKey: string
}

interface State {
  error: Error | null
  key: string
}

/** Keeps one failing page from blanking the whole app. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error(error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <p className="font-mono text-xs tracking-wide text-alarm uppercase">This page stopped</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Something on this page failed to draw.</h1>
        <p className="mt-3 text-muted">
          The rest of the studio still works. Reload to try again, or reset the design to the Milestone 2 preset.
        </p>
        <p className="mt-3 rounded-lg border border-line bg-panel px-3 py-2 font-mono text-xs text-faint">
          {this.state.error.message}
        </p>
        <div className="mt-5 flex gap-2">
          <button onClick={() => location.reload()} className="min-h-10 rounded-full bg-fg px-5 text-sm font-medium text-bg">
            Reload
          </button>
          <a
            href="#/lab"
            onClick={() => setTimeout(() => location.reload(), 0)}
            className="inline-flex min-h-10 items-center rounded-full border border-line px-5 text-sm text-fg"
          >
            Back to the Lab
          </a>
        </div>
      </section>
    )
  }
}
