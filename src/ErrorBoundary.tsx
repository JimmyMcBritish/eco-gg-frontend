import React from 'react';

class ErrorBoundary extends React.Component {
    state = { hasError: false };

    static getDerivedStateFromError(error: any) {
        return { hasError: true };
    }

    componentDidCatch(error: any, errorInfo: any) {
        console.error('ErrorBoundary caught:', error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)] text-white p-8">
                    <div className="card p-10 text-center max-w-lg">
                        <h2 className="text-2xl font-bold mb-4 text-red-400">Something went wrong</h2>
                        <p className="text-[var(--text-secondary)] mb-6">
                            The page failed to load. Please refresh or go back.
                        </p>
                        <button
                            className="btn btn-primary px-8 py-3"
                            onClick={() => window.location.reload()}
                        >
                            Refresh Page
                        </button>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;