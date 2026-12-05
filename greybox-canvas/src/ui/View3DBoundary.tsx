import { Component } from 'react'
import type { ReactNode } from 'react'
import { useLayoutStore } from '../state/layoutStore'

const FAILED = 'The 3D view could not start and has been closed. Your layout is not affected.'

/**
 * Keeps a failure in the 3D view from taking the editor down with it. Without this, an error
 * while loading or starting the view would unmount the whole app; and because "open" is
 * remembered, it would do so again on every reload. Here the view is closed, which is also
 * what gets remembered, and a message says so. Opening the view again tries afresh.
 */
export class View3DBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(): void {
    const store = useLayoutStore.getState()
    store.setView3d('closed')
    store.showMessage(FAILED)
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}
