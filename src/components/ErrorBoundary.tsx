import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Array crashed', error, info);
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="flex w-(--array-popup-width) max-w-full flex-col gap-3 p-6">
          <p className="text-value text-text-primary">Something went wrong.</p>
          <p className="text-caption text-text-muted">Try again. If it keeps happening, reload the extension.</p>
          <div>
            <button type="button" className="btn-ghost" onClick={() => this.setState({ error: null })}>
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
