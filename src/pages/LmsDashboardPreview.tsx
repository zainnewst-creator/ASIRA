import React, { useState, useEffect, Suspense, lazy } from 'react';
import {
  Course,
  ResearchPaper,
  UserRole
} from '../types';
import {
  INITIAL_COURSES,
  INITIAL_RESEARCHES,
  MockStudentSubmission,
  MockExamAttemptForInstructor,
  MockCourseCurriculum,
  MockPendingEnrollment,
  MockCertificateRequest,
  MockAuditLogItem,
  INITIAL_CURRICULA
} from '../data/mockData';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { NotificationBell } from '../components/NotificationBell';
import { useToast } from '../contexts/ToastContext';

// التحميل الكسول للوحات التحكم لتقسيم الحزمة وتسريع الدخول (Code Splitting)
const StudentDashboard = lazy(() => import('../components/lms/StudentDashboard').then((m) => ({ default: m.StudentDashboard })));
const InstructorDashboard = lazy(() => import('../components/lms/InstructorDashboard').then((m) => ({ default: m.InstructorDashboard })));
const AdminDashboard = lazy(() => import('../components/lms/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
import {
  subscribeToCourseStudentData,
  loadCourseExamAnswerKeys,
  gradeAttemptWithAnswerKey,
  saveSubmission as fbSaveSubmission,
  saveExamAttempt as fbSaveExamAttempt,
  savePracticalGrade as fbSavePracticalGrade,
} from '../services/studentDataService';
import { logAuditEvent } from '../services/auditService';
import { sendNotification } from '../services/notificationService';
import { db } from '../services/firebaseConfig';
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import {
  GraduationCap,
  Users,
  ShieldCheck,
  ArrowRight,
  LogOut,
  Sparkles,
  UserCircle2,
  Moon,
  Sun
} from 'lucide-react';

interface LmsDashboardPreviewProps {
  courses?: Course[];
  onAddCourse?: (newCourse: Course) => void;
  onUpdateCourse?: (updatedCourse: Course) => void;
  onDeleteCourse?: (courseId: string) => void;
  researches?: ResearchPaper[];
  onAddResearch?: (newPaper: ResearchPaper) => void;
  onUpdateResearch?: (updatedPaper: ResearchPaper) => void;
  onDeleteResearch?: (id: string) => void;
  curricula?: Record<string, MockCourseCurriculum>;
  onUpdateCurriculum?: (curriculum: MockCourseCurriculum) => void;
  userRole: UserRole;
  userName: string;
  userUid?: string;
  isDataLoading?: boolean;
  enrollments?: MockPendingEnrollment[];
  onApproveEnrollment?: (id: string) => void;
  onRejectEnrollment?: (id: string) => void;
  onArchiveEnrollment?: (id: string) => void;
  onDeleteEnrollment?: (id: string) => void;
  onArchiveAllProcessed?: (courseId?: string) => void;
  certRequests?: MockCertificateRequest[];
  onRequestCertificate?: (courseId: string, totalScore?: number) => void;
  onUpdateCertificate?: (
    id: string,
    status: 'pending' | 'processing' | 'issued' | 'rejected',
    code?: string,
    pdfUrl?: string,
    notes?: string
  ) => void;
  onIssueCertificate?: (id: string, code: string, pdfUrl: string) => void;
  usersList?: Array<{ uid: string; name: string; email: string; university: string; role: UserRole; status: 'active' | 'suspended' }>;
  onUpdateUserRole?: (uid: string, nextRole: UserRole) => void;
  onToggleUserStatus?: (uid: string) => void;
  onNavigateTab?: (tab: string) => void;
  onLogout: () => void;
  onBackToPortal: () => void;
  onOpenProfile?: () => void;
  isDark?: boolean;
  toggleTheme?: () => void;
}

export const LmsDashboardPreview: React.FC<LmsDashboardPreviewProps> = ({
  courses = INITIAL_COURSES,
  onAddCourse,
  onUpdateCourse,
  onDeleteCourse,
  researches: _researches = INITIAL_RESEARCHES,
  onAddResearch,
  onUpdateResearch,
  onDeleteResearch,
  curricula: propCurricula,
  onUpdateCurriculum: propOnUpdateCurriculum,
  userRole: initialRole,
  userName: initialName,
  userUid = '',
  isDataLoading = false,
  enrollments: propEnrollments,
  onApproveEnrollment: propOnApproveEnrollment,
  onRejectEnrollment: propOnRejectEnrollment,
  onArchiveEnrollment: propOnArchiveEnrollment,
  onDeleteEnrollment: propOnDeleteEnrollment,
  onArchiveAllProcessed: propOnArchiveAllProcessed,
  certRequests: propCertRequests,
  onRequestCertificate: propOnRequestCertificate,
  onUpdateCertificate: propOnUpdateCertificate,
  onIssueCertificate: propOnIssueCertificate,
  usersList: propUsersList,
  onUpdateUserRole,
  onToggleUserStatus,
  onNavigateTab,
  onLogout,
  onBackToPortal,
  onOpenProfile,
  isDark = false,
  toggleTheme,
}) => {
  const { showSuccess, showError } = useToast();
  // الدور النشط
  const [activeRole, setActiveRole] = useState<UserRole>(initialRole);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);

  // الحالة المركزية المشتركة بين الأدوار (Clean Slate for Production)
  const [submissions, setSubmissions] = useState<MockStudentSubmission[]>([]);
  const [examAttempts, setExamAttempts] = useState<MockExamAttemptForInstructor[]>([]);
  const [localCurricula, setLocalCurricula] = useState<Record<string, MockCourseCurriculum>>(propCurricula || INITIAL_CURRICULA);
  const activeCurricula = propCurricula || localCurricula;
  const activeCourseId = selectedCourseId || courses[0]?.id || '';
  const currentCurriculum = (activeCourseId && activeCurricula[activeCourseId]) || {
    courseId: activeCourseId,
    modules: []
  };

  const [localEnrollments, setLocalEnrollments] = useState<MockPendingEnrollment[]>([]);
  const enrollments = propEnrollments || localEnrollments;
  const studentApprovedCourseIds = (enrollments || [])
    .filter((e) => e.studentUid === (userUid || 'student-current') && e.status === 'approved')
    .map((e) => e.courseId);
  const effectiveActiveCourseId =
    selectedCourseId ||
    (initialRole === 'student' && activeRole === 'student'
      ? (studentApprovedCourseIds[0] || '')
      : (courses[0]?.id || ''));
  const resolvedCurriculum = (effectiveActiveCourseId && activeCurricula[effectiveActiveCourseId]) || currentCurriculum;
  const [localCertRequests, setLocalCertRequests] = useState<MockCertificateRequest[]>(() => {
    try {
      const saved = localStorage.getItem('asira_cert_requests');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const certRequests = propCertRequests || localCertRequests;
  const [auditLogs, setAuditLogs] = useState<MockAuditLogItem[]>([]);
  const [practicalGrades, setPracticalGrades] = useState<Record<string, { score: number; notes: string }>>({});
  const [completedLessonsMap, setCompletedLessonsMap] = useState<Record<string, string[]>>({});
  const [answerKeysMap, setAnswerKeysMap] = useState<Record<string, Record<string, number>>>({});
  const [isCourseDataLoading, setIsCourseDataLoading] = useState<boolean>(false);

  // اشتراك حي وفوري في بيانات الطلاب من Firebase عند تبديل الكورس النشط (H-04)
  useEffect(() => {
    const targetCourseId = effectiveActiveCourseId;
    if (!targetCourseId) {
      setSubmissions([]);
      setExamAttempts([]);
      setPracticalGrades({});
      setCompletedLessonsMap({});
      setAnswerKeysMap({});
      setIsCourseDataLoading(false);
      return;
    }

    let cancelled = false;
    setIsCourseDataLoading(true);

    const courseExams = (resolvedCurriculum.modules || []).flatMap((m) => m.exams || []);
    const isStaff = activeRole === 'instructor' || activeRole === 'admin';
    let loadedKeys: Record<string, Record<string, number>> = {};

    if (isStaff && courseExams.length > 0) {
      loadCourseExamAnswerKeys(targetCourseId, courseExams.map((e) => e.id))
        .then((keys) => {
          if (cancelled) return;
          loadedKeys = keys;
          setAnswerKeysMap(keys);
        })
        .catch(() => {});
    } else {
      setAnswerKeysMap({});
    }

    const unsubscribe = subscribeToCourseStudentData(
      targetCourseId,
      { isStaff, studentUid: userUid },
      (data) => {
        if (cancelled) return;

        setCompletedLessonsMap(data.completedLessons || {});

        // دمج التسليمات الحية من Firebase
        const fbSubmissions: MockStudentSubmission[] = [];
        Object.entries(data.submissions || {}).forEach(([uid, subs]) => {
          const enrolled = enrollments?.find((e) => e.studentUid === uid);
          subs.forEach((sub) => {
            fbSubmissions.push({
              id: sub.assignmentId || `sub-fb-${uid}`,
              studentUid: uid,
              studentName: sub.studentName || enrolled?.studentName || `طالب (${uid.slice(0, 6)})`,
              university: sub.studentUniversity || enrolled?.university || 'باحث أكاديمي',
              assignmentTitle: sub.assignmentTitle,
              version: sub.version,
              driveFileUrl: sub.driveFileUrl,
              submittedAt: sub.submittedAt,
              status: sub.status as 'submitted' | 'graded' | 'revision_required',
              grade: sub.grade ?? undefined,
              maxScore: sub.maxScore,
              instructorFeedback: sub.instructorFeedback || undefined,
              revisionNotes: sub.revisionNotes || undefined,
            });
          });
        });
        setSubmissions(fbSubmissions);

        // دمج محاولات الاختبار الحية من Firebase مع التصحيح الآمن للمدرس
        const fbAttempts: MockExamAttemptForInstructor[] = [];
        Object.entries(data.examAttempts || {}).forEach(([uid, attempts]) => {
          const enrolled = enrollments?.find((e) => e.studentUid === uid);
          attempts.forEach((att) => {
            const matchedExam = courseExams.find((ex) => ex.id === att.examId || ex.title === att.examTitle);
            const examQuestions = matchedExam?.questions || [];
            const secretKey = loadedKeys[att.examId] || (matchedExam ? loadedKeys[matchedExam.id] : undefined);

            let calculatedScore = att.calculatedScore || 0;
            let maxScore = att.maxScore || matchedExam?.maxScore || 30;
            let studentAnswersDetail = att.studentAnswersDetail || [];

            if (isStaff && examQuestions.length > 0 && att.selectedAnswers && Object.keys(att.selectedAnswers).length > 0) {
              const graded = gradeAttemptWithAnswerKey(examQuestions, att.selectedAnswers, secretKey);
              calculatedScore = graded.calculatedScore;
              if (graded.maxScore > 0) maxScore = graded.maxScore;
              studentAnswersDetail = graded.details;
            } else if (studentAnswersDetail.length === 0) {
              studentAnswersDetail = Object.entries(att.selectedAnswers || {}).map(([qId, ans]) => ({
                qId,
                questionText: `سؤال ${qId}`,
                studentAnswer: ans,
                correctAnswer: '',
                points: 0,
                maxPoints: 10,
                isCorrect: false,
              }));
            }

            fbAttempts.push({
              id: `exam-att-${uid}-${att.examId}`,
              examId: att.examId,
              studentUid: uid,
              studentName: att.studentName || enrolled?.studentName || `طالب (${uid.slice(0, 6)})`,
              university: att.studentUniversity || enrolled?.university || 'باحث أكاديمي',
              examTitle: att.examTitle || matchedExam?.title || att.examId,
              calculatedScore,
              officialGrade: att.officialGrade,
              maxScore,
              status: att.status === 'approved' ? 'approved' : 'pending_review',
              instructorRemarks: att.instructorRemarks,
              submittedAt: att.submittedAt,
              studentAnswers: studentAnswersDetail,
            });
          });
        });
        setExamAttempts(fbAttempts);

        setPracticalGrades(data.practicalGrades || {});
        setIsCourseDataLoading(false);
      },
      () => {
        if (!cancelled) setIsCourseDataLoading(false);
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [effectiveActiveCourseId, activeRole, userUid, resolvedCurriculum]);

  // استرجاع سجلات التدقيق السحابية من Firestore لمدير المنصة
  useEffect(() => {
    if (activeRole !== 'admin') return;
    const fetchCloudAuditLogs = async () => {
      try {
        const q = query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(50));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const loaded: MockAuditLogItem[] = [];
          snap.forEach((d) => {
            const data = d.data();
            loaded.push({
              id: d.id,
              timestamp: data.timestamp || '',
              actorName: data.details?.actorName || (data.actorRole === 'admin' ? 'مدير المنصة' : 'مستخدم'),
              actorRole: data.actorRole || 'مسجل بالمنصة',
              action: data.actionType || 'إجراء أكاديمي',
              details: typeof data.details?.details === 'string' ? data.details.details : (data.actionType || ''),
            });
          });
          setAuditLogs((prev) => {
            const map = new Map<string, MockAuditLogItem>();
            loaded.forEach((l) => map.set(l.id, l));
            prev.forEach((l) => map.set(l.id, l));
            return Array.from(map.values());
          });
        }
      } catch (err) {
        console.info('[LmsDashboardPreview] Audit logs cloud sync fallback:', err);
      }
    };
    fetchCloudAuditLogs();
  }, [activeRole]);

  // إضافة عملية إلى سجل التدقيق وحفظها في Firestore
  const appendAuditLog = (action: string, details: string) => {
    const actorName = activeRole === 'admin'
      ? 'مدير المنصة العام (Admin)'
      : activeRole === 'instructor'
        ? (initialName || 'المدرس الأكاديمي')
        : (initialName || 'طالب أسيرا');
    const actorRole = activeRole === 'admin' ? 'مدير المنصة' : activeRole === 'instructor' ? 'مدرس مسند' : 'طالب';

    const now = new Date();
    const timestamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    const newLog: MockAuditLogItem = {
      id: `audit-${Date.now()}`,
      timestamp,
      actorName,
      actorRole,
      action,
      details,
    };

    setAuditLogs((prev) => [newLog, ...prev]);

    // الحفظ السحابي في Firestore
    logAuditEvent(userUid || 'system', activeRole, action, 'platform', newLog.id, {
      actorName,
      details,
      timestamp,
    }).catch((err) => console.info('[AuditLog] Cloud write fallback:', err));
  };

  // 1. تحديث تكليف من قبل المدرس
  const handleUpdateSubmission = (updated: MockStudentSubmission) => {
    setSubmissions((prev) => prev.map((s) => s.id === updated.id ? updated : s));
    // حفظ التحديث في Firebase
    if (updated.studentUid && activeCourseId) {
      fbSaveSubmission(updated.studentUid, activeCourseId, {
        assignmentId: updated.id,
        assignmentTitle: updated.assignmentTitle,
        driveFileUrl: updated.driveFileUrl,
        status: updated.status,
        grade: updated.grade ?? null,
        maxScore: updated.maxScore,
        instructorFeedback: updated.instructorFeedback || '',
        version: updated.version,
        submittedAt: updated.submittedAt,
        revisionNotes: updated.revisionNotes || '',
      })
        .then(() => showSuccess('تم حفظ تقييم التكليف في السحابة بنجاح.'))
        .catch(() => showError('تعذر حفظ تقييم التكليف في الخادم السحابي.'));

      // إرسال إشعار للطالب عند التصحيح أو طلب التعديل
      if (updated.status === 'graded') {
        sendNotification(
          updated.studentUid,
          'تم تصحيح تكليفك الأكاديمي',
          `رصد المشرف درجة (${updated.grade ?? 0}/${updated.maxScore}) لتكليف "${updated.assignmentTitle}".`,
          'grading'
        ).catch(() => {});
      } else if (updated.status === 'revision_required') {
        sendNotification(
          updated.studentUid,
          'مطلوب تعديل التكليف الأكاديمي',
          `طلب المشرف مراجعة وتعديل تكليف "${updated.assignmentTitle}": ${updated.revisionNotes || 'يرجى الاطلاع على الملاحظات.'}`,
          'grading'
        ).catch(() => {});
      }
    }
  };

  // 2. تسليم تكليف جديد من قبل الطالب
  const handleSubmitAssignment = (newSub: MockStudentSubmission) => {
    setSubmissions((prev) => {
      const exists = prev.some((s) => s.id === newSub.id);
      if (exists) {
        return prev.map((s) => s.id === newSub.id ? newSub : s);
      }
      return [newSub, ...prev];
    });
    // حفظ التسليم في Firebase
    if (newSub.studentUid && activeCourseId) {
      const firstAsg = currentCurriculum.modules?.flatMap((m) => m.assignments || [])[0];
      fbSaveSubmission(newSub.studentUid, activeCourseId, {
        assignmentId: firstAsg?.id || newSub.id,
        assignmentTitle: newSub.assignmentTitle,
        driveFileUrl: newSub.driveFileUrl,
        status: newSub.status,
        grade: newSub.grade ?? null,
        maxScore: newSub.maxScore,
        instructorFeedback: newSub.instructorFeedback || '',
        version: newSub.version,
        submittedAt: newSub.submittedAt,
        revisionNotes: newSub.revisionNotes || '',
      }).catch(() => showError('تعذر مزامنة تسليم التكليف مع الخادم السحابي.'));
    }
  };

  // 3. اعتماد / تعديل درجة اختبار من قبل المدرس
  const handleUpdateExamAttempt = (updated: MockExamAttemptForInstructor) => {
    setExamAttempts((prev) => prev.map((a) => a.id === updated.id ? updated : a));
    // حفظ تحديث درجة الاختبار في Firebase بالمعرف الحقيقي للاختبار
    const targetCourseId = effectiveActiveCourseId || activeCourseId;
    if (updated.studentUid && targetCourseId) {
      const targetExamId = updated.examId || updated.examTitle || updated.id;
      fbSaveExamAttempt(updated.studentUid, targetCourseId, {
        examId: targetExamId,
        examTitle: updated.examTitle,
        studentName: updated.studentName,
        studentUniversity: updated.university,
        selectedAnswers: {},
        calculatedScore: updated.calculatedScore ?? 0,
        officialGrade: updated.officialGrade ?? updated.calculatedScore ?? 0,
        maxScore: updated.maxScore || 30,
        status: updated.status || 'approved',
        instructorRemarks: updated.instructorRemarks || '',
        studentAnswersDetail: updated.studentAnswers,
        examSubmitted: true,
        submittedAt: updated.submittedAt || new Date().toISOString(),
      })
        .then(() => showSuccess('تم اعتماد الدرجة الرسمية للاختبار بنجاح.'))
        .catch(() => showError('تعذر حفظ الدرجة الرسمية للاختبار في الخادم.'));

      sendNotification(
        updated.studentUid,
        'اعتماد درجة الاختبار النظري',
        `تم اعتماد الدرجة الرسمية (${updated.officialGrade ?? updated.calculatedScore ?? 0}/${updated.maxScore}) لاختبار "${updated.examTitle}".`,
        'grading'
      ).catch(() => {});
    }
  };

  // تسليم محاولة اختبار جديدة من قبل الطالب (الحفظ يتم عبر StudentDashboard)
  const handleSubmitExamAttempt = (newAtt: MockExamAttemptForInstructor) => {
    setExamAttempts((prev) => {
      const exists = prev.some(
        (a) => a.id === newAtt.id || (a.studentUid === newAtt.studentUid && a.examTitle === newAtt.examTitle)
      );
      if (exists) {
        return prev.map((a) =>
          (a.id === newAtt.id || (a.studentUid === newAtt.studentUid && a.examTitle === newAtt.examTitle)) ? newAtt : a
        );
      }
      return [newAtt, ...prev];
    });
  };

  // 4. تعديل المنهج والدروس لكل كورس على حدة
  const handleUpdateCurriculum = (updated: MockCourseCurriculum) => {
    if (propOnUpdateCurriculum) {
      propOnUpdateCurriculum(updated);
    } else {
      setLocalCurricula((prev) => ({
        ...prev,
        [updated.courseId]: updated,
      }));
    }
  };

  // 5. تعديل درجة العملي الحضوري
  const handleUpdatePracticalGrade = (studentId: string, score: number, notes: string) => {
    setPracticalGrades((prev) => ({
      ...prev,
      [studentId]: { score, notes }
    }));
    // حفظ الدرجة العملية في Firebase
    if (activeCourseId) {
      fbSavePracticalGrade(studentId, activeCourseId, score, notes, initialName || 'المدرس الأكاديمي')
        .then(() => showSuccess('تم حفظ الدرجة العملية بنجاح.'))
        .catch(() => showError('تعذر حفظ الدرجة العملية في الخادم السحابي.'));
    }
  };

  // 6. قبول طلب التحاق من قبل المدير أو المشرف
  const handleApproveEnrollment = (id: string) => {
    if (propOnApproveEnrollment) {
      propOnApproveEnrollment(id);
    } else {
      setLocalEnrollments((prev) => prev.map((e) => (e.id === id ? { ...e, status: 'approved' } : e)));
    }
  };

  // 7. رفض طلب التحاق من قبل المدير أو المشرف
  const handleRejectEnrollment = (id: string) => {
    if (propOnRejectEnrollment) {
      propOnRejectEnrollment(id);
    } else {
      setLocalEnrollments((prev) => prev.map((e) => (e.id === id ? { ...e, status: 'rejected' } : e)));
    }
  };

  // 7.1 أرشفة طلب التحاق منتهي
  const handleArchiveEnrollment = (id: string) => {
    if (propOnArchiveEnrollment) {
      propOnArchiveEnrollment(id);
    } else {
      setLocalEnrollments((prev) =>
        prev.map((e) => (e.id === id ? { ...e, status: 'archived', archivedAt: new Date().toISOString() } : e))
      );
    }
  };

  // 7.2 حذف طلب التحاق نهائياً
  const handleDeleteEnrollment = (id: string) => {
    if (propOnDeleteEnrollment) {
      propOnDeleteEnrollment(id);
    } else {
      setLocalEnrollments((prev) => prev.filter((e) => e.id !== id));
    }
  };

  // 7.3 أرشفة كافة الطلبات المنتهية (المقبولة والمرفوضة)
  const handleArchiveAllProcessed = (courseId?: string) => {
    if (propOnArchiveAllProcessed) {
      propOnArchiveAllProcessed(courseId);
    } else {
      setLocalEnrollments((prev) =>
        prev.map((e) => {
          if (courseId && e.courseId !== courseId) return e;
          if (e.status === 'approved' || e.status === 'rejected') {
            return { ...e, status: 'archived', archivedAt: new Date().toISOString() };
          }
          return e;
        })
      );
    }
  };

  // 8. تقديم طلب شهادة أكاديمية من قبل الطالب
  const handleRequestCertificate = (courseId: string, scoreParam?: number) => {
    if (propOnRequestCertificate) {
      propOnRequestCertificate(courseId, scoreParam);
    }
    const course = courses.find((c) => c.id === courseId);
    const currentStudentUid = userUid || 'student-current';
    const existing = certRequests.find(
      (c) => c.studentUid === currentStudentUid && (c.courseId === courseId || c.courseTitle === course?.title)
    );
    if (existing) return;

    const newReq: MockCertificateRequest = {
      id: `cert-req-${Date.now()}`,
      studentUid: currentStudentUid,
      studentName: initialName,
      university: 'باحث أكاديمي',
      courseId: courseId,
      courseTitle: course?.title || 'منهجية وأساسيات البحث العلمي والنشر الدولي',
      courseCode: course?.code || 'RES-101',
      totalScore: scoreParam || 86,
      requestedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
      status: 'pending',
      verificationCode: `ASIRA-2026-${Math.floor(1000 + Math.random() * 9000)}`,
    };

    setLocalCertRequests((prev) => {
      const next = [newReq, ...prev];
      try {
        localStorage.setItem('asira_cert_requests', JSON.stringify(next));
      } catch { }
      return next;
    });
    appendAuditLog(
      'تقديم طلب شهادة أكاديمية',
      `قام الطالب (${initialName}) بطلب إصدار شهادة معتمدة لكورس: ${course?.title || courseId}`
    );
  };

  // 9. تعديل حالة الشهادة ورفع الرابط من قبل المدير
  const handleUpdateCertificate = (
    id: string,
    status: 'pending' | 'processing' | 'issued' | 'rejected',
    code?: string,
    pdfUrl?: string,
    notes?: string
  ) => {
    if (propOnUpdateCertificate) {
      propOnUpdateCertificate(id, status, code, pdfUrl, notes);
    }
    setLocalCertRequests((prev) => {
      const next = prev.map((c) =>
        c.id === id
          ? {
            ...c,
            status,
            verificationCode: code !== undefined ? code : c.verificationCode,
            signedPdfUrl: pdfUrl !== undefined ? pdfUrl : c.signedPdfUrl,
            adminNotes: notes !== undefined ? notes : c.adminNotes,
            issuedAt: status === 'issued' ? new Date().toISOString().split('T')[0] : c.issuedAt,
          }
          : c
      );
      try {
        localStorage.setItem('asira_cert_requests', JSON.stringify(next));
      } catch { }
      return next;
    });
  };

  // 10. إصدار وتوقيع شهادة من قبل المدير (توافق خلفي)
  const handleIssueCertificate = (id: string, code: string, pdfUrl: string) => {
    if (propOnIssueCertificate) {
      propOnIssueCertificate(id, code, pdfUrl);
    }
    handleUpdateCertificate(id, 'issued', code, pdfUrl, 'تم توقيع الشهادة ورفع النسخة المعتمدة');
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-main)' }}>
      {/* شريط رأس لوحة التحكم الأكاديمية الثابت أعلى المنصة */}
      <header className="lms-sticky-topbar">
        <div className="container lms-dashboard-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.2rem', flexWrap: 'wrap' }}>
              <span className={`badge ${activeRole === 'admin' ? 'badge-gold' : activeRole === 'instructor' ? 'badge-emerald' : 'badge-primary'}`}>
                {activeRole === 'admin' ? '🛡️ لوحة تحكم المدير العام' : activeRole === 'instructor' ? '👨‍🏫 لوحة تحكم المدرس الأكاديمي' : '👨‍🎓 لوحة تحكم الطالب'}
              </span>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>نظام أسيرا الأكاديمي (LMS Engine)</span>
            </div>
            <h1 style={{ fontSize: '1.35rem', fontWeight: 900, color: 'var(--text-main)', margin: 0 }}>
              {activeRole === 'admin' ? 'الإدارة الأكاديمية والعمليات' : activeRole === 'instructor' ? (initialName ? `المشرف: ${initialName}` : 'لوحة المشرف الأكاديمي') : `مرحباً بك، ${initialName}`}
            </h1>
          </div>

          <div className="lms-dashboard-header-actions">
            {userUid && <NotificationBell userUid={userUid} />}
            {toggleTheme && (
              <button
                onClick={toggleTheme}
                className="btn btn-ghost"
                style={{ padding: '0.45rem', borderRadius: 'var(--radius-full)' }}
                title={isDark ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
                id="lms-theme-toggle-btn"
              >
                {isDark ? <Sun size={18} color="#f59e0b" /> : <Moon size={18} color="#475569" />}
              </button>
            )}
            {onOpenProfile && (
              <button onClick={onOpenProfile} className="btn btn-outline" style={{ fontSize: '0.85rem' }}>
                <UserCircle2 size={15} />
                <span>الملف الشخصي</span>
              </button>
            )}
            <button onClick={onBackToPortal} className="btn btn-outline" style={{ fontSize: '0.85rem' }}>
              <ArrowRight size={14} />
              <span>العودة لواجهة المنتدى العامة</span>
            </button>
            <button onClick={onLogout} className="btn btn-ghost" style={{ fontSize: '0.85rem', color: '#ef4444' }}>
              <LogOut size={14} />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </header>

      <div className="container" style={{ paddingTop: '1.75rem', paddingBottom: '4rem' }}>

        {/* شريط تبديل الأدوار الإداري مخصص للمدير فقط لاستعراض واجهات المنصة */}
        {initialRole === 'admin' && (
          <div style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            padding: '0.85rem 1.25rem',
            marginBottom: '2rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            boxShadow: 'var(--shadow-sm)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ShieldCheck size={18} color="var(--primary-600)" />
              <div>
                <strong style={{ fontSize: '0.92rem', color: 'var(--text-main)', display: 'block' }}>
                  معاينة المنصة بصلاحيات أخرى (خاص بالمدير فقط):
                </strong>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  يمكنك كمدير استعراض واجهة الطالب أو المدرس للتأكد من مظهر المنصة وسير المقررات.
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.4rem', background: 'var(--bg-subtle)', padding: '0.35rem', borderRadius: 'var(--radius-md)', flexWrap: 'wrap' }}>
              <button
                onClick={() => setActiveRole('student')}
                className={`btn ${activeRole === 'student' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem', flex: '1 1 auto' }}
              >
                <GraduationCap size={15} />
                <span>معاينة واجهة الطالب</span>
              </button>

              <button
                onClick={() => setActiveRole('instructor')}
                className={`btn ${activeRole === 'instructor' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem', flex: '1 1 auto' }}
              >
                <Users size={15} />
                <span>معاينة واجهة المدرس</span>
              </button>

              <button
                onClick={() => setActiveRole('admin')}
                className={`btn ${activeRole === 'admin' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem', flex: '1 1 auto' }}
              >
                <ShieldCheck size={15} />
                <span>لوحة تحكم المدير</span>
              </button>
            </div>
          </div>
        )}

        {/* عرض اللوحة المناسبة حسب الدور النشط مع تحميل كسول */}
        <Suspense
          fallback={
            <div className="card" style={{ textAlign: 'center', padding: '4rem 1.5rem' }}>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', margin: 0 }}>
                جاري تحميل لوحة التحكم الأكاديمية...
              </p>
            </div>
          }
        >
        {activeRole === 'student' && (() => {
          const currentStudentUid = userUid || 'student-current';
          const studentApprovedEnrollments = (enrollments || []).filter(
            (e) => e.studentUid === currentStudentUid && e.status === 'approved'
          );
          const studentPendingEnrollments = (enrollments || []).filter(
            (e) => e.studentUid === currentStudentUid && e.status === 'pending'
          );

          // للطالب، يعرض فقط الكورسات المقبول فيها رسمياً
          const studentEnrolledCourses = initialRole === 'student'
            ? courses.filter((c) => studentApprovedEnrollments.some((e) => e.courseId === c.id))
            : courses;

          return (
            <ErrorBoundary
              fallbackTitle="حدث خطأ في لوحة تحكم الطالب"
              onBackToHome={onBackToPortal}
            >
              <StudentDashboard
                courses={studentEnrolledCourses}
                pendingEnrollments={studentPendingEnrollments}
                activeCourseId={selectedCourseId || studentEnrolledCourses[0]?.id || ''}
                onSelectCourseId={(id) => setSelectedCourseId(id)}
                studentName={initialName}
                studentUid={currentStudentUid}
                isDataLoading={Boolean(isDataLoading || isCourseDataLoading)}
                submissions={submissions}
                onSubmitAssignment={handleSubmitAssignment}
                examAttempts={examAttempts}
                onSubmitExamAttempt={handleSubmitExamAttempt}
                curriculum={resolvedCurriculum}
                practicalGrades={practicalGrades}
                certRequests={certRequests}
                onRequestCertificate={handleRequestCertificate}
                onNavigateTab={onNavigateTab || onBackToPortal}
                onLogAudit={appendAuditLog}
              />
            </ErrorBoundary>
          );
        })()}

        {activeRole === 'instructor' && (
          <ErrorBoundary
            fallbackTitle="حدث خطأ في لوحة تحكم المدرس"
            onBackToHome={onBackToPortal}
          >
            <InstructorDashboard
              courses={courses}
              activeCourseId={selectedCourseId || undefined}
              onSelectCourseId={(id) => setSelectedCourseId(id || null)}
              onAddCourse={onAddCourse}
              onUpdateCourse={onUpdateCourse}
              onDeleteCourse={onDeleteCourse}
              onAddResearch={onAddResearch}
              isDataLoading={Boolean(isDataLoading || isCourseDataLoading)}
              submissions={submissions}
              onUpdateSubmission={handleUpdateSubmission}
              examAttempts={examAttempts}
              onUpdateExamAttempt={handleUpdateExamAttempt}
              curriculum={resolvedCurriculum}
              onUpdateCurriculum={handleUpdateCurriculum}
              practicalGrades={practicalGrades}
              onUpdatePracticalGrade={handleUpdatePracticalGrade}
              completedLessonsMap={completedLessonsMap}
              answerKeysMap={answerKeysMap}
              enrollments={enrollments}
              onApproveEnrollment={handleApproveEnrollment}
              onRejectEnrollment={handleRejectEnrollment}
              onArchiveEnrollment={handleArchiveEnrollment}
              onDeleteEnrollment={handleDeleteEnrollment}
              onArchiveAllProcessed={handleArchiveAllProcessed}
              onLogAudit={appendAuditLog}
            />
          </ErrorBoundary>
        )}

        {activeRole === 'admin' && (
          <ErrorBoundary
            fallbackTitle="حدث خطأ في لوحة تحكم المدير العام"
            onBackToHome={onBackToPortal}
          >
            <AdminDashboard
              isDataLoading={isDataLoading}
              enrollments={enrollments}
              onApproveEnrollment={handleApproveEnrollment}
              onRejectEnrollment={handleRejectEnrollment}
              onArchiveEnrollment={handleArchiveEnrollment}
              onDeleteEnrollment={handleDeleteEnrollment}
              onArchiveAllProcessed={handleArchiveAllProcessed}
              certRequests={certRequests}
              onUpdateCertificate={handleUpdateCertificate}
              onIssueCertificate={handleIssueCertificate}
              usersList={propUsersList}
              onUpdateUserRole={onUpdateUserRole}
              onToggleUserStatus={onToggleUserStatus}
              researches={_researches}
              onAddResearch={onAddResearch}
              onUpdateResearch={onUpdateResearch}
              onDeleteResearch={onDeleteResearch}
              auditLogs={auditLogs}
              onLogAudit={appendAuditLog}
            />
          </ErrorBoundary>
        )}
        </Suspense>

      </div>
    </div>
  );
};
