import React, { useState, useEffect, Suspense, lazy } from 'react';
import { Routes, Route, useNavigate, useLocation, Link } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { CoursesPage } from './pages/CoursesPage';
import { ResearchPage } from './pages/ResearchPage';
import { AboutPage } from './pages/AboutPage';
import { TestimonialsPage } from './pages/TestimonialsPage';
import { ContactPage } from './pages/ContactPage';
import { PoliciesPage } from './pages/PoliciesPage';
import { AuthModal } from './components/AuthModal';
import { CertificateVerificationModal } from './components/CertificateVerificationModal';
import { ProfileModal } from './components/ProfileModal';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useToast } from './contexts/ToastContext';
import { sendNotification } from './services/notificationService';
import { saveExamAnswerKey } from './services/studentDataService';
import { sanitizeCurriculumForStudent } from './utils/security';
import { Course, ResearchPaper, UserRole } from './types';
import { INITIAL_COURSES, INITIAL_RESEARCHES, INITIAL_CURRICULA, MockCourseCurriculum, MockPendingEnrollment, MockCertificateRequest } from './data/mockData';
import { CheckCircle2, ArrowRight, FileQuestion, Loader2 } from 'lucide-react';
import { auth, db } from './services/firebaseConfig';
import { onAuthStateChanged, signOut, getRedirectResult } from 'firebase/auth';
import { doc, getDoc, collection, query, where, updateDoc, setDoc, onSnapshot, deleteDoc } from 'firebase/firestore';

// التحميل الكسول لبوابة التعليم لتقليص الحزمة الابتدائية مع إعادة تحميل آمنة عند تحديث النشر
const LmsDashboardPreview = lazy(() =>
  import('./pages/LmsDashboardPreview')
    .then((m) => ({ default: m.LmsDashboardPreview }))
    .catch((err) => {
      const reloadKey = 'asira_chunk_reload';
      if (!sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, '1');
        window.location.reload();
      }
      throw err;
    })
);

const TAB_TO_PATH: Record<string, string> = {
  home: '/',
  courses: '/courses',
  research: '/research',
  about: '/about',
  testimonials: '/testimonials',
  contact: '/contact',
  policies: '/policies',
  lms_dashboard: '/lms',
};

const getTabFromPath = (pathname: string): string => {
  if (pathname === '/' || pathname === '') return 'home';
  if (pathname.startsWith('/courses')) return 'courses';
  if (pathname.startsWith('/research')) return 'research';
  if (pathname.startsWith('/about')) return 'about';
  if (pathname.startsWith('/testimonials')) return 'testimonials';
  if (pathname.startsWith('/contact')) return 'contact';
  if (pathname.startsWith('/policies')) return 'policies';
  if (pathname.startsWith('/lms')) return 'lms_dashboard';
  return 'not_found';
};

