// ===================================================
// محرك التكليفات والاختبارات والتصحيح الآمن (Assessment Engine)
// موحّد مع مسارات Firestore المعتمدة في studentDataService.ts (H-02)
// ===================================================
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebaseConfig';
import {
  AssignmentSubmission,
  ExamAttempt,
  OfficialGrade,
  ExamQuestion,
} from '../types';
import { logAuditEvent } from './auditService';
import {
  saveSubmission,
  saveExamAttempt,
  gradeAttemptWithAnswerKey,
  SubmissionData,
} from './studentDataService';

// 1. تسليم التكليف برابط Google Drive مع إدارة النسخ (Revisions) على المسار الموحد users/{uid}/submissions
export const submitAssignment = async (
  assignmentId: string,
  courseId: string,
  studentUid: string,
  studentName: string,
  driveFileUrl: string,
  studentNotes?: string,
  assignmentTitle: string = 'التكليف الأكاديمي',
  maxScore: number = 20
): Promise<AssignmentSubmission> => {
  const docId = `${courseId}_${assignmentId}`;
  const subDocRef = doc(db, 'users', studentUid, 'submissions', docId);

  let existingVersion = 0;
  try {
    const snap = await getDoc(subDocRef);
    if (snap.exists()) {
      const existing = snap.data() as SubmissionData;
      existingVersion = existing.version || 1;
    }
  } catch {
    // في حال عدم وجود وثيقة سابقة
  }

  const nextVersion = existingVersion + 1;
  const submittedAt = new Date().toISOString();

  await saveSubmission(studentUid, courseId, {
    assignmentId,
    assignmentTitle,
    studentName,
    driveFileUrl,
    status: 'submitted',
    grade: null,
    maxScore,
    instructorFeedback: '',
    version: nextVersion,
    submittedAt,
    revisionNotes: studentNotes || '',
  });

  return {
    id: docId,
    assignmentId,
    courseId,
    studentUid,
    studentName,
    latestVersion: nextVersion,
    status: 'submitted',
    history: [
      {
        version: nextVersion,
        fileUrl: driveFileUrl,
        submittedAt,
        studentNotes,
      },
    ],
  };
};

// 2. تصحيح التكليف من المدرس على المسار الموحد users/{uid}/submissions
export const gradeAssignmentSubmission = async (
  assignmentId: string,
  courseId: string,
  studentUid: string,
  grade: number,
  feedback: string,
  instructorUid: string,
  requestRevision: boolean = false
): Promise<void> => {
  const docId = `${courseId}_${assignmentId}`;
  const subDocRef = doc(db, 'users', studentUid, 'submissions', docId);
  const status = requestRevision ? 'revision_required' : 'graded';

  let existing: Partial<SubmissionData> = {};
  try {
    const snap = await getDoc(subDocRef);
    if (snap.exists()) existing = snap.data() as SubmissionData;
  } catch {}

  await saveSubmission(studentUid, courseId, {
    assignmentId,
    assignmentTitle: existing.assignmentTitle || 'التكليف الأكاديمي',
    studentName: existing.studentName,
    studentUniversity: existing.studentUniversity,
    driveFileUrl: existing.driveFileUrl || '',
    status,
    grade: requestRevision ? null : grade,
    maxScore: existing.maxScore || 20,
    instructorFeedback: feedback,
    version: existing.version || 1,
    submittedAt: existing.submittedAt || new Date().toISOString(),
    revisionNotes: requestRevision ? feedback : existing.revisionNotes || '',
  });

  if (!requestRevision) {
    await logAuditEvent(
      instructorUid,
      'instructor',
      'assignment_graded',
      'submissions',
      docId,
      { grade, assignmentId, studentUid, courseId }
    ).catch(() => {});
  }
};

