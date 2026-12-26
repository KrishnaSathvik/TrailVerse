import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="public-shell shell-read tv-section min-h-dvh" style={{ backgroundColor: 'var(--bg-primary)' }}>
          <h1 className="tv-h1">Oops!</h1>
          <p className="tv-lead mt-6">Something went wrong. Please refresh the page.</p>
          <button type="button" onClick={() => window.location.reload()} className="tv-btn tv-btn--go mt-8">
            Refresh Page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
