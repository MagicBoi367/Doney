import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  DoorOpen,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  LogOut,
  Newspaper,
  Paperclip,
  Pin,
  Printer,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ClassAvatar } from './ClassAvatar';
import { FeedReactionBar } from './FeedReactionBar';
import {
  derivePrivateClassCode,
  downloadAttachedDocumentFile,
  downloadClassMaterialTxt,
  formatMaterialFileSize,
  getMaterialFileExtension,
} from '../data/studentPortalData';
import type {
  AssignmentSubmission,
  ClassAssignment,
  ClassFeedPost,
  ClassJoinRequest,
  ClassMaterial,
  ClassScheduleSlot,
  Exam,
  ExamSubmission,
  FeedPostImage,
  FeedReactionKey,
  Question,
  SubjectId,
  TeacherPrivateClass,
  UserAccount,
} from '../types/exam';
import { appendSystemLog } from '../utils/systemLogs';
import {
  localizeAcademicRank,
  localizeExamCategory,
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import {
  areGradesEqual,
  calculateExamMaxRawScore,
  classifyAcademicRankTT22,
  formatExamCountdown,
  formatGradeLabel,
  formatScheduledDateTime,
  formatScoreVi,
  getExamDurationMinutes,
  getExamVisibilityScope,
  getSubjectMeta,
  isExamScheduledLocked,
  isShortAnswerCorrect,
  OPTION_LETTERS,
} from '../utils/scoring2025';
import { resolvePart2Explanation } from '../utils/examFileParser';
import { useSubjects } from '../utils/subjectStore';
import type { AppView } from './Header';
import { SubjectSearchSelect } from './SubjectSearchSelect';
import { WeeklyCalendarSchedule } from './WeeklyCalendarSchedule';

const STUDENT_PROGRESS_KEY = 'kythi2025_student_hub_progress_v2';

interface StudentHubLocalProgress {
  completedAssignmentIds: string[];
  readMaterialIds: string[];
}

function readProgress(userId: string): StudentHubLocalProgress {
  try {
    const raw = localStorage.getItem(`${STUDENT_PROGRESS_KEY}_${userId}`);
    if (!raw) {
      return { completedAssignmentIds: [], readMaterialIds: [] };
    }
    const parsed = JSON.parse(raw) as Partial<StudentHubLocalProgress>;
    return {
      completedAssignmentIds: Array.isArray(parsed.completedAssignmentIds)
        ? parsed.completedAssignmentIds
        : [],
      readMaterialIds: Array.isArray(parsed.readMaterialIds)
        ? parsed.readMaterialIds
        : [],
    };
  } catch {
    return { completedAssignmentIds: [], readMaterialIds: [] };
  }
}

function saveProgress(userId: string, data: StudentHubLocalProgress): void {
  try {
    localStorage.setItem(`${STUDENT_PROGRESS_KEY}_${userId}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function formatOverviewDate(iso: string, language: 'vi' | 'en'): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString(language === 'en' ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export type StudentHomeSectionId =
  | 'classes'
  | 'schedule'
  | 'materials'
  | 'assignments'
  | 'exams'
  | 'scores';

interface StudentHomeDashboardProps {
  currentUser: UserAccount | null;
  exams: Exam[];
  questions: Question[];
  submissions: ExamSubmission[];
  allPrivateClasses: TeacherPrivateClass[];
  classJoinRequests: ClassJoinRequest[];
  classMaterials: ClassMaterial[];
  classAssignments: ClassAssignment[];
  assignmentSubmissions?: AssignmentSubmission[];
  onAddAssignmentSubmission?: (submission: AssignmentSubmission) => void;
  classSchedules: ClassScheduleSlot[];
  classFeedPosts?: ClassFeedPost[];
  onToggleClassFeedPostReaction?: (
    postId: string,
    reaction: FeedReactionKey,
    userId: string,
  ) => void;
  onRequestJoinClass: (targetClass: TeacherPrivateClass) => {
    ok: boolean;
    error?: string;
    request?: ClassJoinRequest;
  };
  onCancelJoinRequest: (requestId: string) => void;
  onLeaveClassMembership: (classId: string) => void;
  onSelectExamToStart: (exam: Exam) => void;
  onJoinByRoomCode: (code: string) => string | null;
  onOpenPrintableExam: (exam: Exam) => void;
  onNavigate: (view: AppView) => void;
  onViewSubmission: (sub: ExamSubmission) => void;
  requestedSection?: { sectionId: StudentHomeSectionId; nonce: number } | null;
  onSectionActivated?: (sectionId: StudentHomeSectionId) => void;
  activeSection?: StudentHomeSectionId | null;
  onClearSection?: () => void;
  overviewResetNonce?: number;
  activeClassId?: string | null;
  onActiveClassChange?: (classId: string | null) => void;
  activeClassTab?: StudentClassRoomTab | null;
  onActiveClassTabChange?: (tab: StudentClassRoomTab | null) => void;
}

export type StudentClassRoomTab =
  | 'overview'
  | 'feed'
  | 'assignments'
  | 'exams'
  | 'scores'
  | 'schedule'
  | 'materials';

type OverviewSectionKey =
  | 'feed'
  | 'exams'
  | 'materials'
  | 'assignments'
  | 'scores'
  | 'schedule';

const OVERVIEW_SECTION_KEYS: OverviewSectionKey[] = [
  'feed',
  'exams',
  'materials',
  'assignments',
  'scores',
  'schedule',
];

export function StudentHomeDashboard({
  currentUser,
  exams,
  questions,
  submissions,
  allPrivateClasses,
  classJoinRequests,
  classMaterials,
  classAssignments,
  assignmentSubmissions = [],
  onAddAssignmentSubmission,
  classSchedules,
  classFeedPosts = [],
  onToggleClassFeedPostReaction,
  onRequestJoinClass,
  onCancelJoinRequest,
  onLeaveClassMembership,
  onSelectExamToStart,
  onJoinByRoomCode,
  onOpenPrintableExam,
  onNavigate,
  onViewSubmission,
  requestedSection,
  onSectionActivated,
  activeSection = null,
  onClearSection: _onClearSection,
  overviewResetNonce = 0,
  activeClassId: controlledClassId,
  onActiveClassChange,
  activeClassTab: controlledClassTab,
  onActiveClassTabChange,
}: StudentHomeDashboardProps) {
  useSubjects();
  const { language, tx } = useLanguage();
  const userKey = currentUser?.id ?? 'guest_student';
  const [progress, setProgress] = useState<StudentHubLocalProgress>(() =>
    readProgress(userKey),
  );

  useEffect(() => {
    setProgress(readProgress(userKey));
  }, [userKey]);

  const updateProgressState = (
    updater: (prev: StudentHubLocalProgress) => StudentHubLocalProgress,
  ) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveProgress(userKey, next);
      return next;
    });
  };

  // ---------------------------------------------------------------------------
  // 1. CLASS ENROLLMENT (BY CLASS CODE + TEACHER APPROVAL) & CLASS NAVIGATION
  // ---------------------------------------------------------------------------
  const [classActionInput, setClassActionInput] = useState('');
  const [joinFeedback, setJoinFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [appliedClassQuery, setAppliedClassQuery] = useState('');
  const [inlineCardCodeInputs, setInlineCardCodeInputs] = useState<Record<string, string>>(
    {},
  );
  const [internalClassId, setInternalClassId] = useState<string | null>(null);
  const [internalClassTab, setInternalClassTab] =
    useState<StudentClassRoomTab | null>('overview');

  const activeClassId =
    controlledClassId !== undefined ? controlledClassId : internalClassId;
  const classRoomTab =
    controlledClassTab !== undefined ? controlledClassTab : internalClassTab;

  const setActiveClassId = (nextId: string | null) => {
    if (controlledClassId === undefined) {
      setInternalClassId(nextId);
    }
    onActiveClassChange?.(nextId);
  };

  const setClassRoomTab = (nextTab: StudentClassRoomTab | null) => {
    if (controlledClassTab === undefined) {
      setInternalClassTab(nextTab);
    }
    onActiveClassTabChange?.(nextTab);
  };

  const [collapsedOverviewSections, setCollapsedOverviewSections] = useState<
    Record<OverviewSectionKey, boolean>
  >({
    feed: false,
    exams: false,
    materials: false,
    assignments: false,
    scores: false,
    schedule: false,
  });

  useEffect(() => {
    setCollapsedOverviewSections({
      feed: false,
      exams: false,
      materials: false,
      assignments: false,
      scores: false,
      schedule: false,
    });
  }, [activeClassId]);

  const classMap = useMemo(
    () => new Map(allPrivateClasses.map((pc) => [pc.id, pc])),
    [allPrivateClasses],
  );

  const myClassRequests = useMemo(
    () => classJoinRequests.filter((r) => r.studentUserId === userKey),
    [classJoinRequests, userKey],
  );

  const requestByClassId = useMemo(
    () => new Map(myClassRequests.map((r) => [r.classId, r])),
    [myClassRequests],
  );

  const enrolledClassIds = useMemo(() => {
    const approved = new Set<string>();
    for (const req of myClassRequests) {
      if (req.status === 'approved') {
        approved.add(req.classId);
      }
    }
    return approved;
  }, [myClassRequests]);

  const joinedClasses = useMemo(
    () => allPrivateClasses.filter((pc) => enrolledClassIds.has(pc.id)),
    [allPrivateClasses, enrolledClassIds],
  );

  const pendingOrRejectedRequests = useMemo(
    () =>
      myClassRequests.filter(
        (r) =>
          (r.status === 'pending' || r.status === 'rejected') &&
          classMap.has(r.classId),
      ),
    [classMap, myClassRequests],
  );

  const submitJoinWithExactCode = (rawCode: string, expectedClass?: TeacherPrivateClass) => {
    const cleaned = rawCode.trim().toUpperCase().replace(/\s+/g, '-');
    if (!cleaned) {
      setJoinFeedback({
        type: 'error',
        text: tx(
          'Vui lòng nhập mã lớp do giáo viên cung cấp (VD: 12A1-HSG).',
          'Please enter the class code provided by your teacher (e.g. 12A1-HSG).',
        ),
      });
      return;
    }

    const matched = expectedClass
      ? derivePrivateClassCode(expectedClass) === cleaned
        ? expectedClass
        : undefined
      : allPrivateClasses.find((pc) => derivePrivateClassCode(pc) === cleaned);

    if (!matched) {
      setJoinFeedback({
        type: 'error',
        text: expectedClass
          ? tx(
              `Mã lớp chưa đúng cho lớp "${expectedClass.name}". Vui lòng kiểm tra lại với giáo viên.`,
              `Incorrect class code for "${expectedClass.name}". Please check with your teacher.`,
            )
          : tx(
              `Không tìm thấy lớp học nào mang mã "${cleaned}". Vui lòng hỏi lại giáo viên để lấy đúng mã lớp.`,
              `No class found with code "${cleaned}". Please confirm the exact code with your teacher.`,
            ),
      });
      return;
    }

    const res = onRequestJoinClass(matched);
    if (!res.ok) {
      setJoinFeedback({
        type: 'error',
        text: res.error ?? tx('Không thể gửi yêu cầu vào lớp.', 'Unable to submit class join request.'),
      });
      return;
    }

    setClassActionInput('');
    setAppliedClassQuery('');
    setInlineCardCodeInputs((prev) => ({ ...prev, [matched.id]: '' }));
    setJoinFeedback({
      type: 'success',
      text:
        res.request?.status === 'approved' || matched.requireApproval === false
          ? tx(
              `Đã tham gia lớp "${matched.name}" (${derivePrivateClassCode(matched)}) thành công. Bạn có thể vào lớp học ngay.`,
              `Joined class "${matched.name}" (${derivePrivateClassCode(matched)}) successfully. You can enter the classroom now.`,
            )
          : tx(
              `Đã gửi yêu cầu tham gia lớp "${matched.name}" (${derivePrivateClassCode(matched)}). Vui lòng chờ giáo viên duyệt để vào lớp học.`,
              `Join request sent for "${matched.name}" (${derivePrivateClassCode(matched)}). Please wait for teacher approval.`,
            ),
    });
  };

  const handleLeaveClass = (classId: string) => {
    onLeaveClassMembership(classId);
    if (activeClassId === classId) {
      setActiveClassId(null);
      setClassRoomTab(null);
    }
  };

  const handleEnterClassRoom = (
    classId: string,
    initialTab: StudentClassRoomTab = 'overview',
  ) => {
    if (!enrolledClassIds.has(classId)) return;
    const targetCls = classMap.get(classId);
    appendSystemLog({
      category: 'class',
      level: 'info',
      action: tx('Học sinh vào lớp học', 'Student entered classroom'),
      detail: tx(
        `Truy cập trang lớp học "${targetCls?.name ?? classId}".`,
        `Opened classroom "${targetCls?.name ?? classId}".`,
      ),
      actorName: currentUser?.fullName ?? tx('Học sinh (Khách)', 'Student (Guest)'),
      actorRole: currentUser?.role ?? 'guest',
      actorId: currentUser?.id,
      targetLabel: targetCls ? derivePrivateClassCode(targetCls) : classId,
    });
    setActiveClassId(classId);
    setClassRoomTab(initialTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const rawUpperInput = classActionInput
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-');
  const exactCodeMatchedClass = useMemo(
    () =>
      rawUpperInput
        ? allPrivateClasses.find((pc) => derivePrivateClassCode(pc) === rawUpperInput)
        : undefined,
    [allPrivateClasses, rawUpperInput],
  );

  const searchKeyword = normalizeSearchText(appliedClassQuery || classActionInput);
  const rawUpperQuery = (appliedClassQuery || classActionInput)
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-');
  const isSearchingClasses = searchKeyword.length > 0;

  const searchedTeacherClasses = useMemo(() => {
    if (!searchKeyword) return [];
    return allPrivateClasses.filter((pc) => {
      const code = normalizeSearchText(derivePrivateClassCode(pc));
      const teacher = normalizeSearchText(pc.ownerTeacherName);
      const name = normalizeSearchText(pc.name);
      return (
        teacher.includes(searchKeyword) ||
        code === searchKeyword ||
        name.includes(searchKeyword)
      );
    });
  }, [allPrivateClasses, searchKeyword]);

  const handleUnifiedClassFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = classActionInput.trim();
    if (!trimmed) {
      setJoinFeedback({
        type: 'error',
        text: tx(
          'Vui lòng nhập mã lớp (VD: 12A1-HSG) hoặc tên giáo viên / tên lớp để tìm.',
          'Please enter a class code (e.g. 12A1-HSG), teacher name, or class name.',
        ),
      });
      return;
    }

    if (exactCodeMatchedClass) {
      submitJoinWithExactCode(rawUpperInput, exactCodeMatchedClass);
      return;
    }

    setAppliedClassQuery(classActionInput);
    const norm = normalizeSearchText(classActionInput);
    const matches = allPrivateClasses.filter((pc) => {
      const code = normalizeSearchText(derivePrivateClassCode(pc));
      const teacher = normalizeSearchText(pc.ownerTeacherName);
      const name = normalizeSearchText(pc.name);
      return teacher.includes(norm) || code === norm || name.includes(norm);
    });

    if (matches.length === 0) {
      setJoinFeedback({
        type: 'error',
        text: tx(
          `Không tìm thấy lớp học nào khớp mã hoặc từ khóa "${trimmed}". Vui lòng kiểm tra lại với giáo viên.`,
          `No class matched "${trimmed}". Please verify with your teacher.`,
        ),
      });
    } else {
      setJoinFeedback(null);
    }
  };

  // ---------------------------------------------------------------------------
  // 3. FILTERED DATA STRICTLY SCOPED TO JOINED TEACHER CLASSES
  // ---------------------------------------------------------------------------
  const [examSubjectFilter, setExamSubjectFilter] = useState<'all' | SubjectId>('all');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasFutureScheduledExam = useMemo(
    () =>
      exams.some(
        (ex) =>
          ex.status === 'active' &&
          !ex.isPrivate &&
          isExamScheduledLocked(ex, nowMs),
      ),
    [exams, nowMs],
  );

  useEffect(() => {
    if (!hasFutureScheduledExam) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasFutureScheduledExam]);

  const joinedClassExams = useMemo(() => {
    return exams.filter((ex) => {
      if (ex.status !== 'active' || ex.isPrivate) return false;
      if (!ex.privateClassId || !enrolledClassIds.has(ex.privateClassId)) {
        return false;
      }
      if (examSubjectFilter !== 'all' && ex.subject !== examSubjectFilter) {
        return false;
      }
      return true;
    });
  }, [exams, enrolledClassIds, examSubjectFilter]);

  const handleRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = roomCodeInput.trim().toUpperCase();
    if (!trimmed) {
      setRoomError(
        tx(
          'Vui lòng nhập mã bài thi (VD: TOAN2025).',
          'Please enter an exam code (e.g. TOAN2025).',
        ),
      );
      return;
    }
    const matchedInJoined = joinedClassExams.find(
      (ex) => ex.roomCode.toUpperCase() === trimmed,
    );
    if (!matchedInJoined) {
      const existsInSystem = exams.find(
        (ex) => ex.roomCode.toUpperCase() === trimmed && !ex.isPrivate,
      );
      if (
        existsInSystem &&
        existsInSystem.privateClassId &&
        getExamVisibilityScope(existsInSystem) === 'class'
      ) {
        const cls = classMap.get(existsInSystem.privateClassId);
        if (cls && !enrolledClassIds.has(cls.id)) {
          setRoomError(
            tx(
              `Bài thi "${trimmed}" chỉ dành cho học sinh trong lớp "${cls.name}" (${derivePrivateClassCode(cls)}). Hãy tham gia lớp học này trước để làm bài.`,
              `Exam "${trimmed}" is restricted to class "${cls.name}" (${derivePrivateClassCode(cls)}). Please join that class first.`,
            ),
          );
          return;
        }
      }
      const err = onJoinByRoomCode(trimmed);
      if (err) {
        setRoomError(err);
      } else {
        setRoomError(null);
        setRoomCodeInput('');
      }
      return;
    }
    onSelectExamToStart(matchedInJoined);
    setRoomError(null);
    setRoomCodeInput('');
  };

  const [materialSubjectFilter, setMaterialSubjectFilter] = useState<'all' | SubjectId>(
    'all',
  );
  const [activeMaterial, setActiveMaterial] = useState<ClassMaterial | null>(null);

  const joinedClassMaterials = useMemo(() => {
    return classMaterials.filter((mat) => {
      if (!enrolledClassIds.has(mat.classId)) return false;
      if (materialSubjectFilter !== 'all' && mat.subject !== materialSubjectFilter) {
        return false;
      }
      return true;
    });
  }, [classMaterials, enrolledClassIds, materialSubjectFilter]);

  const joinedClassAssignments = useMemo(() => {
    return classAssignments.filter((asg) => enrolledClassIds.has(asg.classId));
  }, [classAssignments, enrolledClassIds]);

  const joinedClassSchedules = useMemo(() => {
    return classSchedules.filter((slot) => enrolledClassIds.has(slot.classId));
  }, [classSchedules, enrolledClassIds]);

  // Scoreboard (Module 4) — strictly student's own submissions
  const scoreStats = useMemo(() => {
    if (submissions.length === 0) {
      return { count: 0, avg: 0, best: 0 };
    }
    const sum = submissions.reduce((acc, s) => acc + s.totalScore, 0);
    const best = Math.max(...submissions.map((s) => s.totalScore));
    return {
      count: submissions.length,
      avg: sum / submissions.length,
      best,
    };
  }, [submissions]);

  // Interactive Assignment Modal State
  const [activeAssignment, setActiveAssignment] =
    useState<ClassAssignment | null>(null);
  const [practiceAnswers, setPracticeAnswers] = useState<Record<string, number>>({});
  const [tfAnswers, setTfAnswers] = useState<
    Record<string, Partial<Record<'a' | 'b' | 'c' | 'd', boolean>>>
  >({});
  const [shortAnswers, setShortAnswers] = useState<Record<string, string>>({});
  const [practiceSubmitted, setPracticeSubmitted] = useState(false);
  const [sampledPracticeQuestions, setSampledPracticeQuestions] = useState<Question[] | null>(
    null,
  );

  const openAssignmentPractice = (asg: ClassAssignment) => {
    setActiveAssignment(asg);
    setPracticeAnswers({});
    setTfAnswers({});
    setShortAnswers({});
    setPracticeSubmitted(false);
    if (asg.questions && asg.questions.length > 0) {
      const pool = asg.questions.filter((q) => q.type !== 'true_false');
      const targetList = pool.length > 0 ? pool : asg.questions;
      const limit =
        asg.questionCount && asg.questionCount > 0
          ? Math.min(targetList.length, asg.questionCount)
          : targetList.length;
      if (limit < targetList.length) {
        const shuffled = [...targetList];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        setSampledPracticeQuestions(shuffled.slice(0, limit));
      } else {
        setSampledPracticeQuestions(targetList);
      }
    } else {
      setSampledPracticeQuestions(null);
    }
  };

  const openAssignmentResultReview = (asg: ClassAssignment, sub: AssignmentSubmission) => {
    setActiveAssignment(asg);
    setSampledPracticeQuestions(
      sub.questionsSnapshot && sub.questionsSnapshot.length > 0
        ? sub.questionsSnapshot
        : asg.questions ?? null,
    );
    setPracticeAnswers(sub.answers?.part1 ?? {});
    setTfAnswers(sub.answers?.part2 ?? {});
    setShortAnswers(sub.answers?.part3 ?? {});
    setPracticeSubmitted(true);
  };

  const assignmentPracticeQuestions = useMemo(() => {
    if (!activeAssignment) return [];
    if (sampledPracticeQuestions && sampledPracticeQuestions.length > 0) {
      return sampledPracticeQuestions;
    }
    if (activeAssignment.questions && activeAssignment.questions.length > 0) {
      return activeAssignment.questions;
    }
    const matching = questions.filter(
      (q) =>
        q.type === 'multiple_choice' &&
        q.subject === activeAssignment.subject &&
        q.options &&
        q.options.length === 4,
    );
    const gradeMatched = matching.filter((q) => areGradesEqual(q.grade, activeAssignment.grade));
    const pool = gradeMatched.length >= 3 ? gradeMatched : matching;
    return pool.slice(0, 5);
  }, [activeAssignment, questions, sampledPracticeQuestions]);

  const submitActiveAssignmentPractice = () => {
    if (!activeAssignment) return;
    setPracticeSubmitted(true);
    markAssignmentCompleted(activeAssignment.id);
    const qs = assignmentPracticeQuestions;
    const totalQuestions = qs.length;
    const correctCount = qs.filter((q) =>
      isAssignmentQuestionCorrect(q, practiceAnswers, tfAnswers, shortAnswers),
    ).length;
    const score10 =
      totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 10 * 100) / 100 : 0;
    onAddAssignmentSubmission?.({
      id: `asgsub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      assignmentId: activeAssignment.id,
      classId: activeAssignment.classId,
      studentUserId: userKey,
      studentName: currentUser?.fullName ?? tx('Học sinh (Xem thử)', 'Student (Preview)'),
      studentSbd: currentUser?.studentSbd,
      studentClass: currentUser?.studentClass,
      correctCount,
      totalQuestions,
      score10,
      submittedAt: new Date().toISOString(),
      questionsSnapshot: qs,
      answers: {
        part1: { ...practiceAnswers },
        part2: { ...tfAnswers },
        part3: { ...shortAnswers },
      },
    });
  };

  const markAssignmentCompleted = (assignmentId: string) => {
    updateProgressState((prev) => {
      if (prev.completedAssignmentIds.includes(assignmentId)) return prev;
      return {
        ...prev,
        completedAssignmentIds: [...prev.completedAssignmentIds, assignmentId],
      };
    });
  };

  const markMaterialRead = (materialId: string) => {
    updateProgressState((prev) => {
      if (prev.readMaterialIds.includes(materialId)) return prev;
      return {
        ...prev,
        readMaterialIds: [...prev.readMaterialIds, materialId],
      };
    });
  };

  const openMaterialReader = (mat: ClassMaterial) => {
    markMaterialRead(mat.id);
    setActiveMaterial(mat);
  };

  const activeClassObj = activeClassId ? classMap.get(activeClassId) ?? null : null;

  const activeClassExams = useMemo(() => {
    if (!activeClassObj) return [];
    return exams.filter(
      (ex) =>
        ex.status === 'active' &&
        !ex.isPrivate &&
        ex.privateClassId === activeClassObj.id,
    );
  }, [activeClassObj, exams]);

  const activeClassMaterials = useMemo(() => {
    if (!activeClassObj) return [];
    return classMaterials.filter((m) => m.classId === activeClassObj.id);
  }, [activeClassObj, classMaterials]);

  const activeClassAssignments = useMemo(() => {
    if (!activeClassObj) return [];
    return classAssignments.filter((a) => a.classId === activeClassObj.id);
  }, [activeClassObj, classAssignments]);

  const activeClassSchedules = useMemo(() => {
    if (!activeClassObj) return [];
    return classSchedules.filter((s) => s.classId === activeClassObj.id);
  }, [activeClassObj, classSchedules]);

  const activeClassFeedItems = useMemo(() => {
    if (!activeClassObj) return [];
    const items = classFeedPosts
      .filter((p) => p.classId === activeClassObj.id)
      .map((post) => ({
        id: `sfeed_post_${post.id}`,
        kind: 'announcement' as const,
        kindLabel: post.pinned
          ? tx('Thông báo · Đã ghim', 'Announcement · Pinned')
          : tx('Thông báo', 'Announcement'),
        title: post.title,
        detail: post.content,
        authorName: post.ownerTeacherName,
        createdAt: post.createdAt,
        pinned: post.pinned,
        post,
      }));

    items.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });

    return items;
  }, [activeClassObj, classFeedPosts, tx]);

  const activeClassSubmissions = useMemo(() => {
    if (!activeClassObj) return [];
    const examIds = new Set(activeClassExams.map((ex) => ex.id));
    const roomCodes = new Set([
      ...activeClassExams.map((ex) => ex.roomCode.trim().toUpperCase()),
      ...activeClassAssignments
        .map((a) => (a.relatedRoomCode ?? '').trim().toUpperCase())
        .filter(Boolean),
    ]);
    return submissions.filter((sub) => {
      if (examIds.has(sub.examId)) return true;
      if (roomCodes.has(sub.roomCode.trim().toUpperCase())) return true;
      if (!activeClassObj.subject || sub.subject === activeClassObj.subject) {
        return true;
      }
      return false;
    });
  }, [activeClassAssignments, activeClassExams, activeClassObj, submissions]);

  const activeClassScoreStats = useMemo(() => {
    if (activeClassSubmissions.length === 0) return { count: 0, avg: 0, best: 0 };
    const sum = activeClassSubmissions.reduce((acc, s) => acc + s.totalScore, 0);
    const best = Math.max(...activeClassSubmissions.map((s) => s.totalScore));
    return {
      count: activeClassSubmissions.length,
      avg: sum / activeClassSubmissions.length,
      best,
    };
  }, [activeClassSubmissions]);

  const [scheduleClassFilter, setScheduleClassFilter] = useState<'all' | string>('all');
  const [showAllFeedItems, setShowAllFeedItems] = useState(false);
  const [activeFeedLightboxImage, setActiveFeedLightboxImage] = useState<FeedPostImage | null>(null);

  const isOverviewPage = activeSection === null;
  const isStandaloneClassesPage = activeSection === 'classes';
  const isStandaloneSchedulePage = activeSection === 'schedule';
  const showMaterialsAndAssignments =
    activeSection === 'materials' || activeSection === 'assignments';
  const showExamsSection = activeSection === 'exams';
  const showScoresSection = activeSection === 'scores';

  const allJoinedMaterials = useMemo(
    () => classMaterials.filter((mat) => enrolledClassIds.has(mat.classId)),
    [classMaterials, enrolledClassIds],
  );

  const unreadMaterials = useMemo(
    () => allJoinedMaterials.filter((mat) => !progress.readMaterialIds.includes(mat.id)),
    [allJoinedMaterials, progress.readMaterialIds],
  );

  const latestAssignmentSubmissionMap = useMemo(() => {
    const map = new Map<string, AssignmentSubmission>();
    for (const sub of assignmentSubmissions) {
      if (sub.studentUserId !== userKey) continue;
      const existing = map.get(sub.assignmentId);
      if (
        !existing ||
        new Date(sub.submittedAt).getTime() > new Date(existing.submittedAt).getTime()
      ) {
        map.set(sub.assignmentId, sub);
      }
    }
    return map;
  }, [assignmentSubmissions, userKey]);

  const completedAssignmentIdSet = useMemo(() => {
    const set = new Set<string>(progress.completedAssignmentIds);
    latestAssignmentSubmissionMap.forEach((_, assignmentId) => set.add(assignmentId));
    return set;
  }, [progress.completedAssignmentIds, latestAssignmentSubmissionMap]);

  const pendingAssignments = useMemo(
    () =>
      joinedClassAssignments.filter(
        (asg) => !completedAssignmentIdSet.has(asg.id),
      ),
    [joinedClassAssignments, completedAssignmentIdSet],
  );

  const joinedClassFeedItems = useMemo(() => {
    const items = classFeedPosts
      .filter((post) => enrolledClassIds.has(post.classId))
      .map((post) => ({
        id: `feed_post_${post.id}`,
        postId: post.id,
        classId: post.classId,
        teacherName: post.ownerTeacherName,
        kindLabel: post.pinned
          ? tx('Thông báo lớp học · Đã ghim', 'Class Notice · Pinned')
          : tx('Thông báo lớp học', 'Class Notice'),
        title: post.title,
        detail: post.content,
        images: post.images ?? [],
        reactions: post.reactions ?? {},
        createdAt: post.createdAt,
        pinned: post.pinned,
      }));

    items.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });

    return items;
  }, [classFeedPosts, enrolledClassIds, tx]);

  const achievementRows = useMemo(() => {
    interface AchievementRow {
      key: string;
      classId: string | null;
      className: string;
      classCode: string | null;
      teacherName: string;
      subjectId: SubjectId | null;
      subjectLabel: string;
      examCount: number;
      averageScore: number | null;
      rankLabel: string;
    }

    const rows: AchievementRow[] = [];
    const coveredSubjectIds = new Set<SubjectId>();

    for (const pc of joinedClasses) {
      const classExams = exams.filter((ex) => ex.privateClassId === pc.id);
      const effectiveSubject = pc.subject ?? classExams[0]?.subject;
      if (effectiveSubject) {
        coveredSubjectIds.add(effectiveSubject);
      }

      const classExamIds = new Set(classExams.map((ex) => ex.id));
      const classMatchedSubs = submissions.filter((sub) => classExamIds.has(sub.examId));
      const subjectMatchedSubs = effectiveSubject
        ? submissions.filter((sub) => sub.subject === effectiveSubject)
        : [];
      const relevantSubs =
        subjectMatchedSubs.length > 0 ? subjectMatchedSubs : classMatchedSubs;

      const avg =
        relevantSubs.length > 0
          ? relevantSubs.reduce((acc, s) => acc + s.totalScore, 0) / relevantSubs.length
          : null;

      rows.push({
        key: `class_${pc.id}`,
        classId: pc.id,
        className: pc.name,
        classCode: derivePrivateClassCode(pc),
        teacherName: pc.ownerTeacherName,
        subjectId: effectiveSubject ?? null,
        subjectLabel: effectiveSubject
          ? localizeSubjectName(
              effectiveSubject,
              getSubjectMeta(effectiveSubject).name,
              language,
            )
          : tx('Tổng hợp', 'General'),
        examCount: relevantSubs.length,
        averageScore: avg,
        rankLabel:
          avg !== null
            ? localizeAcademicRank(classifyAcademicRankTT22(avg).label, language)
            : tx('Chưa có điểm', 'No scores yet'),
      });
    }

    const extraSubjects = new Map<SubjectId, ExamSubmission[]>();
    for (const sub of submissions) {
      if (coveredSubjectIds.has(sub.subject)) continue;
      const list = extraSubjects.get(sub.subject) ?? [];
      list.push(sub);
      extraSubjects.set(sub.subject, list);
    }

    for (const [subjectId, subs] of extraSubjects.entries()) {
      const avg = subs.reduce((acc, s) => acc + s.totalScore, 0) / subs.length;
      rows.push({
        key: `subject_${subjectId}`,
        classId: null,
        className: tx('Ngoài lớp học (Tự luyện)', 'Open Practice'),
        classCode: null,
        teacherName: tx('Hệ thống', 'Platform'),
        subjectId,
        subjectLabel: localizeSubjectName(
          subjectId,
          getSubjectMeta(subjectId).name,
          language,
        ),
        examCount: subs.length,
        averageScore: avg,
        rankLabel: localizeAcademicRank(classifyAcademicRankTT22(avg).label, language),
      });
    }

    return rows;
  }, [exams, joinedClasses, language, submissions, tx]);

  const filteredScheduleClasses = useMemo(() => {
    if (scheduleClassFilter === 'all') return joinedClasses;
    const exists = joinedClasses.some((c) => c.id === scheduleClassFilter);
    return exists ? joinedClasses.filter((c) => c.id === scheduleClassFilter) : joinedClasses;
  }, [joinedClasses, scheduleClassFilter]);

  const filteredScheduleSlots = useMemo(() => {
    if (scheduleClassFilter === 'all') return joinedClassSchedules;
    const exists = joinedClasses.some((c) => c.id === scheduleClassFilter);
    return exists
      ? joinedClassSchedules.filter((s) => s.classId === scheduleClassFilter)
      : joinedClassSchedules;
  }, [joinedClassSchedules, joinedClasses, scheduleClassFilter]);

  const prevOverviewResetNonceRef = useRef(overviewResetNonce);

  useEffect(() => {
    if (prevOverviewResetNonceRef.current === overviewResetNonce) return;
    prevOverviewResetNonceRef.current = overviewResetNonce;
    if (!overviewResetNonce) return;
    if (controlledClassId === undefined) {
      setInternalClassId(null);
    }
    onActiveClassChange?.(null);
    if (controlledClassTab === undefined) {
      setInternalClassTab(null);
    }
    onActiveClassTabChange?.(null);
    if (!requestedSection) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overviewResetNonce]);

  useEffect(() => {
    if (!requestedSection) return;
    if (controlledClassId === undefined) {
      setInternalClassId(null);
    }
    onActiveClassChange?.(null);
    if (controlledClassTab === undefined) {
      setInternalClassTab(null);
    }
    onActiveClassTabChange?.(null);
    if (
      requestedSection.sectionId === 'classes' ||
      requestedSection.sectionId === 'schedule'
    ) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const targetId =
      activeSection === null && requestedSection.sectionId === 'materials'
        ? 'portal-overview-unread-materials'
        : activeSection === null && requestedSection.sectionId === 'assignments'
          ? 'portal-overview-pending-assignments'
          : `portal-section-${requestedSection.sectionId}`;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedSection]);

  // ---------------------------------------------------------------------------
  // RENDER CLASS ROOM PAGE ("Trang lớp học" khi bấm "Vào lớp học" — đồng bộ giao diện Giáo viên, bỏ Thành viên)
  // ---------------------------------------------------------------------------
  if (activeClassObj) {
    const isOverviewMode = classRoomTab === 'overview';
    const allOverviewCollapsed = OVERVIEW_SECTION_KEYS.every(
      (key) => collapsedOverviewSections[key],
    );
    const isFeedCollapsed = isOverviewMode && collapsedOverviewSections.feed;
    const isExamsCollapsed = isOverviewMode && collapsedOverviewSections.exams;
    const isMaterialsCollapsed = isOverviewMode && collapsedOverviewSections.materials;
    const isAssignmentsCollapsed =
      isOverviewMode && collapsedOverviewSections.assignments;
    const isScoresCollapsed = isOverviewMode && collapsedOverviewSections.scores;
    const isScheduleCollapsed = isOverviewMode && collapsedOverviewSections.schedule;

    const toggleOverviewSection = (key: OverviewSectionKey) => {
      setCollapsedOverviewSections((prev) => ({
        ...prev,
        [key]: !prev[key],
      }));
    };

    const toggleAllOverviewSections = () => {
      const nextVal = !allOverviewCollapsed;
      setCollapsedOverviewSections({
        feed: nextVal,
        exams: nextVal,
        materials: nextVal,
        assignments: nextVal,
        scores: nextVal,
        schedule: nextVal,
      });
    };

    const renderOverviewCollapseButton = (
      key: OverviewSectionKey,
      sectionLabel: string,
    ) => {
      if (!isOverviewMode) return null;
      const isCollapsed = collapsedOverviewSections[key];
      return (
        <button
          type="button"
          onClick={() => toggleOverviewSection(key)}
          aria-expanded={!isCollapsed}
          aria-label={
            isCollapsed
              ? tx(`Mở rộng mục ${sectionLabel}`, `Expand ${sectionLabel}`)
              : tx(`Thu nhỏ mục ${sectionLabel}`, `Collapse ${sectionLabel}`)
          }
          className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-300 ease-out ${
              isCollapsed ? 'rotate-0' : 'rotate-180'
            }`}
          />
          <span>{isCollapsed ? tx('Mở rộng', 'Expand') : tx('Thu nhỏ', 'Collapse')}</span>
        </button>
      );
    };

    return (
      <div
        key={`${activeClassObj.id}-${classRoomTab ?? 'none'}`}
        className={`animate-panel-enter ${
          !isOverviewMode ? 'flex flex-1 flex-col gap-6' : 'space-y-6'
        }`}
      >

        {classRoomTab === null && (
          <div className="group/empty classroom-empty-box flex flex-1 min-h-[340px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white px-6 py-12 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
            <div className="classroom-empty-badge mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
              <BookOpen className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {tx(
                'Chọn một mục trên thanh menu để hiển thị nội dung lớp học',
                'Select an item in the menu to view class content',
              )}
            </p>
            <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {tx('Hãy nhấn vào ', 'Click ')}
              <strong className="font-semibold text-slate-700 dark:text-slate-300">
                {tx('Tổng quan lớp học', 'Class Overview')}
              </strong>
              ,{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-300">
                {tx('Bảng tin', 'Class Feed')}
              </strong>
              ,{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-300">
                {tx('Bài tập', 'Assignments')}
              </strong>
              ,{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-300">
                {tx('Bài thi', 'Exams')}
              </strong>
              ,{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-300">
                {tx('Kết quả thi', 'Results')}
              </strong>{' '}
              {tx('hoặc', 'or')}{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-300">
                {tx('Lịch học', 'Schedule')}
              </strong>
              {tx(
                ' trên thanh menu bên phải để xem chi tiết bên dưới.',
                ' on the right menu to view details below.',
              )}
            </p>
          </div>
        )}

        {isOverviewMode && (
          <div className="classroom-section-card flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-200">
                {tx('Tổng quan lớp học', 'Class Overview')}
              </span>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
                ·
              </span>
              <span className="text-slate-500 tabular-nums dark:text-slate-400">
                {OVERVIEW_SECTION_KEYS.filter((k) => !collapsedOverviewSections[k]).length}/
                {OVERVIEW_SECTION_KEYS.length}{' '}
                {tx('mục đang mở', 'sections expanded')}
              </span>
            </div>
            <button
              type="button"
              onClick={toggleAllOverviewSections}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-300 ease-out ${
                  allOverviewCollapsed ? 'rotate-0' : 'rotate-180'
                }`}
              />
              <span>
                {allOverviewCollapsed
                  ? tx('Mở rộng tất cả', 'Expand all')
                  : tx('Thu nhỏ tất cả', 'Collapse all')}
              </span>
            </button>
          </div>
        )}

        {/* Tab: Class Feed ("Bảng tin lớp học") */}
        {(classRoomTab === 'feed' || classRoomTab === 'overview') && (
          <section
            id="student-class-feed-section"
            className={`classroom-section-card classroom-stagger-1 relative flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'min-h-[420px] flex-1' : !isFeedCollapsed ? 'min-h-[420px]' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/70 via-[#06B6D4]/50 to-transparent dark:from-[#22D3EE]/65 dark:via-[#0057FF]/35"
            />
            <div className="flex min-h-0 flex-1 flex-col p-6 sm:p-8">
              <div
                className={`flex shrink-0 flex-wrap items-center justify-between gap-3 ${
                  !isFeedCollapsed ? 'border-b border-slate-200/90 pb-5 dark:border-slate-800' : ''
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0057FF] to-[#06B6D4] text-white shadow-sm shadow-[#0057FF]/20">
                    <Newspaper className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                        {tx('Bảng tin lớp học', 'Class Feed')}
                      </h2>
                      {isFeedCollapsed && (
                        <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                          ({activeClassFeedItems.length})
                        </span>
                      )}
                    </div>
                    {!isFeedCollapsed && (
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        {tx(
                          'Theo dõi thông báo từ giáo viên và các cập nhật mới nhất trong lớp học.',
                          'Follow announcements from your teacher and the latest updates in this class.',
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {!isFeedCollapsed && (
                    <span className="font-mono text-xs font-semibold text-[#0057FF] tabular-nums dark:text-[#22D3EE]">
                      {activeClassFeedItems.length} {tx('bài viết', 'posts')}
                    </span>
                  )}
                  {renderOverviewCollapseButton('feed', tx('Bảng tin lớp học', 'Class Feed'))}
                </div>
              </div>

              <div
                className={
                  isOverviewMode
                    ? `grid flex-1 transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                        isFeedCollapsed
                          ? 'pointer-events-none grid-rows-[0fr] opacity-0'
                          : 'grid-rows-[1fr] opacity-100'
                      }`
                    : 'flex flex-1 flex-col'
                }
                aria-hidden={isFeedCollapsed}
                inert={isFeedCollapsed}
              >
                <div
                  className={
                    isOverviewMode
                      ? 'flex min-h-0 flex-col overflow-hidden'
                      : 'flex flex-1 flex-col'
                  }
                >
                  <div className="flex flex-1 flex-col gap-5 pt-5">
                    {activeClassFeedItems.length === 0 ? (
                      <div className="group/empty classroom-empty-box flex min-h-[240px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white px-6 py-12 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
                        <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                          <Newspaper className="h-5 w-5" />
                        </div>
                        <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {tx(
                            'Chưa có nội dung nào trong bảng tin lớp học',
                            'No items in this class feed yet',
                          )}
                        </p>
                        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                          {tx(
                            'Các thông báo và hoạt động của lớp do giáo viên đăng sẽ hiển thị tại đây.',
                            'Class announcements and updates posted by your teacher will appear here.',
                          )}
                        </p>
                      </div>
                    ) : (
                      <div className="-mx-3 divide-y divide-slate-100 dark:divide-slate-800/80">
                      {activeClassFeedItems.map((item) => {
                        const dateObj = new Date(item.createdAt);
                        const dateStr = Number.isNaN(dateObj.getTime())
                          ? ''
                          : dateObj.toLocaleDateString(
                              language === 'en' ? 'en-GB' : 'vi-VN',
                              { day: '2-digit', month: '2-digit', year: 'numeric' },
                            );

                        return (
                          <article
                            key={item.id}
                            className="rounded-xl px-3 py-5 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40"
                          >
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="inline-flex items-center gap-1 font-semibold text-[#0057FF] dark:text-[#22D3EE]">
                                {item.pinned && <Pin className="h-3 w-3 shrink-0" />}
                                <span>{item.kindLabel}</span>
                              </span>
                              {item.authorName && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {tx('GV', 'Teacher')} {item.authorName}
                                  </span>
                                </>
                              )}
                              {dateStr && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">{dateStr}</span>
                                </>
                              )}
                            </div>

                            <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </h3>
                            {item.detail && (
                              <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                                {item.detail}
                              </p>
                            )}
                            {item.post.images && item.post.images.length > 0 && (
                              <div
                                className={`mt-4 grid gap-3 ${
                                  item.post.images.length === 1
                                    ? 'max-w-xl grid-cols-1'
                                    : 'max-w-2xl grid-cols-1 sm:grid-cols-2'
                                }`}
                              >
                                {item.post.images.map((img, idx) => (
                                  <button
                                    key={`${img.name}-${idx}`}
                                    type="button"
                                    onClick={() => setActiveFeedLightboxImage(img)}
                                    className="group/img cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left dark:border-slate-700 dark:bg-slate-950"
                                  >
                                    <img
                                      src={img.dataUrl}
                                      alt={img.name}
                                      loading="lazy"
                                      className="max-h-72 w-full object-cover transition-transform duration-300 ease-out group-hover/img:scale-[1.03]"
                                    />
                                  </button>
                                ))}
                              </div>
                            )}
                            <FeedReactionBar
                              reactions={item.post.reactions}
                              currentUserId={userKey}
                              language={language}
                              canReact={Boolean(onToggleClassFeedPostReaction)}
                              onToggleReaction={(reaction) =>
                                onToggleClassFeedPostReaction?.(
                                  item.post.id,
                                  reaction,
                                  userKey,
                                )
                              }
                            />
                          </article>
                        );
                      })}
                    </div>
                  )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Tab: Exams ("Bài thi") */}
        {(classRoomTab === 'exams' || classRoomTab === 'overview') && (
          <section
            className={`classroom-section-card classroom-stagger-2 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/70 via-[#06B6D4]/50 to-transparent dark:from-[#22D3EE]/65 dark:via-[#0057FF]/35"
            />
            <div className={`p-6 ${!isOverviewMode ? 'flex flex-1 flex-col' : ''}`}>
              <div
                className={`flex flex-wrap items-center justify-between gap-3 ${
                  !isExamsCollapsed ? 'border-b border-slate-200/85 pb-4 dark:border-slate-800' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50/90 text-[#0057FF] ring-1 ring-blue-100/90 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                    <KeyRound className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                        {tx('Bài thi', 'Exams')}
                      </h2>
                      {isExamsCollapsed && (
                        <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                          ({activeClassExams.length})
                        </span>
                      )}
                    </div>
                    {!isExamsCollapsed && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {tx(
                          'Chọn bài thi bên dưới để xem đề chuẩn A4 hoặc bắt đầu làm bài ngay trong lớp học.',
                          'Select an exam below to preview the A4 paper or start taking the exam.',
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {!isExamsCollapsed && (
                    <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                      {activeClassExams.length} {tx('bài thi', 'exams')}
                    </span>
                  )}
                  {renderOverviewCollapseButton('exams', tx('Bài thi', 'Exams'))}
                </div>
              </div>

              <div
                className={
                  isOverviewMode
                    ? `grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                        isExamsCollapsed
                          ? 'pointer-events-none grid-rows-[0fr] opacity-0'
                          : 'grid-rows-[1fr] opacity-100'
                      }`
                    : 'flex flex-1 flex-col'
                }
                aria-hidden={isExamsCollapsed}
                inert={isExamsCollapsed}
              >
                <div
                  className={
                    isOverviewMode ? 'min-h-0 overflow-hidden' : 'flex flex-1 flex-col'
                  }
                >
                  {activeClassExams.length === 0 ? (
                    <div
                      className={`group/empty classroom-empty-box mt-5 rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20 ${
                        !isOverviewMode
                          ? 'flex flex-1 min-h-[260px] flex-col items-center justify-center'
                          : ''
                      }`}
                    >
                      <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                        <KeyRound className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {tx(
                          'Giáo viên chưa gửi bài thi nào vào lớp học này.',
                          'No exams assigned to this class yet.',
                        )}
                      </p>
                      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {tx(
                          'Các bài thi được giáo viên giao cho lớp sẽ xuất hiện tại đây.',
                          'Exams assigned to this class by your teacher will appear here.',
                        )}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {activeClassExams.map((exam) => {
                        const totalQ =
                          exam.part1QuestionIds.length +
                          exam.part2QuestionIds.length +
                          exam.part3QuestionIds.length;
                        const maxRaw = calculateExamMaxRawScore(exam);
                        const examSubmissions = submissions
                          .filter((s) => s.examId === exam.id)
                          .sort(
                            (a, b) =>
                              new Date(b.submittedAt).getTime() -
                              new Date(a.submittedAt).getTime(),
                          );
                        const myAttempts = examSubmissions.length;
                        const latestSubmission = examSubmissions[0] ?? null;
                        const maxAttempts = exam.maxAttempts
                          ? Math.max(1, Math.min(99, exam.maxAttempts))
                          : null;
                        const hasSubmitted = myAttempts > 0 && latestSubmission !== null;
                        const isAttemptsExhausted =
                          maxAttempts !== null && myAttempts >= maxAttempts;
                        const scheduledLocked = isExamScheduledLocked(exam, nowMs);

                        return (
                          <article
                            key={exam.id}
                            className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80"
                          >
                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <span>{localizeExamCategory(exam.category, language)}</span>
                                <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                                  {tx('Mã phòng', 'Room code')}: {exam.roomCode}
                                </span>
                              </div>
                              <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-slate-50">
                                {exam.title}
                              </h3>
                              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5" />
                                  {getExamDurationMinutes(exam)} {tx('phút', 'min')}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {totalQ} {tx('câu', 'questions')} ({formatScoreVi(maxRaw)}{' '}
                                  {tx('điểm', 'pts')})
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    isAttemptsExhausted
                                      ? 'font-semibold text-amber-700 dark:text-amber-400'
                                      : hasSubmitted
                                        ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                        : ''
                                  }
                                >
                                  {maxAttempts !== null
                                    ? isAttemptsExhausted
                                      ? tx(
                                          `Đã nộp ${myAttempts}/${maxAttempts} lượt (Hết lượt)`,
                                          `Submitted ${myAttempts}/${maxAttempts} (Limit reached)`,
                                        )
                                      : myAttempts > 0
                                        ? tx(
                                            `Đã nộp ${myAttempts}/${maxAttempts} lượt`,
                                            `Submitted ${myAttempts}/${maxAttempts}`,
                                          )
                                        : tx(
                                            `Chưa làm (tối đa ${maxAttempts} lượt)`,
                                            `Not attempted (max ${maxAttempts})`,
                                          )
                                    : myAttempts > 0
                                      ? tx(`Đã nộp ${myAttempts} lần`, `Submitted ${myAttempts}x`)
                                      : tx('Chưa làm bài', 'Not attempted')}
                                </span>
                              </p>
                              {scheduledLocked && exam.scheduledStartAt && (
                                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 tabular-nums dark:text-indigo-300">
                                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    {tx('Mở lúc', 'Opens')}{' '}
                                    {formatScheduledDateTime(exam.scheduledStartAt, language)} ·{' '}
                                    {tx('Còn', 'In')}{' '}
                                    {formatExamCountdown(exam.scheduledStartAt, nowMs, language)}
                                  </span>
                                </p>
                              )}
                            </div>

                            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                              <div className="flex flex-wrap items-center gap-2">
                                {(hasSubmitted || isAttemptsExhausted) && latestSubmission && (
                                  <button
                                    type="button"
                                    onClick={() => onViewSubmission(latestSubmission)}
                                    className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                                      isAttemptsExhausted
                                        ? 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                                        : 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60'
                                    }`}
                                  >
                                    <FileSpreadsheet className="h-3.5 w-3.5" />
                                    <span>{tx('Xem kết quả bài thi', 'View Exam Result')}</span>
                                  </button>
                                )}

                                {isAttemptsExhausted ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="inline-flex cursor-not-allowed items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400"
                                  >
                                    <span>{tx('Đã hết lượt', 'Limit reached')}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={scheduledLocked}
                                    onClick={() => onSelectExamToStart(exam)}
                                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-blue-600 dark:hover:bg-blue-500"
                                  >
                                    <span>
                                      {scheduledLocked
                                        ? tx(
                                            `Mở sau ${formatExamCountdown(exam.scheduledStartAt, nowMs, language)}`,
                                            `Opens in ${formatExamCountdown(exam.scheduledStartAt, nowMs, language)}`,
                                          )
                                        : hasSubmitted
                                          ? tx('Làm lại', 'Retake')
                                          : tx('Làm bài thi', 'Take Exam')}
                                    </span>
                                    {!scheduledLocked && <ArrowRight className="h-3.5 w-3.5" />}
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Tab: Materials ("Tài liệu") */}
        {(classRoomTab === 'materials' || classRoomTab === 'overview') && (
          <section
            className={`classroom-section-card classroom-stagger-3 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#06B6D4]/80 via-[#0057FF]/45 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/35"
            />
            <div className={`p-6 ${!isOverviewMode ? 'flex flex-1 flex-col' : ''}`}>
              <div
                className={`flex flex-wrap items-center justify-between gap-3 ${
                  !isMaterialsCollapsed
                    ? 'border-b border-slate-200/85 pb-4 dark:border-slate-800'
                    : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-[#0057FF] ring-1 ring-cyan-200/70 dark:bg-cyan-500/15 dark:text-[#22D3EE] dark:ring-cyan-500/30">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                        {tx('Tài liệu', 'Materials')}
                      </h2>
                      {isMaterialsCollapsed && (
                        <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                          ({activeClassMaterials.length})
                        </span>
                      )}
                    </div>
                    {!isMaterialsCollapsed && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {tx(
                          'Xem nhanh hoặc tải về các tài liệu học tập do giáo viên chia sẻ cho lớp.',
                          'Quickly read or download study materials shared with this class.',
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {!isMaterialsCollapsed && (
                    <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                      {activeClassMaterials.length} {tx('tài liệu', 'materials')}
                    </span>
                  )}
                  {renderOverviewCollapseButton('materials', tx('Tài liệu', 'Materials'))}
                </div>
              </div>

              <div
                className={
                  isOverviewMode
                    ? `grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                        isMaterialsCollapsed
                          ? 'pointer-events-none grid-rows-[0fr] opacity-0'
                          : 'grid-rows-[1fr] opacity-100'
                      }`
                    : 'flex flex-1 flex-col'
                }
                aria-hidden={isMaterialsCollapsed}
                inert={isMaterialsCollapsed}
              >
                <div
                  className={
                    isOverviewMode ? 'min-h-0 overflow-hidden' : 'flex flex-1 flex-col'
                  }
                >
                  <div
                    className={`pt-5 ${
                      !isOverviewMode ? 'flex flex-1 flex-col gap-5' : 'space-y-5'
                    }`}
                  >
                    {activeClassMaterials.length === 0 ? (
                      <div
                        className={`group/empty classroom-empty-box rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20 ${
                          !isOverviewMode
                            ? 'flex flex-1 min-h-[260px] flex-col items-center justify-center'
                            : ''
                        }`}
                      >
                        <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                          <FileText className="h-5 w-5" />
                        </div>
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {tx(
                            'Chưa có tài liệu nào trong lớp học này.',
                            'No study materials in this class yet.',
                          )}
                        </p>
                        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {tx(
                            'Tài liệu ôn tập và tệp đính kèm do giáo viên đăng sẽ hiển thị tại đây.',
                            'Study guides and attached files shared by your teacher will appear here.',
                          )}
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeClassMaterials.map((mat) => {
                          const isRead = progress.readMaterialIds.includes(mat.id);
                          return (
                            <div
                              key={mat.id}
                              className="-mx-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40"
                            >
                              <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <span>{mat.category}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {tx('GV', 'Teacher')} {mat.ownerTeacherName}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-semibold ${
                                    isRead
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-blue-700 dark:text-blue-400'
                                  }`}
                                >
                                  {isRead ? tx('Đã đọc', 'Read') : tx('Chưa đọc', 'Unread')}
                                </span>
                              </p>
                              <h3 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                                {mat.title}
                              </h3>
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                                {mat.summary}
                              </p>
                              {mat.attachmentName && (
                                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                                    {mat.attachmentName}
                                  </span>
                                  {mat.attachmentSize && (
                                    <span className="shrink-0 font-mono text-[11px] tabular-nums">
                                      · {formatMaterialFileSize(mat.attachmentSize)}
                                    </span>
                                  )}
                                </p>
                              )}
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openMaterialReader(mat)}
                                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                >
                                  <BookOpen className="h-3.5 w-3.5" />
                                  <span>{tx('Đọc nhanh', 'Quick Read')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => downloadClassMaterialTxt(mat)}
                                  title={mat.attachmentName}
                                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  <span>
                                    {mat.attachmentDataUrl && mat.attachmentName
                                      ? tx(
                                          `Tải file (${getMaterialFileExtension(mat.attachmentName) || 'tệp'})`,
                                          `Download (${getMaterialFileExtension(mat.attachmentName) || 'file'})`,
                                        )
                                      : tx('Tải .txt', 'Download .txt')}
                                  </span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Tab: Assignments ("Bài tập") */}
        {(classRoomTab === 'assignments' || classRoomTab === 'overview') && (
          <section
            className={`classroom-section-card classroom-stagger-4 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-amber-500/75 via-[#0057FF]/40 to-transparent dark:from-amber-400/70 dark:via-[#22D3EE]/35"
            />
            <div className={`p-6 ${!isOverviewMode ? 'flex flex-1 flex-col' : ''}`}>
              <div
                className={`flex flex-wrap items-center justify-between gap-3 ${
                  !isAssignmentsCollapsed
                    ? 'border-b border-slate-200/85 pb-4 dark:border-slate-800'
                    : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                    <ClipboardList className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                        {tx('Bài tập', 'Assignments')}
                      </h2>
                      {isAssignmentsCollapsed && (
                        <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                          ({activeClassAssignments.length})
                        </span>
                      )}
                    </div>
                    {!isAssignmentsCollapsed && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {tx(
                          'Theo dõi hạn nộp và luyện tập trực tiếp các bài tập được giao trong lớp.',
                          'Track due dates and practice assignments posted in this class.',
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {!isAssignmentsCollapsed && (
                    <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                      {activeClassAssignments.length} {tx('bài tập', 'assignments')}
                    </span>
                  )}
                  {renderOverviewCollapseButton('assignments', tx('Bài tập', 'Assignments'))}
                </div>
              </div>

              <div
                className={
                  isOverviewMode
                    ? `grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                        isAssignmentsCollapsed
                          ? 'pointer-events-none grid-rows-[0fr] opacity-0'
                          : 'grid-rows-[1fr] opacity-100'
                      }`
                    : 'flex flex-1 flex-col'
                }
                aria-hidden={isAssignmentsCollapsed}
                inert={isAssignmentsCollapsed}
              >
                <div
                  className={
                    isOverviewMode ? 'min-h-0 overflow-hidden' : 'flex flex-1 flex-col'
                  }
                >
                  <div
                    className={`pt-5 ${
                      !isOverviewMode ? 'flex flex-1 flex-col gap-5' : 'space-y-5'
                    }`}
                  >
                    {activeClassAssignments.length === 0 ? (
                      <div
                        className={`group/empty classroom-empty-box rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20 ${
                          !isOverviewMode
                            ? 'flex flex-1 min-h-[260px] flex-col items-center justify-center'
                            : ''
                        }`}
                      >
                        <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                          <ClipboardList className="h-5 w-5" />
                        </div>
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {tx(
                            'Chưa có bài tập nào trong lớp học này.',
                            'No assignments in this class yet.',
                          )}
                        </p>
                        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {tx(
                            'Khi giáo viên giao bài tập mới cho lớp, bài tập sẽ hiển thị tại đây.',
                            'New assignments posted by your teacher will appear here.',
                          )}
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeClassAssignments.map((asg) => {
                          const myAsgSubs = assignmentSubmissions
                            .filter(
                              (s) => s.assignmentId === asg.id && s.studentUserId === userKey,
                            )
                            .sort(
                              (a, b) =>
                                new Date(b.submittedAt).getTime() -
                                new Date(a.submittedAt).getTime(),
                            );
                          const latestSub = myAsgSubs[0] ?? null;
                          const isDone =
                            progress.completedAssignmentIds.includes(asg.id) || Boolean(latestSub);
                          return (
                            <div
                              key={asg.id}
                              className="-mx-3 flex flex-wrap items-start justify-between gap-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                  <span>
                                    {tx('Hạn', 'Due')}: {asg.dueDateLabel} · ~{asg.estimatedMinutes}{' '}
                                    {tx('phút', 'min')}
                                    {asg.questions && asg.questions.length > 0 && (
                                      <>
                                        {' '}
                                        ·{' '}
                                        <span className="font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                                          {asg.questionCount && asg.questionCount < asg.questions.length
                                            ? `${asg.questionCount}/${asg.questions.length}`
                                            : asg.questions.length}{' '}
                                          {tx('câu hỏi', 'questions')}
                                        </span>
                                      </>
                                    )}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={`font-semibold ${
                                      isDone
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }`}
                                  >
                                    {isDone
                                      ? tx('Đã hoàn thành', 'Completed')
                                      : tx('Chưa làm', 'Pending')}
                                  </span>
                                  {latestSub && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                                        {formatScoreVi(latestSub.score10)}/10 (
                                        {latestSub.correctCount}/{latestSub.totalQuestions})
                                      </span>
                                    </>
                                  )}
                                </div>
                                <h3 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                                  {asg.title}
                                </h3>
                                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                                  {asg.description}
                                </p>
                                {(asg.questionFile || asg.answerFile) && (
                                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                    {asg.questionFile && (
                                      <button
                                        type="button"
                                        onClick={() => downloadAttachedDocumentFile(asg.questionFile!)}
                                        title={asg.questionFile.name}
                                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                        <span className="max-w-[200px] truncate">
                                          {tx('Câu hỏi:', 'Questions:')} {asg.questionFile.name}
                                        </span>
                                        {asg.questionFile.size > 0 && (
                                          <span className="font-mono text-[10px] opacity-80 tabular-nums">
                                            ({formatMaterialFileSize(asg.questionFile.size)})
                                          </span>
                                        )}
                                      </button>
                                    )}
                                    {asg.answerFile && (
                                      <button
                                        type="button"
                                        onClick={() => downloadAttachedDocumentFile(asg.answerFile!)}
                                        title={asg.answerFile.name}
                                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                        <span className="max-w-[200px] truncate">
                                          {tx('Đáp án:', 'Answers:')} {asg.answerFile.name}
                                        </span>
                                        {asg.answerFile.size > 0 && (
                                          <span className="font-mono text-[10px] opacity-80 tabular-nums">
                                            ({formatMaterialFileSize(asg.answerFile.size)})
                                          </span>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {latestSub && (
                                  <button
                                    type="button"
                                    onClick={() => openAssignmentResultReview(asg, latestSub)}
                                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950"
                                  >
                                    <BarChart3 className="h-3.5 w-3.5" />
                                    <span>{tx('Xem kết quả', 'View Result')}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openAssignmentPractice(asg)}
                                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                                >
                                  <span>{tx('Làm bài tập', 'Practice')}</span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                                {isDone && (
                                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                                    <Check className="h-3.5 w-3.5" />
                                    <span>{tx('Đã hoàn thành', 'Completed')}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Tab: Scores ("Bảng điểm / Kết quả thi") */}
        {(classRoomTab === 'scores' || classRoomTab === 'overview') && (
          <section
            className={`classroom-section-card classroom-stagger-5 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/70 via-[#06B6D4]/50 to-transparent dark:from-[#22D3EE]/65 dark:via-[#0057FF]/35"
            />
            <div className="flex flex-col justify-between gap-3 px-6 pt-5 pb-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50/90 text-[#0057FF] ring-1 ring-blue-100/90 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                  <Award className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                      {tx('Bảng điểm', 'Grades')}
                    </h2>
                    {isScoresCollapsed && (
                      <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                        ({activeClassScoreStats.count})
                      </span>
                    )}
                  </div>
                  {!isScoresCollapsed && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {tx(
                        'Tổng hợp các bài thi bạn đã nộp trong lớp học theo cấu trúc 3 phần 2025.',
                        'Summary of your exam submissions in this class under the 2025 3-part format.',
                      )}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                {!isScoresCollapsed && (
                  <>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        {tx('Bài nộp', 'Submissions')}:{' '}
                        <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                          {activeClassScoreStats.count}
                        </strong>
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {tx('Điểm TB', 'Avg Score')}:{' '}
                        <strong className="font-mono text-blue-700 tabular-nums dark:text-blue-400">
                          {activeClassScoreStats.count > 0
                            ? formatScoreVi(activeClassScoreStats.avg)
                            : '—'}
                        </strong>
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {tx('Cao nhất', 'Highest')}:{' '}
                        <strong className="font-mono text-emerald-700 tabular-nums dark:text-emerald-400">
                          {activeClassScoreStats.count > 0
                            ? formatScoreVi(activeClassScoreStats.best)
                            : '—'}
                        </strong>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('results')}
                      className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                      <span>{tx('Xem toàn bộ bảng điểm', 'View full gradebook')}</span>
                    </button>
                  </>
                )}
                {renderOverviewCollapseButton('scores', tx('Bảng điểm', 'Grades'))}
              </div>
            </div>

            <div
              className={
                isOverviewMode
                  ? `grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                      isScoresCollapsed
                        ? 'pointer-events-none grid-rows-[0fr] opacity-0'
                        : 'grid-rows-[1fr] opacity-100'
                    }`
                  : 'flex flex-1 flex-col'
              }
              aria-hidden={isScoresCollapsed}
              inert={isScoresCollapsed}
            >
              <div
                className={
                  isOverviewMode ? 'min-h-0 overflow-hidden' : 'flex flex-1 flex-col'
                }
              >
                <div
                  className={`overflow-x-auto border-t border-slate-200 dark:border-slate-800 ${
                    !isOverviewMode ? 'flex flex-1 flex-col' : ''
                  }`}
                >
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                        <th className="px-6 py-3">{tx('SBD', 'ID')}</th>
                        <th className="px-6 py-3">{tx('Thí sinh', 'Student')}</th>
                        <th className="px-6 py-3">{tx('Kỳ thi', 'Exam')}</th>
                        <th className="px-6 py-3">{tx('Mã đề', 'Code')}</th>
                        <th className="px-6 py-3 text-right">{tx('Phần I / II / III', 'Part I / II / III')}</th>
                        <th className="px-6 py-3 text-right">{tx('Tổng điểm', 'Total')}</th>
                        <th className="px-6 py-3">{tx('Xếp loại', 'Rank')}</th>
                      </tr>
                    </thead>
                    {activeClassSubmissions.length > 0 && (
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeClassSubmissions.map((sub) => {
                          const rank = classifyAcademicRankTT22(sub.totalScore);
                          return (
                            <tr
                              key={sub.id}
                              onClick={() => onViewSubmission(sub)}
                              className="cursor-pointer transition-colors hover:bg-blue-50/35 dark:hover:bg-slate-800/50"
                            >
                              <td className="px-6 py-3.5 font-mono text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                                {sub.studentSbd}
                              </td>
                              <td className="px-6 py-3.5 text-xs">
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {sub.studentName}
                                </span>
                                <span className="ml-1.5 text-slate-500 dark:text-slate-400">
                                  ({sub.studentClass})
                                </span>
                              </td>
                              <td className="max-w-xs truncate px-6 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                                {sub.examTitle}
                              </td>
                              <td className="px-6 py-3.5 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                                {sub.variantCode}
                              </td>
                              <td className="px-6 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                                {formatScoreVi(sub.part1Score)} /{' '}
                                {formatScoreVi(sub.part2Score)} /{' '}
                                {formatScoreVi(sub.part3Score)}
                              </td>
                              <td className="px-6 py-3.5 text-right font-mono text-sm font-bold text-blue-700 tabular-nums dark:text-blue-400">
                                {formatScoreVi(sub.totalScore)}
                              </td>
                              <td className="px-6 py-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                {localizeAcademicRank(rank.label, language)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    )}
                  </table>
                  {activeClassSubmissions.length === 0 && (
                    <div
                      className={`group/empty classroom-empty-box m-6 rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20 ${
                        !isOverviewMode
                          ? 'flex flex-1 min-h-[260px] flex-col items-center justify-center'
                          : ''
                      }`}
                    >
                      <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                        <Award className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {tx(
                          'Bạn chưa nộp bài thi nào trong lớp học này.',
                          'You have not submitted any exams in this class yet.',
                        )}
                      </p>
                      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {tx(
                          'Hoàn thành bài thi trong mục Bài thi để xem kết quả chi tiết tại đây.',
                          'Complete an exam in the Exams tab to view your detailed results here.',
                        )}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Tab: Schedule ("Lịch học") */}
        {(classRoomTab === 'schedule' || classRoomTab === 'overview') && (
          <section
            className={`classroom-section-card classroom-stagger-6 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#06B6D4]/80 via-[#0057FF]/45 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/35"
            />
            <div className={`p-6 ${!isOverviewMode ? 'flex flex-1 flex-col' : ''}`}>
              <div
                className={`flex flex-wrap items-center justify-between gap-3 ${
                  !isScheduleCollapsed
                    ? 'border-b border-slate-200/85 pb-4 dark:border-slate-800'
                    : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-[#0057FF] ring-1 ring-cyan-200/70 dark:bg-cyan-500/15 dark:text-[#22D3EE] dark:ring-cyan-500/30">
                    <CalendarDays className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                        {tx('Lịch học', 'Schedule')}
                      </h2>
                      {isScheduleCollapsed && (
                        <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                          ({activeClassSchedules.length})
                        </span>
                      )}
                    </div>
                    {!isScheduleCollapsed && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {tx(
                          'Lịch học tuần từ Thứ 2 đến Chủ nhật do giáo viên cập nhật.',
                          'Weekly schedule from Monday to Sunday updated by your teacher.',
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {!isScheduleCollapsed && (
                    <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                      {activeClassSchedules.length} {tx('buổi học', 'sessions')}
                    </span>
                  )}
                  {renderOverviewCollapseButton('schedule', tx('Lịch học', 'Schedule'))}
                </div>
              </div>
              <div
                className={
                  isOverviewMode
                    ? `grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                        isScheduleCollapsed
                          ? 'pointer-events-none grid-rows-[0fr] opacity-0'
                          : 'grid-rows-[1fr] opacity-100'
                      }`
                    : 'flex flex-1 flex-col'
                }
                aria-hidden={isScheduleCollapsed}
                inert={isScheduleCollapsed}
              >
                <div
                  className={
                    isOverviewMode ? 'min-h-0 overflow-hidden' : 'flex flex-1 flex-col'
                  }
                >
                  <div className={`pt-5 ${!isOverviewMode ? 'flex flex-1 flex-col' : ''}`}>
                    <WeeklyCalendarSchedule
                      slots={activeClassSchedules}
                      classes={[activeClassObj]}
                      canEdit={false}
                      currentUser={currentUser}
                      fillHeight={!isOverviewMode}
                      emptyNotice={tx(
                        'Lớp học này chưa có lịch học tuần được xếp.',
                        'No weekly schedule set for this class yet.',
                      )}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Modals remain accessible while inside Class Page */}
        {activeMaterial && (
          <MaterialReaderModal
            material={activeMaterial}
            onClose={() => setActiveMaterial(null)}
          />
        )}
        {activeAssignment && (
          <AssignmentPracticeModal
            assignment={activeAssignment}
            questions={assignmentPracticeQuestions}
            practiceAnswers={practiceAnswers}
            tfAnswers={tfAnswers}
            shortAnswers={shortAnswers}
            practiceSubmitted={practiceSubmitted}
            onSelectAnswer={(qid, optIdx) =>
              setPracticeAnswers((prev) => ({ ...prev, [qid]: optIdx }))
            }
            onToggleTrueFalse={(qid, stmtId, val) =>
              setTfAnswers((prev) => ({
                ...prev,
                [qid]: { ...(prev[qid] ?? {}), [stmtId]: val },
              }))
            }
            onChangeShortAnswer={(qid, val) =>
              setShortAnswers((prev) => ({ ...prev, [qid]: val }))
            }
            onSubmitPractice={submitActiveAssignmentPractice}
            onClose={() => setActiveAssignment(null)}
          />
        )}
        {activeFeedLightboxImage && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activeFeedLightboxImage.name}
            onClick={() => setActiveFeedLightboxImage(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-2.5 sm:p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[90dvh] w-[95vw] sm:w-full max-w-4xl overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-4 py-2.5 text-xs text-slate-200">
                <span className="truncate font-medium">{activeFeedLightboxImage.name}</span>
                <button
                  type="button"
                  onClick={() => setActiveFeedLightboxImage(null)}
                  aria-label={tx('Đóng ảnh', 'Close image')}
                  className="inline-flex h-9 w-9 sm:h-7 sm:w-7 cursor-pointer items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex max-h-[82dvh] items-center justify-center bg-slate-950 p-3">
                <img
                  src={activeFeedLightboxImage.dataUrl}
                  alt={activeFeedLightboxImage.name}
                  className="max-h-[75dvh] max-w-full rounded object-contain"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div
        key={isOverviewPage ? `overview-${overviewResetNonce}` : `section-${activeSection}`}
        className="flex flex-1 flex-col gap-8"
      >
      {isOverviewPage && (
        <>
          {/* ================================================================= */}
          {/* MỤC 1: BẢNG TIN LỚP HỌC ĐÃ THAM GIA                              */}
          {/* ================================================================= */}
          <motion.section
            id="portal-overview-feed"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="classroom-section-card scroll-mt-20 relative flex min-h-[420px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/70 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/45"
            />
            <div className="flex min-h-0 flex-1 flex-col p-6 sm:p-8">
              <div className="flex shrink-0 flex-col justify-between gap-4 border-b border-slate-200/90 pb-5 sm:flex-row sm:items-end dark:border-slate-800">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0057FF] to-[#06B6D4] text-white shadow-sm shadow-[#0057FF]/20">
                    <Newspaper className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                        {tx('Bảng tin lớp học đã tham gia', 'Joined Classes Feed')}
                      </h2>
                      {joinedClassFeedItems.length > 0 && (
                        <span className="font-mono text-xs font-semibold text-[#0057FF] tabular-nums dark:text-[#22D3EE]">
                          {joinedClassFeedItems.length} {tx('bài viết', 'posts')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      {tx(
                        'Các thông báo và bài viết mới nhất do giáo viên đăng trên bảng tin lớp học.',
                        'Latest announcements and posts published by teachers on your class feeds.',
                      )}
                    </p>
                  </div>
                </div>

                {onSectionActivated && (
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onSectionActivated('classes')}
                    className="group inline-flex cursor-pointer items-center gap-1.5 self-start whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0057FF] transition-colors hover:border-[#0057FF]/40 hover:bg-blue-50/60 sm:self-auto dark:border-slate-700 dark:bg-slate-800 dark:text-[#22D3EE] dark:hover:border-[#22D3EE]/40 dark:hover:bg-slate-800/80"
                  >
                    <GraduationCap className="h-4 w-4" />
                    <span>{tx('Xem Lớp học', 'View Classes')}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </motion.button>
                )}
              </div>

              {joinedClasses.length === 0 ? (
                <div className="group/empty classroom-empty-box mt-6 flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white px-6 py-12 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
                  <div className="classroom-empty-badge mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {tx(
                      'Bạn chưa tham gia lớp học nào',
                      'You have not joined any classes yet',
                    )}
                  </p>
                  <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                    {tx(
                      'Hãy vào mục Lớp học để nhập mã lớp do giáo viên cung cấp và theo dõi bảng tin mới.',
                      'Go to Classes to enter a class code from your teacher and see updates here.',
                    )}
                  </p>
                  {onSectionActivated && (
                    <motion.button
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => onSectionActivated('classes')}
                      className="group mt-5 inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#0057FF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <span>{tx('Đi tới Lớp học', 'Go to Classes')}</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </motion.button>
                  )}
                </div>
              ) : joinedClassFeedItems.length === 0 ? (
                <div className="group/empty classroom-empty-box mt-6 flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white px-6 py-12 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
                  <div className="classroom-empty-badge mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                    <Newspaper className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {tx(
                      'Chưa có thông báo nào từ giáo viên trong bảng tin các lớp bạn đã tham gia.',
                      'No teacher announcements posted in your enrolled class feeds yet.',
                    )}
                  </p>
                  {onSectionActivated && (
                    <motion.button
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => onSectionActivated('classes')}
                      className="group mt-5 inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#0057FF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <span>{tx('Mở Lớp học', 'Open Classes')}</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </motion.button>
                  )}
                </div>
              ) : (
                <>
                  <div className="mt-4 -mx-3 min-h-0 max-h-[55dvh] flex-1 touch-pan-y divide-y divide-slate-100 overflow-y-auto md:max-h-[500px] md:overscroll-y-contain pr-1 dark:divide-slate-800/80">
                    <AnimatePresence initial={false}>
                      {(showAllFeedItems
                        ? joinedClassFeedItems
                        : joinedClassFeedItems.slice(0, 8)
                      ).map((item, idx) => {
                        const cls = classMap.get(item.classId);
                        const className = cls?.name ?? item.classId;
                        const classCode = cls ? derivePrivateClassCode(cls) : '';
                        const dateText = formatOverviewDate(item.createdAt, language);

                        return (
                          <motion.article
                            key={item.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{
                              duration: 0.22,
                              delay: Math.min(idx * 0.035, 0.21),
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="group rounded-xl px-3 py-5 transition-colors duration-150 first:pt-3 last:pb-3 hover:bg-slate-50/85 dark:hover:bg-slate-800/40"
                          >
                            <div className="flex items-start gap-4">
                              <div className="transition-transform duration-200 group-hover:scale-[1.03]">
                                <ClassAvatar
                                  classId={item.classId}
                                  className={className}
                                  avatarUrl={cls?.avatarUrl}
                                  size="md"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                  <span className="inline-flex items-center gap-1 font-semibold text-[#0057FF] dark:text-[#22D3EE]">
                                    {item.pinned && <Pin className="h-3 w-3 shrink-0" />}
                                    <span>{item.kindLabel}</span>
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    onClick={() => handleEnterClassRoom(item.classId, 'feed')}
                                    className="cursor-pointer font-medium text-slate-700 hover:text-[#0057FF] hover:underline dark:text-slate-200 dark:hover:text-[#22D3EE]"
                                  >
                                    {className}
                                  </button>
                                  {classCode && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">{classCode}</span>
                                    </>
                                  )}
                                  {item.teacherName && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>
                                        {tx('GV', 'Teacher')} {item.teacherName}
                                      </span>
                                    </>
                                  )}
                                  {dateText && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums">{dateText}</span>
                                    </>
                                  )}
                                </div>

                                <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 transition-colors group-hover:text-[#0057FF] dark:text-slate-100 dark:group-hover:text-[#22D3EE]">
                                  {item.title}
                                </h3>
                                {item.detail && (
                                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                                    {item.detail}
                                  </p>
                                )}

                                {item.images.length > 0 && (
                                  <div
                                    className={`mt-4 grid gap-3 ${
                                      item.images.length === 1
                                        ? 'max-w-xl grid-cols-1'
                                        : 'max-w-2xl grid-cols-1 sm:grid-cols-2'
                                    }`}
                                  >
                                    {item.images.map((img, imgIdx) => (
                                      <button
                                        key={`${img.name}-${imgIdx}`}
                                        type="button"
                                        onClick={() => setActiveFeedLightboxImage(img)}
                                        className="group/img cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left dark:border-slate-700 dark:bg-slate-950"
                                      >
                                        <img
                                          src={img.dataUrl}
                                          alt={img.name}
                                          loading="lazy"
                                          referrerPolicy="no-referrer"
                                          className="max-h-72 w-full object-cover transition-transform duration-300 ease-out group-hover/img:scale-[1.03]"
                                        />
                                      </button>
                                    ))}
                                  </div>
                                )}

                                <FeedReactionBar
                                  reactions={item.reactions}
                                  currentUserId={userKey}
                                  language={language}
                                  canReact={Boolean(onToggleClassFeedPostReaction)}
                                  onToggleReaction={(reaction) =>
                                    onToggleClassFeedPostReaction?.(
                                      item.postId,
                                      reaction,
                                      userKey,
                                    )
                                  }
                                />
                              </div>
                            </div>
                          </motion.article>
                        );
                      })}
                    </AnimatePresence>
                  </div>

                  {joinedClassFeedItems.length > 8 && (
                    <div className="mt-4 shrink-0 border-t border-slate-100 pt-4 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setShowAllFeedItems((prev) => !prev)}
                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-[#0057FF] transition-colors hover:underline dark:text-[#22D3EE]"
                      >
                        <span>
                          {showAllFeedItems
                            ? tx('Thu gọn bảng tin', 'Show fewer updates')
                            : tx(
                                `Xem tất cả ${joinedClassFeedItems.length} tin lớp học`,
                                `View all ${joinedClassFeedItems.length} class updates`,
                              )}
                        </span>
                        <ArrowRight
                          className={`h-3.5 w-3.5 transition-transform duration-200 ${
                            showAllFeedItems ? '-rotate-90' : 'rotate-90'
                          }`}
                        />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.section>

          {/* ================================================================= */}
          {/* MỤC 2: BÀI TẬP CHƯA LÀM & MỤC 3: TÀI LIỆU CHƯA ĐỌC               */}
          {/* ================================================================= */}
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
            {/* MỤC 2: BÀI TẬP CHƯA LÀM */}
            <motion.section
              id="portal-overview-pending-assignments"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="classroom-section-card scroll-mt-20 relative flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
            >
              <div
                aria-hidden="true"
                className="h-0.5 w-full shrink-0 bg-gradient-to-r from-amber-500/75 via-[#0057FF]/40 to-transparent dark:from-amber-400/70 dark:via-[#22D3EE]/35"
              />
              <div className="flex flex-1 flex-col p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 pb-4 dark:border-slate-800">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                      <ClipboardList className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
                        {tx('Bài tập chưa làm', 'Pending Assignments')}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {tx(
                          'Các bài tập được giao trong lớp bạn chưa hoàn thành.',
                          'Assigned homework in your enrolled classes not yet completed.',
                        )}
                      </p>
                    </div>
                  </div>

                  <span className="font-mono text-xs font-bold text-amber-700 tabular-nums dark:text-amber-300">
                    {pendingAssignments.length} {tx('chưa làm', 'pending')}
                  </span>
                </div>

                {joinedClasses.length === 0 ? (
                  <div className="group/empty classroom-empty-box mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-6 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70">
                    <div className="classroom-empty-badge mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70 transition-transform duration-200 group-hover/empty:scale-105 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                      <ClipboardList className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {tx('Chưa có lớp học để theo dõi bài tập', 'No enrolled classes yet')}
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                      {tx(
                        'Tham gia lớp học để nhận và theo dõi bài tập cần làm.',
                        'Join a class to receive and track assignments.',
                      )}
                    </p>
                  </div>
                ) : pendingAssignments.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.22 }}
                    className="mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-emerald-200/90 bg-emerald-50/40 p-6 text-center dark:border-emerald-900/50 dark:bg-emerald-950/20"
                  >
                    <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                      <Check className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                      {tx(
                        'Bạn đã hoàn thành toàn bộ bài tập hiện có',
                        'All current assignments completed',
                      )}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {tx(
                        'Khi giáo viên giao bài tập mới trong lớp, bài tập sẽ hiển thị tại đây.',
                        'New homework posted by your teachers will appear here.',
                      )}
                    </p>
                  </motion.div>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {pendingAssignments.map((asg, idx) => {
                        const cls = classMap.get(asg.classId);
                        const subjectName = localizeSubjectName(
                          asg.subject,
                          getSubjectMeta(asg.subject).name,
                          language,
                        );

                        return (
                          <motion.div
                            key={asg.id}
                            layout
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: 16 }}
                            transition={{
                              duration: 0.22,
                              delay: Math.min(idx * 0.04, 0.2),
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="group -mx-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40"
                          >
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-semibold text-[#0057FF] dark:text-[#22D3EE]">
                                {subjectName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {cls?.name ?? asg.classId}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {tx('GV', 'Teacher')} {asg.ownerTeacherName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-amber-700 tabular-nums dark:text-amber-300">
                                <Clock className="h-3 w-3 shrink-0" />
                                <span>
                                  {tx('Hạn:', 'Due:')} {asg.dueDateLabel}
                                </span>
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {asg.estimatedMinutes} {tx('phút', 'mins')}
                              </span>
                            </div>

                            <h3 className="mt-1.5 font-display text-sm font-bold text-slate-900 transition-colors group-hover:text-[#0057FF] dark:text-slate-100 dark:group-hover:text-[#22D3EE]">
                              {asg.title}
                            </h3>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              {asg.description}
                            </p>

                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.97 }}
                                onClick={() => openAssignmentPractice(asg)}
                                className="group/btn inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#0057FF] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                              >
                                <span>{tx('Làm bài tập', 'Practice')}</span>
                                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover/btn:translate-x-0.5" />
                              </motion.button>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            </motion.section>

            {/* MỤC 3: TÀI LIỆU CHƯA ĐỌC */}
            <motion.section
              id="portal-overview-unread-materials"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="classroom-section-card scroll-mt-20 relative flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
            >
              <div
                aria-hidden="true"
                className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#06B6D4]/80 via-[#0057FF]/45 to-transparent dark:from-[#22D3EE]/75 dark:via-[#0057FF]/40"
              />
              <div className="flex flex-1 flex-col p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 pb-4 dark:border-slate-800">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-[#0057FF] ring-1 ring-cyan-200/70 dark:bg-cyan-500/15 dark:text-[#22D3EE] dark:ring-cyan-500/30">
                      <FileText className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
                        {tx('Tài liệu chưa đọc', 'Unread Materials')}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {tx(
                          'Tài liệu học tập giáo viên đã gửi trong lớp mà bạn chưa mở xem.',
                          'Study materials shared by your teachers that you have not read yet.',
                        )}
                      </p>
                    </div>
                  </div>

                  <span className="font-mono text-xs font-bold text-[#0057FF] tabular-nums dark:text-[#22D3EE]">
                    {unreadMaterials.length} {tx('chưa đọc', 'unread')}
                  </span>
                </div>

                {joinedClasses.length === 0 ? (
                  <div className="group/empty classroom-empty-box mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-6 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70">
                    <div className="classroom-empty-badge mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-50 text-[#0057FF] ring-1 ring-cyan-200/70 transition-transform duration-200 group-hover/empty:scale-105 dark:bg-cyan-500/15 dark:text-[#22D3EE] dark:ring-cyan-500/30">
                      <FileText className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {tx('Chưa có lớp học để nhận tài liệu', 'No enrolled classes yet')}
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                      {tx(
                        'Tham gia lớp học để nhận tài liệu từ giáo viên phụ trách.',
                        'Join a class to receive study materials from your teachers.',
                      )}
                    </p>
                  </div>
                ) : unreadMaterials.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.22 }}
                    className="mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-emerald-200/90 bg-emerald-50/40 p-6 text-center dark:border-emerald-900/50 dark:bg-emerald-950/20"
                  >
                    <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                      {tx(
                        'Bạn đã đọc hết tài liệu hiện có',
                        'You have read all current materials',
                      )}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {tx(
                        'Tài liệu mới được giáo viên đăng tải sẽ tự động hiển thị ở đây.',
                        'Newly uploaded class materials will appear here automatically.',
                      )}
                    </p>
                  </motion.div>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {unreadMaterials.map((mat, idx) => {
                        const cls = classMap.get(mat.classId);
                        const subjectName = localizeSubjectName(
                          mat.subject,
                          getSubjectMeta(mat.subject).name,
                          language,
                        );

                        return (
                          <motion.div
                            key={mat.id}
                            layout
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: 16 }}
                            transition={{
                              duration: 0.22,
                              delay: Math.min(idx * 0.04, 0.2),
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="group -mx-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40"
                          >
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-semibold text-[#0057FF] dark:text-[#22D3EE]">
                                {subjectName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {cls?.name ?? mat.classId}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {tx('GV', 'Teacher')} {mat.ownerTeacherName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{mat.category}</span>
                            </div>

                            <h3 className="mt-1.5 font-display text-sm font-bold text-slate-900 transition-colors group-hover:text-[#0057FF] dark:text-slate-100 dark:group-hover:text-[#22D3EE]">
                              {mat.title}
                            </h3>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              {mat.summary}
                            </p>

                            {mat.attachmentName && (
                              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                <Paperclip className="h-3.5 w-3.5 shrink-0 text-[#0057FF] dark:text-[#22D3EE]" />
                                <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                                  {mat.attachmentName}
                                </span>
                                {mat.attachmentSize && (
                                  <span className="shrink-0 font-mono text-[11px] tabular-nums">
                                    · {formatMaterialFileSize(mat.attachmentSize)}
                                  </span>
                                )}
                              </p>
                            )}

                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.97 }}
                                onClick={() => openMaterialReader(mat)}
                                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#0057FF] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                              >
                                <BookOpen className="h-3.5 w-3.5" />
                                <span>{tx('Đọc tài liệu', 'Read material')}</span>
                              </motion.button>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            </motion.section>
          </div>

          {/* ================================================================= */}
          {/* MỤC 4: THÀNH TÍCH (Tên lớp, Tên giáo viên, Điểm trung bình môn)  */}
          {/* ================================================================= */}
          <motion.section
            id="portal-overview-achievements"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="classroom-section-card scroll-mt-20 relative flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-emerald-500/75 via-[#0057FF]/55 to-transparent dark:from-emerald-400/70 dark:via-[#22D3EE]/50"
            />
            <div className="flex flex-col justify-between gap-4 border-b border-slate-200/90 px-6 py-5 lg:flex-row lg:items-center dark:border-slate-800">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                  <Award className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {tx('Thành tích', 'Achievements')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      'Tổng hợp thành tích theo lớp học, giáo viên phụ trách và điểm trung bình từng môn.',
                      'Academic summary by enrolled class, instructor, and subject average score.',
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 lg:justify-end">
                <dl className="flex flex-wrap items-center divide-x divide-slate-200 rounded-lg border border-slate-200/90 bg-slate-50/70 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="px-3.5 py-2">
                    <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tx('Đã nộp', 'Submitted')}
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                      {scoreStats.count}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2">
                    <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tx('Điểm TB chung', 'Overall Avg')}
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-bold text-[#0057FF] tabular-nums dark:text-[#22D3EE]">
                      {scoreStats.count > 0 ? formatScoreVi(scoreStats.avg) : '—'}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2">
                    <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tx('Cao nhất', 'Best')}
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                      {scoreStats.count > 0 ? formatScoreVi(scoreStats.best) : '—'}
                    </dd>
                  </div>
                </dl>

                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onNavigate('results')}
                  className="group inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0057FF] transition-colors hover:border-[#0057FF]/40 hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-[#22D3EE] dark:hover:border-[#22D3EE]/40 dark:hover:bg-slate-800/80"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>{tx('Xem chi tiết kết quả', 'View full results')}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                </motion.button>
              </div>
            </div>

            {achievementRows.length === 0 ? (
              <div className="flex flex-1 flex-col p-6">
                <div className="group/empty classroom-empty-box flex flex-1 min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white px-6 py-10 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
                  <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-50 to-cyan-50/70 text-emerald-600 ring-1 ring-emerald-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(16,185,129,0.22)] dark:from-emerald-950/70 dark:to-cyan-950/40 dark:text-emerald-400 dark:ring-emerald-800/60">
                    <Award className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {tx(
                      'Chưa có dữ liệu thành tích theo lớp hoặc môn học',
                      'No class or subject achievement records yet',
                    )}
                  </p>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {tx(
                      'Tham gia lớp học và hoàn thành bài thi để thống kê điểm trung bình môn tại đây.',
                      'Join a class and submit exams to track your subject averages here.',
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                      <th className="px-6 py-3">{tx('Tên lớp', 'Class Name')}</th>
                      <th className="px-6 py-3">{tx('Tên giáo viên', 'Teacher Name')}</th>
                      <th className="px-6 py-3">{tx('Môn học', 'Subject')}</th>
                      <th className="px-6 py-3 text-right">{tx('Số bài thi', 'Exams')}</th>
                      <th className="px-6 py-3 text-right">
                        {tx('Điểm trung bình môn', 'Subject Avg')}
                      </th>
                      <th className="px-6 py-3">{tx('Xếp loại', 'Rank')}</th>
                      <th className="px-6 py-3 text-right">{tx('Thao tác', 'Action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {achievementRows.map((row, idx) => {
                      const scoreRatio =
                        row.averageScore !== null
                          ? Math.max(0, Math.min(1, row.averageScore / 10))
                          : 0;
                      const barTone =
                        row.averageScore !== null && row.averageScore >= 8
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : row.averageScore !== null && row.averageScore >= 6.5
                            ? 'bg-[#0057FF] dark:bg-[#22D3EE]'
                            : 'bg-amber-500 dark:bg-amber-400';

                      return (
                        <motion.tr
                          key={row.key}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.2,
                            delay: Math.min(idx * 0.035, 0.2),
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="group transition-colors hover:bg-blue-50/35 dark:hover:bg-slate-800/50"
                        >
                          <td className="px-6 py-3.5">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {row.className}
                            </div>
                            {row.classCode && (
                              <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                {row.classCode}
                              </div>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                            {row.teacherName}
                          </td>
                          <td className="px-6 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                            {row.subjectLabel}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                            {row.examCount}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <div className="inline-flex flex-col items-end gap-1">
                              <span className="font-mono text-sm font-bold text-[#0057FF] tabular-nums dark:text-[#22D3EE]">
                                {row.averageScore !== null
                                  ? formatScoreVi(row.averageScore)
                                  : '—'}
                              </span>
                              {row.averageScore !== null && (
                                <span
                                  aria-hidden="true"
                                  className="block h-1 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                                >
                                  <motion.span
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: scoreRatio }}
                                    transition={{
                                      duration: 0.45,
                                      delay: 0.1 + Math.min(idx * 0.04, 0.2),
                                      ease: [0.22, 1, 0.36, 1],
                                    }}
                                    style={{ transformOrigin: 'left' }}
                                    className={`block h-full w-full rounded-full ${barTone}`}
                                  />
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                            {row.rankLabel}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            {row.classId ? (
                              <button
                                type="button"
                                onClick={() => handleEnterClassRoom(row.classId!)}
                                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#0057FF] transition-colors hover:underline dark:text-[#22D3EE]"
                              >
                                <span>{tx('Vào lớp', 'Open class')}</span>
                                <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onNavigate('results')}
                                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#0057FF] transition-colors hover:underline dark:text-[#22D3EE]"
                              >
                                <span>{tx('Xem bảng điểm', 'View results')}</span>
                                <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" />
                              </button>
                            )}
                          </td>
                        </motion.tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </motion.section>
        </>
      )}

      {/* ===================================================================== */}
      {/* MỤC 1: LỚP HỌC (Chỉ vào được khi có mã lớp & được giáo viên duyệt)    */}
      {/* ===================================================================== */}
      {isStandaloneClassesPage && (
      <section
        id="portal-section-classes"
        className="classroom-section-card relative overflow-hidden scroll-mt-20 flex flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
      >
        <div
          aria-hidden="true"
          className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/80 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/40"
        />
        <div className="flex flex-1 flex-col p-6">
        <div className="shrink-0 border-b border-slate-200/85 pb-5 dark:border-slate-800">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0057FF] ring-1 ring-blue-200/70 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                <GraduationCap className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  {tx('Lớp học', 'Classes')}
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {tx(
                    'Nhập chính xác mã lớp do giáo viên cấp (VD: 12A1-HSG) để gửi yêu cầu tham gia, hoặc nhập tên giáo viên / tên lớp để tìm kiếm.',
                    'Enter the exact class code (e.g. 12A1-HSG) to send a join request, or search by teacher or class name.',
                  )}
                </p>
              </div>
            </div>
            <p className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
              {tx(`${joinedClasses.length} lớp`, `${joinedClasses.length} classes`)}
              {pendingOrRejectedRequests.some((r) => r.status === 'pending')
                ? tx(
                    ` · ${pendingOrRejectedRequests.filter((r) => r.status === 'pending').length} chờ duyệt`,
                    ` · ${pendingOrRejectedRequests.filter((r) => r.status === 'pending').length} pending`,
                  )
                : ''}
            </p>
          </div>

          <form onSubmit={handleUnifiedClassFormSubmit} className="mt-4">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  aria-label={tx(
                    'Nhập mã lớp hoặc tìm lớp học theo tên giáo viên, tên lớp',
                    'Enter class code or search by teacher or class name',
                  )}
                  value={classActionInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setClassActionInput(val);
                    setAppliedClassQuery(val);
                    if (joinFeedback) setJoinFeedback(null);
                  }}
                  placeholder={tx(
                    'Nhập mã lớp (VD: 12A1-HSG) hoặc tên giáo viên / tên lớp...',
                    'Enter class code (e.g. 12A1-HSG) or teacher / class name...',
                  )}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50/60 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
                />
                {classActionInput && (
                  <button
                    type="button"
                    aria-label={tx('Xóa nội dung tìm kiếm', 'Clear search')}
                    onClick={() => {
                      setClassActionInput('');
                      setAppliedClassQuery('');
                      if (joinFeedback) setJoinFeedback(null);
                    }}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {exactCodeMatchedClass ? (
                  <>
                    <UserPlus className="h-4 w-4" />
                    <span>{tx('Gửi yêu cầu vào lớp', 'Send Join Request')}</span>
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    <span>{tx('Tìm / Xin vào lớp', 'Search / Join Class')}</span>
                  </>
                )}
              </button>
            </div>
            {joinFeedback && (
              <p
                role={joinFeedback.type === 'error' ? 'alert' : 'status'}
                className={`mt-2.5 text-xs font-medium ${
                  joinFeedback.type === 'error'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {joinFeedback.text}
              </p>
            )}
          </form>
        </div>

        {/* Khi đang tìm kiếm: gộp kết quả tìm lớp và danh sách lớp thành một khối thống nhất */}
        {isSearchingClasses ? (
          <div
            className={`mt-5 rounded-xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20 ${
              searchedTeacherClasses.length === 0 ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {tx(
                  `Kết quả tìm lớp học (${searchedTeacherClasses.length})`,
                  `Class search results (${searchedTeacherClasses.length})`,
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  setClassActionInput('');
                  setAppliedClassQuery('');
                }}
                className="shrink-0 cursor-pointer whitespace-nowrap text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
              >
                {tx('Đóng kết quả tìm kiếm', 'Close search results')}
              </button>
            </div>

            {searchedTeacherClasses.length === 0 ? (
              <div className="group/empty classroom-empty-box flex flex-1 min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-blue-200/90 bg-gradient-to-b from-white/90 via-blue-50/20 to-white p-8 text-center hover:border-blue-300 hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-blue-900/60 dark:from-slate-950/50 dark:via-slate-950/25 dark:to-slate-900/40 dark:hover:border-blue-800/80">
                <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                  <Search className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {tx(
                    `Không tìm thấy lớp học nào khớp với "${appliedClassQuery || classActionInput}".`,
                    `No classes found matching "${appliedClassQuery || classActionInput}".`,
                  )}
                </p>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {tx(
                    'Hãy kiểm tra lại mã lớp hoặc thử tìm theo tên giáo viên, tên lớp.',
                    'Double-check the class code or try searching by teacher or class name.',
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {searchedTeacherClasses.map((pc) => {
                  const req = requestByClassId.get(pc.id);
                  const isJoined = req?.status === 'approved';
                  const isPending = req?.status === 'pending';
                  const isRejected = req?.status === 'rejected';
                  const code = derivePrivateClassCode(pc);
                  const matchedExactCode = rawUpperQuery === code;
                  const subjectName = localizeSubjectName(
                    pc.subject ?? 'toan',
                    getSubjectMeta(pc.subject ?? 'toan').name,
                    language,
                  );
                  const clsExamCount = exams.filter(
                    (ex) =>
                      ex.status === 'active' &&
                      !ex.isPrivate &&
                      ex.privateClassId === pc.id,
                  ).length;
                  const clsMatCount = classMaterials.filter(
                    (m) => m.classId === pc.id,
                  ).length;
                  const clsAsgCount = classAssignments.filter(
                    (a) => a.classId === pc.id,
                  ).length;

                  return (
                    <article
                      key={pc.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-slate-50/70 hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-800/60"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {subjectName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{localizeGradeText(formatGradeLabel(pc.grade), language)}</span>
                          </div>
                          <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                            {isJoined || isPending || matchedExactCode
                              ? `${tx('Mã lớp', 'Code')}: ${code}`
                              : tx('Cần mã lớp', 'Code required')}
                          </span>
                        </div>

                        <div className="mt-2.5 flex items-start gap-3.5">
                          <ClassAvatar
                            classId={pc.id}
                            className={pc.name}
                            avatarUrl={pc.avatarUrl}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                              {isJoined ? (
                                <button
                                  type="button"
                                  onClick={() => handleEnterClassRoom(pc.id, 'overview')}
                                  className="cursor-pointer text-left transition-colors hover:text-blue-700 dark:hover:text-blue-400"
                                >
                                  {pc.name}
                                </button>
                              ) : (
                                pc.name
                              )}
                            </h3>

                            <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                              {tx('Giáo viên tạo lớp:', 'Teacher:')}{' '}
                              <strong className="text-slate-900 dark:text-slate-100">
                                {pc.ownerTeacherName}
                              </strong>
                            </p>
                          </div>
                        </div>

                        {pc.description && (
                          <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {pc.description}
                          </p>
                        )}

                        {isJoined && (
                          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            <span>{clsExamCount} {tx('bài thi', 'exams')}</span>
                            <span aria-hidden="true">·</span>
                            <span>{clsMatCount} {tx('tài liệu', 'materials')}</span>
                            <span aria-hidden="true">·</span>
                            <span>{clsAsgCount} {tx('bài tập', 'assignments')}</span>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
                        {isJoined ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleEnterClassRoom(pc.id, 'overview')}
                              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                            >
                              <DoorOpen className="h-3.5 w-3.5" />
                              <span>{tx('Vào lớp học', 'Enter Class')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLeaveClass(pc.id)}
                              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              <span>{tx('Rời lớp học', 'Leave Class')}</span>
                            </button>
                          </div>
                        ) : isPending && req ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                              {tx('Đang chờ giáo viên duyệt', 'Pending teacher approval')}
                            </span>
                            <button
                              type="button"
                              onClick={() => onCancelJoinRequest(req.id)}
                              className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-red-400"
                            >
                              {tx('Hủy yêu cầu', 'Cancel')}
                            </button>
                          </div>
                        ) : isRejected && req ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                              {tx('Giáo viên đã từ chối', 'Request declined')}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => submitJoinWithExactCode(req.classCode, pc)}
                                className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-blue-950/60"
                              >
                                {tx('Xin lại', 'Retry')}
                              </button>
                              <button
                                type="button"
                                onClick={() => onCancelJoinRequest(req.id)}
                                className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                {tx('Xóa', 'Remove')}
                              </button>
                            </div>
                          </div>
                        ) : matchedExactCode ? (
                          <button
                            type="button"
                            onClick={() => submitJoinWithExactCode(code, pc)}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>{tx('Xin vào lớp (chờ duyệt)', 'Request to Join')}</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              aria-label={tx(`Nhập mã lớp của ${pc.name}`, `Enter class code for ${pc.name}`)}
                              value={inlineCardCodeInputs[pc.id] ?? ''}
                              onChange={(e) =>
                                setInlineCardCodeInputs((prev) => ({
                                  ...prev,
                                  [pc.id]: e.target.value,
                                }))
                              }
                              placeholder={tx('Nhập mã lớp để xin vào...', 'Enter class code...')}
                              className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 uppercase placeholder:font-sans placeholder:normal-case dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                submitJoinWithExactCode(
                                  inlineCardCodeInputs[pc.id] ?? '',
                                  pc,
                                )
                              }
                              className="inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              <span>{tx('Xin vào lớp', 'Join')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-6 flex flex-1 flex-col gap-6">
            {/* Phần 1: Lớp hiện tại */}
            <div className={joinedClasses.length === 0 ? 'flex flex-1 flex-col' : undefined}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tx('Lớp hiện tại', 'Current Classes')}
                  </h3>
                </div>
                <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                  {joinedClasses.length} {tx('lớp', 'classes')}
                </span>
              </div>

              {joinedClasses.length === 0 ? (
                <div className="group/empty classroom-empty-box mt-4 flex flex-1 min-h-[190px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
                  <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                    <Users className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {tx('Bạn chưa tham gia lớp học nào.', 'You have no current classes yet.')}
                  </p>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {tx(
                      'Hãy nhập mã lớp do giáo viên cung cấp ở ô bên trên để gửi yêu cầu tham gia và chờ giáo viên duyệt.',
                      'Enter the class code provided by your teacher above to submit a join request.',
                    )}
                  </p>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {joinedClasses.map((pc) => {
                    const code = derivePrivateClassCode(pc);
                    const subjectName = localizeSubjectName(
                      pc.subject ?? 'toan',
                      getSubjectMeta(pc.subject ?? 'toan').name,
                      language,
                    );
                    const clsExamCount = exams.filter(
                      (ex) =>
                        ex.status === 'active' &&
                        !ex.isPrivate &&
                        ex.privateClassId === pc.id,
                    ).length;
                    const clsMatCount = classMaterials.filter(
                      (m) => m.classId === pc.id,
                    ).length;
                    const clsAsgCount = classAssignments.filter(
                      (a) => a.classId === pc.id,
                    ).length;

                    return (
                      <article
                        key={pc.id}
                        className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {subjectName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{localizeGradeText(formatGradeLabel(pc.grade), language)}</span>
                            </div>
                            <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                              {tx('Mã lớp', 'Code')}: {code}
                            </span>
                          </div>

                          <div className="mt-2.5 flex items-start gap-3.5">
                            <ClassAvatar
                              classId={pc.id}
                              className={pc.name}
                              avatarUrl={pc.avatarUrl}
                              size="md"
                            />
                            <div className="min-w-0 flex-1">
                              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                                <button
                                  type="button"
                                  onClick={() => handleEnterClassRoom(pc.id, 'overview')}
                                  className="cursor-pointer text-left transition-colors hover:text-blue-700 dark:hover:text-blue-400"
                                >
                                  {pc.name}
                                </button>
                              </h3>

                              <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                                {tx('Giáo viên tạo lớp:', 'Teacher:')}{' '}
                                <strong className="text-slate-900 dark:text-slate-100">
                                  {pc.ownerTeacherName}
                                </strong>
                              </p>
                            </div>
                          </div>

                          {pc.description && (
                            <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              {pc.description}
                            </p>
                          )}

                          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            <span>{clsExamCount} {tx('bài thi', 'exams')}</span>
                            <span aria-hidden="true">·</span>
                            <span>{clsMatCount} {tx('tài liệu', 'materials')}</span>
                            <span aria-hidden="true">·</span>
                            <span>{clsAsgCount} {tx('bài tập', 'assignments')}</span>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleEnterClassRoom(pc.id, 'overview')}
                              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                            >
                              <DoorOpen className="h-3.5 w-3.5" />
                              <span>{tx('Vào lớp học', 'Enter Class')}</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleLeaveClass(pc.id)}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                            <span>{tx('Rời lớp học', 'Leave Class')}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Phần 2: Lớp chờ duyệt */}
            {pendingOrRejectedRequests.length > 0 && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tx('Lớp chờ duyệt', 'Pending Approval Classes')}
                  </h3>
                </div>
                <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                  {pendingOrRejectedRequests.filter((r) => r.status === 'pending').length}{' '}
                  {tx('chờ duyệt', 'pending')}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {pendingOrRejectedRequests.map((req) => {
                  const cls = classMap.get(req.classId);
                  if (!cls) return null;
                  const subjectName = localizeSubjectName(
                    cls.subject ?? 'toan',
                    getSubjectMeta(cls.subject ?? 'toan').name,
                    language,
                  );
                  const isPending = req.status === 'pending';

                  return (
                    <article
                      key={req.id}
                      className={`flex min-w-0 flex-col justify-between rounded-xl border p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color] duration-200 dark:shadow-none ${
                        isPending
                          ? 'border-amber-200 bg-amber-50/45 hover:border-amber-300 dark:border-amber-900/60 dark:bg-amber-950/20 dark:hover:border-amber-800'
                          : 'border-red-200 bg-red-50/35 hover:border-red-300 dark:border-red-900/60 dark:bg-red-950/15 dark:hover:border-red-800'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {subjectName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{localizeGradeText(formatGradeLabel(cls.grade), language)}</span>
                          </div>
                          <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                            {tx('Mã lớp', 'Code')}: {req.classCode}
                          </span>
                        </div>

                        <div className="mt-2.5 flex items-start gap-3.5">
                          <ClassAvatar
                            classId={cls.id}
                            className={cls.name}
                            avatarUrl={cls.avatarUrl}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <h4 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                              {cls.name}
                            </h4>
                            <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                              {tx('Giáo viên tạo lớp:', 'Teacher:')}{' '}
                              <strong className="text-slate-900 dark:text-slate-100">
                                {cls.ownerTeacherName}
                              </strong>
                            </p>
                          </div>
                        </div>

                        <p className="mt-3 text-xs font-semibold">
                          {isPending ? (
                            <span className="text-amber-700 dark:text-amber-400">
                              {tx('Trạng thái: Đang chờ giáo viên duyệt', 'Status: Pending teacher approval')}
                            </span>
                          ) : (
                            <span className="text-red-600 dark:text-red-400">
                              {tx('Trạng thái: Giáo viên đã từ chối', 'Status: Request declined')}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                        {!isPending && (
                          <button
                            type="button"
                            onClick={() => submitJoinWithExactCode(req.classCode, cls)}
                            className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-blue-950/60"
                          >
                            {tx('Xin lại', 'Retry')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCancelJoinRequest(req.id)}
                          className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-red-400"
                        >
                          {isPending ? tx('Hủy yêu cầu', 'Cancel Request') : tx('Xóa', 'Remove')}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
            )}
          </div>
        )}
        </div>
      </section>
      )}

      {/* ===================================================================== */}
      {/* MỤC 2: LỊCH HỌC (Dạng lịch 7 cột Thứ 2 – Chủ nhật, chỉ giáo viên sửa) */}
      {/* ===================================================================== */}
      {isStandaloneSchedulePage && (
      <section
        id="portal-section-schedule"
        className="classroom-section-card relative overflow-hidden scroll-mt-20 flex flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
      >
        <div
          aria-hidden="true"
          className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#06B6D4]/80 via-[#0057FF]/45 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/35"
        />
        <div className="flex flex-1 flex-col p-6">
        <div className="mb-5 flex flex-col justify-between gap-3 border-b border-slate-200/85 pb-4 sm:flex-row sm:items-end dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-[#0057FF] ring-1 ring-cyan-200/70 dark:bg-cyan-500/15 dark:text-[#22D3EE] dark:ring-cyan-500/30">
              <CalendarDays className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {tx('Lịch học', 'Schedule')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Lịch học tuần chia theo từng ngày từ Thứ 2 đến Chủ nhật của các lớp bạn đã tham gia (chỉ giáo viên mới có quyền chỉnh sửa).',
                  'Weekly schedule from Monday to Sunday across your joined classes (teacher-managed).',
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {joinedClasses.length > 1 && (
              <select
                aria-label={tx('Lọc lịch học theo lớp', 'Filter schedule by class')}
                value={scheduleClassFilter}
                onChange={(e) => setScheduleClassFilter(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="all">
                  {tx(`Tất cả lớp đã tham gia (${joinedClasses.length})`, `All joined classes (${joinedClasses.length})`)}
                </option>
                {joinedClasses.map((pc) => (
                  <option key={pc.id} value={pc.id}>
                    {pc.name} ({derivePrivateClassCode(pc)})
                  </option>
                ))}
              </select>
            )}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tx('Chế độ chỉ xem · Đồng bộ từ giáo viên', 'Read-only · Synced from teachers')}
            </span>
          </div>
        </div>

        <WeeklyCalendarSchedule
          slots={filteredScheduleSlots}
          classes={filteredScheduleClasses}
          canEdit={false}
          currentUser={currentUser}
          fillHeight
          emptyNotice={tx(
            'Chưa có lịch học cho các lớp bạn đã tham gia. Hãy tham gia lớp học hoặc chờ giáo viên cập nhật lịch.',
            'No schedule yet for your enrolled classes. Join a class or wait for your teacher to publish one.',
          )}
        />
        </div>
      </section>
      )}

      {showMaterialsAndAssignments && (
      <div className="grid flex-1 grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        {/* MỤC 3: TÀI LIỆU */}
        <section
          id="portal-section-materials"
          className="classroom-section-card classroom-stagger-1 relative overflow-hidden scroll-mt-20 flex flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
        >
          <div
            aria-hidden="true"
            className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#06B6D4]/80 via-[#0057FF]/45 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/35"
          />
          <div className="flex flex-1 flex-col p-6">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200/85 pb-4 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-[#0057FF] ring-1 ring-cyan-200/70 dark:bg-cyan-500/15 dark:text-[#22D3EE] dark:ring-cyan-500/30">
                <FileText className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  {tx('Tài liệu', 'Materials')}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {tx(
                    'Chỉ hiển thị tài liệu giáo viên gửi lên từ các lớp học bạn đã tham gia.',
                    'Showing study materials shared by teachers in your enrolled classes.',
                  )}
                </p>
              </div>
            </div>

            <SubjectSearchSelect
              allowAll
              compact
              allLabel={tx('Tất cả môn', 'All subjects')}
              value={materialSubjectFilter}
              onChange={(val) =>
                setMaterialSubjectFilter((val || 'all') as 'all' | SubjectId)
              }
              ariaLabel={tx('Lọc tài liệu theo môn học', 'Filter materials by subject')}
              currentUser={currentUser}
              className="w-48"
            />
          </div>

          {joinedClassMaterials.length === 0 ? (
            <div className="group/empty classroom-empty-box mt-5 flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
              <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                <FileText className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {tx(
                  'Chưa có tài liệu nào từ các lớp học bạn đã tham gia.',
                  'No study materials yet from your enrolled classes.',
                )}
              </p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {tx(
                  'Tài liệu ôn tập và tệp đính kèm do giáo viên đăng sẽ hiển thị tại đây.',
                  'Study guides and attached files shared by teachers will appear here.',
                )}
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {joinedClassMaterials.map((mat) => {
                const cls = classMap.get(mat.classId);
                return (
                  <div key={mat.id} className="-mx-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-blue-700 dark:text-blue-400">
                        {localizeSubjectName(mat.subject, getSubjectMeta(mat.subject).name, language)}
                      </span>
                      {cls && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {tx('Lớp', 'Class')} {derivePrivateClassCode(cls)}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{tx('GV', 'Teacher')} {mat.ownerTeacherName}</span>
                    </div>

                    <h3 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      {mat.title}
                    </h3>

                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {mat.summary}
                    </p>

                    {mat.attachmentName && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {mat.attachmentName}
                        </span>
                        {mat.attachmentSize && (
                          <span className="shrink-0 font-mono text-[11px] tabular-nums">
                            · {formatMaterialFileSize(mat.attachmentSize)}
                          </span>
                        )}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openMaterialReader(mat)}
                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>{tx('Đọc nhanh', 'Quick Read')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadClassMaterialTxt(mat)}
                        title={mat.attachmentName}
                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>
                          {mat.attachmentDataUrl && mat.attachmentName
                            ? tx(
                                `Tải file (${getMaterialFileExtension(mat.attachmentName) || 'tệp'})`,
                                `Download (${getMaterialFileExtension(mat.attachmentName) || 'file'})`,
                              )
                            : tx('Tải về (.txt)', 'Download (.txt)')}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </section>

        {/* MỤC 4: BÀI TẬP */}
        <section
          id="portal-section-assignments"
          className="classroom-section-card classroom-stagger-2 relative overflow-hidden scroll-mt-20 flex flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
        >
          <div
            aria-hidden="true"
            className="h-0.5 w-full shrink-0 bg-gradient-to-r from-amber-500/75 via-[#0057FF]/40 to-transparent dark:from-amber-400/70 dark:via-[#22D3EE]/35"
          />
          <div className="flex flex-1 flex-col p-6">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200/85 pb-4 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                <ClipboardList className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  {tx('Bài tập', 'Assignments')}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {tx(
                    'Chỉ hiển thị bài tập do giáo viên gửi trong các lớp học bạn đã tham gia.',
                    'Showing assignments posted by teachers in your enrolled classes.',
                  )}
                </p>
              </div>
            </div>

            <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              {tx('Hoàn thành', 'Completed')}{' '}
              {
                joinedClassAssignments.filter((a) =>
                  completedAssignmentIdSet.has(a.id),
                ).length
              }
              /{joinedClassAssignments.length}
            </span>
          </div>

          {joinedClassAssignments.length === 0 ? (
            <div className="group/empty classroom-empty-box mt-5 flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
              <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 text-amber-600 ring-1 ring-amber-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(245,158,11,0.22)] dark:from-amber-950/70 dark:to-orange-950/40 dark:text-amber-400 dark:ring-amber-800/60">
                <ClipboardList className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {tx(
                  'Chưa có bài tập nào được giao trong các lớp bạn đã tham gia.',
                  'No assignments posted yet in your enrolled classes.',
                )}
              </p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {tx(
                  'Khi giáo viên giao bài tập mới cho lớp, bài tập sẽ hiển thị tại đây.',
                  'New assignments posted by your teachers will appear here.',
                )}
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {joinedClassAssignments.map((asg) => {
                const latestSub = latestAssignmentSubmissionMap.get(asg.id) ?? null;
                const isDone = completedAssignmentIdSet.has(asg.id);
                const cls = classMap.get(asg.classId);
                return (
                  <div key={asg.id} className="-mx-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {localizeSubjectName(asg.subject, getSubjectMeta(asg.subject).name, language)}
                        </span>
                        {cls && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              {tx('Lớp', 'Class')} {derivePrivateClassCode(cls)}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{tx('Hạn:', 'Due:')} {asg.dueDateLabel}</span>
                        {asg.questions && asg.questions.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                              {asg.questionCount && asg.questionCount < asg.questions.length
                                ? asg.questionCount
                                : asg.questions.length}{' '}
                              {tx('câu hỏi', 'questions')}
                            </span>
                          </>
                        )}
                      </div>
                      <span
                        className={`font-semibold ${
                          isDone
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isDone ? tx('Đã hoàn thành', 'Completed') : tx('Chưa làm', 'Pending')}
                      </span>
                    </div>

                    <h3 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      {asg.title}
                    </h3>

                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {asg.description}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {latestSub && (
                        <button
                          type="button"
                          onClick={() => openAssignmentResultReview(asg, latestSub)}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950"
                        >
                          <BarChart3 className="h-3.5 w-3.5" />
                          <span>{tx('Xem kết quả', 'View Result')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openAssignmentPractice(asg)}
                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <span>{tx('Làm bài tập', 'Practice')}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>

                      {isDone && (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <Check className="h-3.5 w-3.5" />
                          <span>{tx('Đã hoàn thành', 'Completed')}</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </section>
      </div>
      )}

      {/* ===================================================================== */}
      {/* MỤC 5: BÀI THI (Chỉ hiển thị bài thi trong lớp đã tham gia + vào trang lớp để làm) */}
      {/* ===================================================================== */}
      {showExamsSection && (
      <section
        id="portal-section-exams"
        className="classroom-section-card relative overflow-hidden scroll-mt-20 flex flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
      >
        <div
          aria-hidden="true"
          className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/80 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/40"
        />
        <div className="flex flex-1 flex-col p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200/85 pb-4 sm:flex-row sm:items-end dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0057FF] ring-1 ring-blue-200/70 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
              <KeyRound className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {tx('Bài thi', 'Exams')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {tx(
                  'Chỉ hiển thị các bài thi thuộc những lớp học bạn đã tham gia. Bạn có thể bấm Vào lớp học để làm bài thi hoặc làm ngay tại đây.',
                  'Showing exams from your enrolled classes. Enter the classroom or start right below.',
                )}
              </p>
            </div>
          </div>

          <SubjectSearchSelect
            allowAll
            compact
            allLabel={tx('Tất cả môn học', 'All subjects')}
            value={examSubjectFilter}
            onChange={(val) =>
              setExamSubjectFilter((val || 'all') as 'all' | SubjectId)
            }
            ariaLabel={tx('Lọc bài thi theo môn học', 'Filter exams by subject')}
            currentUser={currentUser}
            className="w-48"
          />
        </div>

        {/* Enter Exam Code Form */}
        <form onSubmit={handleRoomSubmit} className="mt-5 space-y-2">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                aria-label={tx('Nhập mã bài thi', 'Enter exam code')}
                value={roomCodeInput}
                onChange={(e) => {
                  setRoomCodeInput(e.target.value);
                  if (roomError) setRoomError(null);
                }}
                placeholder={tx(
                  'Nhập mã bài thi trong lớp (VD: TOAN2025)',
                  'Enter class exam code (e.g. TOAN2025)',
                )}
                className="h-11 w-full rounded-lg border border-slate-300 bg-white pr-4 pl-10 font-mono text-sm text-slate-900 uppercase placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <span>{tx('Vào làm bài thi', 'Start Exam')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          {roomError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {roomError}
            </p>
          )}
        </form>

        {/* Exams strictly scoped to Joined Classes */}
        {joinedClassExams.length === 0 ? (
          <div className="group/empty classroom-empty-box mt-6 flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
            <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
              <KeyRound className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {tx(
                'Chưa có bài thi nào trong các lớp học bạn đã tham gia.',
                'No exams available in your enrolled classes yet.',
              )}
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {tx(
                'Hãy tham gia lớp học của giáo viên ở mục Lớp học để nhận bài thi từ giáo viên.',
                'Join a teacher class in the Classes section to access exams.',
              )}
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {joinedClassExams.map((exam) => {
              const subjectMeta = getSubjectMeta(exam.subject);
              const cls = exam.privateClassId ? classMap.get(exam.privateClassId) : null;
              const totalQ =
                exam.part1QuestionIds.length +
                exam.part2QuestionIds.length +
                exam.part3QuestionIds.length;
              const maxRaw = calculateExamMaxRawScore(exam);
              const examSubmissions = submissions
                .filter((s) => s.examId === exam.id)
                .sort(
                  (a, b) =>
                    new Date(b.submittedAt).getTime() -
                    new Date(a.submittedAt).getTime(),
                );
              const chronologicalSubmissions = [...examSubmissions].reverse();
              const myAttempts = examSubmissions.length;
              const latestSubmission = examSubmissions[0] ?? null;
              const maxAttempts = exam.maxAttempts
                ? Math.max(1, Math.min(99, exam.maxAttempts))
                : null;
              const hasSubmitted = myAttempts > 0 && latestSubmission !== null;
              const isAttemptsExhausted =
                maxAttempts !== null && myAttempts >= maxAttempts;
              const scheduledLocked = isExamScheduledLocked(exam, nowMs);

              return (
                <article
                  key={exam.id}
                  className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {localizeSubjectName(exam.subject, subjectMeta.name, language)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {cls
                            ? `${tx('Lớp', 'Class')} ${derivePrivateClassCode(cls)}`
                            : localizeExamCategory(exam.category, language)}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                        {exam.roomCode}
                      </span>
                    </div>

                    <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-slate-50">
                      {exam.title}
                    </h3>

                    {cls && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {tx('Thuộc lớp:', 'Class:')}{' '}
                        <strong className="text-slate-800 dark:text-slate-200">{cls.name}</strong>
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        {getExamDurationMinutes(exam)} {tx('phút', 'min')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {totalQ} {tx('câu', 'Q')} ({formatScoreVi(maxRaw)} {tx('điểm', 'pts')})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`tabular-nums ${
                          isAttemptsExhausted
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : hasSubmitted
                              ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                              : ''
                        }`}
                      >
                        {maxAttempts !== null
                          ? isAttemptsExhausted
                            ? tx(
                                `Đã nộp ${myAttempts}/${maxAttempts} lượt (Hết lượt)`,
                                `Submitted ${myAttempts}/${maxAttempts} (Limit reached)`,
                              )
                            : myAttempts > 0
                              ? tx(
                                  `Đã nộp ${myAttempts}/${maxAttempts} lượt`,
                                  `Submitted ${myAttempts}/${maxAttempts}`,
                                )
                              : tx(
                                  `Chưa làm (tối đa ${maxAttempts} lượt)`,
                                  `Not attempted (max ${maxAttempts})`,
                                )
                          : myAttempts > 0
                            ? tx(`Bạn đã nộp ${myAttempts} lần`, `Submitted ${myAttempts}x`)
                            : tx('Chưa làm bài', 'Not attempted')}
                      </span>
                      {hasSubmitted && latestSubmission && (
                        <>
                          <span aria-hidden="true">·</span>
                          {chronologicalSubmissions.length === 1 ? (
                            <span className="font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                              {tx('Điểm:', 'Score:')}{' '}
                              {formatScoreVi(latestSubmission.totalScore)}
                              {tx('đ', ' pts')}
                            </span>
                          ) : (
                            <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                              <span>{tx('Điểm:', 'Scores:')}</span>
                              {chronologicalSubmissions.map((sub, attemptIdx) => (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => onViewSubmission(sub)}
                                  className="cursor-pointer underline decoration-blue-400/60 underline-offset-2 hover:text-blue-900 dark:hover:text-blue-300"
                                >
                                  {tx(`L${attemptIdx + 1}:`, `A${attemptIdx + 1}:`)}{' '}
                                  {formatScoreVi(sub.totalScore)}
                                  {tx('đ', '')}
                                </button>
                              ))}
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    {scheduledLocked && exam.scheduledStartAt && (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 tabular-nums dark:text-indigo-300">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {tx('Mở lúc', 'Opens')}{' '}
                          {formatScheduledDateTime(exam.scheduledStartAt, language)} ·{' '}
                          {tx('Còn', 'In')}{' '}
                          {formatExamCountdown(exam.scheduledStartAt, nowMs, language)}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      {cls && (
                        <button
                          type="button"
                          onClick={() => handleEnterClassRoom(cls.id, 'overview')}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <DoorOpen className="h-3.5 w-3.5" />
                          <span>{tx('Vào lớp học', 'Enter Class')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenPrintableExam(exam)}
                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>{tx('Đề A4', 'A4 Paper')}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(hasSubmitted || isAttemptsExhausted) && latestSubmission && (
                        <button
                          type="button"
                          onClick={() => onViewSubmission(latestSubmission)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            isAttemptsExhausted
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                              : 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60'
                          }`}
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          <span>{tx('Xem kết quả bài thi', 'View Exam Result')}</span>
                        </button>
                      )}

                      {isAttemptsExhausted ? (
                        <button
                          type="button"
                          disabled
                          className="inline-flex cursor-not-allowed items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400"
                        >
                          <span>{tx('Đã hết lượt', 'Limit reached')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={scheduledLocked}
                          onClick={() => onSelectExamToStart(exam)}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-blue-600 dark:hover:bg-blue-500"
                        >
                          <span>
                            {scheduledLocked
                              ? tx(
                                  `Mở sau ${formatExamCountdown(exam.scheduledStartAt, nowMs, language)}`,
                                  `Opens in ${formatExamCountdown(exam.scheduledStartAt, nowMs, language)}`,
                                )
                              : tx('Làm bài thi', 'Take Exam')}
                          </span>
                          {!scheduledLocked && <ArrowRight className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        </div>
      </section>
      )}

      {/* ===================================================================== */}
      {/* MỤC 6: BẢNG ĐIỂM (Chỉ hiển thị bài chính user học sinh đã nộp)       */}
      {/* ===================================================================== */}
      {showScoresSection && (
      <section
        id="portal-section-scores"
        className="classroom-section-card relative overflow-hidden scroll-mt-20 flex flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
      >
        <div
          aria-hidden="true"
          className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/80 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/40"
        />
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200/85 px-6 pt-6 pb-5 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0057FF] ring-1 ring-blue-200/70 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
              <Award className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {tx('Bảng điểm', 'Grades')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Chỉ hiển thị bảng điểm và lịch sử bài thi do chính tài khoản của bạn đã nộp.',
                  'Showing scores and exam history submitted by your account.',
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-4 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {tx('Đã nộp:', 'Submitted:')}{' '}
                <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                  {scoreStats.count}
                </strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {tx('Điểm TB:', 'Avg:')}{' '}
                <strong className="font-mono text-blue-700 tabular-nums dark:text-blue-400">
                  {scoreStats.count > 0 ? formatScoreVi(scoreStats.avg) : '—'}
                </strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {tx('Cao nhất:', 'Best:')}{' '}
                <strong className="font-mono text-emerald-700 tabular-nums dark:text-emerald-400">
                  {scoreStats.count > 0 ? formatScoreVi(scoreStats.best) : '—'}
                </strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>{tx('Xem chi tiết kết quả', 'View full results')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                <th className="px-6 py-3">{tx('Kỳ thi', 'Exam')}</th>
                <th className="px-6 py-3">{tx('Môn học', 'Subject')}</th>
                <th className="px-6 py-3">{tx('Mã phòng · Đề', 'Room · Paper')}</th>
                <th className="px-6 py-3 text-right">{tx('Phần I / II / III', 'Part I / II / III')}</th>
                <th className="px-6 py-3 text-right">{tx('Tổng điểm', 'Total Score')}</th>
                <th className="px-6 py-3">{tx('Xếp loại', 'Rank')}</th>
                <th className="px-6 py-3 text-right">{tx('Chi tiết', 'Details')}</th>
              </tr>
            </thead>
            {submissions.length > 0 && (
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {submissions.map((sub) => {
                  const rank = classifyAcademicRankTT22(sub.totalScore);
                  return (
                    <tr
                      key={sub.id}
                      onClick={() => onViewSubmission(sub)}
                      className="cursor-pointer transition-colors hover:bg-blue-50/35 dark:hover:bg-slate-800/50"
                    >
                      <td className="max-w-xs truncate px-6 py-3.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {sub.examTitle}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        {localizeSubjectName(sub.subject, getSubjectMeta(sub.subject).name, language)}
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                        {sub.roomCode} · {sub.variantCode}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                        {formatScoreVi(sub.part1Score)} / {formatScoreVi(sub.part2Score)} /{' '}
                        {formatScoreVi(sub.part3Score)}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono text-sm font-bold text-blue-700 tabular-nums dark:text-blue-400">
                        {formatScoreVi(sub.totalScore)}
                      </td>
                      <td className="px-6 py-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {localizeAcademicRank(rank.label, language)}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <span className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400">
                          {tx('Xem phiếu', 'View sheet')}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>
          {submissions.length === 0 && (
            <div className="group/empty classroom-empty-box m-6 flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
              <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                <Award className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {tx(
                  'Bạn chưa nộp bài thi nào.',
                  'You have not submitted any exams yet.',
                )}
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {tx(
                  'Hãy chọn một bài thi trong mục Bài thi để bắt đầu làm bài và xem kết quả tại đây.',
                  'Choose an exam in the Exams section to get started and track your scores here.',
                )}
              </p>
            </div>
          )}
        </div>
      </section>
      )}

      {activeMaterial && (
        <MaterialReaderModal
          material={activeMaterial}
          onClose={() => setActiveMaterial(null)}
        />
      )}

      {activeAssignment && (
        <AssignmentPracticeModal
          assignment={activeAssignment}
          questions={assignmentPracticeQuestions}
          practiceAnswers={practiceAnswers}
          tfAnswers={tfAnswers}
          shortAnswers={shortAnswers}
          practiceSubmitted={practiceSubmitted}
          onSelectAnswer={(qid, optIdx) =>
            setPracticeAnswers((prev) => ({ ...prev, [qid]: optIdx }))
          }
          onToggleTrueFalse={(qid, stmtId, val) =>
            setTfAnswers((prev) => ({
              ...prev,
              [qid]: { ...(prev[qid] ?? {}), [stmtId]: val },
            }))
          }
          onChangeShortAnswer={(qid, val) =>
            setShortAnswers((prev) => ({ ...prev, [qid]: val }))
          }
          onSubmitPractice={submitActiveAssignmentPractice}
          onClose={() => setActiveAssignment(null)}
        />
      )}

      {activeFeedLightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeFeedLightboxImage.name}
          onClick={() => setActiveFeedLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-2.5 sm:p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90dvh] w-[95vw] sm:w-full max-w-4xl overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-4 py-2.5 text-xs text-slate-200">
              <span className="truncate font-medium">{activeFeedLightboxImage.name}</span>
              <button
                type="button"
                onClick={() => setActiveFeedLightboxImage(null)}
                aria-label={tx('Đóng ảnh', 'Close image')}
                className="inline-flex h-9 w-9 sm:h-7 sm:w-7 cursor-pointer items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[82dvh] items-center justify-center bg-slate-950 p-3">
              <img
                src={activeFeedLightboxImage.dataUrl}
                alt={activeFeedLightboxImage.name}
                className="max-h-[75dvh] max-w-full rounded object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  );
}

function MaterialReaderModal({
  material,
  onClose,
}: {
  material: ClassMaterial;
  onClose: () => void;
}) {
  const { language, tx } = useLanguage();
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={material.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/75"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-[95vw] sm:w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
              {localizeSubjectName(material.subject, getSubjectMeta(material.subject).name, language)}{' '}
              · {material.category} · {tx('GV', 'Teacher')} {material.ownerTeacherName}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              {material.title}
            </h3>
          </div>
          <button
            type="button"
            aria-label={tx('Đóng tài liệu', 'Close material')}
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-6">
          {material.attachmentName && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
              <div className="flex min-w-0 items-center gap-2 text-slate-700 dark:text-slate-200">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="truncate font-semibold">{material.attachmentName}</span>
                {material.attachmentSize && (
                  <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    · {formatMaterialFileSize(material.attachmentSize)}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => downloadClassMaterialTxt(material)}
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-semibold text-blue-700 hover:underline dark:text-blue-400"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{tx('Tải tệp gốc', 'Download original')}</span>
              </button>
            </div>
          )}

          {material.attachmentDataUrl &&
            material.attachmentMimeType?.startsWith('image/') && (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                <img
                  src={material.attachmentDataUrl}
                  alt={material.attachmentName || material.title}
                  loading="lazy"
                  className="mx-auto max-h-96 rounded object-contain"
                />
              </div>
            )}

          {material.attachmentDataUrl &&
            material.attachmentMimeType === 'application/pdf' && (
              <iframe
                src={material.attachmentDataUrl}
                title={material.attachmentName || material.title}
                className="h-96 w-full rounded-lg border border-slate-200 dark:border-slate-800"
              />
            )}

          {material.keyPoints.length > 0 && (
            <div>
              <h4 className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                {tx('Điểm trọng tâm cần nắm', 'Key Takeaways')}
              </h4>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-200">
                {material.keyPoints.map((pt, idx) => (
                  <li key={idx}>{pt}</li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h4 className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              {tx('Nội dung tài liệu', 'Material Content')}
            </h4>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {material.contentText}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={() => downloadClassMaterialTxt(material)}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {material.attachmentDataUrl && material.attachmentName
                ? tx(
                    `Tải file (${getMaterialFileExtension(material.attachmentName) || 'tệp'})`,
                    `Download (${getMaterialFileExtension(material.attachmentName) || 'file'})`,
                  )
                : tx('Tải về (.txt)', 'Download (.txt)')}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            {tx('Đóng', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}

function isAssignmentQuestionCorrect(
  q: Question,
  mcAnswers: Record<string, number>,
  tfAnswers: Record<string, Partial<Record<'a' | 'b' | 'c' | 'd', boolean>>>,
  shortAnswers: Record<string, string>,
): boolean {
  if (q.type === 'multiple_choice') {
    return mcAnswers[q.id] === q.correctOptionIndex;
  }
  if (q.type === 'true_false') {
    const chosenMap = tfAnswers[q.id] ?? {};
    const stmts = q.statements ?? [];
    return stmts.length > 0 && stmts.every((st) => chosenMap[st.id] === st.isTrue);
  }
  return isShortAnswerCorrect(shortAnswers[q.id] ?? '', q.shortAnswer, q.acceptedAnswers);
}

function AssignmentPracticeModal({
  assignment,
  questions,
  practiceAnswers,
  tfAnswers,
  shortAnswers,
  practiceSubmitted,
  onSelectAnswer,
  onToggleTrueFalse,
  onChangeShortAnswer,
  onSubmitPractice,
  onClose,
}: {
  assignment: ClassAssignment;
  questions: Question[];
  practiceAnswers: Record<string, number>;
  tfAnswers: Record<string, Partial<Record<'a' | 'b' | 'c' | 'd', boolean>>>;
  shortAnswers: Record<string, string>;
  practiceSubmitted: boolean;
  onSelectAnswer: (qid: string, optIdx: number) => void;
  onToggleTrueFalse: (qid: string, stmtId: 'a' | 'b' | 'c' | 'd', val: boolean) => void;
  onChangeShortAnswer: (qid: string, val: string) => void;
  onSubmitPractice: () => void;
  onClose: () => void;
}) {
  const { language, tx } = useLanguage();
  const correctTotal = questions.filter((q) =>
    isAssignmentQuestionCorrect(q, practiceAnswers, tfAnswers, shortAnswers),
  ).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={assignment.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/75"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-[95vw] sm:w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
              {localizeSubjectName(assignment.subject, getSubjectMeta(assignment.subject).name, language)}{' '}
              · {tx('GV', 'Teacher')} {assignment.ownerTeacherName} · {tx('Hạn', 'Due')}{' '}
              {assignment.dueDateLabel}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              {assignment.title}
            </h3>
          </div>
          <button
            type="button"
            aria-label={tx('Đóng bài tập', 'Close assignment')}
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-6">
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
            {assignment.description}
          </p>

          {questions.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {tx(
                'Hiện chưa có câu hỏi luyện tập tự động cho môn này.',
                'No practice questions available yet.',
              )}
            </p>
          ) : (
            questions.map((q, qIdx) => {
              const chosen = practiceAnswers[q.id];
              const tfChosen = tfAnswers[q.id] ?? {};
              const shortVal = shortAnswers[q.id] ?? '';
              const shortOk = isShortAnswerCorrect(shortVal, q.shortAnswer, q.acceptedAnswers);

              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {tx(`Câu ${qIdx + 1}.`, `Q${qIdx + 1}.`)} {q.prompt}
                  </p>

                  {q.type === 'multiple_choice' && (
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(q.options ?? []).map((opt, optIdx) => {
                        const isSelected = chosen === optIdx;
                        const isCorrect = q.correctOptionIndex === optIdx;
                        let style =
                          'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800';
                        if (practiceSubmitted) {
                          if (isCorrect) {
                            style =
                              'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200';
                          } else if (isSelected && !isCorrect) {
                            style =
                              'border-red-400 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950/40 dark:text-red-300';
                          }
                        } else if (isSelected) {
                          style =
                            'border-blue-700 bg-blue-50 font-semibold text-blue-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200';
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={practiceSubmitted}
                            onClick={() => onSelectAnswer(q.id, optIdx)}
                            className={`cursor-pointer rounded-lg border px-3 py-2 text-left text-xs transition-colors ${style}`}
                          >
                            <span className="mr-1.5 font-mono font-bold">
                              {OPTION_LETTERS[optIdx]}.
                            </span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'true_false' && (
                    <div className="mt-3 space-y-2">
                      {(q.statements ?? []).map((st) => {
                        const selectedVal = tfChosen[st.id];
                        return (
                          <div
                            key={st.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/50"
                          >
                            <span className="min-w-0 flex-1 text-slate-800 dark:text-slate-200">
                              <strong className="font-mono">{st.id})</strong> {st.text}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {([true, false] as const).map((boolChoice) => {
                                const isChosen = selectedVal === boolChoice;
                                const isKey = st.isTrue === boolChoice;
                                let cls =
                                  'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800';
                                if (practiceSubmitted) {
                                  if (isKey) {
                                    cls =
                                      'border-emerald-600 bg-emerald-50 font-bold text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200';
                                  } else if (isChosen && !isKey) {
                                    cls =
                                      'border-red-400 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950/40 dark:text-red-300';
                                  }
                                } else if (isChosen) {
                                  cls =
                                    'border-blue-700 bg-blue-50 font-bold text-blue-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200';
                                }
                                return (
                                  <button
                                    key={String(boolChoice)}
                                    type="button"
                                    disabled={practiceSubmitted}
                                    onClick={() => onToggleTrueFalse(q.id, st.id, boolChoice)}
                                    className={`cursor-pointer whitespace-nowrap rounded border px-2.5 py-1 font-mono text-[11px] transition-colors ${cls}`}
                                  >
                                    {boolChoice ? tx('Đúng', 'True') : tx('Sai', 'False')}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'short_answer' && (
                    <div className="mt-3 space-y-2">
                      <input
                        type="text"
                        disabled={practiceSubmitted}
                        value={shortVal}
                        onChange={(e) => onChangeShortAnswer(q.id, e.target.value)}
                        placeholder={tx('Nhập câu trả lời của bạn...', 'Enter your answer...')}
                        className={`h-9 w-full rounded-lg border px-3 font-mono text-xs sm:w-72 ${
                          practiceSubmitted
                            ? shortOk
                              ? 'border-emerald-500 bg-emerald-50 font-bold text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-200'
                              : 'border-red-400 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200'
                            : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
                        }`}
                      />
                      {practiceSubmitted && !shortOk && q.shortAnswer && (
                        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {tx('Đáp án đúng:', 'Correct answer:')}{' '}
                          <span className="font-mono">{q.shortAnswer}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {practiceSubmitted &&
                    (() => {
                      const displayExplanation =
                        q.type === 'true_false'
                          ? resolvePart2Explanation(q.statements, q.explanation)
                          : q.explanation;
                      return displayExplanation ? (
                        <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          <strong className="text-slate-900 dark:text-slate-100">
                            {tx('Lời giải:', 'Explanation:')}
                          </strong>{' '}
                          {displayExplanation}
                        </p>
                      ) : null;
                    })()}
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
          {practiceSubmitted ? (
            <p className="text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {tx('Kết quả:', 'Score:')} {correctTotal}/{questions.length}{' '}
              {tx('câu đúng', 'correct')}
            </p>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                'Hoàn thành câu trả lời rồi bấm Kiểm tra & Hoàn thành.',
                'Complete your answers then click Check & Complete.',
              )}
            </p>
          )}

          <div className="flex items-center gap-2">
            {!practiceSubmitted && questions.length > 0 && (
              <button
                type="button"
                onClick={onSubmitPractice}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{tx('Kiểm tra & Hoàn thành', 'Check & Complete')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {tx('Đóng', 'Close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
