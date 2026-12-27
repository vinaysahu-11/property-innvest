import { Component } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] Caught view error:', error, errorInfo);
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  handleRetry = () => {
    const isChunkError = /dynamically imported module|Loading chunk|ChunkLoadError/i.test(
      this.state.errorMessage
    );
    if (isChunkError) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, errorMessage: '' });
  };

  handleGoHome = () => {
    const target = this.props.fallbackPath || '/';
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onNavigateHome === 'function') {
      this.props.onNavigateHome(target);
      return;
    }
    window.location.assign(target);
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[60vh] flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-white rounded-[26px] shadow-float border border-emerald-100 p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Something went wrong</h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              This view encountered a temporary glitch while loading. Please retry or return to the
              dashboard.
            </p>
          </div>
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="flex-1 py-2.5 px-4 rounded-2xl btn-primary-gradient text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="flex-1 py-2.5 px-4 rounded-2xl border border-emerald-200 bg-surface-soft text-emerald-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-50"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Go Home</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
