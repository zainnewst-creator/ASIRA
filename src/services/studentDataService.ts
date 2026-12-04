// ===================================================
// خدمة بيانات الطلاب (Student Data Service)
// حفظ وتحميل بيانات الاختبارات والتكليفات والتقدم والدرجات العملية
// ===================================================
import {
  collection,
  collectionGroup,
  doc,
  getDocs,
  getDoc,
  onSnapshot,
  setDoc,
  query,
  where,
} from 'firebase/firestore';
import { db } from './firebaseConfig';

// ===================================================
// الأنواع (Interfaces)
// ===================================================

export interface ExamAttemptAnswerDetail {
  qId: string;
  questionText: string;
  studentAnswer: string;
  correctAnswer: string;
  points: number;
  maxPoints: number;
  isCorrect: boolean;
}

export interface ExamAttemptData {
  examId: string;
  courseId: string;
  studentUid: string;
  studentName?: string;
  studentUniversity?: string;
  examTitle?: string;
  selectedAnswers?: Record<string, string>;
  calculatedScore: number;
  officialGrade?: number;
  maxScore?: number;
  status?: 'pending_review' | 'approved';
  instructorRemarks?: string;
  examSubmitted: boolean;
  submittedAt: string;
  attemptTimestamps?: number[];
  studentAnswersDetail?: ExamAttemptAnswerDetail[];
}

export interface SubmissionData {
  assignmentId: string;
  courseId: string;
  studentUid: string;
  studentName?: string;
  studentUniversity?: string;
  assignmentTitle: string;
  driveFileUrl: string;
  status: string;
  grade: number | null;
  maxScore: number;
  instructorFeedback: string;
  version: number;
  submittedAt: string;
  revisionNotes: string;
}

export interface PracticalGradeData {
  studentUid: string;
  courseId: string;
  score: number;
  notes: string;
  gradedBy: string;
  gradedAt: string;
}

export interface AllStudentCourseData {
  submissions: Record<string, SubmissionData[]>;
  examAttempts: Record<string, ExamAttemptData[]>;
  practicalGrades: Record<string, { score: number; notes: string }>;
  completedLessons: Record<string, string[]>;
}

// ===================================================
// 1. حفظ وتحميل محاولات الاختبار
// ===================================================

export const saveExamAttempt = async (
  studentUid: string,
  courseId: string,
  examData: Omit<ExamAttemptData, 'courseId' | 'studentUid'>
): Promise<void> => {
  const docId = `${courseId}_${examData.examId}`;
  const data: ExamAttemptData = {
    ...examData,
    courseId,
    studentUid,
  };

  // تحديث الكاش المحلي للطالب نفسه كنسخة احتياطية عند انقطاع الاتصال
  try {
    const key = `asira_exam_attempts_${studentUid}_${courseId}`;
    const existingStr = localStorage.getItem(key);
    const existing: ExamAttemptData[] = existingStr ? JSON.parse(existingStr) : [];
    const idx = existing.findIndex((a) => a.examId === examData.examId);
    if (idx >= 0) {
      existing[idx] = { ...existing[idx], ...data };
    } else {
      existing.push(data);
    }
    localStorage.setItem(key, JSON.stringify(existing));
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }

  // المصدر الأساسي للحقيقة هو Firebase Firestore
  try {
    const docRef = doc(db, 'users', studentUid, 'examAttempts', docId);
    await setDoc(docRef, data, { merge: true });
  } catch (error) {
    console.warn('[StudentDataService] saveExamAttempt cloud write failed, cached locally:', error);
    throw error;
  }
};

export const loadExamAttempts = async (
  studentUid: string,
  courseId: string
): Promise<ExamAttemptData[]> => {
  const cacheKey = `asira_exam_attempts_${studentUid}_${courseId}`;
  try {
    const colRef = collection(db, 'users', studentUid, 'examAttempts');
    const q = query(colRef, where('courseId', '==', courseId));
    const snapshot = await getDocs(q);
    const fbAttempts = snapshot.docs.map((d) => d.data() as ExamAttemptData);
    // Firebase هو المصدر المعتمد: تحديث الكاش المحلي ليطابق السحابة
    try {
      localStorage.setItem(cacheKey, JSON.stringify(fbAttempts));
    } catch {}
    return fbAttempts;
  } catch (error) {
    console.info('[StudentDataService] loadExamAttempts offline fallback for', studentUid, courseId);
    try {
      const existingStr = localStorage.getItem(cacheKey);
      return existingStr ? (JSON.parse(existingStr) as ExamAttemptData[]) : [];
    } catch {
      return [];
    }
  }
};

