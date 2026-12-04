import React from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldAlert, Loader2, Lock, ArrowRight } from 'lucide-react';
import { UserRole } from '../types';

interface ProtectedRouteProps {
  currentUser: { uid?: string; name: string; role: UserRole; email: string } | null;
  authReady: boolean;
  allowedRoles?: UserRole[];
  onOpenAuth: () => void;
  onBackToHome: () => void;
  children: React.ReactNode;
}

/**
 * مكون حماية المسارات الأكاديمية (Route Guard)
 * يمنع الوصول غير المصرح به للوحات التحكم ويتحقق من الجلسة والدور المعتمد
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  currentUser,
  authReady,
  allowedRoles,
  onOpenAuth,
  onBackToHome,
  children,
}) => {
  if (!authReady) {
    return (
      <div className="container" style={{ padding: '5rem 1rem', textAlign: 'center' }}>
        <div
          className="card"
          style={{
            maxWidth: 'min(460px, 100%)',
            margin: '0 auto',
            padding: '2.5rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <Loader2 size={36} color="var(--primary-600)" className="animate-spin" />
          <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main)' }}>
            جاري التحقق من الجلسة الأكاديمية...
          </h3>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            يتم مزامنة صلاحياتك وبياناتك المحفوظة من الخادم السحابي.
          </p>
        </div>
      </div>
    );
  }

  if (!currentUser || !currentUser.uid) {
    return (
      <div className="container" style={{ padding: '5rem 1rem', textAlign: 'center' }}>
        <div
          className="card"
          style={{
            maxWidth: 'min(520px, 100%)',
            margin: '0 auto',
            padding: '2.75rem 1.75rem',
            borderTop: '4px solid var(--primary-600)',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: 'rgba(37, 99, 235, 0.1)',
              color: 'var(--primary-600)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '1.25rem',
            }}
          >
            <Lock size={30} />
          </div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '0.6rem', color: 'var(--text-main)' }}>
            بوابة التعليم محمية — يرجى تسجيل الدخول
          </h2>
          <p style={{ fontSize: '0.92rem', color: 'var(--text-muted)', lineHeight: 1.7, marginBottom: '1.75rem' }}>
            للوصول إلى الدروس، الاختبارات، التكليفات، وسجلك الأكاديمي المحفوظ سحابياً، يجب تسجيل الدخول بحسابك المعتمد.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button onClick={onOpenAuth} className="btn btn-primary" style={{ padding: '0.7rem 1.75rem' }}>
              <span>تسجيل الدخول الآن</span>
            </button>
            <button onClick={onBackToHome} className="btn btn-outline" style={{ padding: '0.7rem 1.35rem' }}>
              <ArrowRight size={16} />
              <span>العودة للرئيسية</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(currentUser.role)) {
    return <Navigate to="/lms" replace />;
  }

  if (!['student', 'instructor', 'admin'].includes(currentUser.role)) {
    return (
      <div className="container" style={{ padding: '5rem 1rem', textAlign: 'center' }}>
        <div className="card" style={{ maxWidth: 'min(480px, 100%)', margin: '0 auto', padding: '2.5rem' }}>
          <ShieldAlert size={44} color="#ef4444" style={{ margin: '0 auto 1rem' }} />
          <h3 style={{ fontWeight: 800, marginBottom: '0.5rem' }}>صلاحية غير صالحة</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            لا تملك الصلاحية اللازمة للوصول إلى هذه اللوحة.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
