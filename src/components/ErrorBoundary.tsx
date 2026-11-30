import { Component, type ErrorInfo, type ReactNode } from 'react';
import { OnewallLogo } from './OnewallLogo';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readableMessage = error.message;
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readableMessage = `${parsed.error}${parsed.operationType ? ` (${parsed.operationType})` : ''}`;
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      message: readableMessage || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in ONEWALL:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-[#FCF9FA] dark:bg-zinc-950 flex items-center justify-center px-6 py-12 text-[#1C1014] dark:text-zinc-100">
          <div className="max-w-md w-full bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl p-8 shadow-lg">
            <OnewallLogo size="sm" className="mb-6" />
            <h1 className="font-serif text-2xl font-semibold text-[#1C1014] dark:text-zinc-100 mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all cursor-pointer whitespace-nowrap"
            >
              Reload ONEWALL
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