// ===================================================
// 2. حفظ وتحميل تسليمات التكليفات
// ===================================================

export const saveSubmission = async (
  studentUid: string,
  courseId: string,
  submission: Omit<SubmissionData, 'courseId' | 'studentUid'>
): Promise<void> => {
  const docId = `${courseId}_${submission.assignmentId}`;
  const data: SubmissionData = {
    ...submission,
    courseId,
    studentUid,
  };

  // تحديث الكاش المحلي للطالب كنسخة احتياطية فقط
  try {
    const key = `asira_submissions_${studentUid}_${courseId}`;
    const existingStr = localStorage.getItem(key);
    const existing: SubmissionData[] = existingStr ? JSON.parse(existingStr) : [];
    const idx = existing.findIndex((s) => s.assignmentId === submission.assignmentId);
    if (idx >= 0) {
      existing[idx] = { ...existing[idx], ...data };
    } else {
      existing.push(data);
    }
    localStorage.setItem(key, JSON.stringify(existing));
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }

  // المصدر الأساسي للحقيقة هو Firebase Firestore
  try {
    const docRef = doc(db, 'users', studentUid, 'submissions', docId);
    await setDoc(docRef, data, { merge: true });
  } catch (error) {
    console.warn('[StudentDataService] saveSubmission cloud write failed, cached locally:', error);
    throw error;
  }
};

export const loadSubmissions = async (
  studentUid: string,
  courseId: string
): Promise<SubmissionData[]> => {
  const cacheKey = `asira_submissions_${studentUid}_${courseId}`;
  try {
    const colRef = collection(db, 'users', studentUid, 'submissions');
    const q = query(colRef, where('courseId', '==', courseId));
    const snapshot = await getDocs(q);
    const fbSubs = snapshot.docs.map((d) => d.data() as SubmissionData);
    // Firebase هو المصدر المعتمد: تحديث الكاش المحلي ليطابق السحابة
    try {
      localStorage.setItem(cacheKey, JSON.stringify(fbSubs));
    } catch {}
    return fbSubs;
  } catch (error) {
    console.info('[StudentDataService] loadSubmissions offline fallback for', studentUid, courseId);
    try {
      const existingStr = localStorage.getItem(cacheKey);
      return existingStr ? (JSON.parse(existingStr) as SubmissionData[]) : [];
    } catch {
      return [];
    }
  }
};

// ===================================================
// 3. حفظ وتحميل الدروس المكتملة
// ===================================================

export const saveCompletedLessons = async (
  studentUid: string,
  courseId: string,
  lessonIds: string[]
): Promise<void> => {
  const data = {
    studentUid,
    courseId,
    lessonIds,
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(`asira_completed_lessons_${studentUid}_${courseId}`, JSON.stringify(lessonIds));
  } catch {}

  try {
    const docRef = doc(db, 'users', studentUid, 'progress', courseId);
    await setDoc(docRef, data, { merge: true });
  } catch (error) {
    console.warn('[StudentDataService] saveCompletedLessons cloud write failed, cached locally:', error);
    throw error;
  }
};

