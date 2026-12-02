import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { FirestoreErrorInfo } from '../services/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  details: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', details: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    try {
      const parsed = JSON.parse(error.message) as FirestoreErrorInfo;
      if (parsed && parsed.operationType) {
        const isPerm = parsed.error.toLowerCase().includes('permission') ||
          parsed.error.toLowerCase().includes('insufficient');
        return {
          hasError: true,
          message: isPerm
            ? 'Acesso negado pelas regras de segurança do Firestore para esta operação.'
            : 'Não foi possível concluir a operação no banco de dados.',
          details: `Operação: ${parsed.operationType} · Caminho: ${parsed.path ?? '—'}`,
        };
      }
    } catch {
      // Not a structured JSON error
    }

    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado na aplicação.',
      details: null,
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6FAF7] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-5 text-center">
            <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-xl font-bold text-slate-900">
                Ops! Algo precisa de atenção
              </h1>
              <p className="text-sm text-slate-600">{this.state.message}</p>
              {this.state.details && (
                <p className="text-xs font-mono text-slate-500 bg-slate-50 rounded-lg px-3 py-2 break-all">
                  {this.state.details}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '', details: null })}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#347B55] hover:bg-[#286142] text-white text-sm font-semibold cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Tentar novamente
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
