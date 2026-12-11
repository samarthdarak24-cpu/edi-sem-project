import React from 'react';

interface State { error?: Error }

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    // eslint-disable-next-line no-console
    console.error('App crashed:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ position: 'fixed', inset: 0, background: '#F5F6EF', color: '#18221C', padding: 24, fontFamily: 'monospace', overflow: 'auto', zIndex: 99999 }}>
          <h1 style={{ color: '#9CCB45', fontSize: 18 }}>KisanNexus — runtime error</h1>
          <p style={{ marginTop: 12 }}>{this.state.error.message}</p>
          <pre style={{ whiteSpace: 'pre-wrap', marginTop: 12, fontSize: 12, background: '#fff', padding: 12, borderRadius: 8 }}>
            {this.state.error.stack}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}
