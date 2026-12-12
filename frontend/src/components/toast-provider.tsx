'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Check, CircleAlert, X } from 'lucide-react';

type ToastMessage = { id: number; message: string; tone: 'success' | 'error' };
type ToastContextValue = { toast: (message: string, tone?: ToastMessage['tone']) => void };
const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = useState<ToastMessage[]>([]);
  const toast = useCallback((message: string, tone: ToastMessage['tone'] = 'success') => {
    const id = Date.now() + Math.random();
    setMessages((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => setMessages((current) => current.filter((item) => item.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ toast }), [toast]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {messages.map((item) => (
          <div className={`toast ${item.tone}`} key={item.id} role={item.tone === 'error' ? 'alert' : 'status'}>
            {item.tone === 'success' ? <Check size={15} /> : <CircleAlert size={15} />}
            <p>{item.message}</p>
            <button className="icon-button" aria-label="Dismiss notification" onClick={() => setMessages((current) => current.filter((entry) => entry.id !== item.id))}><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context.toast;
}
