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
  setDoc,
  updateDoc,
  query,
  where,
} from 'firebase/firestore';
import { db } from './firebaseConfig';

// ===================================================
// الأنواع (Interfaces)
// ===================================================

export interface ExamAttemptData {
  examId: string;
  courseId: string;
  studentUid: string;
  studentName?: string;
  studentUniversity?: string;
  examTitle?: string;
  selectedAnswers: Record<string, string>;
  calculatedScore: number;
  examSubmitted: boolean;
  submittedAt: string;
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

  // حفظ فوري في LocalStorage لضمان الاستمرارية وعدم فقدان البيانات
  try {
    const key = `asira_exam_attempts_${studentUid}_${courseId}`;
    const existingStr = localStorage.getItem(key);
    const existing: ExamAttemptData[] = existingStr ? JSON.parse(existingStr) : [];
    const idx = existing.findIndex((a) => a.examId === examData.examId);
    if (idx >= 0) {
      existing[idx] = data;
    } else {
      existing.push(data);
    }
    localStorage.setItem(key, JSON.stringify(existing));

    // حفظ في السجل العام لجميع الطلاب لتمكين واجهة المشرف من القراءة الفورية
    const allKey = 'asira_all_exam_attempts';
    const allStr = localStorage.getItem(allKey);
    const allData: Record<string, ExamAttemptData[]> = allStr ? JSON.parse(allStr) : {};
    if (!allData[courseId]) allData[courseId] = [];
    const allIdx = allData[courseId].findIndex(
      (a) => a.studentUid === studentUid && a.examId === examData.examId
    );
    if (allIdx >= 0) {
      allData[courseId][allIdx] = data;
    } else {
      allData[courseId].push(data);
    }
    localStorage.setItem(allKey, JSON.stringify(allData));
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }

  try {
    const docRef = doc(db, 'users', studentUid, 'examAttempts', docId);
    await setDoc(docRef, data);
  } catch (error) {
    console.info('[StudentDataService] saveExamAttempt fallback to local:', data);
  }
};

export const loadExamAttempts = async (
  studentUid: string,
  courseId: string
): Promise<ExamAttemptData[]> => {
  let localAttempts: ExamAttemptData[] = [];
  try {
    const key = `asira_exam_attempts_${studentUid}_${courseId}`;
    const existingStr = localStorage.getItem(key);
    if (existingStr) {
      localAttempts = JSON.parse(existingStr);
    }
  } catch {
    localAttempts = [];
  }

  try {
    const colRef = collection(db, 'users', studentUid, 'examAttempts');
    const q = query(colRef, where('courseId', '==', courseId));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const fbAttempts = snapshot.docs.map((d) => d.data() as ExamAttemptData);
      // دمج وتحديث التخزين المحلي
      const mergedMap = new Map<string, ExamAttemptData>();
      localAttempts.forEach((a) => mergedMap.set(a.examId, a));
      fbAttempts.forEach((a) => mergedMap.set(a.examId, a));
      const combined = Array.from(mergedMap.values());
      try {
        localStorage.setItem(`asira_exam_attempts_${studentUid}_${courseId}`, JSON.stringify(combined));
      } catch {}
      return combined;
    }
  } catch (error) {
    console.info('[StudentDataService] loadExamAttempts using local fallback for', studentUid, courseId);
  }

  return localAttempts;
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

  // حفظ فوري في LocalStorage للتأكيد على ثبات التسليمات ورقم النسخة
  try {
    const key = `asira_submissions_${studentUid}_${courseId}`;
    const existingStr = localStorage.getItem(key);
    const existing: SubmissionData[] = existingStr ? JSON.parse(existingStr) : [];
    const idx = existing.findIndex((s) => s.assignmentId === submission.assignmentId);
    if (idx >= 0) {
      existing[idx] = data;
    } else {
      existing.push(data);
    }
    localStorage.setItem(key, JSON.stringify(existing));

    // حفظ في السجل العام لجميع التسليمات ليستطيع المدرس استعراضها وتصحيحها
    const allKey = 'asira_all_submissions';
    const allStr = localStorage.getItem(allKey);
    const allData: Record<string, SubmissionData[]> = allStr ? JSON.parse(allStr) : {};
    if (!allData[courseId]) allData[courseId] = [];
    const allIdx = allData[courseId].findIndex(
      (s) => s.studentUid === studentUid && s.assignmentId === submission.assignmentId
    );
    if (allIdx >= 0) {
      allData[courseId][allIdx] = data;
    } else {
      allData[courseId].push(data);
    }
    localStorage.setItem(allKey, JSON.stringify(allData));
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }

  try {
    const docRef = doc(db, 'users', studentUid, 'submissions', docId);
    await setDoc(docRef, data);
  } catch (error) {
    console.info('[StudentDataService] saveSubmission fallback to local:', data);
  }
};

