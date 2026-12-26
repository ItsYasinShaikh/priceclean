import { Component, type ErrorInfo, type ReactNode } from 'react';
import { TriangleAlert, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/** Catches unexpected rendering errors and offers a calm recovery path. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    const message = error instanceof Error ? error.message : 'An unexpected error occurred.';
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep diagnostics local to the browser console; nothing is sent anywhere.
    console.error('PriceClean crashed while rendering:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-12">
        <div className="card w-full max-w-lg p-7 sm:p-9">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
            <TriangleAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="eyebrow">Something went sideways</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
            PriceClean hit an unexpected error.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">
            Your files never left this browser, and saved templates are still in local storage. Reloading usually fixes
            this. If it keeps happening, a smaller file or a fresh tab may help.
          </p>
          {this.state.message ? (
            <pre className="scroll-slim mt-4 max-h-32 overflow-auto rounded-lg border border-line bg-paper px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
              {this.state.message}
            </pre>
          ) : null}
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn-primary" onClick={this.handleReload}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reload PriceClean
            </button>
            <a className="btn-secondary" href="/">
              Go to start
            </a>
          </div>
        </div>
      </div>
    );
  }
}
