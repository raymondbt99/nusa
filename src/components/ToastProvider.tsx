'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

type ToastType = 'success' | 'error';

interface ToastItem {
  id: number;
  type: ToastType;
  title: string;
  message: string;
}

interface ToastContextValue {
  showSuccess: (message: string, title?: string) => void;
  showError: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const removeToast = useCallback((id: number) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const addToast = useCallback(
    (type: ToastType, message: string, title?: string) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      const resolvedTitle = title ?? (type === 'success' ? 'Berhasil' : 'Terjadi Kesalahan');
      setToasts((prev) => [...prev.slice(-3), { id, type, title: resolvedTitle, message }]);
      const timer = setTimeout(() => {
        removeToast(id);
      }, 4500);
      timersRef.current.set(id, timer);
    },
    [removeToast]
  );

  const showSuccess = useCallback(
    (message: string, title?: string) => addToast('success', message, title),
    [addToast]
  );

  const showError = useCallback(
    (message: string, title?: string) => addToast('error', message, title),
    [addToast]
  );

  return (
    <ToastContext.Provider value={{ showSuccess, showError }}>
      {children}

      {/* Floating Modern Toast Container */}
      <div
        aria-live="polite"
        className="fixed top-5 right-5 z-[100] flex flex-col gap-3 w-[calc(100vw-2.5rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((toast) => {
          const isSuccess = toast.type === 'success';
          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto bg-white rounded-2xl shadow-lg ring-1 ring-slate-200/90 border-l-4 p-4 flex items-start gap-3 transition-all ${
                isSuccess ? 'border-l-emerald-500' : 'border-l-rose-500'
              }`}
            >
              <div
                className={`p-1.5 rounded-xl shrink-0 ${
                  isSuccess
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-rose-50 text-rose-600'
                }`}
              >
                {isSuccess ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <AlertCircle className="w-5 h-5" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p
                  className={`text-xs font-bold ${
                    isSuccess ? 'text-emerald-900' : 'text-rose-900'
                  }`}
                >
                  {toast.title}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed break-words">
                  {toast.message}
                </p>
              </div>

              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Tutup notifikasi"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
