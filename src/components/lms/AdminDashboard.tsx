import React, { useState, useEffect } from 'react';
import { 
  ShieldAlert, 
  Users, 
  CheckCircle2, 
  FileCheck2, 
  Check, 
  X, 
  Award, 
  Download, 
  Upload,
  Layers, 
  Search,
  ExternalLink,
  Database,
  FileText,
  Plus,
  Edit,
  Trash2,
  Archive,
  RotateCcw,
  Mail,
  Loader2,
  BookOpen
} from 'lucide-react';
import { 
  MockPendingEnrollment, 
  MockAuditLogItem, 
  MockCertificateRequest
} from '../../data/mockData';
import { ResearchPaper, UserRole } from '../../types';
import { sanitizeUrl } from '../../utils/security';
import { exportPlatformData, validateRestorePackage } from '../../services/backupService';
import { AddResearchModal } from '../AddResearchModal';
import { EditResearchModal } from '../EditResearchModal';
import { ConfirmModal } from '../ConfirmModal';
import { Pagination } from '../Pagination';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../services/firebaseConfig';
import { collection, getDocs, setDoc, doc, onSnapshot, updateDoc, deleteDoc, query, orderBy } from 'firebase/firestore';

interface ContactMessageItem {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
  status: 'pending' | 'reviewed';
}

