import { Component } from 'react';

/** Catches render errors in a page so one broken view doesn't blank the whole app. */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="state state--error" role="alert">
        <h3>This page crashed</h3>
        <p>{this.state.error.message}</p>
        <button className="btn btn--outline" onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    );
  }
}