export const loadCompletedLessons = async (
  studentUid: string,
  courseId: string
): Promise<string[]> => {
  const cacheKey = `asira_completed_lessons_${studentUid}_${courseId}`;
  try {
    const docRef = doc(db, 'users', studentUid, 'progress', courseId);
    const snapshot = await getDoc(docRef);
    const lessonIds = snapshot.exists() ? ((snapshot.data().lessonIds as string[]) || []) : [];
    // تحديث الكاش المحلي ليطابق السحابة
    try {
      localStorage.setItem(cacheKey, JSON.stringify(lessonIds));
    } catch {}
    return lessonIds;
  } catch (error) {
    console.info('[StudentDataService] loadCompletedLessons offline fallback for', studentUid, courseId);
    try {
      const saved = localStorage.getItem(cacheKey);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  }
};

// ===================================================
// 4. حفظ وتحميل الدرجات العملية (للمدرس)
// ===================================================

export const savePracticalGrade = async (
  studentUid: string,
  courseId: string,
  score: number,
  notes: string,
  gradedBy: string
): Promise<void> => {
  const data: PracticalGradeData = {
    studentUid,
    courseId,
    score,
    notes,
    gradedBy,
    gradedAt: new Date().toISOString(),
  };

  try {
    const docRef = doc(db, 'users', studentUid, 'practicalGrades', courseId);
    await setDoc(docRef, data, { merge: true });
  } catch (error) {
    console.warn('[StudentDataService] savePracticalGrade failed:', error);
    throw error;
  }
};

export const loadPracticalGrades = async (
  courseId: string
): Promise<Record<string, { score: number; notes: string }>> => {
  const result: Record<string, { score: number; notes: string }> = {};

  try {
    const q = query(
      collectionGroup(db, 'practicalGrades'),
      where('courseId', '==', courseId)
    );
    const snapshot = await getDocs(q);
    snapshot.docs.forEach((d) => {
      const data = d.data() as PracticalGradeData;
      result[data.studentUid] = { score: data.score, notes: data.notes };
    });
  } catch (error) {
    console.info('[StudentDataService] loadPracticalGrades fallback for', courseId);
  }

  return result;
};

// ===================================================
// 5. تحميل كل بيانات طالب لكورس واحد (للمدرس)
// ===================================================

export const loadAllStudentDataForCourse = async (
  courseId: string
): Promise<AllStudentCourseData> => {
  const result: AllStudentCourseData = {
    submissions: {},
    examAttempts: {},
    practicalGrades: {},
    completedLessons: {},
  };

  try {
    // تسليمات التكليفات من Firebase (المصدر المعتمد)
    const submissionsQuery = query(
      collectionGroup(db, 'submissions'),
      where('courseId', '==', courseId)
    );
    const submissionsSnap = await getDocs(submissionsQuery);
    submissionsSnap.docs.forEach((d) => {
      const data = d.data() as SubmissionData;
      if (!result.submissions[data.studentUid]) {
        result.submissions[data.studentUid] = [];
      }
      const existingIdx = result.submissions[data.studentUid].findIndex(
        (s) => s.assignmentId === data.assignmentId
      );
      if (existingIdx >= 0) {
        result.submissions[data.studentUid][existingIdx] = data;
      } else {
        result.submissions[data.studentUid].push(data);
      }
    });
  } catch (error) {
    console.info('[StudentDataService] loadAllStudentDataForCourse submissions fallback for', courseId);
  }

  try {
    // محاولات الاختبار من Firebase (المصدر المعتمد)
    const examsQuery = query(
      collectionGroup(db, 'examAttempts'),
      where('courseId', '==', courseId)
    );
    const examsSnap = await getDocs(examsQuery);
    examsSnap.docs.forEach((d) => {
      const data = d.data() as ExamAttemptData;
      if (!result.examAttempts[data.studentUid]) {
        result.examAttempts[data.studentUid] = [];
      }
      const existingIdx = result.examAttempts[data.studentUid].findIndex(
        (a) => a.examId === data.examId
      );
      if (existingIdx >= 0) {
        result.examAttempts[data.studentUid][existingIdx] = data;
      } else {
        result.examAttempts[data.studentUid].push(data);
      }
    });
  } catch (error) {
    console.info('[StudentDataService] loadAllStudentDataForCourse examAttempts fallback for', courseId);
  }

  try {
    // الدرجات العملية
    const gradesQuery = query(
      collectionGroup(db, 'practicalGrades'),
      where('courseId', '==', courseId)
    );
    const gradesSnap = await getDocs(gradesQuery);
    gradesSnap.docs.forEach((d) => {
      const data = d.data() as PracticalGradeData;
      result.practicalGrades[data.studentUid] = { score: data.score, notes: data.notes };
    });
  } catch (error) {
    console.info('[StudentDataService] loadAllStudentDataForCourse practicalGrades fallback for', courseId);
  }

  try {
    // الدروس المكتملة
    const progressQuery = query(
      collectionGroup(db, 'progress'),
      where('courseId', '==', courseId)
    );
    const progressSnap = await getDocs(progressQuery);
    progressSnap.docs.forEach((d) => {
      const data = d.data() as { studentUid: string; lessonIds: string[] };
      result.completedLessons[data.studentUid] = data.lessonIds || [];
    });
  } catch (error) {
    console.info('[StudentDataService] loadAllStudentDataForCourse completedLessons fallback for', courseId);
  }

  return result;
};

// ===================================================
// 5.5. اشتراك حي وفوري لبيانات الطلاب لكورس محدد (Real-Time Sync - H-04)
// ===================================================

export const subscribeToCourseStudentData = (
  courseId: string,
  options: { isStaff: boolean; studentUid?: string },
  onUpdate: (data: AllStudentCourseData) => void,
  onError?: (err: unknown) => void
): (() => void) => {
  const emptyResult = (): AllStudentCourseData => ({
    submissions: {},
    examAttempts: {},
    practicalGrades: {},
    completedLessons: {},
  });

  if (!courseId) {
    onUpdate(emptyResult());
    return () => {};
  }

  const state: AllStudentCourseData = emptyResult();
  const emit = () => {
    onUpdate({
      submissions: { ...state.submissions },
      examAttempts: { ...state.examAttempts },
      practicalGrades: { ...state.practicalGrades },
      completedLessons: { ...state.completedLessons },
    });
  };

  const unsubscribers: Array<() => void> = [];

  if (options.isStaff) {
    try {
      const subQ = query(collectionGroup(db, 'submissions'), where('courseId', '==', courseId));
      unsubscribers.push(
        onSnapshot(
          subQ,
          (snap) => {
            const grouped: Record<string, SubmissionData[]> = {};
            snap.docs.forEach((d) => {
              const data = d.data() as SubmissionData;
              if (!grouped[data.studentUid]) grouped[data.studentUid] = [];
              const idx = grouped[data.studentUid].findIndex((s) => s.assignmentId === data.assignmentId);
              if (idx >= 0) grouped[data.studentUid][idx] = data;
              else grouped[data.studentUid].push(data);
            });
            state.submissions = grouped;
            emit();
          },
          (err) => {
            console.info('[StudentDataService] Realtime submissions listener fallback:', err.message);
            onError?.(err);
          }
        )
      );

      const examQ = query(collectionGroup(db, 'examAttempts'), where('courseId', '==', courseId));
      unsubscribers.push(
        onSnapshot(
          examQ,
          (snap) => {
            const grouped: Record<string, ExamAttemptData[]> = {};
            snap.docs.forEach((d) => {
              const data = d.data() as ExamAttemptData;
              if (!grouped[data.studentUid]) grouped[data.studentUid] = [];
              const idx = grouped[data.studentUid].findIndex((a) => a.examId === data.examId);
              if (idx >= 0) grouped[data.studentUid][idx] = data;
              else grouped[data.studentUid].push(data);
            });
            state.examAttempts = grouped;
            emit();
          },
          (err) => {
            console.info('[StudentDataService] Realtime examAttempts listener fallback:', err.message);
            onError?.(err);
          }
        )
      );

      const gradesQ = query(collectionGroup(db, 'practicalGrades'), where('courseId', '==', courseId));
      unsubscribers.push(
        onSnapshot(
          gradesQ,
          (snap) => {
            const grouped: Record<string, { score: number; notes: string }> = {};
            snap.docs.forEach((d) => {
              const data = d.data() as PracticalGradeData;
              grouped[data.studentUid] = { score: data.score, notes: data.notes };
            });
            state.practicalGrades = grouped;
            emit();
          },
          (err) => {
            console.info('[StudentDataService] Realtime practicalGrades listener fallback:', err.message);
            onError?.(err);
          }
        )
      );

      const progQ = query(collectionGroup(db, 'progress'), where('courseId', '==', courseId));
      unsubscribers.push(
        onSnapshot(
          progQ,
          (snap) => {
            const grouped: Record<string, string[]> = {};
            snap.docs.forEach((d) => {
              const data = d.data() as { studentUid: string; lessonIds: string[] };
              grouped[data.studentUid] = data.lessonIds || [];
            });
            state.completedLessons = grouped;
            emit();
          },
          (err) => {
            console.info('[StudentDataService] Realtime progress listener fallback:', err.message);
            onError?.(err);
          }
        )
      );
    } catch (err) {
      onError?.(err);
    }
  } else if (options.studentUid) {
    const uid = options.studentUid;
    try {
      const subQ = query(collection(db, 'users', uid, 'submissions'), where('courseId', '==', courseId));
      unsubscribers.push(
        onSnapshot(
          subQ,
          (snap) => {
            const subs = snap.docs.map((d) => d.data() as SubmissionData);
            state.submissions = subs.length > 0 ? { [uid]: subs } : {};
            emit();
          },
          (err) => {
            console.info('[StudentDataService] Student submissions listener fallback:', err.message);
            onError?.(err);
          }
        )
      );

      const examQ = query(collection(db, 'users', uid, 'examAttempts'), where('courseId', '==', courseId));
      unsubscribers.push(
        onSnapshot(
          examQ,
          (snap) => {
            const attempts = snap.docs.map((d) => d.data() as ExamAttemptData);
            state.examAttempts = attempts.length > 0 ? { [uid]: attempts } : {};
            emit();
          },
          (err) => {
            console.info('[StudentDataService] Student examAttempts listener fallback:', err.message);
            onError?.(err);
          }
        )
      );

      const gradeDoc = doc(db, 'users', uid, 'practicalGrades', courseId);
      unsubscribers.push(
        onSnapshot(
          gradeDoc,
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as PracticalGradeData;
              state.practicalGrades = { [uid]: { score: data.score, notes: data.notes } };
            } else {
              state.practicalGrades = {};
            }
            emit();
          },
          (err) => {
            console.info('[StudentDataService] Student practicalGrades listener fallback:', err.message);
            onError?.(err);
          }
        )
      );

      const progDoc = doc(db, 'users', uid, 'progress', courseId);
      unsubscribers.push(
        onSnapshot(
          progDoc,
          (snap) => {
            state.completedLessons = snap.exists()
              ? { [uid]: ((snap.data().lessonIds as string[]) || []) }
              : {};
            emit();
          },
          (err) => {
            console.info('[StudentDataService] Student progress listener fallback:', err.message);
            onError?.(err);
          }
        )
      );
    } catch (err) {
      onError?.(err);
    }
  }

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
};

