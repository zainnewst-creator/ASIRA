import React, { useState, useEffect } from 'react';
import { ShieldCheck, Search, CheckCircle2, AlertCircle, ExternalLink, X } from 'lucide-react';
import { verifyCertificateByCode } from '../services/certificateService';
import { sanitizeUrl } from '../utils/security';
import { Certificate } from '../types';

interface CertificateVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string;
}

export const CertificateVerificationModal: React.FC<CertificateVerificationModalProps> = ({
  isOpen,
  onClose,
  initialCode = '',
}) => {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [result, setResult] = useState<Certificate | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setCode(initialCode);
    setSearched(false);
    setResult(null);
    setErrorMsg(null);
  }, [initialCode, isOpen]);

  if (!isOpen) return null;

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      setErrorMsg('يرجى إدخال كود التحقق المكتوب أسفل الشهادة.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSearched(true);
    setResult(null);

    try {
      // 1. فحص في Firestore
      const res = await verifyCertificateByCode(cleanCode);
      if (res.valid && res.certificate) {
        setResult(res.certificate);
        setLoading(false);
        return;
      }

      // 2. فحص محلي في localStorage لحالات الشهادات الصادرة محلياً أو تجريبياً
      const localCertificatesRaw = localStorage.getItem('asira_all_certificates');
      if (localCertificatesRaw) {
        try {
          const list = JSON.parse(localCertificatesRaw) as any[];
          const found = list.find((c) => (c.verificationCode || '').toUpperCase() === cleanCode);
          if (found) {
            setResult({
              certId: found.id || found.certId || 'local-cert',
              studentUid: found.studentUid || '',
              studentName: found.studentName || 'طالب أسيرا',
              courseId: found.courseId || '',
              courseTitle: found.courseTitle || 'مقرر أسيرا الأكاديمي',
              issueDate: found.issuedAt || found.issueDate || new Date().toISOString(),
              status: 'issued',
              verificationCode: cleanCode,
              signedPdfDriveUrl: found.signedPdfUrl || found.signedPdfDriveUrl,
            });
            setLoading(false);
            return;
          }
        } catch {}
      }

      // 3. فحص في طلبات الشهادات المعتمدة في localStorage
      const certRequestsRaw = localStorage.getItem('asira_cert_requests');
      if (certRequestsRaw) {
        try {
          const requests = JSON.parse(certRequestsRaw) as any[];
          const approved = requests.find(
            (r) => (r.status === 'issued' || r.status === 'approved') && (r.verificationCode || '').toUpperCase() === cleanCode
          );
          if (approved) {
            setResult({
              certId: approved.id || 'approved-req',
              studentUid: approved.studentUid,
              studentName: approved.studentName,
              courseId: approved.courseId,
              courseTitle: approved.courseTitle,
              issueDate: approved.issuedAt || new Date().toISOString(),
              status: 'issued',
              verificationCode: cleanCode,
              signedPdfDriveUrl: approved.signedPdfUrl,
            });
            setLoading(false);
            return;
          }
        } catch {}
      }

      setErrorMsg('لم يتم العثور على أي شهادة معتمدة مطابقة لهذا الكود. يرجى التأكد من كتابة الكود بشكل صحيح.');
    } catch {
      setErrorMsg('تعذر التحقق حالياً نتيجة لخلل في الاتصال بالخادم. يرجى المحاولة لاحقاً.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1200 }}>
      <div className="modal-content" style={{ maxWidth: 'min(580px, 95vw)', width: '95%', padding: '2rem' }}>
        <button
          onClick={onClose}
          className="btn btn-ghost"
          style={{ position: 'absolute', top: '16px', left: '16px', padding: '0.4rem' }}
          aria-label="إغلاق"
        >
          <X size={18} />
        </button>

        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.15), rgba(59, 130, 246, 0.25))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem',
              color: 'var(--primary-600)',
            }}
          >
            <ShieldCheck size={36} />
          </div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-main)', margin: '0 0 0.4rem' }}>
            التحقق من صحة الشهادات الأكاديمية
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.6', margin: 0 }}>
            أدخل كود التحقق الفريد المطبوع على الشهادة للتأكد الفوري من صحتها ومطابقتها للسجلات الأكاديمية الرسمية لمنتدى أسيرا.
          </p>
        </div>

        <form onSubmit={handleVerify} style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="مثال: ASIRA-2026-4821"
                style={{
                  width: '100%',
                  padding: '0.75rem 2.4rem 0.75rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1.5px solid var(--border-color)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-main)',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  letterSpacing: '1px',
                  fontFamily: 'monospace',
                }}
              />
              <Search
                size={18}
                color="var(--text-subtle)"
                style={{ position: 'absolute', right: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
              style={{ padding: '0.75rem 1.6rem', fontWeight: 800, minWidth: '110px' }}
            >
              {loading ? 'جاري الفحص...' : 'فحص وصحة الشهادة'}
            </button>
          </div>
        </form>

        {errorMsg && (
          <div
            style={{
              padding: '1rem',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid #ef4444',
              color: '#ef4444',
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              lineHeight: 1.6,
            }}
          >
            <AlertCircle size={20} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {searched && result && (
          <div
            style={{
              padding: '1.25rem',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(16, 185, 129, 0.08)',
              border: '1.5px solid var(--accent-emerald)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--accent-emerald)', marginBottom: '1rem' }}>
              <CheckCircle2 size={24} />
              <strong style={{ fontSize: '1.05rem' }}>✓ شهادة أصلية ومعتمدة رسمياً</strong>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.88rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(16, 185, 129, 0.2)', paddingBottom: '0.4rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>اسم الباحث الممنوح له:</span>
                <strong style={{ color: 'var(--text-main)' }}>{result.studentName}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(16, 185, 129, 0.2)', paddingBottom: '0.4rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>المقرر الأكاديمي:</span>
                <strong style={{ color: 'var(--primary-600)' }}>{result.courseTitle}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(16, 185, 129, 0.2)', paddingBottom: '0.4rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>كود التوثيق الأكاديمي:</span>
                <strong style={{ fontFamily: 'monospace', letterSpacing: '1px' }}>{result.verificationCode}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(16, 185, 129, 0.2)', paddingBottom: '0.4rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>تاريخ التخرج والإصدار:</span>
                <span>{new Date(result.issueDate).toLocaleDateString('ar-EG')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.2rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>الجهة المصدرة:</span>
                <span style={{ fontWeight: 700 }}>منتدى أسيرا لتعليم البحث العلمي (ASIRA)</span>
              </div>
            </div>

            {result.signedPdfDriveUrl && (
              <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px dashed var(--border-color)', display: 'flex', justifyContent: 'flex-end' }}>
                <a
                  href={sanitizeUrl(result.signedPdfDriveUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-primary"
                  style={{ fontSize: '0.82rem', padding: '0.45rem 1rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <ExternalLink size={14} />
                  <span>معاينة النسخة الموقعة رقمياً (PDF)</span>
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
