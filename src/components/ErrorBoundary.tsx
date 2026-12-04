import React, { Component, ErrorInfo } from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
  onBackToHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

/**
 * حدود الخطأ (Error Boundary) — تلتقط أي خطأ غير متوقع في المكونات الفرعية
 * وتعرض واجهة استرداد عربية بدلاً من إسقاط المنصة بالكامل (الشاشة البيضاء)
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    // تسجيل الخطأ للمراجعة اللاحقة (يمكن ربطه بنظام تتبع مثل Sentry)
    console.error('[ErrorBoundary] خطأ غير متوقع:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      const title = this.props.fallbackTitle || 'حدث خطأ غير متوقع';

      return (
        <div className="container" style={{ padding: '4rem 1rem', textAlign: 'center' }}>
          <div
            className="card"
            style={{
              maxWidth: 'min(540px, 100%)',
              margin: '0 auto',
              padding: '2.75rem 1.75rem',
              borderTop: '4px solid #ef4444',
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: 'rgba(239, 68, 68, 0.1)',
                color: '#ef4444',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1.25rem',
              }}
            >
              <AlertTriangle size={30} />
            </div>

            <h2
              style={{
                fontSize: '1.35rem',
                fontWeight: 800,
                marginBottom: '0.6rem',
                color: 'var(--text-main)',
              }}
            >
              {title}
            </h2>

            <p
              style={{
                fontSize: '0.92rem',
                color: 'var(--text-muted)',
                lineHeight: 1.7,
                marginBottom: '0.75rem',
              }}
            >
              عذراً، واجهت المنصة مشكلة أثناء تحميل هذا القسم. يمكنك إعادة المحاولة أو العودة
              للصفحة الرئيسية.
            </p>

            {this.state.error && (
              <details
                style={{
                  marginBottom: '1.5rem',
                  textAlign: 'left',
                  direction: 'ltr',
                  background: 'var(--bg-subtle)',
                  padding: '0.75rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                  maxHeight: '120px',
                  overflow: 'auto',
                }}
              >
                <summary style={{ cursor: 'pointer', fontWeight: 600, marginBottom: '0.4rem' }}>
                  تفاصيل تقنية
                </summary>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {this.state.error.message}
                  {this.state.errorInfo?.componentStack
                    ? `\n\nComponent Stack:\n${this.state.errorInfo.componentStack}`
                    : ''}
                </pre>
              </details>
            )}

            <div
              style={{
                display: 'flex',
                gap: '0.75rem',
                justifyContent: 'center',
                flexWrap: 'wrap',
              }}
            >
              <button
                onClick={this.handleReset}
                className="btn btn-primary"
                style={{
                  padding: '0.7rem 1.5rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <RotateCcw size={16} />
                <span>إعادة المحاولة</span>
              </button>

              {this.props.onBackToHome && (
                <button
                  onClick={this.props.onBackToHome}
                  className="btn btn-outline"
                  style={{
                    padding: '0.7rem 1.35rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <Home size={16} />
                  <span>العودة للرئيسية</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