export interface AdminDashboardProps {
  isDataLoading?: boolean;
  enrollments?: MockPendingEnrollment[];
  onApproveEnrollment?: (id: string) => void;
  onRejectEnrollment?: (id: string) => void;
  onArchiveEnrollment?: (id: string) => void;
  onDeleteEnrollment?: (id: string) => void;
  onArchiveAllProcessed?: () => void;
  certRequests?: MockCertificateRequest[];
  onUpdateCertificate?: (
    id: string,
    status: 'pending' | 'processing' | 'issued' | 'rejected',
    code?: string,
    pdfUrl?: string,
    notes?: string
  ) => void;
  onIssueCertificate?: (id: string, code: string, pdfUrl: string) => void;
  researches?: ResearchPaper[];
  onAddResearch?: (paper: ResearchPaper) => void;
  onUpdateResearch?: (paper: ResearchPaper) => void;
  onDeleteResearch?: (id: string) => void;
  auditLogs?: MockAuditLogItem[];
  onLogAudit?: (action: string, details: string) => void;
  usersList?: Array<{ uid: string; name: string; email: string; university: string; role: UserRole; status: 'active' | 'suspended' }>;
  onUpdateUserRole?: (uid: string, nextRole: UserRole) => void;
  onToggleUserStatus?: (uid: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  isDataLoading = false,
  enrollments: propEnrollments,
  onApproveEnrollment,
  onRejectEnrollment,
  onArchiveEnrollment,
  onDeleteEnrollment,
  onArchiveAllProcessed,
  certRequests: propCertRequests,
  onUpdateCertificate,
  onIssueCertificate,
  researches = [],
  onAddResearch,
  onUpdateResearch,
  onDeleteResearch,
  auditLogs: propAuditLogs,
  onLogAudit,
  usersList: propUsersList,
  onUpdateUserRole,
  onToggleUserStatus,
}) => {
  const { showSuccess, showError, showWarning, showInfo } = useToast();
  const [activeTab, setActiveTab] = useState<'overview' | 'enrollments' | 'users' | 'certificates' | 'researches' | 'messages' | 'audit_logs' | 'backup'>('enrollments');
  const [contactMessages, setContactMessages] = useState<ContactMessageItem[]>([]);
  const [messagesLoading, setMessagesLoading] = useState<boolean>(false);
  const [dryRunResult, setDryRunResult] = useState<{ isValid: boolean; report: string[] } | null>(null);
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    variant?: 'danger' | 'warning';
    onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', onConfirm: () => {} });

  // البحث والترقيم في الجداول الطويلة (M-06, M-07)
  const ADMIN_PAGE_SIZE = 12;
  const [enrollSearch, setEnrollSearch] = useState('');
  const [enrollPage, setEnrollPage] = useState(1);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [usersPage, setUsersPage] = useState(1);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  // إدارة الأبحاث المنشورة
  const [isAddResearchOpen, setIsAddResearchOpen] = useState(false);
  const [editingResearch, setEditingResearch] = useState<ResearchPaper | null>(null);
  const [researchSearch, setResearchSearch] = useState('');
  const [selectedResearchField, setSelectedResearchField] = useState('all');

  const filteredResearches = researches.filter((paper) => {
    const matchesField = selectedResearchField === 'all' || paper.field === selectedResearchField;
    const matchesSearch =
      paper.title.toLowerCase().includes(researchSearch.toLowerCase()) ||
      paper.journal.toLowerCase().includes(researchSearch.toLowerCase()) ||
      paper.authors.some((author) => author.toLowerCase().includes(researchSearch.toLowerCase()));
    return matchesField && matchesSearch;
  });

  // بيانات وفلاتر طلبات الالتحاق
  const [localEnrollments, setLocalEnrollments] = useState<MockPendingEnrollment[]>([]);
  const enrollments = propEnrollments || localEnrollments;
  const [enrollFilter, setEnrollFilter] = useState<'all' | 'active' | 'pending' | 'approved' | 'rejected' | 'archived'>('active');

  const filteredEnrollments = enrollments.filter((enr) => {
    const matchesFilter =
      enrollFilter === 'active'
        ? enr.status !== 'archived'
        : enrollFilter === 'all'
        ? true
        : enr.status === enrollFilter;
    const q = enrollSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (enr.studentName || '').toLowerCase().includes(q) ||
      (enr.studentEmail || '').toLowerCase().includes(q) ||
      (enr.university || '').toLowerCase().includes(q) ||
      (enr.courseTitle || '').toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });
  const paginatedEnrollments = filteredEnrollments.slice(
    (enrollPage - 1) * ADMIN_PAGE_SIZE,
    enrollPage * ADMIN_PAGE_SIZE
  );

  // بيانات سجل التدقيق
  const [localAuditLogs] = useState<MockAuditLogItem[]>([]);
  const auditLogs = propAuditLogs || localAuditLogs;

  // بيانات وإدارة طلبات الشهادات الأكاديمية
  const [localCertRequests, setLocalCertRequests] = useState<MockCertificateRequest[]>([]);
  const certRequests = propCertRequests || localCertRequests;

  const [certFilter, setCertFilter] = useState<'all' | 'pending' | 'processing' | 'issued' | 'rejected'>('all');
  const [certSearch, setCertSearch] = useState('');
  const [selectedCertForManage, setSelectedCertForManage] = useState<MockCertificateRequest | null>(null);
  const [certStatusInput, setCertStatusInput] = useState<'pending' | 'processing' | 'issued' | 'rejected'>('issued');
  const [certCodeInput, setCertCodeInput] = useState('');
  const [certPdfUrlInput, setCertPdfUrlInput] = useState('');
  const [certNotesInput, setCertNotesInput] = useState('');

  // إدارة المستخدمين والصلاحيات
  const [localUsersList, setLocalUsersList] = useState<Array<{ uid: string; name: string; email: string; university: string; role: UserRole; status: 'active' | 'suspended' }>>(() => {
    try {
      const saved = localStorage.getItem('asira_users');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const snap = await getDocs(collection(db, 'users'));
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
          setLocalUsersList((prev) => {
            const map = new Map();
            prev.forEach((u) => map.set(u.uid, u));
            loaded.forEach((u) => map.set(u.uid, { ...map.get(u.uid), ...u }));
            const merged = Array.from(map.values());
            try {
              localStorage.setItem('asira_users', JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      } catch (err) {
        console.info('[AdminDashboard] Firestore sync fallback to localStorage:', err);
      }
    };
    fetchUsers();
  }, []);

  // اشتراك حي لرسائل التواصل والاستفسارات من Firestore (H-05)
  useEffect(() => {
    setMessagesLoading(true);
    const msgsQuery = query(collection(db, 'contactMessages'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      msgsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ContactMessageItem));
        setContactMessages(list);
        setMessagesLoading(false);
      },
      (err) => {
        console.info('[AdminDashboard] Contact messages listener fallback:', err.message);
        setMessagesLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleMarkMessageReviewed = async (id: string) => {
    try {
      await updateDoc(doc(db, 'contactMessages', id), { status: 'reviewed' });
      showSuccess('تم تعليم الرسالة كمراجعة.');
      onLogAudit?.('مراجعة رسالة تواصل', `تم اعتماد مراجعة رسالة الاستفسار رقم ${id}`);
    } catch {
      showError('تعذر تحديث حالة الرسالة في الخادم.');
    }
  };

  const handleDeleteContactMessage = (id: string) => {
    setConfirmState({
      isOpen: true,
      title: 'تأكيد حذف رسالة التواصل',
      message: 'هل أنت متأكد من حذف رسالة التواصل هذه نهائياً من قاعدة البيانات؟ لا يمكن التراجع عن هذا الإجراء.',
      confirmLabel: 'حذف نهائي',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'contactMessages', id));
          showInfo('تم حذف رسالة التواصل.');
          onLogAudit?.('حذف رسالة تواصل', `تم حذف رسالة الاستفسار رقم ${id}`);
        } catch {
          showError('تعذر حذف الرسالة من الخادم.');
        }
      },
    });
  };

  useEffect(() => {
    if (propUsersList && propUsersList.length > 0) {
      setLocalUsersList(propUsersList);
    }
  }, [propUsersList]);

  const usersList = propUsersList && propUsersList.length > 0 ? propUsersList : localUsersList;

  // أرشفة طلب التحاق
  const handleArchive = (id: string) => {
    if (onArchiveEnrollment) {
      onArchiveEnrollment(id);
    } else {
      setLocalEnrollments((prev) =>
        prev.map((e) => (e.id === id ? { ...e, status: 'archived', archivedAt: new Date().toISOString() } : e))
      );
    }
    const target = enrollments.find((e) => e.id === id);
    if (onLogAudit && target) {
      onLogAudit('أرشفة طلب التحاق', `تم أرشفة طلب الطالب (${target.studentName}) لكورس: ${target.courseTitle}`);
    }
  };

  // حذف طلب التحاق نهائياً
  const handleDelete = (id: string) => {
    const target = enrollments.find((e) => e.id === id);
    setConfirmState({
      isOpen: true,
      title: 'تأكيد حذف طلب الالتحاق',
      message: `هل أنت متأكد من حذف طلب الطالب (${target?.studentName || ''}) نهائياً؟`,
      confirmLabel: 'حذف نهائي',
      variant: 'danger',
      onConfirm: () => {
        if (onDeleteEnrollment) {
          onDeleteEnrollment(id);
        } else {
          setLocalEnrollments((prev) => prev.filter((e) => e.id !== id));
        }
        if (onLogAudit && target) {
          onLogAudit('حذف طلب التحاق', `تم حذف طلب الطالب (${target.studentName}) نهائياً`);
        }
      },
    });
  };

  // أرشفة كافة الطلبات المنتهية (المقبولة والمرفوضة)
  const handleArchiveAll = () => {
    setConfirmState({
      isOpen: true,
      title: 'أرشفة كافة الطلبات المعالجة',
      message: 'هل تريد أرشفة كافة طلبات الالتحاق المقبولة والمرفوضة ونقلها إلى سجل الأرشيف؟',
      confirmLabel: 'تأكيد الأرشفة',
      variant: 'warning',
      onConfirm: () => {
        if (onArchiveAllProcessed) {
          onArchiveAllProcessed();
        } else {
          setLocalEnrollments((prev) =>
            prev.map((e) => {
              if (e.status === 'approved' || e.status === 'rejected') {
                return { ...e, status: 'archived', archivedAt: new Date().toISOString() };
              }
              return e;
            })
          );
        }
        if (onLogAudit) {
          onLogAudit('أرشفة مجمعة', 'تم أرشفة جميع طلبات الالتحاق المعالجة بنجاح');
        }
      },
    });
  };

  // الموافقة على طلب الالتحاق
  const handleApprove = (id: string) => {
    const target = enrollments.find((e) => e.id === id);
    if (onApproveEnrollment) {
      onApproveEnrollment(id);
    } else {
      setLocalEnrollments((prev) => prev.map((e) => e.id === id ? { ...e, status: 'approved' } : e));
    }

    if (onLogAudit && target) {
      onLogAudit('قبول طلب التحاق', `الموافقة على التحاق الطالب (${target.studentName}) بكورس: ${target.courseTitle}`);
    }
  };

  // رفض طلب الالتحاق
  const handleReject = (id: string) => {
    const target = enrollments.find((e) => e.id === id);
    if (onRejectEnrollment) {
      onRejectEnrollment(id);
    } else {
      setLocalEnrollments((prev) => prev.map((e) => e.id === id ? { ...e, status: 'rejected' } : e));
    }

    if (onLogAudit && target) {
      onLogAudit('رفض طلب التحاق', `رفض طلب التحاق الطالب (${target.studentName}) بكورس: ${target.courseTitle}`);
    }
  };

  // فتح نافذة إدارة وتحديث حالة الشهادة ورفع الرابط
  const openManageCertModal = (req: MockCertificateRequest) => {
    setSelectedCertForManage(req);
    setCertStatusInput(req.status || 'pending');
    setCertCodeInput(req.verificationCode || `ASIRA-2026-${Math.floor(1000 + Math.random() * 9000)}`);
    setCertPdfUrlInput(req.signedPdfUrl || '');
    setCertNotesInput(req.adminNotes || '');
  };

  // حفظ التعديلات على حالة الشهادة ورابط الـ PDF الموقع
  const handleSaveCertStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCertForManage) return;

    if (onUpdateCertificate) {
      onUpdateCertificate(
        selectedCertForManage.id,
        certStatusInput,
        certCodeInput,
        certStatusInput === 'issued' ? certPdfUrlInput : undefined,
        certNotesInput
      );
    } else if (onIssueCertificate && certStatusInput === 'issued') {
      onIssueCertificate(selectedCertForManage.id, certCodeInput, certPdfUrlInput);
    } else {
      setLocalCertRequests((prev) =>
        prev.map((c) =>
          c.id === selectedCertForManage.id
            ? {
                ...c,
                status: certStatusInput,
                verificationCode: certCodeInput,
                signedPdfUrl: certStatusInput === 'issued' ? certPdfUrlInput : c.signedPdfUrl,
                adminNotes: certNotesInput,
                issuedAt: certStatusInput === 'issued' ? new Date().toISOString().split('T')[0] : c.issuedAt,
              }
            : c
        )
      );
    }

    if (onLogAudit) {
      const statusTitle =
        certStatusInput === 'issued'
          ? 'اعتماد وتوقيع شهادة ورفع رابط PDF'
          : certStatusInput === 'processing'
          ? 'تحويل إلى جاري التجهيز خارج المنصة'
          : certStatusInput === 'rejected'
          ? 'رفض طلب الشهادة الأكاديمية'
          : 'تحديث حالة الشهادة إلى قيد التدقيق';

      onLogAudit(
        statusTitle,
        `تم تحديث شهادة الطالب (${selectedCertForManage.studentName}) لكورس (${selectedCertForManage.courseTitle}) إلى حالة: [${certStatusInput}] برمز: ${certCodeInput}`
      );
    }

    setSelectedCertForManage(null);
  };

  // تغيير سريع للحالة من الجدول
  const handleQuickStatusChange = (req: MockCertificateRequest, newStatus: 'processing' | 'issued') => {
    if (newStatus === 'issued') {
      openManageCertModal(req);
      setCertStatusInput('issued');
      return;
    }

    if (onUpdateCertificate) {
      onUpdateCertificate(
        req.id,
        newStatus,
        req.verificationCode || `ASIRA-2026-${Math.floor(1000 + Math.random() * 9000)}`,
        req.signedPdfUrl,
        'جاري إعداد وثيقة الشهادة وتوقيعها من الإدارة الأكاديمية والعمادة'
      );
    } else {
      setLocalCertRequests((prev) =>
        prev.map((c) =>
          c.id === req.id
            ? {
                ...c,
                status: newStatus,
                verificationCode: c.verificationCode || `ASIRA-2026-${Math.floor(1000 + Math.random() * 9000)}`,
                adminNotes: 'جاري إعداد وثيقة الشهادة وتوقيعها من الإدارة الأكاديمية والعمادة',
              }
            : c
        )
      );
    }

    if (onLogAudit) {
      onLogAudit(
        'تحديث مرحلة الشهادة',
        `تم تحويل طلب الطالب (${req.studentName}) إلى: جاري التجهيز والتوقيع خارج المنصة من قِبل العميد.`
      );
    }
  };


  // تغيير دور المستخدم
  const handleRoleChange = async (uid: string, nextRole: UserRole) => {
    if (onUpdateUserRole) {
      onUpdateUserRole(uid, nextRole);
    } else {
      try {
        await setDoc(
          doc(db, 'users', uid),
          { role: nextRole, updatedAt: new Date().toISOString() },
          { merge: true }
        );
        showSuccess('تم تحديث صلاحية المستخدم بنجاح.');
      } catch (err) {
        console.warn('[AdminDashboard] Cloud role update failed:', err);
        showError('تعذر حفظ الصلاحية في الخادم السحابي.');
      }
    }

    setLocalUsersList((prev) => {
      const next = prev.map((u) => (u.uid === uid ? { ...u, role: nextRole } : u));
      try {
        localStorage.setItem('asira_users', JSON.stringify(next));
      } catch {}
      return next;
    });

    const target = usersList.find((u) => u.uid === uid);
    if (onLogAudit && target) {
      onLogAudit('تعديل صلاحية مستخدم', `تم تغيير دور المستخدم (${target.name}) من ${target.role} إلى ${nextRole}`);
    }
  };

  // تجميد/تنشيط الحساب
  const toggleUserStatus = async (uid: string) => {
    const existing = usersList.find((u) => u.uid === uid);
    const nextStatus: 'active' | 'suspended' = existing?.status === 'active' ? 'suspended' : 'active';
    if (onToggleUserStatus) {
      onToggleUserStatus(uid);
    } else {
      try {
        await setDoc(
          doc(db, 'users', uid),
          { accountStatus: nextStatus, updatedAt: new Date().toISOString() },
          { merge: true }
        );
        showSuccess(nextStatus === 'active' ? 'تم تنشيط حساب المستخدم.' : 'تم تجميد حساب المستخدم.');
      } catch {
        showError('تعذر تحديث حالة الحساب في الخادم.');
      }
    }

    setLocalUsersList((prev) => {
      const next = prev.map((u) => {
        if (u.uid === uid) {
          return { ...u, status: nextStatus };
        }
        return u;
      });
      try {
        localStorage.setItem('asira_users', JSON.stringify(next));
      } catch {}
      return next;
    });

    const target = usersList.find((u) => u.uid === uid);
    if (onLogAudit && target) {
      onLogAudit('تعديل حالة حساب مستخدم', `تم تغيير حالة حساب (${target.name}) إلى ${nextStatus === 'active' ? 'نشط' : 'مجمّد'}`);
    }
  };

  const pendingCount = enrollments.filter((e) => e.status === 'pending').length;
  const pendingMessagesCount = contactMessages.filter((m) => m.status === 'pending').length;

  return (
    <div>
      {isDataLoading && (
        <div
          className="alert-box alert-box-info"
          style={{
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            fontSize: '0.88rem',
            fontWeight: 600,
          }}
        >
          <Loader2 size={16} className="animate-spin" />
          <span>جاري مزامنة بيانات الإدارة من الخادم السحابي...</span>
        </div>
      )}
      {/* شريط تبويبات الإدارة العليا */}
      <div className="lms-tabs-bar">
        <button
          onClick={() => setActiveTab('overview')}
          className={`btn lms-tab-btn ${activeTab === 'overview' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <Layers size={16} />
          <span>الإحصائيات والمؤشرات</span>
        </button>

        <button
          onClick={() => setActiveTab('enrollments')}
          className={`btn lms-tab-btn ${activeTab === 'enrollments' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <Users size={16} />
          <span>طلبات الالتحاق بالكورسات ({pendingCount > 0 ? `${pendingCount} معلق` : 'الكل'})</span>
        </button>

        <button
          onClick={() => setActiveTab('users')}
          className={`btn lms-tab-btn ${activeTab === 'users' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <ShieldAlert size={16} />
          <span>إدارة المستخدمين والصلاحيات ({usersList.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('certificates')}
          className={`btn lms-tab-btn ${activeTab === 'certificates' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <Award size={16} />
          <span>اعتماد وتوقيع الشهادات</span>
        </button>

        <button
          onClick={() => setActiveTab('researches')}
          className={`btn lms-tab-btn ${activeTab === 'researches' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <FileText size={16} />
          <span>الأبحاث المنشورة ({researches.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('messages')}
          className={`btn lms-tab-btn ${activeTab === 'messages' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <Mail size={16} />
          <span>رسائل التواصل ({pendingMessagesCount > 0 ? `${pendingMessagesCount} جديد` : contactMessages.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('audit_logs')}
          className={`btn lms-tab-btn ${activeTab === 'audit_logs' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <FileCheck2 size={16} />
          <span>سجل التدقيق الأكاديمي ({auditLogs.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('backup')}
          className={`btn lms-tab-btn ${activeTab === 'backup' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <Database size={16} />
          <span>النسخ الاحتياطي والترحيل</span>
        </button>
      </div>

      {/* 1. تبويب: الإحصائيات والمؤشرات المباشرة */}
      {activeTab === 'overview' && (() => {
        const studentUsersCount = usersList.filter((u) => u.role === 'student').length;
        const instructorUsersCount = usersList.filter((u) => u.role === 'instructor').length;
        const adminUsersCount = usersList.filter((u) => u.role === 'admin').length;
        const activeUsersCount = usersList.filter((u) => u.status === 'active').length;

        const approvedEnrollmentsCount = enrollments.filter((e) => e.status === 'approved').length;
        const rejectedEnrollmentsCount = enrollments.filter((e) => e.status === 'rejected').length;

        const issuedCertsCount = certRequests.filter((c) => c.status === 'issued').length;
        const pendingCertsCount = certRequests.filter((c) => c.status === 'pending' || c.status === 'processing').length;
        const rejectedCertsCount = certRequests.filter((c) => c.status === 'rejected').length;

        const courseStatsMap = new Map<string, { title: string; approved: number; pending: number; total: number }>();
        enrollments.forEach((e) => {
          if (e.status === 'archived') return;
          const key = e.courseId || e.courseTitle || 'other';
          const prev = courseStatsMap.get(key) || { title: e.courseTitle || e.courseId || 'دورة أكاديمية', approved: 0, pending: 0, total: 0 };
          if (e.status === 'approved') prev.approved += 1;
          else if (e.status === 'pending') prev.pending += 1;
          prev.total += 1;
          courseStatsMap.set(key, prev);
        });
        const courseStats = Array.from(courseStatsMap.values()).sort((a, b) => b.total - a.total);
        const maxCourseTotal = Math.max(1, ...courseStats.map((c) => c.total));
        const totalUsersSafe = Math.max(1, usersList.length);

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* بطاقات المؤشرات الرئيسية الحية */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div
                className="card"
                onClick={() => setActiveTab('users')}
                style={{ cursor: 'pointer', borderTop: '3px solid var(--primary-600)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>إجمالي المستخدمين بالمنصة</span>
                  <Users size={18} color="var(--primary-600)" />
                </div>
                <div style={{ fontSize: '1.85rem', fontWeight: 900, color: 'var(--text-main)', marginTop: '0.35rem' }}>
                  {usersList.length} مستخدم
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--accent-emerald)', marginTop: '0.35rem' }}>
                  نشط: {activeUsersCount} • طلاب: {studentUsersCount} • مشرفين: {instructorUsersCount}
                </div>
              </div>

              <div
                className="card"
                onClick={() => setActiveTab('enrollments')}
                style={{ cursor: 'pointer', borderTop: '3px solid #f59e0b' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>الالتحاقات بالدورات</span>
                  <BookOpen size={18} color="#f59e0b" />
                </div>
                <div style={{ fontSize: '1.85rem', fontWeight: 900, color: 'var(--text-main)', marginTop: '0.35rem' }}>
                  {approvedEnrollmentsCount} مقبول
                </div>
                <div style={{ fontSize: '0.8rem', color: pendingCount > 0 ? '#f59e0b' : 'var(--text-muted)', marginTop: '0.35rem', fontWeight: pendingCount > 0 ? 700 : 400 }}>
                  {pendingCount > 0 ? `⏳ ${pendingCount} طلب بانتظار المراجعة` : 'لا توجد طلبات معلقة'} • مرفوض: {rejectedEnrollmentsCount}
                </div>
              </div>

              <div
                className="card"
                onClick={() => setActiveTab('certificates')}
                style={{ cursor: 'pointer', borderTop: '3px solid #10b981' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>الشهادات الأكاديمية</span>
                  <Award size={18} color="#10b981" />
                </div>
                <div style={{ fontSize: '1.85rem', fontWeight: 900, color: '#10b981', marginTop: '0.35rem' }}>
                  {issuedCertsCount} صادرة
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                  بانتظار الاعتماد: {pendingCertsCount} • مرفوض: {rejectedCertsCount}
                </div>
              </div>

              <div
                className="card"
                onClick={() => setActiveTab(pendingMessagesCount > 0 ? 'messages' : 'researches')}
                style={{ cursor: 'pointer', borderTop: '3px solid #6366f1' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>الأبحاث ورسائل التواصل</span>
                  <FileText size={18} color="#6366f1" />
                </div>
                <div style={{ fontSize: '1.85rem', fontWeight: 900, color: 'var(--primary-600)', marginTop: '0.35rem' }}>
                  {researches.length} بحث منشور
                </div>
                <div style={{ fontSize: '0.8rem', color: pendingMessagesCount > 0 ? '#ef4444' : 'var(--text-muted)', marginTop: '0.35rem', fontWeight: pendingMessagesCount > 0 ? 700 : 400 }}>
                  رسائل جديدة: {pendingMessagesCount} من أصل {contactMessages.length}
                </div>
              </div>
            </div>

            {/* إحصائيات تفصيلية: توزيع الصلاحيات + توزيع الالتحاقات حسب الكورس */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.25rem' }}>
              {/* توزيع الالتحاقات حسب الكورس */}
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0 }}>إقبال الطلاب حسب الكورس</h3>
                  <button onClick={() => setActiveTab('enrollments')} className="btn btn-ghost" style={{ fontSize: '0.78rem', padding: '0.25rem 0.6rem' }}>
                    إدارة الطلبات
                  </button>
                </div>
                {courseStats.length === 0 ? (
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0 }}>
                    لا توجد طلبات التحاق مسجلة بعد لعرض إحصائياتها.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {courseStats.slice(0, 6).map((cs) => (
                      <div key={cs.title}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem', marginBottom: '0.3rem', gap: '0.5rem' }}>
                          <strong style={{ color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cs.title}</strong>
                          <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                            {cs.approved} مقبول {cs.pending > 0 ? `• ${cs.pending} معلق` : ''}
                          </span>
                        </div>
                        <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'var(--bg-subtle)', overflow: 'hidden', display: 'flex' }}>
                          <div style={{ width: `${(cs.approved / maxCourseTotal) * 100}%`, background: '#10b981' }} />
                          <div style={{ width: `${(cs.pending / maxCourseTotal) * 100}%`, background: '#f59e0b' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* توزيع الصلاحيات وحالة الحسابات */}
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0 }}>توزيع الأدوار والصلاحيات</h3>
                  <button onClick={() => setActiveTab('users')} className="btn btn-ghost" style={{ fontSize: '0.78rem', padding: '0.25rem 0.6rem' }}>
                    إدارة المستخدمين
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '0.3rem' }}>
                      <span>الطلاب (Students)</span>
                      <strong>{studentUsersCount} ({Math.round((studentUsersCount / totalUsersSafe) * 100)}%)</strong>
                    </div>
                    <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                      <div style={{ width: `${(studentUsersCount / totalUsersSafe) * 100}%`, height: '100%', background: 'var(--primary-600)' }} />
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '0.3rem' }}>
                      <span>المشرفون الأكاديميون (Instructors)</span>
                      <strong>{instructorUsersCount} ({Math.round((instructorUsersCount / totalUsersSafe) * 100)}%)</strong>
                    </div>
                    <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                      <div style={{ width: `${(instructorUsersCount / totalUsersSafe) * 100}%`, height: '100%', background: '#10b981' }} />
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '0.3rem' }}>
                      <span>المدراء العامون (Admins)</span>
                      <strong>{adminUsersCount} ({Math.round((adminUsersCount / totalUsersSafe) * 100)}%)</strong>
                    </div>
                    <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                      <div style={{ width: `${(adminUsersCount / totalUsersSafe) * 100}%`, height: '100%', background: '#f59e0b' }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* أحدث النشاطات في سجل التدقيق */}
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0 }}>أحدث النشاطات في المنصة</h3>
                <button onClick={() => setActiveTab('audit_logs')} className="btn btn-outline" style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}>
                  عرض سجل التدقيق الكامل ({auditLogs.length})
                </button>
              </div>
              {auditLogs.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0 }}>
                  لا توجد عمليات مسجلة في سجل التدقيق حتى الآن.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {auditLogs.slice(0, 5).map((log) => (
                    <div
                      key={log.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        padding: '0.65rem 0.85rem',
                        background: 'var(--bg-subtle)',
                        borderRadius: 'var(--radius-md)',
                        fontSize: '0.84rem',
                      }}
                    >
                      <div>
                        <strong style={{ color: 'var(--text-main)' }}>{log.action}</strong>
                        <span style={{ color: 'var(--text-muted)', marginRight: '0.5rem' }}>— {log.details}</span>
                      </div>
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {log.actorName} • {log.timestamp ? log.timestamp.split('T')[0] : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 2. تبويب: إدارة طلبات الالتحاق المعلقة بالكورسات */}
      {activeTab === 'enrollments' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>
                طلبات الالتحاق بالكورسات الأكاديمية
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                راجع طلبات الطلاب للالتحاق بالكورسات، اعتمد القبول أو الرفض، وقم بأرشفة أو حذف الطلبات المعالجة للحفاظ على ترتيب السجلات.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="badge badge-gold">
                {pendingCount} طلبات بانتظار الاعتماد
              </span>
              <button
                onClick={handleArchiveAll}
                className="btn btn-outline"
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                title="أرشفة كافة الطلبات المقبولة والمرفوضة لعدم شغل الجدول"
              >
                <Archive size={14} />
                <span>أرشفة الطلبات المعالجة</span>
              </button>
            </div>
          </div>

          {/* شريط البحث وفلاتر تصنيف الطلبات */}
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
            <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '340px' }}>
              <Search size={15} style={{ position: 'absolute', right: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={enrollSearch}
                onChange={(e) => {
                  setEnrollSearch(e.target.value);
                  setEnrollPage(1);
                }}
                placeholder="ابحث باسم الطالب، البريد، الجامعة أو الكورس..."
                style={{ width: '100%', padding: '0.5rem 2.2rem 0.5rem 0.75rem', borderRadius: 'var(--radius-md)' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
            <button
              onClick={() => { setEnrollFilter('active'); setEnrollPage(1); }}
              className={`btn ${enrollFilter === 'active' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
            >
              الطلبات النشطة ({enrollments.filter((e) => e.status !== 'archived').length})
            </button>
            <button
              onClick={() => { setEnrollFilter('pending'); setEnrollPage(1); }}
              className={`btn ${enrollFilter === 'pending' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
            >
              قيد المراجعة ({enrollments.filter((e) => e.status === 'pending').length})
            </button>
            <button
              onClick={() => { setEnrollFilter('approved'); setEnrollPage(1); }}
              className={`btn ${enrollFilter === 'approved' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
            >
              المقبولون ({enrollments.filter((e) => e.status === 'approved').length})
            </button>
            <button
              onClick={() => { setEnrollFilter('rejected'); setEnrollPage(1); }}
              className={`btn ${enrollFilter === 'rejected' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
            >
              المرفوضون ({enrollments.filter((e) => e.status === 'rejected').length})
            </button>
            <button
              onClick={() => { setEnrollFilter('archived'); setEnrollPage(1); }}
              className={`btn ${enrollFilter === 'archived' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
            >
              الأرشيف ({enrollments.filter((e) => e.status === 'archived').length})
            </button>
            <button
              onClick={() => setEnrollFilter('all')}
              className={`btn ${enrollFilter === 'all' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
            >
              الكل ({enrollments.length})
            </button>
          </div>

          <div className="table-responsive">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)', borderBottom: '2px solid var(--border-color)' }}>
                  <th style={{ padding: '0.85rem' }}>اسم الطالب</th>
                  <th style={{ padding: '0.85rem' }}>الجامعة والتخصص</th>
                  <th style={{ padding: '0.85rem' }}>المستوى الدراسي</th>
                  <th style={{ padding: '0.85rem' }}>الكورس المطلوب</th>
                  <th style={{ padding: '0.85rem' }}>تاريخ الطلب</th>
                  <th style={{ padding: '0.85rem' }}>الحالة</th>
                  <th style={{ padding: '0.85rem' }}>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredEnrollments.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
                      لا توجد طلبات مطابقة لهذا الفلتر حالياً
                    </td>
                  </tr>
                ) : (
                  paginatedEnrollments.map((enr) => (
                    <tr key={enr.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.85rem' }}>
                        <strong style={{ display: 'block', color: 'var(--text-main)' }}>{enr.studentName}</strong>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{enr.studentEmail}</span>
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        <strong style={{ display: 'block' }}>{enr.university}</strong>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{enr.specialty}</span>
                      </td>
                      <td style={{ padding: '0.85rem', fontSize: '0.85rem' }}>
                        {enr.academicLevel}
                      </td>
                      <td style={{ padding: '0.85rem', fontSize: '0.85rem', fontWeight: 700 }}>
                        {enr.courseTitle}
                      </td>
                      <td style={{ padding: '0.85rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        {enr.requestedAt}
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        {enr.status === 'approved' && <span className="badge badge-emerald">مقبول (Approved)</span>}
                        {enr.status === 'rejected' && <span className="badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>مرفوض</span>}
                        {enr.status === 'pending' && <span className="badge badge-gold">معلق (Pending)</span>}
                        {enr.status === 'archived' && <span className="badge" style={{ background: '#f1f5f9', color: '#64748b' }}>مؤرشف 📦</span>}
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        {enr.status === 'pending' ? (
                          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                            <button
                              onClick={() => handleApprove(enr.id)}
                              className="btn btn-accent"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}
                            >
                              <Check size={14} />
                              <span>قبول</span>
                            </button>
                            <button
                              onClick={() => handleReject(enr.id)}
                              className="btn btn-outline"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem', color: '#ef4444' }}
                            >
                              <X size={14} />
                              <span>رفض</span>
                            </button>
                            <button
                              onClick={() => handleDelete(enr.id)}
                              className="btn btn-ghost"
                              style={{ padding: '0.35rem', color: '#ef4444' }}
                              title="حذف الطلب نهائياً"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ) : enr.status === 'archived' ? (
                          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                            <button
                              onClick={() => handleApprove(enr.id)}
                              className="btn btn-outline"
                              style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem' }}
                              title="استعادة واعتماد"
                            >
                              <RotateCcw size={13} />
                              <span>استعادة</span>
                            </button>
                            <button
                              onClick={() => handleDelete(enr.id)}
                              className="btn btn-ghost"
                              style={{ padding: '0.3rem', color: '#ef4444' }}
                              title="حذف نهائي من الأرشيف"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {enr.status === 'rejected' ? (
                              <button
                                onClick={() => handleApprove(enr.id)}
                                className="btn btn-outline"
                                style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', color: 'var(--accent-emerald)', borderColor: 'var(--accent-emerald)' }}
                                title="إعادة قبول واعتماد الطالب في المقرر"
                              >
                                <Check size={13} />
                                <span>إعادة قبول</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => handleReject(enr.id)}
                                className="btn btn-ghost"
                                style={{ padding: '0.2rem 0.45rem', fontSize: '0.75rem', color: '#ef4444' }}
                                title="إلغاء الاعتماد وتحويله لمرفوض"
                              >
                                إلغاء
                              </button>
                            )}
                            <button
                              onClick={() => handleArchive(enr.id)}
                              className="btn btn-ghost"
                              style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}
                              title="أرشفة الطلب"
                            >
                              <Archive size={13} />
                              <span>أرشفة</span>
                            </button>
                            <button
                              onClick={() => handleDelete(enr.id)}
                              className="btn btn-ghost"
                              style={{ padding: '0.25rem', color: '#ef4444' }}
                              title="حذف الطلب نهائياً"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={enrollPage}
            totalItems={filteredEnrollments.length}
            pageSize={ADMIN_PAGE_SIZE}
            onPageChange={setEnrollPage}
          />
        </div>
      )}

      {/* 3. تبويب: إدارة حسابات المستخدمين والصلاحيات */}
      {activeTab === 'users' && (() => {
        const filteredUsers = usersList.filter((u) => {
          const matchesRole = userRoleFilter === 'all' || u.role === userRoleFilter;
          const q = userSearch.trim().toLowerCase();
          const matchesSearch =
            !q ||
            (u.name || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q) ||
            (u.university || '').toLowerCase().includes(q);
          return matchesRole && matchesSearch;
        });
        const paginatedUsers = filteredUsers.slice(
          (usersPage - 1) * ADMIN_PAGE_SIZE,
          usersPage * ADMIN_PAGE_SIZE
        );

        return (
        <div className="card">
          <div style={{ marginBottom: '1.25rem' }}>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>
              إدارة مستخدمي المنصة وتوزيع الصلاحيات (Role-Based Access)
            </h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              التحكم في أدوار المستخدمين وتعيين المدرسين وإدارة حسابات الطلاب مع حماية كاملة ضد التصعيد غير المصرح به.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1.25rem' }}>
            <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '340px' }}>
              <Search size={15} style={{ position: 'absolute', right: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUsersPage(1);
                }}
                placeholder="ابحث بالاسم، البريد أو الجامعة..."
                style={{ width: '100%', padding: '0.5rem 2.2rem 0.5rem 0.75rem', borderRadius: 'var(--radius-md)' }}
              />
            </div>

            <select
              value={userRoleFilter}
              onChange={(e) => {
                setUserRoleFilter(e.target.value as 'all' | UserRole);
                setUsersPage(1);
              }}
              style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)' }}
            >
              <option value="all">كل الأدوار ({usersList.length})</option>
              <option value="student">الطلاب ({usersList.filter((u) => u.role === 'student').length})</option>
              <option value="instructor">المدرسون ({usersList.filter((u) => u.role === 'instructor').length})</option>
              <option value="admin">المدراء ({usersList.filter((u) => u.role === 'admin').length})</option>
            </select>
          </div>

          <div className="table-responsive">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)', borderBottom: '2px solid var(--border-color)' }}>
                  <th style={{ padding: '0.85rem' }}>الاسم والبريد</th>
                  <th style={{ padding: '0.85rem' }}>الجهة / الجامعة</th>
                  <th style={{ padding: '0.85rem' }}>الدور الحالي</th>
                  <th style={{ padding: '0.85rem' }}>حالة الحساب</th>
                  <th style={{ padding: '0.85rem' }}>تغيير الصلاحية</th>
                  <th style={{ padding: '0.85rem' }}>إجراء الحساب</th>
                </tr>
              </thead>
              <tbody>
                {paginatedUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
                      لا توجد حسابات مطابقة للبحث
                    </td>
                  </tr>
                ) : (
                  paginatedUsers.map((user) => (
                    <tr key={user.uid} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.85rem' }}>
                        <strong style={{ display: 'block', color: 'var(--text-main)' }}>{user.name}</strong>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{user.email}</span>
                      </td>
                      <td style={{ padding: '0.85rem', fontSize: '0.85rem' }}>{user.university}</td>
                      <td style={{ padding: '0.85rem' }}>
                        <span className={`badge ${user.role === 'admin' ? 'badge-gold' : user.role === 'instructor' ? 'badge-emerald' : 'badge-primary'}`}>
                          {user.role === 'admin' ? 'مدير (Admin)' : user.role === 'instructor' ? 'مدرس (Instructor)' : 'طالب (Student)'}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        {user.status === 'active' ? (
                          <span className="badge badge-emerald">نشط</span>
                        ) : (
                          <span className="badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>مجمّد</span>
                        )}
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        <select
                          value={user.role}
                          onChange={(e) => handleRoleChange(user.uid, e.target.value as UserRole)}
                          style={{
                            padding: '0.4rem 0.6rem',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--border-color)',
                            background: 'var(--bg-main)',
                            color: 'var(--text-main)',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                          }}
                        >
                          <option value="student">طالب (Student)</option>
                          <option value="instructor">مدرس (Instructor)</option>
                          <option value="admin">مدير (Admin)</option>
                        </select>
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        <button
                          onClick={() => toggleUserStatus(user.uid)}
                          className="btn btn-outline"
                          style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', color: user.status === 'active' ? '#ef4444' : '#10b981' }}
                        >
                          <span>{user.status === 'active' ? 'تجميد الحساب' : 'تنشيط'}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={usersPage}
            totalItems={filteredUsers.length}
            pageSize={ADMIN_PAGE_SIZE}
            onPageChange={setUsersPage}
          />
        </div>
        );
      })()}

      {/* 4. تبويب: اعتماد وتوقيع الشهادات الأكاديمية */}
      {activeTab === 'certificates' && (
        <div className="card">
          <div style={{ marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
              <span className="badge badge-gold">إدارة الشهادات اليدوية (External Certification Workflow)</span>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>منظومة الاعتماد والتوقيع خارج المنصة</span>
            </div>
            <h2 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0 }}>
              اعتماد وتوقيع شهادات إتمام الكورسات (Dean Signed Certificates)
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginTop: '0.35rem', lineHeight: 1.6, maxWidth: 'min(850px, 100%)' }}>
              الشهادات الأكاديمية لمنتدى أسيرا لا يتم توليدها برمجياً، بل يتم تدقيق نتائج الطالب وتجهيز وثيقة الشهادة وتوقيعها من العميد واللجنة العلمية خارج المنصة بصيغة PDF معتمدة، ثم يقوم المدير بتحديث حالتها ورفع رابط النسخة الموقعة (Google Drive PDF) وإسناد رمز التحقق، لتصبح متاحة فوراً للطالب للاستعراض والتحميل.
            </p>
          </div>

          {/* شريط الإحصائيات السريعة للشهادات */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '0.75rem',
            marginBottom: '1.5rem',
          }}>
            <div style={{ background: 'var(--bg-subtle)', padding: '0.85rem 1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block' }}>إجمالي الطلبات:</span>
              <strong style={{ fontSize: '1.3rem', color: 'var(--text-main)' }}>{certRequests.length}</strong>
            </div>
            <div style={{ background: 'rgba(217, 119, 6, 0.08)', padding: '0.85rem 1rem', borderRadius: 'var(--radius-md)', border: '1px solid rgba(217, 119, 6, 0.3)' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--accent-gold)', display: 'block' }}>قيد التدقيق (Pending):</span>
              <strong style={{ fontSize: '1.3rem', color: 'var(--accent-gold)' }}>
                {certRequests.filter((r) => r.status === 'pending').length}
              </strong>
            </div>
            <div style={{ background: 'rgba(217, 119, 6, 0.12)', padding: '0.85rem 1rem', borderRadius: 'var(--radius-md)', border: '1px solid #d97706' }}>
              <span style={{ fontSize: '0.78rem', color: '#b45309', display: 'block' }}>جاري التجهيز خارج المنصة:</span>
              <strong style={{ fontSize: '1.3rem', color: '#b45309' }}>
                {certRequests.filter((r) => r.status === 'processing').length}
              </strong>
            </div>
            <div style={{ background: 'rgba(16, 185, 129, 0.08)', padding: '0.85rem 1rem', borderRadius: 'var(--radius-md)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--accent-emerald)', display: 'block' }}>تم الإصدار والرفع (Issued):</span>
              <strong style={{ fontSize: '1.3rem', color: 'var(--accent-emerald)' }}>
                {certRequests.filter((r) => r.status === 'issued').length}
              </strong>
            </div>
          </div>

          {/* شريط الفلترة والبحث */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button
                onClick={() => setCertFilter('all')}
                className={`btn ${certFilter === 'all' ? 'btn-primary' : 'btn-outline'}`}
                style={{ fontSize: '0.82rem', padding: '0.4rem 0.85rem' }}
              >
                الكل ({certRequests.length})
              </button>
              <button
                onClick={() => setCertFilter('pending')}
                className={`btn ${certFilter === 'pending' ? 'btn-primary' : 'btn-outline'}`}
                style={{ fontSize: '0.82rem', padding: '0.4rem 0.85rem' }}
              >
                قيد التدقيق ({certRequests.filter((r) => r.status === 'pending').length})
              </button>
              <button
                onClick={() => setCertFilter('processing')}
                className={`btn ${certFilter === 'processing' ? 'btn-primary' : 'btn-outline'}`}
                style={{ fontSize: '0.82rem', padding: '0.4rem 0.85rem' }}
              >
                جاري التجهيز ({certRequests.filter((r) => r.status === 'processing').length})
              </button>
              <button
                onClick={() => setCertFilter('issued')}
                className={`btn ${certFilter === 'issued' ? 'btn-primary' : 'btn-outline'}`}
                style={{ fontSize: '0.82rem', padding: '0.4rem 0.85rem' }}
              >
                تم الإصدار والرفع ({certRequests.filter((r) => r.status === 'issued').length})
              </button>
              <button
                onClick={() => setCertFilter('rejected')}
                className={`btn ${certFilter === 'rejected' ? 'btn-primary' : 'btn-outline'}`}
                style={{ fontSize: '0.82rem', padding: '0.4rem 0.85rem' }}
              >
                مرفوض ({certRequests.filter((r) => r.status === 'rejected').length})
              </button>
            </div>

            <div style={{ position: 'relative', width: '260px' }}>
              <Search size={15} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={certSearch}
                onChange={(e) => setCertSearch(e.target.value)}
                placeholder="بحث باسم الطالب أو الكورس..."
                style={{
                  width: '100%',
                  padding: '0.45rem 2.2rem 0.45rem 0.8rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-main)',
                  fontSize: '0.82rem',
                }}
              />
            </div>
          </div>

          {/* جدول طلبات الشهادات */}
          <div className="table-responsive">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)', borderBottom: '2px solid var(--border-color)' }}>
                  <th style={{ padding: '0.85rem' }}>اسم الطالب والجهة</th>
                  <th style={{ padding: '0.85rem' }}>الكورس والمعدل</th>
                  <th style={{ padding: '0.85rem' }}>تاريخ الطلب</th>
                  <th style={{ padding: '0.85rem' }}>رمز التحقق</th>
                  <th style={{ padding: '0.85rem' }}>حالة الإعداد والتوقيع</th>
                  <th style={{ padding: '0.85rem' }}>رابط الملف المرفوع</th>
                  <th style={{ padding: '0.85rem' }}>الإجراء الإداري</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const filteredCerts = certRequests.filter((req) => {
                    const matchesFilter = certFilter === 'all' || req.status === certFilter;
                    const matchesSearch =
                      !certSearch ||
                      req.studentName.toLowerCase().includes(certSearch.toLowerCase()) ||
                      req.courseTitle.toLowerCase().includes(certSearch.toLowerCase()) ||
                      (req.verificationCode && req.verificationCode.toLowerCase().includes(certSearch.toLowerCase()));
                    return matchesFilter && matchesSearch;
                  });

                  if (filteredCerts.length === 0) {
                    return (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
                          لا توجد طلبات شهادات مطابقة للبحث أو الفلتر حالياً
                        </td>
                      </tr>
                    );
                  }

                  return filteredCerts.map((req) => (
                    <tr key={req.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.85rem' }}>
                        <strong style={{ color: 'var(--text-main)', display: 'block' }}>{req.studentName}</strong>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{req.university || 'باحث أكاديمي'}</span>
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        <div style={{ color: 'var(--text-main)', fontWeight: 700 }}>{req.courseTitle}</div>
                        <span style={{ fontSize: '0.78rem', color: 'var(--accent-emerald)' }}>
                          المعدل: {req.totalScore || 86}%
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        {req.requestedAt}
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        {req.verificationCode ? (
                          <code style={{ padding: '0.2rem 0.5rem', background: 'var(--bg-subtle)', borderRadius: '4px', fontWeight: 800, fontFamily: 'monospace' }}>
                            {req.verificationCode}
                          </code>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        {req.status === 'issued' ? (
                          <span className="badge badge-emerald">✓ تم الإصدار والتوقيع</span>
                        ) : req.status === 'processing' ? (
                          <span className="badge badge-gold" style={{ background: 'rgba(217, 119, 6, 0.15)', color: '#b45309', border: '1px solid #d97706' }}>
                            ✍️ جاري التجهيز خارج المنصة
                          </span>
                        ) : req.status === 'rejected' ? (
                          <span className="badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>✕ مرفوض</span>
                        ) : (
                          <span className="badge badge-gold">⏳ قيد المراجعة والتدقيق</span>
                        )}
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        {req.signedPdfUrl ? (
                          <a
                            href={sanitizeUrl(req.signedPdfUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-outline"
                            style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', textDecoration: 'none' }}
                            title="معاينة ملف الشهادة الموقعة"
                          >
                            <ExternalLink size={13} />
                            <span>معاينة الرابط</span>
                          </a>
                        ) : (
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>لم يُرفع بعد</span>
                        )}
                      </td>
                      <td style={{ padding: '0.85rem' }}>
                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                          <button
                            onClick={() => openManageCertModal(req)}
                            className="btn btn-primary"
                            id={`manage-cert-btn-${req.id}`}
                            style={{ padding: '0.38rem 0.85rem', fontSize: '0.8rem', fontWeight: 700 }}
                          >
                            <Award size={14} />
                            <span>تغيير الحالة ورفع الشهادة</span>
                          </button>

                          {req.status === 'pending' && (
                            <button
                              onClick={() => handleQuickStatusChange(req, 'processing')}
                              className="btn btn-ghost"
                              style={{ fontSize: '0.75rem', padding: '0.3rem 0.55rem', color: '#d97706' }}
                              title="تحويل مباشر إلى جاري التجهيز خارج المنصة"
                            >
                              بدء التجهيز ✍️
                            </button>
                          )}

                          {req.status === 'processing' && (
                            <button
                              onClick={() => handleQuickStatusChange(req, 'issued')}
                              className="btn btn-ghost"
                              style={{ fontSize: '0.75rem', padding: '0.3rem 0.55rem', color: '#059669' }}
                              title="رفع واعتماد الشهادة فوراً"
                            >
                              رفع واعتماد 🚀
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>

          {/* نافذة إدارة وتغيير حالة الشهادة ورفع الملف المعتمد (Admin Management Modal) */}
          {selectedCertForManage && (
            <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setSelectedCertForManage(null); }}>
              <div className="modal-content" style={{ maxWidth: 'min(620px, 95vw)' }}>
                <button
                  onClick={() => setSelectedCertForManage(null)}
                  className="btn btn-ghost"
                  style={{ position: 'absolute', top: '12px', left: '12px' }}
                >
                  ✕
                </button>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <Award size={22} color="var(--accent-gold)" />
                  <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                    إدارة وتغيير حالة الشهادة ورفع الملف المعتمد
                  </h3>
                </div>

                <div style={{ padding: '0.75rem 1rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-sm)', marginBottom: '1.25rem', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-main)' }}>
                    الطالب: {selectedCertForManage.studentName}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    الكورس: {selectedCertForManage.courseTitle} | تاريخ الطلب: {selectedCertForManage.requestedAt}
                  </div>
                </div>

                <div style={{ padding: '0.75rem 1rem', background: 'rgba(217, 119, 6, 0.08)', border: '1px solid rgba(217, 119, 6, 0.3)', borderRadius: 'var(--radius-sm)', marginBottom: '1.25rem', fontSize: '0.84rem', color: 'var(--text-main)' }}>
                  ⚠️ <strong>تنويه للمدير:</strong> الشهادات لا يتم توليدها تلقائياً بالمنصة. بعد قيام العمادة بإعداد وثيقة الشهادة وتوقيعها خارج المنصة بصيغة PDF، قم باختيار الحالة (تم الإصدار والتوقيع)، وإدخال رابط ملف الـ PDF (Google Drive)، وإسناد رمز التحقق لتصبح متاحة فوراً للطالب للاستعراض والتحميل.
                </div>

                <form onSubmit={handleSaveCertStatus} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                  {/* اختيار الحالة */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem', color: 'var(--text-main)' }}>
                      حالة إعداد الشهادة الحالية:
                    </label>
                    <select
                      value={certStatusInput}
                      onChange={(e) => setCertStatusInput(e.target.value as any)}
                      style={{
                        width: '100%',
                        padding: '0.65rem',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-main)',
                        color: 'var(--text-main)',
                        fontSize: '0.9rem',
                        fontWeight: 700
                      }}
                    >
                      <option value="pending">⏳ قيد المراجعة والتدقيق الإداري (Pending)</option>
                      <option value="processing">✍️ جاري التجهيز والتوقيع خارج المنصة من العميد (Processing)</option>
                      <option value="issued">✓ جاهزة ومعتمدة - تم رفع ملف الشهادة الموقعة (Issued)</option>
                      <option value="rejected">✕ مرفوض مع توضيح السبب (Rejected)</option>
                    </select>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                      {certStatusInput === 'issued'
                        ? '🟢 باختيارك لهذه الحالة، سيتمكن الطالب فوراً من استعراض الشهادة وتحميل ملف الـ PDF المرفوع.'
                        : certStatusInput === 'processing'
                        ? '🟡 يرى الطالب هذه الحالة فقط، وتكون أزرار التحميل مغلقة بانتظار توقيع العميد ورفع الرابط.'
                        : certStatusInput === 'rejected'
                        ? '🔴 يتم إبلاغ الطالب برفض الطلب مع إظهار الملاحظات الإدارية.'
                        : '⚪ الطلب قيد الانتظار الأولي.'}
                    </span>
                  </div>

                  {/* رمز التحقق الأكاديمي */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <label style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-main)' }}>
                        رمز التحقق الأكاديمي الموحد (Verification Code):
                      </label>
                      <button
                        type="button"
                        onClick={() => setCertCodeInput(`ASIRA-2026-${Math.floor(1000 + Math.random() * 9000)}`)}
                        className="btn btn-ghost"
                        style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', color: 'var(--primary-600)' }}
                      >
                        توليد كود عشوائي جديد
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      value={certCodeInput}
                      onChange={(e) => setCertCodeInput(e.target.value)}
                      placeholder="ASIRA-2026-XXXX"
                      style={{
                        width: '100%',
                        padding: '0.65rem',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-color)',
                        fontFamily: 'monospace',
                        fontWeight: 800,
                        fontSize: '0.95rem'
                      }}
                    />
                  </div>

                  {/* رابط ملف الشهادة الموقعة من العميد */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-main)' }}>
                      رابط ملف الشهادة الموقعة من العميد (Google Drive PDF):
                    </label>
                    <input
                      type="url"
                      required={certStatusInput === 'issued'}
                      value={certPdfUrlInput}
                      onChange={(e) => setCertPdfUrlInput(e.target.value)}
                      placeholder="https://drive.google.com/file/d/.../view"
                      style={{
                        width: '100%',
                        padding: '0.65rem',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-color)',
                        direction: 'ltr',
                        textAlign: 'left',
                        fontFamily: 'monospace',
                        fontSize: '0.85rem'
                      }}
                    />

                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.35rem' }}>
                      قم بلصق رابط ملف الشهادة الموقعة بصيغة PDF من Google Drive (مع التأكد من إتاحة المشاهدة لمن يملك الرابط).
                    </span>
                  </div>

                  {/* ملاحظات الإدارة الأكاديمية */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-main)' }}>
                      ملاحظات الإدارة الأكاديمية والعمادة (تظهر للطالب):
                    </label>
                    <textarea
                      rows={2}
                      value={certNotesInput}
                      onChange={(e) => setCertNotesInput(e.target.value)}
                      placeholder="مثال: تم تدقيق الدرجات التراكمية واعتماد الشهادة وتوقيعها من العمادة الأكاديمية."
                      style={{
                        width: '100%',
                        padding: '0.65rem',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-color)',
                        fontSize: '0.85rem',
                        resize: 'vertical'
                      }}
                    />
                  </div>

                  {/* أزرار الإجراءات */}
                  <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                    <button type="button" onClick={() => setSelectedCertForManage(null)} className="btn btn-outline">
                      إلغاء
                    </button>
                    <button type="submit" className="btn btn-primary" id="save-cert-status-btn" style={{ fontWeight: 800 }}>
                      <Award size={16} />
                      <span>حفظ واعتماد التعديلات فوراً</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. تبويب: إدارة الأبحاث المنشورة (Research Showcase Management) */}
      {activeTab === 'researches' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                إدارة معرض الأبحاث المنشورة (Research Showcase)
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                إضافة، تعديل، وحذف الأوراق العلمية المنشورة لطلاب وباحثي منتدى أسيرا في المجلات المحكمة.
              </p>
            </div>

            {onAddResearch && (
              <button
                onClick={() => setIsAddResearchOpen(true)}
                className="btn btn-primary"
                style={{ fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderRadius: 'var(--radius-full)' }}
                id="admin-add-research-btn"
              >
                <Plus size={16} />
                <span>إضافة بحث منشور جديد</span>
              </button>
            )}
          </div>

          {/* شريط البحث وتصفية التخصص */}
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
              <input
                type="text"
                value={researchSearch}
                onChange={(e) => setResearchSearch(e.target.value)}
                placeholder="ابحث بالعنوان، اسم الباحث، أو المجلة العلمية..."
                style={{
                  width: '100%',
                  padding: '0.65rem 2.5rem 0.65rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '0.9rem',
                }}
              />
              <Search size={16} color="var(--text-subtle)" style={{ position: 'absolute', right: '0.85rem', top: '50%', transform: 'translateY(-50%)' }} />
            </div>

            <select
              value={selectedResearchField}
              onChange={(e) => setSelectedResearchField(e.target.value)}
              style={{
                padding: '0.65rem 1rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontSize: '0.88rem',
              }}
            >
              <option value="all">كافة التخصصات الطبية</option>
              <option value="طب بشري وباطنة">طب بشري وباطنة</option>
              <option value="طب الأطفال والصيدلة السريرية">طب الأطفال والصيدلة السريرية</option>
              <option value="التعليم الطبي والمنهجية">التعليم الطبي والمنهجية</option>
            </select>
          </div>

          {/* جدول الأبحاث */}
          <div className="table-responsive">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)', borderBottom: '2px solid var(--border-color)' }}>
                  <th style={{ padding: '0.75rem' }}>عنوان البحث المنشور</th>
                  <th style={{ padding: '0.75rem' }}>المجلة والسنة</th>
                  <th style={{ padding: '0.75rem' }}>الباحثون المشاركون</th>
                  <th style={{ padding: '0.75rem' }}>التخصص</th>
                  <th style={{ padding: '0.75rem' }}>الرابط العلمي</th>
                  <th style={{ padding: '0.75rem', textAlign: 'center' }}>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredResearches.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
                      لا توجد أبحاث منشورة مطابقة لمعايير البحث حالياً
                    </td>
                  </tr>
                ) : (
                  filteredResearches.map((paper) => (
                    <tr key={paper.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.75rem', fontWeight: 700, color: 'var(--text-main)', maxWidth: '280px' }}>
                        {paper.title}
                      </td>
                      <td style={{ padding: '0.75rem' }}>
                        <div>{paper.journal}</div>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>عام {paper.publicationYear}</span>
                      </td>
                      <td style={{ padding: '0.75rem', fontSize: '0.82rem', color: 'var(--text-muted)', maxWidth: '180px' }}>
                        {paper.authors.join('، ')}
                      </td>
                      <td style={{ padding: '0.75rem' }}>
                        <span className="badge badge-primary" style={{ fontSize: '0.75rem' }}>{paper.field}</span>
                      </td>
                      <td style={{ padding: '0.75rem' }}>
                        {paper.doiLink ? (
                          <a
                            href={sanitizeUrl(paper.doiLink)}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#60a5fa', fontSize: '0.82rem' }}
                          >
                            <ExternalLink size={13} />
                            <span>رابط النشر</span>
                          </a>
                        ) : paper.pubmedLink ? (
                          <a
                            href={sanitizeUrl(paper.pubmedLink)}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#34d399', fontSize: '0.82rem' }}
                          >
                            <ExternalLink size={13} />
                            <span>PubMed</span>
                          </a>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>-</span>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center' }}>
                          <button
                            onClick={() => setEditingResearch(paper)}
                            className="btn btn-ghost"
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}
                            title="تعديل تفاصيل البحث"
                          >
                            <Edit size={14} />
                            <span>تعديل</span>
                          </button>
                          {onDeleteResearch && (
                            <button
                              onClick={() => {
                                setConfirmState({
                                  isOpen: true,
                                  title: 'تأكيد حذف البحث العلمي',
                                  message: `هل أنت متأكد من حذف البحث "${paper.title}" نهائياً من المنصة؟`,
                                  confirmLabel: 'حذف البحث',
                                  variant: 'danger',
                                  onConfirm: () => {
                                    onDeleteResearch(paper.id);
                                    if (onLogAudit) {
                                      onLogAudit('حذف بحث منشور', `قام الأدمن بحذف البحث المنشور: ${paper.title}`);
                                    }
                                  },
                                });
                              }}
                              className="btn btn-ghost"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem', color: '#ef4444' }}
                              title="حذف البحث"
                            >
                              <Trash2 size={14} />
                              <span>حذف</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* نوافذ إضافة وتعديل الأبحاث */}
          {isAddResearchOpen && onAddResearch && (
            <AddResearchModal
              isOpen={isAddResearchOpen}
              onClose={() => setIsAddResearchOpen(false)}
              onAddResearch={(newPaper) => {
                onAddResearch(newPaper);
                setIsAddResearchOpen(false);
                if (onLogAudit) {
                  onLogAudit('إضافة بحث منشور', `أضاف الأدمن بحثاً جديداً بعنوان: ${newPaper.title}`);
                }
              }}
            />
          )}

          {editingResearch && onUpdateResearch && (
            <EditResearchModal
              isOpen={Boolean(editingResearch)}
              onClose={() => setEditingResearch(null)}
              paper={editingResearch}
              onUpdateResearch={(updatedPaper) => {
                onUpdateResearch(updatedPaper);
                setEditingResearch(null);
                if (onLogAudit) {
                  onLogAudit('تعديل بحث منشور', `عدّل الأدمن تفاصيل البحث: ${updatedPaper.title}`);
                }
              }}
            />
          )}
        </div>
      )}

      {/* 6. تبويب: سجل التدقيق الأكاديمي غير القابل للتعديل (Audit Logs) */}
      {activeTab === 'audit_logs' && (() => {
        const q = auditSearch.trim().toLowerCase();
        const filteredLogs = auditLogs.filter((log) =>
          !q ||
          (log.actorName || '').toLowerCase().includes(q) ||
          (log.action || '').toLowerCase().includes(q) ||
          (log.details || '').toLowerCase().includes(q)
        );
        const paginatedLogs = filteredLogs.slice(
          (auditPage - 1) * ADMIN_PAGE_SIZE,
          auditPage * ADMIN_PAGE_SIZE
        );

        return (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>
                سجل التدقيق الأكاديمي غير القابل للتعديل (Immutable Audit Trail)
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                توثيق آلي لكل عملية حساسة (رصد وتعديل الدرجات، قبول ورفض الطلاب، إصدار الشهادات، وتغيير الصلاحيات).
              </p>
            </div>
            <div style={{ position: 'relative', width: 'min(300px, 100%)' }}>
              <Search size={15} style={{ position: 'absolute', right: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => {
                  setAuditSearch(e.target.value);
                  setAuditPage(1);
                }}
                placeholder="ابحث في سجل التدقيق..."
                style={{ width: '100%', padding: '0.5rem 2.2rem 0.5rem 0.75rem', borderRadius: 'var(--radius-md)' }}
              />
            </div>
          </div>

          <div className="table-responsive">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)', borderBottom: '2px solid var(--border-color)' }}>
                  <th style={{ padding: '0.75rem' }}>الوقت والتاريخ</th>
                  <th style={{ padding: '0.75rem' }}>المستخدم المسؤول</th>
                  <th style={{ padding: '0.75rem' }}>الصفة / الصلاحية</th>
                  <th style={{ padding: '0.75rem' }}>نوع الإجراء</th>
                  <th style={{ padding: '0.75rem' }}>التفاصيل المسجلة</th>
                  <th style={{ padding: '0.75rem' }}>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {paginatedLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
                      لا توجد سجلات تدقيق مطابقة
                    </td>
                  </tr>
                ) : (
                  paginatedLogs.map((log) => (
                    <tr key={log.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                        {log.timestamp}
                      </td>
                      <td style={{ padding: '0.75rem', fontWeight: 700 }}>{log.actorName}</td>
                      <td style={{ padding: '0.75rem' }}>
                        <span className="badge badge-primary">{log.actorRole}</span>
                      </td>
                      <td style={{ padding: '0.75rem', fontWeight: 700, color: 'var(--primary-700)' }}>
                        {log.action}
                      </td>
                      <td style={{ padding: '0.75rem', color: 'var(--text-main)', maxWidth: '350px' }}>
                        {log.details}
                      </td>
                      <td style={{ padding: '0.75rem' }}>
                        <span className="badge badge-emerald">موثق (Append-Only)</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={auditPage}
            totalItems={filteredLogs.length}
            pageSize={ADMIN_PAGE_SIZE}
            onPageChange={setAuditPage}
          />
        </div>
        );
      })()}

      {/* 5.5 تبويب: رسائل التواصل والاستفسارات (H-05) */}
      {activeTab === 'messages' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>
                رسائل التواصل والاستفسارات الأكاديمية
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                جميع الرسائل الواردة عبر صفحة التواصل محفوظة مباشرة في قاعدة البيانات السحابية.
              </p>
            </div>
            <span className="badge badge-primary">
              الإجمالي: {contactMessages.length} | قيد الانتظار: {pendingMessagesCount}
            </span>
          </div>

          {messagesLoading ? (
            <div style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
              <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 0.75rem' }} />
              <p style={{ margin: 0 }}>جاري تحميل رسائل التواصل...</p>
            </div>
          ) : contactMessages.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
              <Mail size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.45 }} />
              <p style={{ margin: 0, fontWeight: 600 }}>لا توجد رسائل تواصل مسجلة حالياً.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {contactMessages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    padding: '1.15rem 1.25rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-color)',
                    background: msg.status === 'pending' ? 'var(--bg-subtle)' : 'var(--bg-main)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>{msg.subject}</strong>
                        <span className={`badge ${msg.status === 'reviewed' ? 'badge-emerald' : 'badge-gold'}`}>
                          {msg.status === 'reviewed' ? 'تمت المراجعة' : 'بانتظار الرد'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                        المرسل: <strong>{msg.name}</strong> ({msg.email}) •{' '}
                        <span dir="ltr">{(msg.createdAt || '').slice(0, 16).replace('T', ' ')}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      {msg.status !== 'reviewed' && (
                        <button
                          onClick={() => handleMarkMessageReviewed(msg.id)}
                          className="btn btn-primary"
                          style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
                        >
                          <Check size={14} />
                          <span>تعليم كمراجعة</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleDeleteContactMessage(msg.id)}
                        className="btn btn-outline"
                        style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem', color: '#ef4444' }}
                      >
                        <Trash2 size={14} />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-main)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                    {msg.message}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. تبويب: النسخ الاحتياطي والترحيل */}
      {activeTab === 'backup' && (
        <div className="card" style={{ maxWidth: 'min(800px, 100%)', margin: '0 auto' }}>
          <div style={{ marginBottom: '1.5rem' }}>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>
              النسخ الاحتياطي الكامل وخطة التعافي (Disaster Recovery)
            </h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              تصدير قاعدة البيانات وسجل الدرجات والشهادات كملف JSON مشفر، مع آلية فحص تجريبي (Dry-Run Restore) دون أي تكلفة سحابية.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ padding: '1.25rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ fontSize: '1rem', display: 'block' }}>تصدير نسخة احتياطية كاملة (Full JSON Backup):</strong>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  يشمل الكورسات، طلبات الالتحاق، تسليمات الطلاب، سجل الدرجات، وسجل التدقيق.
                </span>
              </div>
              <button
                onClick={async () => {
                  try {
                    const pkg = await exportPlatformData();
                    const jsonStr = JSON.stringify(pkg, null, 2);
                    const blob = new Blob([jsonStr], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `ASIRA_Backup_${new Date().toISOString().slice(0, 10)}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    showSuccess('تم تصدير النسخة الاحتياطية بنجاح.');
                    if (onLogAudit) {
                      onLogAudit('تصدير نسخة احتياطية', 'تم تصدير حزمة البيانات الأكاديمية بنجاح');
                    }
                  } catch (e) {
                    console.error('Backup export error:', e);
                    showError('تعذر تصدير النسخة الاحتياطية.');
                  }
                }}
                className="btn btn-primary"
              >
                <Download size={15} />
                <span>تحميل JSON</span>
              </button>
            </div>

            <div style={{ padding: '1.25rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ fontSize: '1rem', display: 'block' }}>فحص وتجربة استعادة البيانات (Dry-Run Restore):</strong>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  التحقق من سلامة البيانات وسلامة الأنواع دون الكتابة فوق البيانات الحية.
                </span>
              </div>
              <button
                onClick={async () => {
                  try {
                    const pkg = await exportPlatformData();
                    const result = validateRestorePackage(JSON.stringify(pkg));
                    setDryRunResult(result);
                    if (result.isValid) {
                      showSuccess('نجح الفحص التجريبي للنسخة الاحتياطية.');
                    } else {
                      showWarning('تم رصد ملاحظات أثناء الفحص التجريبي للنسخة الاحتياطية.');
                    }
                    if (onLogAudit) {
                      onLogAudit('فحص تجريبي للاستعادة', 'تم فحص حزمة الاستعادة التجريبية بنجاح');
                    }
                  } catch (e) {
                    console.error('Dry-run error:', e);
                    showError('تعذر إجراء الفحص التجريبي للنسخة الاحتياطية.');
                  }
                }}
                className="btn btn-outline"
              >
                <CheckCircle2 size={15} />
                <span>تشغيل الفحص التجريبي</span>
              </button>
            </div>

            {dryRunResult && (
              <div
                className={`alert-box ${dryRunResult.isValid ? 'alert-box-success' : 'alert-box-warning'}`}
                style={{ padding: '1rem 1.25rem', borderRadius: 'var(--radius-md)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <strong style={{ fontSize: '0.92rem' }}>
                    {dryRunResult.isValid ? '✓ تقرير الفحص التجريبي (Dry-Run)' : '⚠️ نتائج وملاحظات الفحص'}
                  </strong>
                  <button
                    onClick={() => setDryRunResult(null)}
                    className="btn btn-ghost"
                    style={{ padding: '0.2rem 0.5rem', fontSize: '0.78rem' }}
                  >
                    إغلاق
                  </button>
                </div>
                <ul style={{ margin: 0, paddingRight: '1.25rem', fontSize: '0.85rem', lineHeight: 1.7 }}>
                  {dryRunResult.report.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
      <ConfirmModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        variant={confirmState.variant}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
