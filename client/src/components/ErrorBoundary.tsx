import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'An unexpected UI error occurred.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[SonicStream ErrorBoundary caught render error]:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen bg-[#0a0a0a] text-white flex items-center justify-center p-6 select-none">
          <div className="w-full max-w-md rounded-2xl bg-[#181818] border border-white/10 p-7 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-extrabold text-white">
                SonicStream encountered a display error
              </h1>
              <p className="text-xs text-neutral-400 leading-relaxed">
                A component failed to render cleanly. Reloading the interface will restore playback and your library.
              </p>
            </div>
            {this.state.errorMessage && (
              <div className="rounded-lg bg-black/50 px-3 py-2 text-[11px] font-mono text-red-300 text-left break-words max-h-28 overflow-y-auto dark-scrollbar">
                {this.state.errorMessage}
              </div>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full h-10 rounded-full bg-[#1DB954] hover:opacity-90 text-black text-xs font-extrabold flex items-center justify-center gap-2 transition-opacity cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
