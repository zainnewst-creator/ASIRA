import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, XCircle } from 'lucide-react';

// ===================================================
// نظام الإشعارات المرئية (Toast/Snackbar) لمنصة أسيرا
// يوفر رسائل نجاح/خطأ/تحذير/معلومات للمستخدم
// ===================================================

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface Toast {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType, duration?: number) => void;
  showSuccess: (message: string) => void;
  showError: (message: string) => void;
  showWarning: (message: string) => void;
  showInfo: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // إذا لم يكن المكون داخل ToastProvider، نعيد دوال فارغة بدلاً من الخطأ
    return {
      showToast: () => {},
      showSuccess: () => {},
      showError: () => {},
      showWarning: () => {},
      showInfo: () => {},
    };
  }
  return ctx;
};

const TOAST_ICONS: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle2 size={18} />,
  error: <XCircle size={18} />,
  warning: <AlertTriangle size={18} />,
  info: <Info size={18} />,
};

const TOAST_COLORS: Record<ToastType, { bg: string; border: string; text: string; icon: string }> = {
  success: { bg: '#ecfdf5', border: '#10b981', text: '#065f46', icon: '#10b981' },
  error: { bg: '#fef2f2', border: '#ef4444', text: '#991b1b', icon: '#ef4444' },
  warning: { bg: '#fffbeb', border: '#f59e0b', text: '#92400e', icon: '#f59e0b' },
  info: { bg: '#eff6ff', border: '#3b82f6', text: '#1e40af', icon: '#3b82f6' },
};

const TOAST_DARK_COLORS: Record<ToastType, { bg: string; border: string; text: string; icon: string }> = {
  success: { bg: '#064e3b', border: '#10b981', text: '#d1fae5', icon: '#34d399' },
  error: { bg: '#7f1d1d', border: '#ef4444', text: '#fecaca', icon: '#f87171' },
  warning: { bg: '#78350f', border: '#f59e0b', text: '#fef3c7', icon: '#fbbf24' },
  info: { bg: '#1e3a5f', border: '#3b82f6', text: '#dbeafe', icon: '#60a5fa' },
};

const DEFAULT_DURATION = 4000;
const MAX_TOASTS = 5;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    if (timersRef.current[id]) {
      clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info', duration: number = DEFAULT_DURATION) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      const newToast: Toast = { id, type, message, duration };

      setToasts((prev) => {
        const updated = [...prev, newToast];
        // تقييد العدد الأقصى
        if (updated.length > MAX_TOASTS) {
          const removed = updated.shift();
          if (removed && timersRef.current[removed.id]) {
            clearTimeout(timersRef.current[removed.id]);
            delete timersRef.current[removed.id];
          }
        }
        return updated;
      });

      if (duration > 0) {
        timersRef.current[id] = setTimeout(() => {
          removeToast(id);
        }, duration);
      }
    },
    [removeToast]
  );

  const showSuccess = useCallback((message: string) => showToast(message, 'success'), [showToast]);
  const showError = useCallback((message: string) => showToast(message, 'error', 6000), [showToast]);
  const showWarning = useCallback((message: string) => showToast(message, 'warning', 5000), [showToast]);
  const showInfo = useCallback((message: string) => showToast(message, 'info'), [showToast]);

  const isDark =
    typeof document !== 'undefined'
      ? document.documentElement.getAttribute('data-theme') === 'dark'
      : false;

  return (
    <ToastContext.Provider value={{ showToast, showSuccess, showError, showWarning, showInfo }}>
      {children}

      {/* حاوية الإشعارات العائمة */}
      {toasts.length > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: '1.5rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            width: 'min(420px, calc(100vw - 2rem))',
            pointerEvents: 'none',
          }}
        >
          {toasts.map((toast) => {
            const colors = isDark ? TOAST_DARK_COLORS[toast.type] : TOAST_COLORS[toast.type];
            return (
              <div
                key={toast.id}
                role="alert"
                aria-live="polite"
                style={{
                  pointerEvents: 'auto',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.65rem',
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md, 8px)',
                  background: colors.bg,
                  borderRight: `4px solid ${colors.border}`,
                  color: colors.text,
                  fontSize: '0.88rem',
                  lineHeight: 1.6,
                  fontFamily: 'var(--font-arabic, inherit)',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                  animation: 'toastSlideUp 0.3s ease-out',
                }}
              >
                <span style={{ color: colors.icon, flexShrink: 0, marginTop: '2px' }}>
                  {TOAST_ICONS[toast.type]}
                </span>
                <span style={{ flex: 1, fontWeight: 600 }}>{toast.message}</span>
                <button
                  onClick={() => removeToast(toast.id)}
                  aria-label="إغلاق"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: colors.text,
                    cursor: 'pointer',
                    padding: '2px',
                    flexShrink: 0,
                    opacity: 0.6,
                    marginTop: '1px',
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
};
