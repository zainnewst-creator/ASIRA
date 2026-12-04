import React, { useState, useEffect } from 'react';
import { UserCircle2, Save, KeyRound, Mail, Building2, GraduationCap, BookOpen, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { auth, db } from '../services/firebaseConfig';
import { updateProfile, sendPasswordResetEmail, sendEmailVerification } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { UserRole } from '../types';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: { uid?: string; name: string; role: UserRole; email: string };
  initialUniversity?: string;
  onProfileUpdated: (updates: {
    name: string;
    university: string;
    specialty: string;
    academicLevel: string;
  }) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  initialUniversity = '',
  onProfileUpdated,
}) => {
  const [displayName, setDisplayName] = useState(currentUser.name || '');
  const [university, setUniversity] = useState(initialUniversity || '');
  const [specialty, setSpecialty] = useState('العلوم الطبية والبحث العلمي');
  const [academicLevel, setAcademicLevel] = useState('طالب / باحث');
  const [saving, setSaving] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [verifySending, setVerifySending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDisplayName(currentUser.name || '');
    setFeedback(null);

    // جلب البيانات التفصيلية من localStorage ثم Firestore
    const uid = currentUser.uid || '';
    try {
      const savedMeta = localStorage.getItem(`asira_profile_meta_${uid}`);
      if (savedMeta) {
        const parsed = JSON.parse(savedMeta);
        if (parsed.university) setUniversity(parsed.university);
        if (parsed.specialty) setSpecialty(parsed.specialty);
        if (parsed.academicLevel) setAcademicLevel(parsed.academicLevel);
      } else if (initialUniversity) {
        setUniversity(initialUniversity);
      }
    } catch {}

    if (uid) {
      getDoc(doc(db, 'users', uid))
        .then((snap) => {
          if (snap.exists()) {
            const d = snap.data();
            if (d.displayName) setDisplayName(d.displayName);
            if (d.university) setUniversity(d.university);
            if (d.specialty) setSpecialty(d.specialty);
            if (d.academicLevel) setAcademicLevel(d.academicLevel);
          }
        })
        .catch(() => {});
    }
  }, [isOpen, currentUser.uid, currentUser.name, initialUniversity]);

  if (!isOpen) return null;

  const roleLabel =
    currentUser.role === 'admin'
      ? 'مدير وعميد المنصة'
      : currentUser.role === 'instructor'
      ? 'مشرف ومحاضر أكاديمي'
      : 'طالب وباحث';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setFeedback({ type: 'error', message: 'يرجى إدخال الاسم الكامل بشكل صحيح.' });
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      // 1. تحديث Firebase Auth DisplayName إن وُجدت جلسة
      if (auth.currentUser) {
        try {
          await updateProfile(auth.currentUser, { displayName: cleanName });
        } catch {}
      }

      // 2. تحديث Firestore users/{uid} (بدون المساس بحقول الصلاحيات المحمية)
      if (currentUser.uid) {
        try {
          await updateDoc(doc(db, 'users', currentUser.uid), {
            displayName: cleanName,
            university: university.trim() || 'باحث أكاديمي',
            specialty: specialty.trim() || 'عام',
            academicLevel: academicLevel.trim() || 'طالب / باحث',
          });
        } catch (err) {
          console.info('[Profile] Firestore profile update fallback:', err);
        }

        try {
          localStorage.setItem(
            `asira_profile_meta_${currentUser.uid}`,
            JSON.stringify({
              university: university.trim() || 'باحث أكاديمي',
              specialty: specialty.trim() || 'عام',
              academicLevel: academicLevel.trim() || 'طالب / باحث',
            })
          );
        } catch {}
      }

      onProfileUpdated({
        name: cleanName,
        university: university.trim() || 'باحث أكاديمي',
        specialty: specialty.trim() || 'عام',
        academicLevel: academicLevel.trim() || 'طالب / باحث',
      });

      setFeedback({ type: 'success', message: 'تم حفظ وتحديث بيانات ملفك الشخصي بنجاح!' });
    } catch {
      setFeedback({ type: 'error', message: 'حدث خطأ أثناء حفظ البيانات. يرجى المحاولة مرة أخرى.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!currentUser.email) {
      setFeedback({ type: 'error', message: 'لا يوجد بريد إلكتروني مسجل لهذا الحساب لإرسال رابط إعادة التعيين.' });
      return;
    }

    setResetSending(true);
    setFeedback(null);
    try {
      await sendPasswordResetEmail(auth, currentUser.email);
      setFeedback({
        type: 'success',
        message: `تم إرسال رابط تغيير كلمة المرور إلى بريدك الإلكتروني (${currentUser.email}). يرجى مراجعة صندوق الوارد أو البريد غير المرغوب.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'تعذر إرسال رابط إعادة تعيين كلمة المرور حالياً. تأكد من اتصالك بالإنترنت أو صحة البريد المسجل.',
      });
    } finally {
      setResetSending(false);
    }
  };

  const handleSendVerification = async () => {
    if (!auth.currentUser) {
      setFeedback({ type: 'error', message: 'يرجى تسجيل الدخول أولاً لإرسال رابط التفعيل.' });
      return;
    }
    setVerifySending(true);
    setFeedback(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setFeedback({
        type: 'success',
        message: `تم إرسال رابط تأكيد البريد الإلكتروني إلى (${currentUser.email}). يرجى فحص صندوق الوارد.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'تعذر إرسال رابط تأكيد البريد الإلكتروني حالياً. يرجى المحاولة بعد قليل.',
      });
    } finally {
      setVerifySending(false);
    }
  };

  const isEmailVerified = Boolean(auth.currentUser?.emailVerified);

  return (
    <div className="modal-overlay" style={{ zIndex: 1200 }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-content" style={{ maxWidth: 'min(560px, 95vw)', width: '95%', padding: '2rem' }}>
        <button
          onClick={onClose}
          className="btn btn-ghost"
          style={{ position: 'absolute', top: '16px', left: '16px', padding: '0.4rem' }}
          aria-label="إغلاق"
        >
          <X size={18} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '1.5rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border-color)' }}>
          <div style={{
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, var(--primary-600), #3b82f6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            flexShrink: 0,
          }}>
            <UserCircle2 size={30} />
          </div>
          <div>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              الملف الشخصي الأكاديمي
            </h2>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.25rem' }}>
              <span className="badge badge-primary" style={{ fontSize: '0.75rem' }}>{roleLabel}</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                <Mail size={13} />
                {currentUser.email || 'حساب مسجل'}
              </span>
            </div>
          </div>
        </div>

        {feedback && (
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: 'var(--radius-md)',
              background: feedback.type === 'success' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
              border: `1px solid ${feedback.type === 'success' ? 'var(--accent-emerald)' : '#ef4444'}`,
              color: feedback.type === 'success' ? 'var(--accent-emerald)' : '#ef4444',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              marginBottom: '1.25rem',
              lineHeight: 1.6,
            }}
          >
            {feedback.type === 'success' ? <CheckCircle2 size={18} style={{ flexShrink: 0 }} /> : <AlertCircle size={18} style={{ flexShrink: 0 }} />}
            <span>{feedback.message}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label htmlFor="profile-display-name" style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.3rem' }}>
              الاسم الكامل (كما يظهر في الشهادات الأكاديمية) *
            </label>
            <input
              id="profile-display-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="الاسم الثلاثي أو الكامل..."
              style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
            />
          </div>

          <div>
            <label htmlFor="profile-university" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.3rem' }}>
              <Building2 size={14} color="var(--primary-600)" />
              <span>الجامعة / المؤسسة البحثية</span>
            </label>
            <input
              id="profile-university"
              type="text"
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              placeholder="مثال: جامعة الملك سعود / جامعة القاهرة..."
              style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
            <div>
              <label htmlFor="profile-specialty" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.3rem' }}>
                <BookOpen size={14} color="var(--primary-600)" />
                <span>التخصص العلمي</span>
              </label>
              <input
                id="profile-specialty"
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="مثال: الطب البشري / الصيدلة..."
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
              />
            </div>

            <div>
              <label htmlFor="profile-academic-level" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.3rem' }}>
                <GraduationCap size={14} color="var(--primary-600)" />
                <span>المستوى الدراسي</span>
              </label>
              <select
                id="profile-academic-level"
                value={academicLevel}
                onChange={(e) => setAcademicLevel(e.target.value)}
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
              >
                <option value="طالب جامعي">طالب جامعي</option>
                <option value="طالب دراسات عليا (ماجستير/دكتوراه)">طالب دراسات عليا</option>
                <option value="خريج / طبيب امتياز">خريج / طبيب امتياز</option>
                <option value="باحث وأكاديمي">باحث وأكاديمي</option>
              </select>
            </div>
          </div>

          {/* حالة توثيق البريد الإلكتروني (M-03) */}
          <div
            style={{
              padding: '0.7rem 0.9rem',
              borderRadius: 'var(--radius-md)',
              background: isEmailVerified ? 'var(--success-box-bg)' : 'var(--warning-box-bg)',
              border: `1px solid ${isEmailVerified ? 'var(--success-box-border)' : 'var(--warning-box-border)'}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              fontSize: '0.83rem',
            }}
          >
            <span style={{ color: isEmailVerified ? 'var(--success-box-text)' : 'var(--warning-box-text)', fontWeight: 700 }}>
              {isEmailVerified ? '✓ البريد الإلكتروني موثق ومفعّل' : '⚠️ البريد الإلكتروني غير موثق بعد'}
            </span>
            {!isEmailVerified && (
              <button
                type="button"
                onClick={handleSendVerification}
                disabled={verifySending}
                className="btn btn-outline"
                style={{ fontSize: '0.78rem', padding: '0.3rem 0.7rem' }}
              >
                <Mail size={13} />
                <span>{verifySending ? 'جاري الإرسال...' : 'إرسال رابط التفعيل'}</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
            <button
              type="button"
              onClick={handlePasswordReset}
              disabled={resetSending}
              className="btn btn-outline"
              style={{ fontSize: '0.82rem', padding: '0.5rem 0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <KeyRound size={15} />
              <span>{resetSending ? 'جاري الإرسال...' : 'إرسال رابط تغيير كلمة المرور'}</span>
            </button>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button type="button" onClick={onClose} className="btn btn-ghost">إغلاق</button>
              <button type="submit" disabled={saving} className="btn btn-primary" style={{ padding: '0.55rem 1.4rem', fontWeight: 700 }}>
                <Save size={15} />
                <span>{saving ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