export const loadSubmissions = async (
  studentUid: string,
  courseId: string
): Promise<SubmissionData[]> => {
  let localSubs: SubmissionData[] = [];
  try {
    const key = `asira_submissions_${studentUid}_${courseId}`;
    const existingStr = localStorage.getItem(key);
    if (existingStr) {
      localSubs = JSON.parse(existingStr);
    }
  } catch {
    localSubs = [];
  }

  try {
    const colRef = collection(db, 'users', studentUid, 'submissions');
    const q = query(colRef, where('courseId', '==', courseId));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const fbSubs = snapshot.docs.map((d) => d.data() as SubmissionData);
      const mergedMap = new Map<string, SubmissionData>();
      localSubs.forEach((s) => mergedMap.set(s.assignmentId, s));
      fbSubs.forEach((s) => mergedMap.set(s.assignmentId, s));
      const combined = Array.from(mergedMap.values());
      try {
        localStorage.setItem(`asira_submissions_${studentUid}_${courseId}`, JSON.stringify(combined));
      } catch {}
      return combined;
    }
  } catch (error) {
    console.info('[StudentDataService] loadSubmissions using local fallback for', studentUid, courseId);
  }

  return localSubs;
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
    const docRef = doc(db, 'users', studentUid, 'progress', courseId);
    await setDoc(docRef, data);
  } catch (error) {
    console.info('[StudentDataService] saveCompletedLessons fallback:', data);
  }
};

export const loadCompletedLessons = async (
  studentUid: string,
  courseId: string
): Promise<string[]> => {
  try {
    const docRef = doc(db, 'users', studentUid, 'progress', courseId);
    const snapshot = await getDoc(docRef);
    if (snapshot.exists()) {
      const data = snapshot.data();
      return (data.lessonIds as string[]) || [];
    }
  } catch (error) {
    console.info('[StudentDataService] loadCompletedLessons fallback for', studentUid, courseId);
  }
  return [];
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
    await setDoc(docRef, data);
  } catch (error) {
    console.info('[StudentDataService] savePracticalGrade fallback:', data);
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

  // دمج البيانات المحفوظة محلياً لضمان الظهور الفوري في لوحة تحكم المشرف
  try {
    const allSubsStr = localStorage.getItem('asira_all_submissions');
    if (allSubsStr) {
      const allSubs: Record<string, SubmissionData[]> = JSON.parse(allSubsStr);
      const courseSubs = allSubs[courseId] || [];
      courseSubs.forEach((sub) => {
        if (!result.submissions[sub.studentUid]) {
          result.submissions[sub.studentUid] = [];
        }
        result.submissions[sub.studentUid].push(sub);
      });
    }

    const allExamsStr = localStorage.getItem('asira_all_exam_attempts');
    if (allExamsStr) {
      const allExams: Record<string, ExamAttemptData[]> = JSON.parse(allExamsStr);
      const courseExams = allExams[courseId] || [];
      courseExams.forEach((att) => {
        if (!result.examAttempts[att.studentUid]) {
          result.examAttempts[att.studentUid] = [];
        }
        result.examAttempts[att.studentUid].push(att);
      });
    }
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }

  try {
    // تسليمات التكليفات من Firebase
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
    // محاولات الاختبار من Firebase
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