export const App: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { showSuccess, showError, showWarning, showInfo } = useToast();
  const currentTab = getTabFromPath(location.pathname);

  const setCurrentTab = (tab: string) => {
    const targetPath = TAB_TO_PATH[tab] || '/';
    navigate(targetPath);
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const [isDark, setIsDark] = useState<boolean>(false);
  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(false);
  const [isVerifyCertOpen, setIsVerifyCertOpen] = useState<boolean>(false);
  const [verifyCertInitialCode, setVerifyCertInitialCode] = useState<string>('');
  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isDataLoading, setIsDataLoading] = useState<boolean>(true);
  const [currentUser, setCurrentUser] = useState<{ uid?: string; name: string; role: UserRole; email: string } | null>(() => {
    try {
      const saved = localStorage.getItem('asira_current_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [enrollSuccessCourse, setEnrollSuccessCourse] = useState<Course | null>(null);

  // حفظ واسترجاع جلسة المستخدم في المتصفح تلقائياً
  useEffect(() => {
    if (currentUser) {
      try {
        localStorage.setItem('asira_current_user', JSON.stringify(currentUser));
      } catch {}
    } else {
      try {
        localStorage.removeItem('asira_current_user');
      } catch {}
    }
  }, [currentUser]);

  // الاستماع المستمر لحالة مصادقة Firebase واستعادة الجلسة عند تحديث الصفحة (F5)
  useEffect(() => {
    // معالجة نتيجة تسجيل الدخول عبر Google Redirect (البديل التلقائي على الجوال/الشبكات المقيدة)
    getRedirectResult(auth)
      .then(async (result) => {
        if (!result?.user) return;
        const user = result.user;
        try {
          const userDocRef = doc(db, 'users', user.uid);
          const userDoc = await getDoc(userDocRef);
          if (!userDoc.exists()) {
            await setDoc(userDocRef, {
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || user.email || 'طالب أسيرا',
              role: 'student',
              accountStatus: 'active',
              createdAt: new Date().toISOString(),
            });
          }
        } catch (err) {
          console.info('[Auth] Could not sync redirect user doc:', err);
        }
      })
      .catch((err) => {
        console.warn('[Auth] Redirect sign-in completion failed:', err?.code || err?.message || err);
      });

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        let role: UserRole = 'student';
        let displayName = firebaseUser.displayName || firebaseUser.email || 'طالب أسيرا';
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            const data = userDoc.data();
            role = (data.role as UserRole) || 'student';
            displayName = data.displayName || displayName;
          }
          setCurrentUser({
            uid: firebaseUser.uid,
            name: displayName,
            role,
            email: firebaseUser.email || '',
          });
        } catch {
          // الحفاظ على الدور المخزن مؤقتاً فقط في حال انقطاع الشبكة
          setCurrentUser((prev) => {
            if (prev && prev.uid === firebaseUser.uid) {
              return prev;
            }
            return {
              uid: firebaseUser.uid,
              name: displayName,
              role,
              email: firebaseUser.email || '',
            };
          });
        }
      } else {
        setCurrentUser(null);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // الحالة المركزية لمستخدمي المنصة وتوزيع الصلاحيات (Role-Based Access)
  const [usersList, setUsersList] = useState<Array<{ uid: string; name: string; email: string; university: string; role: UserRole; status: 'active' | 'suspended' }>>(() => {
    try {
      const saved = localStorage.getItem('asira_users');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // مزامنة حية ومستمرة لمستخدمي المنصة من Firestore فور تسجيل الدخول أو استعادة الجلسة
  useEffect(() => {
    let unsubscribeSnapshot: (() => void) | null = null;

    const syncUsers = () => {
      try {
        unsubscribeSnapshot = onSnapshot(
          collection(db, 'users'),
          (snap) => {
            if (!snap.empty) {
              const loaded: Array<{ uid: string; name: string; email: string; university: string; role: UserRole; status: 'active' | 'suspended' }> = [];
              snap.forEach((docSnap) => {
                const d = docSnap.data();
                loaded.push({
                  uid: docSnap.id,
                  name: d.displayName || d.name || d.email || 'مستخدم',
                  email: d.email || '',
                  university: d.university || 'مسجل بالمنصة',
                  role: (d.role as UserRole) || 'student',
                  status: d.accountStatus || 'active',
                });
              });
              setUsersList((prev) => {
                const map = new Map<string, typeof loaded[0]>();
                prev.forEach((u) => map.set(u.uid, u));
                loaded.forEach((u) => map.set(u.uid, { ...map.get(u.uid), ...u }));
                const merged = Array.from(map.values());
                try {
                  localStorage.setItem('asira_users', JSON.stringify(merged));
                } catch {}
                return merged;
              });
            }
          },
          (err) => {
            console.info('[Users] Realtime listener info:', err.message);
          }
        );
      } catch (err) {
        console.info('[Users] Snapshot initialization fallback:', err);
      }
    };

    if (currentUser) {
      syncUsers();
    }

    return () => {
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
      }
    };
  }, [currentUser?.uid, currentUser?.role]);

  // ضمان إدراج المستخدم الحالي دائماً في قائمة المستخدمين
  useEffect(() => {
    if (currentUser && currentUser.uid) {
      setUsersList((prev) => {
        const idx = prev.findIndex((u) => u.uid === currentUser.uid);
        const currentObj = {
          uid: currentUser.uid!,
          name: currentUser.name,
          email: currentUser.email,
          university: 'المستخدم الحالي',
          role: currentUser.role,
          status: 'active' as const,
        };
        let updated: typeof prev;
        if (idx >= 0) {
          updated = prev.map((u) => u.uid === currentUser.uid ? { ...u, role: currentUser.role, name: currentUser.name } : u);
        } else {
          updated = [currentObj, ...prev];
        }
        try {
          localStorage.setItem('asira_users', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    }
  }, [currentUser]);

  const handleUpdateUserRole = async (uid: string, nextRole: UserRole) => {
    setUsersList((prev) => {
      const updated = prev.map((u) => (u.uid === uid ? { ...u, role: nextRole } : u));
      try {
        localStorage.setItem('asira_users', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (currentUser && currentUser.uid === uid) {
      const nextUser = { ...currentUser, role: nextRole };
      setCurrentUser(nextUser);
      try {
        localStorage.setItem('asira_current_user', JSON.stringify(nextUser));
      } catch {}
    }

    try {
      await setDoc(
        doc(db, 'users', uid),
        { role: nextRole, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      showSuccess('تم تحديث صلاحية المستخدم بنجاح.');
    } catch (err) {
      console.warn('[Users] Cloud role update warning:', err);
      showError('تعذر حفظ تعديل الصلاحية في الخادم، يرجى المحاولة مجدداً.');
    }
  };

  const handleToggleUserStatus = async (uid: string) => {
    let nextStatus: 'active' | 'suspended' = 'active';
    setUsersList((prev) => {
      const updated = prev.map((u) => {
        if (u.uid === uid) {
          nextStatus = u.status === 'active' ? 'suspended' : 'active';
          return { ...u, status: nextStatus };
        }
        return u;
      });
      try {
        localStorage.setItem('asira_users', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    try {
      await setDoc(
        doc(db, 'users', uid),
        { accountStatus: nextStatus, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      showSuccess(nextStatus === 'active' ? 'تم تنشيط حساب المستخدم.' : 'تم تجميد حساب المستخدم.');
    } catch (err) {
      console.warn('[Users] Cloud status update warning:', err);
      showError('تعذر تحديث حالة الحساب في الخادم.');
    }
  };

  // الحالة المركزية لطلبات الشهادات الأكاديمية الموقعة (Dean Signed Certificates)
  const [certRequests, setCertRequests] = useState<MockCertificateRequest[]>(() => {
    try {
      const saved = localStorage.getItem('asira_cert_requests');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleRequestCertificate = (courseId: string, totalScore: number = 85) => {
    const course = courses.find((c) => c.id === courseId);
    const studentUid = currentUser?.uid || 'student-current';
    const studentName = currentUser?.name || 'طالب أسيرا';

    setCertRequests((prev) => {
      const existing = prev.find(
        (c) => c.studentUid === studentUid && (c.courseId === courseId || c.courseTitle === course?.title)
      );
      if (existing) return prev;

      const newReq: MockCertificateRequest = {
        id: `cert-req-${Date.now()}`,
        studentUid,
        studentName,
        university: 'طالب مسجل بالمنصة',
        courseId,
        courseTitle: course?.title || 'كورس بحثي معتمد',
        courseCode: course?.code || 'RES-100',
        totalScore,
        requestedAt: new Date().toISOString().split('T')[0],
        status: 'pending',
      };
      const next = [newReq, ...prev];
      try {
        localStorage.setItem('asira_cert_requests', JSON.stringify(next));
      } catch {}
      setDoc(doc(db, 'certRequests', newReq.id), newReq, { merge: true })
        .then(() => showSuccess('تم إرسال طلب الشهادة الأكاديمية وحفظه بنجاح.'))
        .catch(() => showError('تعذر حفظ طلب الشهادة في الخادم السحابي.'));
      return next;
    });
  };

  const handleUpdateCertificate = (
    id: string,
    status: 'pending' | 'processing' | 'issued' | 'rejected',
    code?: string,
    pdfUrl?: string,
    notes?: string
  ) => {
    setCertRequests((prev) => {
      const targetReq = prev.find((c) => c.id === id);
      const issuedDate = new Date().toISOString().split('T')[0];
      const finalCode = code || targetReq?.verificationCode || `ASIRA-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const finalPdfUrl = pdfUrl || targetReq?.signedPdfUrl || '';

      const next = prev.map((c) =>
        c.id === id
          ? {
              ...c,
              status,
              verificationCode: status === 'issued' ? finalCode : (code || c.verificationCode),
              signedPdfUrl: pdfUrl || c.signedPdfUrl,
              adminNotes: notes !== undefined ? notes : c.adminNotes,
              issuedAt: status === 'issued' ? issuedDate : c.issuedAt,
            }
          : c
      );
      try {
        localStorage.setItem('asira_cert_requests', JSON.stringify(next));
      } catch {}
      setDoc(doc(db, 'certRequests', id), {
        status,
        ...(status === 'issued' ? { verificationCode: finalCode, issuedAt: issuedDate } : (code !== undefined ? { verificationCode: code } : {})),
        ...(pdfUrl !== undefined ? { signedPdfUrl: pdfUrl } : {}),
        ...(notes !== undefined ? { adminNotes: notes } : {}),
      }, { merge: true })
        .then(() => showSuccess('تم تحديث حالة الشهادة وحفظها في الخادم.'))
        .catch(() => showError('تعذر تحديث حالة الشهادة في الخادم.'));

      // نشر سجل التحقق العام في مجموعة certificates عند الإصدار النهائي
      if (status === 'issued' && targetReq) {
        setDoc(doc(db, 'certificates', id), {
          certId: id,
          studentUid: targetReq.studentUid,
          studentName: targetReq.studentName,
          courseId: targetReq.courseId,
          courseTitle: targetReq.courseTitle,
          issueDate: issuedDate,
          status: 'issued',
          verificationCode: finalCode,
          signedPdfDriveUrl: finalPdfUrl,
        }, { merge: true }).catch(() => showError('تعذر نشر سجل التحقق العام للشهادة.'));
      }

      // إرسال إشعار للطالب عند تحديث حالة الشهادة
      if (targetReq?.studentUid && (status === 'issued' || status === 'processing' || status === 'rejected')) {
        const title =
          status === 'issued'
            ? 'تم إصدار وتوقيع شهادتك الأكاديمية'
            : status === 'processing'
            ? 'جاري تجهيز وتدقيق شهادتك'
            : 'تحديث بشأن طلب الشهادة الأكاديمية';
        const msg =
          status === 'issued'
            ? `مبارك! تم إصدار شهادة مقرر "${targetReq.courseTitle}" برقم تحقق (${finalCode}) وهي متاحة الآن للتحميل.`
            : status === 'processing'
            ? `طلب الشهادة لمقرر "${targetReq.courseTitle}" قيد المراجعة والتوقيع حالياً.`
            : `تم رفض طلب الشهادة لمقرر "${targetReq.courseTitle}": ${notes || 'يرجى مراجعة الإدارة الأكاديمية.'}`;
        sendNotification(targetReq.studentUid, title, msg, 'certificate').catch(() => {});
      }
      return next;
    });
  };

  const handleIssueCertificate = (id: string, code: string, pdfUrl: string) => {
    handleUpdateCertificate(id, 'issued', code, pdfUrl);
  };

  // الحالة المركزية لطلبات الالتحاق (Enrollments)
  const [enrollments, setEnrollments] = useState<MockPendingEnrollment[]>(() => {
    try {
      const saved = localStorage.getItem('asira_enrollments');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleApproveEnrollment = (id: string) => {
    const target = enrollments.find((e) => e.id === id);
    setEnrollments((prev) => {
      const updated = prev.map((e) => (e.id === id ? { ...e, status: 'approved' as const } : e));
      try {
        localStorage.setItem('asira_enrollments', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    updateDoc(doc(db, 'enrollments', id), { status: 'approved' })
      .then(() => showSuccess('تم قبول طلب الالتحاق بنجاح.'))
      .catch(() => showError('تعذر حفظ قبول الطلب في الخادم السحابي.'));
    if (target?.studentUid) {
      sendNotification(
        target.studentUid,
        'تم قبول التحاقك بالمقرر الأكاديمي',
        `تمت الموافقة على طلب انضمامك لمقرر "${target.courseTitle}". يمكنك بدء مشاهدة المحاضرات الآن من لوحة التعلم.`,
        'enrollment'
      ).catch(() => {});
    }
  };

  const handleRejectEnrollment = (id: string) => {
    const target = enrollments.find((e) => e.id === id);
    setEnrollments((prev) => {
      const updated = prev.map((e) => (e.id === id ? { ...e, status: 'rejected' as const } : e));
      try {
        localStorage.setItem('asira_enrollments', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    updateDoc(doc(db, 'enrollments', id), { status: 'rejected' })
      .then(() => showInfo('تم رفض طلب الالتحاق.'))
      .catch(() => showError('تعذر حفظ تحديث الرفض في الخادم السحابي.'));
    if (target?.studentUid) {
      sendNotification(
        target.studentUid,
        'تحديث بشأن طلب الالتحاق',
        `نأسف، لم تتم الموافقة على طلب التحاقك بمقرر "${target.courseTitle}" في الوقت الحالي.`,
        'enrollment'
      ).catch(() => {});
    }
  };

  const handleArchiveEnrollment = (id: string) => {
    const now = new Date().toISOString();
    setEnrollments((prev) => {
      const updated = prev.map((e) =>
        e.id === id ? { ...e, status: 'archived' as const, archivedAt: now } : e
      );
      try {
        localStorage.setItem('asira_enrollments', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    updateDoc(doc(db, 'enrollments', id), { status: 'archived', archivedAt: now })
      .then(() => showInfo('تمت أرشفة طلب الالتحاق.'))
      .catch(() => showError('تعذر أرشفة الطلب في الخادم.'));
  };

  const handleDeleteEnrollment = (id: string) => {
    setEnrollments((prev) => {
      const updated = prev.filter((e) => e.id !== id);
      try {
        localStorage.setItem('asira_enrollments', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    deleteDoc(doc(db, 'enrollments', id))
      .then(() => showInfo('تم حذف طلب الالتحاق نهائياً.'))
      .catch(() => showError('تعذر حذف طلب الالتحاق من الخادم.'));
  };

  const handleArchiveAllProcessed = (courseId?: string) => {
    const now = new Date().toISOString();
    setEnrollments((prev) => {
      const updated = prev.map((e) => {
        if (courseId && e.courseId !== courseId) return e;
        if (e.status === 'approved' || e.status === 'rejected') {
          updateDoc(doc(db, 'enrollments', e.id), { status: 'archived', archivedAt: now }).catch(() => {});
          return { ...e, status: 'archived' as const, archivedAt: now };
        }
        return e;
      });
      try {
        localStorage.setItem('asira_enrollments', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    showSuccess('تمت أرشفة كافة الطلبات المعالجة.');
  };

  // تنظيف البيانات الوهمية القديمة من المتصفح عند أول زيارة بعد التحديث
  useEffect(() => {
    try {
      const savedCourses = localStorage.getItem('asira_courses');
      if (savedCourses) {
        const parsed = JSON.parse(savedCourses);
        const mockIds = ['course-1', 'course-2', 'course-3', 'course-4'];
        const hasMock = parsed.some((c: { id: string }) => mockIds.includes(c.id));
        if (hasMock) {
          const cleaned = parsed.filter((c: { id: string }) => !mockIds.includes(c.id));
          localStorage.setItem('asira_courses', JSON.stringify(cleaned));
        }
      }
      const savedResearches = localStorage.getItem('asira_researches');
      if (savedResearches) {
        const parsed = JSON.parse(savedResearches);
        const mockResIds = ['res-1', 'res-2', 'res-3'];
        const hasMock = parsed.some((r: { id: string }) => mockResIds.includes(r.id));
        if (hasMock) {
          const cleaned = parsed.filter((r: { id: string }) => !mockResIds.includes(r.id));
          localStorage.setItem('asira_researches', JSON.stringify(cleaned));
        }
      }
      // تنظيف المناهج الوهمية
      const savedCurricula = localStorage.getItem('asira_curricula');
      if (savedCurricula) {
        const parsed = JSON.parse(savedCurricula);
        const mockCurrIds = ['course-1', 'course-2', 'course-3', 'course-4'];
        let changed = false;
        for (const id of mockCurrIds) {
          if (parsed[id]) { delete parsed[id]; changed = true; }
        }
        if (changed) localStorage.setItem('asira_curricula', JSON.stringify(parsed));
      }
    } catch {}
  }, []);

  // الحالة المركزية للكورسات والأبحاث والمناهج (مع الحفظ في المتصفح)
  const [courses, setCourses] = useState<Course[]>(() => {
    try {
      const saved = localStorage.getItem('asira_courses');
      if (saved) {
        const parsed = JSON.parse(saved);
        // استبعاد الكورسات الوهمية
        const mockIds = ['course-1', 'course-2', 'course-3', 'course-4'];
        return parsed.filter((c: { id: string }) => !mockIds.includes(c.id));
      }
      return INITIAL_COURSES;
    } catch {
      return INITIAL_COURSES;
    }
  });
  const [researches, setResearches] = useState<ResearchPaper[]>(() => {
    try {
      const saved = localStorage.getItem('asira_researches');
      if (saved) {
        const parsed = JSON.parse(saved);
        const mockResIds = ['res-1', 'res-2', 'res-3'];
        return parsed.filter((r: { id: string }) => !mockResIds.includes(r.id));
      }
      return INITIAL_RESEARCHES;
    } catch {
      return INITIAL_RESEARCHES;
    }
  });
  const [curricula, setCurricula] = useState<Record<string, MockCourseCurriculum>>(() => {
    try {
      const saved = localStorage.getItem('asira_curricula');
      if (saved) {
        const parsed = JSON.parse(saved);
        const mockCurrIds = ['course-1', 'course-2', 'course-3', 'course-4'];
        for (const id of mockCurrIds) delete parsed[id];
        return parsed;
      }
      return INITIAL_CURRICULA;
    } catch {
      return INITIAL_CURRICULA;
    }
  });

  // مزامنة الكورسات والمناهج والأبحاث وطلبات الالتحاق والشهادات مع Firestore كمصدر أساسي (Source of Truth)
  useEffect(() => {
    if (!authReady) return;
    setIsDataLoading(true);
    const unsubscribers: Array<() => void> = [];
    const mockIds = ['course-1', 'course-2', 'course-3', 'course-4'];
    const mockResIds = ['res-1', 'res-2', 'res-3'];

    const isAdminUser = currentUser?.role === 'admin';
    const isStaff = isAdminUser || currentUser?.role === 'instructor';

    let pendingSyncs = currentUser?.uid ? 5 : 3;
    const markSyncDone = () => {
      pendingSyncs = Math.max(0, pendingSyncs - 1);
      if (pendingSyncs === 0) setIsDataLoading(false);
    };

    // 1. اشتراك حي للكورسات من Firestore
    const coursesQuery = isAdminUser
      ? collection(db, 'courses')
      : query(collection(db, 'courses'), where('status', '==', 'published'));
    let coursesResolved = false;
    unsubscribers.push(
      onSnapshot(
        coursesQuery,
        (snap) => {
          const fbCourses = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Course))
            .filter((c) => !mockIds.includes(c.id));
          setCourses(fbCourses);
          try {
            localStorage.setItem('asira_courses', JSON.stringify(fbCourses));
          } catch {}
          if (!coursesResolved) {
            coursesResolved = true;
            markSyncDone();
          }
        },
        (err) => {
          console.info('[Courses] Firestore sync fallback:', err.message);
          if (!coursesResolved) {
            coursesResolved = true;
            markSyncDone();
          }
        }
      )
    );

    // 2. اشتراك حي للمناهج من Firestore مع عزل مفاتيح الإجابة عن الطالب والزائر
    let curriculaResolved = false;
    unsubscribers.push(
      onSnapshot(
        collection(db, 'curricula'),
        (snap) => {
          const fbCurricula: Record<string, MockCourseCurriculum> = {};
          const cacheCurricula: Record<string, MockCourseCurriculum> = {};
          snap.docs.forEach((d) => {
            if (!mockIds.includes(d.id)) {
              const raw = d.data() as MockCourseCurriculum;
              const sanitized = sanitizeCurriculumForStudent(raw);
              fbCurricula[d.id] = isStaff ? raw : sanitized;
              cacheCurricula[d.id] = sanitized;
            }
          });
          setCurricula(fbCurricula);
          try {
            localStorage.setItem('asira_curricula', JSON.stringify(cacheCurricula));
          } catch {}
          if (!curriculaResolved) {
            curriculaResolved = true;
            markSyncDone();
          }
        },
        (err) => {
          console.info('[Curricula] Firestore sync fallback:', err.message);
          if (!curriculaResolved) {
            curriculaResolved = true;
            markSyncDone();
          }
        }
      )
    );

    // 3. اشتراك حي للأبحاث المنشورة من Firestore (إصلاح C-06)
    const researchesQuery = isAdminUser
      ? collection(db, 'researches')
      : query(collection(db, 'researches'), where('status', '==', 'published'));
    let researchesResolved = false;
    unsubscribers.push(
      onSnapshot(
        researchesQuery,
        (snap) => {
          const fbResearches = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as ResearchPaper))
            .filter((r) => !mockResIds.includes(r.id));
          setResearches(fbResearches);
          try {
            localStorage.setItem('asira_researches', JSON.stringify(fbResearches));
          } catch {}
          if (!researchesResolved) {
            researchesResolved = true;
            markSyncDone();
          }
        },
        (err) => {
          console.info('[Researches] Firestore sync fallback:', err.message);
          if (!researchesResolved) {
            researchesResolved = true;
            markSyncDone();
          }
        }
      )
    );

    if (currentUser?.uid) {
      // 4. اشتراك حي لطلبات الالتحاق بعد تسجيل الدخول
      let enrollmentsResolved = false;
      unsubscribers.push(
        onSnapshot(
          collection(db, 'enrollments'),
          (snap) => {
            const fbEnrollments = snap.docs.map((d) => ({ id: d.id, ...d.data() } as MockPendingEnrollment));
            setEnrollments(fbEnrollments);
            try {
              localStorage.setItem('asira_enrollments', JSON.stringify(fbEnrollments));
            } catch {}
            if (!enrollmentsResolved) {
              enrollmentsResolved = true;
              markSyncDone();
            }
          },
          (err) => {
            console.info('[Enrollments] Firestore sync fallback:', err.message);
            if (!enrollmentsResolved) {
              enrollmentsResolved = true;
              markSyncDone();
            }
          }
        )
      );

      // 5. اشتراك حي لطلبات الشهادات بعد تسجيل الدخول
      let certsResolved = false;
      unsubscribers.push(
        onSnapshot(
          collection(db, 'certRequests'),
          (snap) => {
            const fbCerts = snap.docs.map((d) => ({ id: d.id, ...d.data() } as MockCertificateRequest));
            setCertRequests(fbCerts);
            try {
              localStorage.setItem('asira_cert_requests', JSON.stringify(fbCerts));
            } catch {}
            if (!certsResolved) {
              certsResolved = true;
              markSyncDone();
            }
          },
          (err) => {
            console.info('[CertRequests] Firestore sync fallback:', err.message);
            if (!certsResolved) {
              certsResolved = true;
              markSyncDone();
            }
          }
        )
      );
    } else {
      setEnrollments([]);
      setCertRequests([]);
      setIsDataLoading(false);
    }

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [authReady, currentUser?.uid, currentUser?.role]);

  const handleAddCourse = (newCourse: Course) => {
    const courseToSave: Course =
      currentUser?.uid && currentUser.role === 'instructor' && !newCourse.instructorIds.includes(currentUser.uid)
        ? { ...newCourse, instructorIds: [...newCourse.instructorIds, currentUser.uid] }
        : newCourse;

    setCourses((prev) => {
      const updated = [courseToSave, ...prev];
      try {
        localStorage.setItem('asira_courses', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setDoc(doc(db, 'courses', courseToSave.id), courseToSave)
      .then(() => showSuccess('تمت إضافة المقرر وحفظه في الخادم بنجاح.'))
      .catch(() => showError('تعذر حفظ المقرر الجديد في الخادم السحابي.'));

    const newCurriculum: MockCourseCurriculum = {
      courseId: courseToSave.id,
      modules: [
        {
          id: `mod-${courseToSave.id}-1`,
          title: 'الوحدة الأولى: مدخل ومقدمة عامة في المسار',
          description: 'الوحدة التأسيسية الأولى للمقرر.',
          status: courseToSave.status === 'coming_soon' ? 'coming_soon' : 'published',
          lessons: [],
          assignments: [],
          exams: []
        }
      ]
    };

    // إنشاء منهج مستقل معزول للكورس الجديد دون توريث محتوى وهمي
    setCurricula((prev) => {
      const next = { ...prev, [courseToSave.id]: newCurriculum };
      try {
        localStorage.setItem('asira_curricula', JSON.stringify(next));
      } catch {}
      return next;
    });
    setDoc(doc(db, 'curricula', courseToSave.id), newCurriculum).catch(() =>
      showError('تعذر إنشاء المنهج الافتراضي للمقرر في الخادم.')
    );
  };

  const handleUpdateCourse = (updatedCourse: Course) => {
    setCourses((prev) => {
      const updated = prev.map((c) => c.id === updatedCourse.id ? updatedCourse : c);
      try {
        localStorage.setItem('asira_courses', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setDoc(doc(db, 'courses', updatedCourse.id), updatedCourse, { merge: true })
      .then(() => showSuccess('تم تحديث بيانات المقرر بنجاح.'))
      .catch(() => showError('تعذر تحديث بيانات المقرر في الخادم السحابي.'));
  };

  const handleDeleteCourse = (courseId: string) => {
    setCourses((prev) => {
      const updated = prev.filter((c) => c.id !== courseId);
      try {
        localStorage.setItem('asira_courses', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setEnrollments((prev) => {
      const updated = prev.filter((e) => e.courseId !== courseId);
      try {
        localStorage.setItem('asira_enrollments', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setCurricula((prev) => {
      const copy = { ...prev };
      delete copy[courseId];
      try {
        localStorage.setItem('asira_curricula', JSON.stringify(copy));
      } catch {}
      return copy;
    });
    Promise.all([
      deleteDoc(doc(db, 'courses', courseId)),
      deleteDoc(doc(db, 'curricula', courseId)),
    ])
      .then(() => showInfo('تم حذف المقرر ومنهجه من المنصة.'))
      .catch(() => showError('تعذر إتمام حذف المقرر من الخادم.'));
  };

  const handleUpdateCurriculum = (updated: MockCourseCurriculum) => {
    // عزل مفاتيح الإجابة السرية في المسار المحمي قبل حفظ المنهج العام في Firestore (C-02)
    (updated.modules || []).forEach((mod) => {
      (mod.exams || []).forEach((ex) => {
        const answers: Record<string, number> = {};
        let hasKeys = false;
        (ex.questions || []).forEach((q) => {
          if (typeof q.correctIndex === 'number') {
            answers[q.id] = q.correctIndex;
            hasKeys = true;
          }
        });
        if (hasKeys) {
          saveExamAnswerKey(updated.courseId, ex.id, answers).catch(() =>
            showWarning('تعذر مزامنة مفتاح إجابات الاختبار في الخادم.')
          );
        }
      });
    });

    const sanitizedCurriculum = sanitizeCurriculumForStudent(updated);

    setCurricula((prev) => {
      const next = {
        ...prev,
        [updated.courseId]: currentUser?.role === 'admin' || currentUser?.role === 'instructor' ? updated : sanitizedCurriculum,
      };
      try {
        const cacheCopy: Record<string, MockCourseCurriculum> = {};
        Object.entries(next).forEach(([cid, cur]) => {
          cacheCopy[cid] = sanitizeCurriculumForStudent(cur);
        });
        localStorage.setItem('asira_curricula', JSON.stringify(cacheCopy));
      } catch {}
      return next;
    });
    setDoc(doc(db, 'curricula', updated.courseId), sanitizedCurriculum)
      .then(() => showSuccess('تم حفظ تحديثات المنهج الدراسي بنجاح.'))
      .catch(() => showError('تعذر حفظ تحديثات المنهج في الخادم السحابي.'));
  };

  const handleAddResearch = (newPaper: ResearchPaper) => {
    setResearches((prev) => {
      const next = [newPaper, ...prev];
      try {
        localStorage.setItem('asira_researches', JSON.stringify(next));
      } catch {}
      return next;
    });
    setDoc(doc(db, 'researches', newPaper.id), newPaper)
      .then(() => showSuccess('تم نشر البحث وحفظه في المنصة بنجاح.'))
      .catch((err) => {
        console.warn('[Researches] Failed to save research to Firestore:', err);
        showError('تعذر حفظ البحث الجديد في الخادم السحابي.');
      });
  };

  const handleUpdateResearch = (updatedPaper: ResearchPaper) => {
    setResearches((prev) => {
      const next = prev.map((p) => (p.id === updatedPaper.id ? updatedPaper : p));
      try {
        localStorage.setItem('asira_researches', JSON.stringify(next));
      } catch {}
      return next;
    });
    setDoc(doc(db, 'researches', updatedPaper.id), updatedPaper, { merge: true })
      .then(() => showSuccess('تم تحديث بيانات البحث العلمي.'))
      .catch((err) => {
        console.warn('[Researches] Failed to update research in Firestore:', err);
        showError('تعذر تحديث بيانات البحث في الخادم السحابي.');
      });
  };

  const handleDeleteResearch = (id: string) => {
    setResearches((prev) => {
      const next = prev.filter((p) => p.id !== id);
      try {
        localStorage.setItem('asira_researches', JSON.stringify(next));
      } catch {}
      return next;
    });
    deleteDoc(doc(db, 'researches', id))
      .then(() => showInfo('تم حذف البحث من المنصة.'))
      .catch((err) => {
        console.warn('[Researches] Failed to delete research from Firestore:', err);
        showError('تعذر حذف البحث من الخادم السحابي.');
      });
  };

  // إدارة الوضع الليلي
  useEffect(() => {
    const savedTheme = localStorage.getItem('asira_theme');
    if (savedTheme === 'dark') {
      setIsDark(true);
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('asira_theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem('asira_theme', 'light');
    }
  };

  const handleEnrollRequest = (course: Course) => {
    if (!currentUser) {
      setIsAuthOpen(true);
    } else {
      const existingIndex = enrollments.findIndex(e => e.studentUid === currentUser.uid && e.courseId === course.id);
      if (existingIndex >= 0) {
        const existing = enrollments[existingIndex];
        if (existing.status === 'rejected' || existing.status === 'pending') {
          // إعادة تفعيل الطلب وتحديث حالته إلى pending بتاريخ اليوم ليظهر فوراً للإدارة
          const updated = [...enrollments];
          const updatedEnrollment: MockPendingEnrollment = {
            ...existing,
            studentName: currentUser.name || existing.studentName,
            studentEmail: currentUser.email || existing.studentEmail,
            status: 'pending',
            requestedAt: new Date().toISOString().split('T')[0],
          };
          updated[existingIndex] = updatedEnrollment;
          setEnrollments(updated);
          try {
            localStorage.setItem('asira_enrollments', JSON.stringify(updated));
          } catch {}
          setDoc(doc(db, 'enrollments', existing.id), updatedEnrollment, { merge: true })
            .then(() => showSuccess('تم إرسال طلب الالتحاق بنجاح.'))
            .catch(() => showError('تعذر إرسال طلب الالتحاق إلى الخادم السحابي.'));
          setEnrollSuccessCourse(course);
        } else if (existing.status === 'approved') {
          showInfo('أنت مسجل بالفعل في هذا المقرر الدراسي وبإمكانك الوصول إليه مباشرة من لوحة التعلم.');
          setCurrentTab('lms_dashboard');
        }
      } else {
        const newEnrollment: MockPendingEnrollment = {
          id: `enr-${Date.now()}`,
          studentUid: currentUser.uid || `student-${Date.now()}`,
          studentName: currentUser.name || 'طالب أسيرا',
          studentEmail: currentUser.email || '',
          university: 'باحث أكاديمي',
          specialty: 'علوم طبية وبحثية',
          academicLevel: 'طالب / خريج',
          courseId: course.id,
          courseTitle: course.title,
          requestedAt: new Date().toISOString().split('T')[0],
          status: 'pending',
        };
        setEnrollments(prev => {
          const updated = [newEnrollment, ...prev];
          try {
            localStorage.setItem('asira_enrollments', JSON.stringify(updated));
          } catch {}
          return updated;
        });
        setDoc(doc(db, 'enrollments', newEnrollment.id), newEnrollment)
          .then(() => showSuccess('تم تسجيل طلب الالتحاق بنجاح.'))
          .catch(() => showError('تعذر تسجيل طلب الالتحاق في الخادم السحابي.'));
        setEnrollSuccessCourse(course);
      }
    }
  };

  const handleSelectCourse = (_course: Course) => {
    setCurrentTab('courses');
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.warn('[Auth] Sign out error:', err);
    }
    setCurrentUser(null);
    setEnrollments([]);
    setCertRequests([]);
    setUsersList([]);
    try {
      localStorage.removeItem('asira_current_user');
    } catch {}
    navigate('/');
  };

  const handleProfileUpdated = (updates: {
    name: string;
    university: string;
    specialty: string;
    academicLevel: string;
  }) => {
    setCurrentUser((prev) => (prev ? { ...prev, name: updates.name } : prev));
    if (currentUser?.uid) {
      setUsersList((prev) => {
        const next = prev.map((u) =>
          u.uid === currentUser.uid
            ? { ...u, name: updates.name, university: updates.university }
            : u
        );
        try {
          localStorage.setItem('asira_users', JSON.stringify(next));
        } catch {}
        return next;
      });
    }
  };

  const renderProtectedLms = (allowedRoles?: UserRole[]) => (
    <ProtectedRoute
      currentUser={currentUser}
      authReady={authReady}
      allowedRoles={allowedRoles}
      onOpenAuth={() => setIsAuthOpen(true)}
      onBackToHome={() => navigate('/')}
    >
      <LmsDashboardPreview
        courses={courses}
        onAddCourse={handleAddCourse}
        onUpdateCourse={handleUpdateCourse}
        onDeleteCourse={handleDeleteCourse}
        researches={researches}
        onAddResearch={handleAddResearch}
        onUpdateResearch={handleUpdateResearch}
        onDeleteResearch={handleDeleteResearch}
        curricula={curricula}
        onUpdateCurriculum={handleUpdateCurriculum}
        userRole={currentUser?.role || 'student'}
        userName={currentUser?.name || 'طالب أسيرا'}
        userUid={currentUser?.uid || ''}
        isDataLoading={isDataLoading}
        enrollments={enrollments}
        onApproveEnrollment={handleApproveEnrollment}
        onRejectEnrollment={handleRejectEnrollment}
        onArchiveEnrollment={handleArchiveEnrollment}
        onDeleteEnrollment={handleDeleteEnrollment}
        onArchiveAllProcessed={handleArchiveAllProcessed}
        certRequests={certRequests}
        onRequestCertificate={handleRequestCertificate}
        onUpdateCertificate={handleUpdateCertificate}
        onIssueCertificate={handleIssueCertificate}
        usersList={usersList}
        onUpdateUserRole={handleUpdateUserRole}
        onToggleUserStatus={handleToggleUserStatus}
        onNavigateTab={(tab) => window.location.assign(TAB_TO_PATH[tab] || '/')}
        onLogout={handleLogout}
        onBackToPortal={() => window.location.assign('/')}
        onOpenProfile={() => setIsProfileOpen(true)}
        isDark={isDark}
        toggleTheme={toggleTheme}
      />
    </ProtectedRoute>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* الهيدر العلوي (يُستبدل بشريط المنصة الثابت عند تسجيل الدخول والدخول للمنصة التعليمية) */}
      {!(currentUser && currentTab === 'lms_dashboard') && (
        <Navbar
          currentTab={currentTab}
          setCurrentTab={setCurrentTab}
          isDark={isDark}
          toggleTheme={toggleTheme}
          onOpenAuth={() => setIsAuthOpen(true)}
          currentUser={currentUser}
          onLogout={handleLogout}
          onOpenVerifyCert={() => {
            setVerifyCertInitialCode('');
            setIsVerifyCertOpen(true);
          }}
          onOpenProfile={() => setIsProfileOpen(true)}
        />
      )}

      {/* محتوى الصفحة النشطة عبر React Router مع حماية المسارات وحدود الأخطاء */}
      <main style={{ flex: 1 }}>
        <ErrorBoundary
          key={location.pathname}
          fallbackTitle="حدث خطأ أثناء عرض الصفحة"
          onBackToHome={() => navigate('/')}
        >
          <Suspense
            fallback={
              <div className="container" style={{ padding: '5rem 1rem', textAlign: 'center' }}>
                <Loader2 size={36} color="var(--primary-600)" className="animate-spin" style={{ margin: '0 auto 0.85rem' }} />
                <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem' }}>جاري تحميل الصفحة...</p>
              </div>
            }
          >
            <Routes location={location} key={location.pathname}>
          <Route
            path="/"
            element={
              <HomePage
                courses={courses}
                researches={researches}
                onNavigate={(tab) => setCurrentTab(tab)}
                onEnroll={handleEnrollRequest}
                onSelectCourse={handleSelectCourse}
              />
            }
          />
          <Route
            path="/courses"
            element={
              <CoursesPage
                courses={courses}
                curricula={curricula}
                currentUser={currentUser}
                onAddCourse={handleAddCourse}
                onEnroll={handleEnrollRequest}
                onSelectCourse={handleSelectCourse}
              />
            }
          />
          <Route
            path="/research"
            element={
              <ResearchPage
                researches={researches}
                currentUser={currentUser}
                onAddResearch={handleAddResearch}
                onUpdateResearch={handleUpdateResearch}
                onDeleteResearch={handleDeleteResearch}
              />
            }
          />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/testimonials" element={<TestimonialsPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/policies" element={<PoliciesPage />} />

          <Route path="/lms" element={renderProtectedLms()} />
          <Route path="/lms/student" element={renderProtectedLms(['student', 'admin'])} />
          <Route path="/lms/instructor" element={renderProtectedLms(['instructor', 'admin'])} />
          <Route path="/lms/admin" element={renderProtectedLms(['admin'])} />
          <Route path="/lms/*" element={renderProtectedLms()} />

          <Route
            path="*"
            element={
              <div className="container" style={{ padding: '5rem 1rem', textAlign: 'center' }}>
                <div className="card" style={{ maxWidth: 'min(520px, 100%)', margin: '0 auto', padding: '3rem 1.5rem' }}>
                  <FileQuestion size={54} color="var(--primary-600)" style={{ margin: '0 auto 1rem' }} />
                  <h1 style={{ fontSize: '2rem', fontWeight: 900, marginBottom: '0.5rem', color: 'var(--text-main)' }}>
                    404 — الصفحة غير موجودة
                  </h1>
                  <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', lineHeight: 1.7 }}>
                    عذراً، الرابط الذي تحاول الوصول إليه غير متاح في منصة أسيرا.
                  </p>
                  <Link to="/" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <ArrowRight size={16} />
                    <span>العودة إلى الصفحة الرئيسية</span>
                  </Link>
                </div>
              </div>
            }
          />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* التذييل */}
      <Footer
        onNavigate={(tab) => setCurrentTab(tab)}
        onOpenVerifyCert={() => {
          setVerifyCertInitialCode('');
          setIsVerifyCertOpen(true);
        }}
      />

      {/* نافذة التحقق العام من الشهادات الأكاديمية */}
      <CertificateVerificationModal
        isOpen={isVerifyCertOpen}
        onClose={() => setIsVerifyCertOpen(false)}
        initialCode={verifyCertInitialCode}
      />

      {/* نافذة الملف الشخصي الأكاديمي */}
      {currentUser && (
        <ProfileModal
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          currentUser={currentUser}
          initialUniversity={usersList.find((u) => u.uid === currentUser.uid)?.university || ''}
          onProfileUpdated={handleProfileUpdated}
        />
      )}

      {/* نافذة تسجيل الدخول وحماية الصلاحيات */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onLogin={(user) => {
          setCurrentUser(user);
          setCurrentTab('lms_dashboard');
        }}
      />

      {/* نافذة تأكيد طلب الالتحاق */}
      {enrollSuccessCourse && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setEnrollSuccessCourse(null); }}>
          <div className="modal-content" style={{ maxWidth: '480px', textAlign: 'center' }}>
            <CheckCircle2 size={54} color="#10b981" style={{ margin: '0 auto 1rem' }} />
            <h3 style={{ fontSize: '1.3rem', fontWeight: 800, marginBottom: '0.5rem', color: 'var(--text-main)' }}>
              تم استلام طلب الالتحاق بنجاح!
            </h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: '1.6', marginBottom: '1.5rem' }}>
              تم تسجيل طلب التحاقك بدورة <strong>"{enrollSuccessCourse.title}"</strong> بحالة <code>pending</code>. ستتم مراجعة الطلب والموافقة عليه من قبل إدارة المنتدى لتفعيل صلاحية الوصول لكافة الدروس.
            </p>
            <button
              onClick={() => {
                setEnrollSuccessCourse(null);
                setCurrentTab('lms_dashboard');
              }}
              className="btn btn-primary"
              style={{ width: '100%' }}
            >
              الانتقال إلى لوحة تحكم الطالب
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
export default App;
