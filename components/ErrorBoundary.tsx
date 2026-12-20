import React from 'react';
import { Button } from './Button';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  declare state: ErrorBoundaryState;
  declare props: { children: React.ReactNode };

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'Ocurrió un error inesperado.';
    try {
      const parsed = JSON.parse(readable);
      if (parsed && typeof parsed.error === 'string') {
        readable = `Error de permisos o conexión con la base de datos (${parsed.operationType || 'operación'}): ${parsed.error}`;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, errorMessage: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-b from-christmas-green to-[#0f3d22]">
          <div className="bg-christmas-cream rounded-3xl p-8 max-w-lg w-full shadow-2xl border-4 border-christmas-gold text-center">
            <div className="text-5xl mb-4">⚠️</div>
            <h2 className="text-2xl font-bold text-christmas-red mb-3">
              Algo salió mal
            </h2>
            <p className="text-sm text-gray-700 mb-6 break-words">
              {this.state.errorMessage}
            </p>
            <Button
              variant="primary"
              fullWidth
              onClick={() => window.location.reload()}
            >
              Recargar aplicación
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
