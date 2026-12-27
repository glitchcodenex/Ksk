import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed.error && parsed.operationType) {
          friendly = `Database ${parsed.operationType} error on ${parsed.path || 'resource'}: ${parsed.error}`;
        }
      } catch {
        // Keep raw message
      }
      return (
        <div className="min-h-screen bg-[#0B0C0E] text-[#E6E6E9] flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-[#232730] bg-[#111317] p-8">
            <p className="text-xs font-mono text-[#C6A259] mb-3">Application error</p>
            <h1 className="text-xl font-semibold text-[#E6E6E9] mb-3">Something interrupted this view</h1>
            <p className="text-sm text-[#9CA3AF] leading-relaxed mb-6 break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="px-5 py-2.5 text-sm font-medium bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] transition-colors cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
