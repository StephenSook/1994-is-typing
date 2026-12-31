import { Component, type ReactNode } from 'react';

/** A part of the page that did not load, or broke, never takes the form with it. */
export class Guard extends Component<{ children: ReactNode; instead: ReactNode; onBreak?: () => void }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override componentDidCatch() { this.props.onBreak?.(); }
  override render() { return this.state.broken ? this.props.instead : this.props.children; }
}
