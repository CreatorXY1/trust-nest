import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '../../../src/typeset.css';
import './styles/admin.css';
import '@tabler/icons-webfont/dist/tabler-icons.css';
import '@fontsource-variable/plus-jakarta-sans';
import './styles/admin-theme.css';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error.message || 'Unknown render error' };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('Renderer ErrorBoundary caught an exception:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-card">
          <h2 className="error-boundary-title">Application Shell Error</h2>
          <p className="error-boundary-message">{this.state.errorMessage}</p>
          <button
            className="action-button"
            onClick={() => window.location.reload()}
          >
            Reload Admin Interface
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
}