// 3. تسليم محاولة الاختبار النظري من الطالب على المسار الموحد users/{uid}/examAttempts
export const submitExamAttempt = async (
  examId: string,
  courseId: string,
  studentUid: string,
  attemptNumber: number,
  studentAnswers: Record<string, number>,
  examTitle?: string,
  maxScore: number = 30
): Promise<ExamAttempt> => {
  const submittedAt = new Date().toISOString();
  const stringAnswers: Record<string, string> = {};
  Object.entries(studentAnswers).forEach(([k, v]) => {
    stringAnswers[k] = String(v);
  });

  await saveExamAttempt(studentUid, courseId, {
    examId,
    examTitle,
    selectedAnswers: stringAnswers,
    calculatedScore: 0,
    maxScore,
    status: 'pending_review',
    examSubmitted: true,
    submittedAt,
  });

  return {
    id: `${courseId}_${examId}`,
    studentUid,
    examId,
    courseId,
    attemptNumber,
    studentAnswers,
    startedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    submittedAt,
    status: 'submitted',
  };
};

// 4. التصحيح التلقائي الآمن داخل متصفح المدرس (Calculated Draft Preview) باستخدام المحرك الموحد
export const calculateInstructorGradePreview = (
  questions: ExamQuestion[],
  studentAnswers: Record<string, number>,
  secretAnswerKey: Record<string, number>
): {
  detailedResults: {
    questionId: string;
    studentChoice: number;
    correctChoice: number;
    isCorrect: boolean;
    points: number;
  }[];
  totalScore: number;
  maxScore: number;
} => {
  const stringAnswers: Record<string, string> = {};
  Object.entries(studentAnswers).forEach(([k, v]) => {
    stringAnswers[k] = String(v);
  });

  const graded = gradeAttemptWithAnswerKey(questions, stringAnswers, secretAnswerKey);
  const detailedResults = questions.map((q, idx) => {
    const detail = graded.details[idx];
    const studentChoice = studentAnswers[q.id];
    const correctChoice = secretAnswerKey[q.id];
    return {
      questionId: q.id,
      studentChoice,
      correctChoice,
      isCorrect: detail?.isCorrect ?? false,
      points: detail?.points ?? 0,
    };
  });

  return {
    detailedResults,
    totalScore: graded.calculatedScore,
    maxScore: graded.maxScore,
  };
};

// 5. اعتماد ونشر الدرجة الرسمية للاختبار على المسار الموحد users/{uid}/examAttempts
export const commitOfficialExamGrade = async (
  examId: string,
  courseId: string,
  studentUid: string,
  finalScore: number,
  maxScore: number,
  instructorUid: string,
  remarks?: string
): Promise<OfficialGrade> => {
  const docId = `${courseId}_${examId}`;
  const attemptRef = doc(db, 'users', studentUid, 'examAttempts', docId);
  let existingAnswers: Record<string, string> = {};
  let examTitle = examId;
  let submittedAt = new Date().toISOString();

  try {
    const snap = await getDoc(attemptRef);
    if (snap.exists()) {
      const data = snap.data();
      existingAnswers = data.selectedAnswers || {};
      examTitle = data.examTitle || examId;
      submittedAt = data.submittedAt || submittedAt;
    }
  } catch {}

  await saveExamAttempt(studentUid, courseId, {
    examId,
    examTitle,
    selectedAnswers: existingAnswers,
    calculatedScore: finalScore,
    officialGrade: finalScore,
    maxScore,
    status: 'approved',
    instructorRemarks: remarks || '',
    examSubmitted: true,
    submittedAt,
  });

  await logAuditEvent(
    instructorUid,
    'instructor',
    'exam_grade_approved',
    'examAttempts',
    docId,
    { finalScore, maxScore, studentUid, examId, courseId }
  ).catch(() => {});

  return {
    id: `${studentUid}_${examId}`,
    studentUid,
    courseId,
    assessmentType: 'theory_exam',
    assessmentId: examId,
    rawScore: finalScore,
    maxScore,
    status: 'approved',
    approvedBy: instructorUid,
    approvedAt: new Date().toISOString(),
    remarks,
  };
};
