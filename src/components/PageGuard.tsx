import { Component, type ReactNode } from 'react';
import { ContentError } from '../content/store';
import { Trouble } from '../content/Need';

/**
 * Keeps a failure inside the page: the menu and every other page stay usable. Covers code that could not be
 * downloaded (offline before the first visit, or a new version published meanwhile) and unexpected errors.
 */
export class PageGuard extends Component<{ children: ReactNode; resetKey: string }, { error: unknown; key: string }> {
  override state = { error: null as unknown, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  static getDerivedStateFromProps(props: { resetKey: string }, state: { error: unknown; key: string }) {
    return props.resetKey === state.key ? null : { error: null, key: props.resetKey };
  }

  override render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    const text = error instanceof Error ? error.message : String(error);
    // Vite and the browsers word a failed code download differently.
    const network = (error instanceof ContentError && error.reason === 'network') || /dynamically imported module|Importing a module script failed|Failed to fetch|preload CSS/i.test(text);
    return <Trouble detail={text} network={network} retry={() => this.setState({ error: null })} />;
  }
}
