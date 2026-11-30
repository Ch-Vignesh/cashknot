import { createContext, useContext } from 'react';

export interface ToastOptions {
  message: string;
  /** e.g. "Undo" */
  actionLabel?: string;
  onAction?: () => void;
  /** Default 5 seconds, as the spec asks for Undo. */
  durationMs?: number;
}

export interface ToastApi {
  show: (options: ToastOptions) => void;
  dismiss: () => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside <ToastProvider>');
  return value;
}