// ===================================================
// 6. عزل وحفظ مفاتيح إجابات الاختبارات (Answer Key Isolation - C-02)
// ===================================================

export const saveExamAnswerKey = async (
  courseId: string,
  examId: string,
  answers: Record<string, number>
): Promise<void> => {
  if (!courseId || !examId) return;
  try {
    const keyRef = doc(db, 'courses', courseId, 'exams', examId, 'answerKey', 'key');
    await setDoc(keyRef, {
      examId,
      courseId,
      answers,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.warn('[StudentDataService] Failed to save protected answerKey:', error);
    throw error;
  }
};

export const loadCourseExamAnswerKeys = async (
  courseId: string,
  examIds: string[]
): Promise<Record<string, Record<string, number>>> => {
  const keysMap: Record<string, Record<string, number>> = {};
  if (!courseId || examIds.length === 0) return keysMap;

  await Promise.all(
    examIds.map(async (examId) => {
      try {
        const keyRef = doc(db, 'courses', courseId, 'exams', examId, 'answerKey', 'key');
        const snap = await getDoc(keyRef);
        if (snap.exists()) {
          const data = snap.data() as { answers?: Record<string, number> };
          if (data.answers) {
            keysMap[examId] = data.answers;
          }
        }
      } catch {
        // الصلاحية محصورة بالمدرس والمدير
      }
    })
  );

  return keysMap;
};

/**
 * تصحيح محاولة الطالب داخل متصفح المدرس/المدير فقط باستخدام مفتاح الإجابات المعزول
 */
export const gradeAttemptWithAnswerKey = (
  questions: Array<{ id: string; text: string; options: string[]; points: number; correctIndex?: number }>,
  selectedAnswers: Record<string, string>,
  secretKey?: Record<string, number>
): {
  calculatedScore: number;
  maxScore: number;
  details: ExamAttemptAnswerDetail[];
} => {
  let calculatedScore = 0;
  let maxScore = 0;

  const details: ExamAttemptAnswerDetail[] = questions.map((q) => {
    const pts = Number(q.points) || 0;
    maxScore += pts;
    const correctIdx = typeof secretKey?.[q.id] === 'number' ? secretKey[q.id] : q.correctIndex;
    const studentRaw = selectedAnswers[q.id];
    const studentIdx = studentRaw !== undefined && studentRaw !== '' ? Number(studentRaw) : -1;
    const isCorrect = typeof correctIdx === 'number' && studentIdx === correctIdx;
    const earned = isCorrect ? pts : 0;
    calculatedScore += earned;

    return {
      qId: q.id,
      questionText: q.text,
      studentAnswer:
        studentIdx >= 0 && q.options?.[studentIdx] !== undefined
          ? q.options[studentIdx]
          : studentRaw || 'لم يُجب',
      correctAnswer:
        typeof correctIdx === 'number' && q.options?.[correctIdx] !== undefined
          ? q.options[correctIdx]
          : 'غير محدد',
      points: earned,
      maxPoints: pts,
      isCorrect,
    };
  });

  return { calculatedScore, maxScore, details };
};
