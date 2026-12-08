import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountManagerModal } from './components/AccountManagerModal';
import { AdminDashboard, type AdminTab } from './components/AdminDashboard';
import { AppFooter } from './components/AppFooter';
import { ExamLobbyModal } from './components/ExamLobbyModal';
import { ExamManager } from './components/ExamManager';
import { ExamResultView } from './components/ExamResultView';
import { ExamRoom } from './components/ExamRoom';
import { Header, type AppView } from './components/Header';
import { IntroLandingPage } from './components/IntroLandingPage';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { PortalOverview } from './components/PortalOverview';
import { PrintableExamModal } from './components/PrintableExamModal';
import { QuestionBankManager } from './components/QuestionBankManager';
import { ResultsLedger } from './components/ResultsLedger';
import { RightSidebar, type ClassroomSidebarInfo } from './components/RightSidebar';
import { SettingsModal } from './components/SettingsModal';
import {
  SupportChatModal,
  SupportChatToastStack,
  type SupportChatToastItem,
} from './components/SupportChatModal';
import type {
  StudentClassRoomTab,
  StudentHomeSectionId,
} from './components/StudentHomeDashboard';
import type { TeacherClassRoomTab } from './components/TeacherHomeDashboard';
import { TeacherAlertToastStack } from './components/TeacherNotificationCenter';
import { UserProfileModal } from './components/UserProfileModal';
import {
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from './utils/i18n';
import { isFullscreenSupported, isMobileOrTablet } from './utils/deviceDetection';
import { getSupportThreadIdForUser, useSupportChats } from './utils/supportChatStore';
import { derivePrivateClassCode } from './data/studentPortalData';
import { useExamStore } from './hooks/useExamStore';
import { useFontSize } from './hooks/useFontSize';
import { useNotificationPreferences } from './hooks/useNotificationPreferences';
import { useTheme } from './hooks/useTheme';
import type {
  Exam,
  ExamSubmission,
  ExamVariant,
  SystemLogEntry,
  TeacherAlert,
  UserAccount,
} from './types/exam';
import {
  appendSystemLog,
  clearSystemLogs,
  readSystemLogs,
  resetSeedSystemLogs,
  subscribeSystemLogs,
} from './utils/systemLogs';
import {
  ensureSeedAccounts,
  getCurrentSessionUser,
  listAccountsSync,
  setCurrentSessionUserId,
  subscribeAccounts,
} from './utils/authStore';
import {
  filterValidClasses,
  filterValidStudentJoinRequests,
} from './utils/classManagement';
import { filterVisibleQuestionBankFiles } from './utils/questionBankFiles';
import {
  canManageResourceSharing,
  canTeacherEditResource,
  canTeacherViewResource,
  canUserViewExam,
  canUserViewSubmission,
  formatGradeLabel,
  generateExamVariant,
  getExamVisibilityScope,
  getSubjectMeta,
  getTeacherSharePermission,
  isAdminUser,
  isResourceOwner,
} from './utils/scoring2025';
import {
  clearAllTeacherAlerts,
  markAllTeacherAlertsRead,
  markTeacherAlertRead,
  pushTeacherAlert,
  readTeacherAlerts,
  resetSeedTeacherAlerts,
  subscribeTeacherAlerts,
} from './utils/teacherAlerts';

const TEACHER_ALERT_SOUND_KEY = 'kythi2025_teacher_alert_sound_v1';
const RIGHT_SIDEBAR_COLLAPSED_KEY = 'kythi2025_right_sidebar_collapsed_v1';
const GUEST_SUBMISSION_IDS_KEY = 'kythi2025_guest_sub_ids_v1';

interface ActiveSession {
  exam: Exam;
  variant: ExamVariant;
  candidate: {
    studentName: string;
    studentSbd: string;
    studentClass: string;
    schoolName?: string;
  };
}

export default function App() {
  const {
    questions,
    questionBankFiles,
    questionMap,
    exams,
    privateClasses,
    classJoinRequests,
    classMaterials,
    classAssignments,
    assignmentSubmissions,
    classSchedules,
    classFeedPosts,
    submissions,
    role,
    setRole,
    systemConfig,
    updateSystemConfig,
    addQuestion,
    updateQuestion,
    deleteQuestion,
    deleteAllQuestions,
    importQuestions,
    addQuestionBankFiles,
    deleteQuestionBankFile,
    addExam,
    updateExam,
    deleteExam,
    deleteAllExams,
    addPrivateClass,
    updatePrivateClass,
    deletePrivateClass,
    requestJoinClass,
    autoJoinClassFromPublicExam,
    cancelJoinRequest,
    reviewClassJoinRequest,
    removeClassMembership,
    addClassMaterial,
    updateClassMaterial,
    deleteClassMaterial,
    addClassAssignment,
    updateClassAssignment,
    deleteClassAssignment,
    addAssignmentSubmission,
    deleteAssignmentSubmission,
    addClassScheduleSlot,
    updateClassScheduleSlot,
    deleteClassScheduleSlot,
    addClassFeedPost,
    updateClassFeedPost,
    deleteClassFeedPost,
    toggleClassFeedPostReaction,
    addSubmission,
    deleteSubmission,
    resetAllDemoData,
  } = useExamStore();

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() =>
    getCurrentSessionUser(),
  );
  const [accounts, setAccounts] = useState<UserAccount[]>(() => listAccountsSync());
  const [guestMode, setGuestMode] = useState(false);
  const [showIntroOnStart, setShowIntroOnStart] = useState(true);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [accountModalTab, setAccountModalTab] = useState<'create' | 'list' | null>(null);
  const [profileModalTab, setProfileModalTab] = useState<'view_edit' | 'password' | null>(
    null,
  );

  const [activeView, setActiveView] = useState<AppView>('portal');
  const [activeStudentSection, setActiveStudentSection] =
    useState<StudentHomeSectionId | null>(null);
  const [studentOverviewResetNonce, setStudentOverviewResetNonce] = useState(0);
  const [studentSectionRequest, setStudentSectionRequest] = useState<{
    sectionId: StudentHomeSectionId;
    nonce: number;
  } | null>(null);
  const [activeStudentClassId, setActiveStudentClassId] = useState<string | null>(null);
  const [activeStudentClassTab, setActiveStudentClassTab] =
    useState<StudentClassRoomTab | null>(null);
  const [activeTeacherClassId, setActiveTeacherClassId] = useState<string | null>(null);
  const [activeTeacherClassTab, setActiveTeacherClassTab] =
    useState<TeacherClassRoomTab | null>(null);
  const [teacherClassEditNonce, setTeacherClassEditNonce] = useState(0);
  const [teacherClassShareNonce, setTeacherClassShareNonce] = useState(0);
  const [teacherClassAvatarNonce, setTeacherClassAvatarNonce] = useState(0);
  const [lobbyExam, setLobbyExam] = useState<Exam | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [selectedSubmission, setSelectedSubmission] =
    useState<ExamSubmission | null>(null);
  const [printableExam, setPrintableExam] = useState<Exam | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [supportChatOpen, setSupportChatOpen] = useState(false);
  const [supportChatInitialThreadId, setSupportChatInitialThreadId] = useState<string | null>(
    null,
  );
  const [adminTabRequest, setAdminTabRequest] = useState<{
    tab: AdminTab;
    nonce: number;
  } | null>(null);
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('overview');
  const { language, tx } = useLanguage();
  const supportThreads = useSupportChats();
  const [supportToasts, setSupportToasts] = useState<SupportChatToastItem[]>([]);
  const dismissedSupportMsgIdsRef = useRef<Set<string>>(new Set());
  const prevSupportViewerKeyRef = useRef<string>('');
  const [alerts, setAlerts] = useState<TeacherAlert[]>(() => readTeacherAlerts());
  const [systemLogs, setSystemLogs] = useState<SystemLogEntry[]>(() => readSystemLogs());
  const [liveToasts, setLiveToasts] = useState<TeacherAlert[]>([]);
  const [alertFocus, setAlertFocus] = useState<{ sbd: string; nonce: number } | null>(null);
  const [resultsInitialFilter, setResultsInitialFilter] = useState<{
    examId?: string;
    className?: string;
    nonce: number;
  } | null>(null);
  const [teacherScoreExamRequest, setTeacherScoreExamRequest] = useState<{
    examId: string;
    nonce: number;
  } | null>(null);
  const [alertSoundEnabled, setAlertSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(TEACHER_ALERT_SOUND_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [rightSidebarCollapsed, setRightSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(RIGHT_SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileRightSidebarOpen, setMobileRightSidebarOpen] = useState(false);
  const [guestSubmissionIds, setGuestSubmissionIds] = useState<Set<string>>(() => {
    try {
      const raw = sessionStorage.getItem(GUEST_SUBMISSION_IDS_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
    } catch {
      return new Set();
    }
  });
  const { isDark, toggleTheme } = useTheme();
  const { fontSize, setFontSize } = useFontSize();
  const {
    prefs: notificationPrefs,
    togglePref: toggleNotificationPref,
    setAllPrefs: setAllNotificationPrefs,
  } = useNotificationPreferences();
  const activeSessionRef = useRef(activeSession);
  const roleRef = useRef(role);
  const activeViewRef = useRef(activeView);
  const prevNonResultsViewRef = useRef<AppView>('portal');
  const lastTeacherClassIdRef = useRef<string | null>(null);
  const resultsOriginTeacherClassIdRef = useRef<string | null>(null);
  const resultsOriginStudentClassIdRef = useRef<string | null>(null);
  const adminClassOriginRef = useRef<'portal' | 'admin'>('portal');
  const submissionFromClassroomScoresRef = useRef(false);
  const alertSoundRef = useRef(alertSoundEnabled);
  const notificationPrefsRef = useRef(notificationPrefs);
  const currentUserRef = useRef(currentUser);
  const allExamMapRef = useRef<Map<string, Exam>>(new Map());

  useEffect(() => {
    void ensureSeedAccounts();
    return subscribeAccounts((updatedAccounts) => {
      setAccounts(updatedAccounts);
      setCurrentUser((prev) => {
        if (!prev) return prev;
        const fresh = updatedAccounts.find((a) => a.id === prev.id);
        if (!fresh) return null;
        return JSON.stringify(fresh) === JSON.stringify(prev) ? prev : fresh;
      });
    });
  }, []);

  useEffect(() => {
    if (currentUser && role !== currentUser.role) {
      setRole(currentUser.role);
    }
  }, [currentUser, role, setRole]);

  const effectiveRole = currentUser?.role ?? role;

  useEffect(() => {
    if (
      effectiveRole === 'student' &&
      (activeView === 'exam_manager' ||
        activeView === 'question_bank' ||
        activeView === 'admin')
    ) {
      setActiveView('portal');
    } else if (effectiveRole !== 'admin' && activeView === 'admin') {
      setActiveView('portal');
    }
  }, [activeView, effectiveRole]);

  const accessiblePrivateClasses = useMemo(() => {
    const valid = filterValidClasses(privateClasses, accounts);
    if (effectiveRole === 'admin') return valid;
    if (effectiveRole === 'teacher') {
      return valid.filter((pc) => Boolean(currentUser?.id && pc.ownerTeacherId === currentUser.id));
    }
    return [];
  }, [accounts, currentUser?.id, effectiveRole, privateClasses]);

  const accessibleClassIds = useMemo(
    () => new Set(accessiblePrivateClasses.map((pc) => pc.id)),
    [accessiblePrivateClasses],
  );

  const accessibleClassIdsRef = useRef(accessibleClassIds);
  useEffect(() => {
    accessibleClassIdsRef.current = accessibleClassIds;
  }, [accessibleClassIds]);

  const validAccessibleJoinRequests = useMemo(
    () => filterValidStudentJoinRequests(classJoinRequests, accounts, accessibleClassIds),
    [accessibleClassIds, accounts, classJoinRequests],
  );

  const pendingJoinRequestsCount = useMemo(() => {
    return validAccessibleJoinRequests.filter(
      (r) => accessibleClassIds.has(r.classId) && r.status === 'pending',
    ).length;
  }, [validAccessibleJoinRequests, accessibleClassIds]);

  const activeTeacherClassObj = useMemo(() => {
    if (
      (effectiveRole !== 'teacher' && effectiveRole !== 'admin') ||
      (activeView !== 'portal' && activeView !== 'results') ||
      !activeTeacherClassId
    ) {
      return null;
    }
    return accessiblePrivateClasses.find((pc) => pc.id === activeTeacherClassId) ?? null;
  }, [accessiblePrivateClasses, activeTeacherClassId, activeView, effectiveRole]);

  const activeTeacherClassPendingCount = useMemo(() => {
    if (!activeTeacherClassObj) return 0;
    return validAccessibleJoinRequests.filter(
      (r) => r.classId === activeTeacherClassObj.id && r.status === 'pending',
    ).length;
  }, [activeTeacherClassObj, validAccessibleJoinRequests]);

  const activeTeacherClassSummary = useMemo<ClassroomSidebarInfo | null>(() => {
    if (!activeTeacherClassObj) return null;
    const subjectMeta = getSubjectMeta(activeTeacherClassObj.subject ?? 'toan');
    const approvedCount = validAccessibleJoinRequests.filter(
      (r) => r.classId === activeTeacherClassObj.id && r.status === 'approved',
    ).length;
    return {
      id: activeTeacherClassObj.id,
      name: activeTeacherClassObj.name,
      code: derivePrivateClassCode(activeTeacherClassObj),
      avatarUrl: activeTeacherClassObj.avatarUrl,
      subjectName: localizeSubjectName(subjectMeta.id, subjectMeta.name, language),
      gradeLabel: localizeGradeText(formatGradeLabel(activeTeacherClassObj.grade), language),
      teacherName:
        activeTeacherClassObj.ownerTeacherName ||
        currentUser?.fullName ||
        tx('Giáo viên', 'Teacher'),
      description: activeTeacherClassObj.description,
      createdAt: activeTeacherClassObj.createdAt,
      memberCount: approvedCount,
      pendingCount: activeTeacherClassPendingCount,
      shareCount: activeTeacherClassObj.sharedWith?.length ?? 0,
      sharePermission: getTeacherSharePermission(activeTeacherClassObj, currentUser),
      isOwner: isResourceOwner(activeTeacherClassObj, currentUser),
      canEdit: canTeacherEditResource(activeTeacherClassObj, currentUser),
      canShare: canManageResourceSharing(activeTeacherClassObj, currentUser),
      approvalRequired: activeTeacherClassObj.requireApproval !== false,
    };
  }, [
    activeTeacherClassObj,
    activeTeacherClassPendingCount,
    currentUser,
    language,
    tx,
    validAccessibleJoinRequests,
  ]);

  const logAdminClassAccess = useCallback(
    (classId: string | null) => {
      if (!classId || effectiveRole !== 'admin' || !currentUser) return;
      const cls = privateClasses.find((c) => c.id === classId);
      if (!cls) return;
      appendSystemLog({
        category: 'class',
        level: 'info',
        action: 'Quản trị viên vào quản lý lớp học',
        detail: `Quản trị viên ${currentUser.fullName} truy cập quản lý lớp "${cls.name}" (Mã: ${derivePrivateClassCode(cls)}${cls.ownerTeacherName ? `, GV: ${cls.ownerTeacherName}` : ''}).`,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        actorId: currentUser.id,
        targetLabel: derivePrivateClassCode(cls),
      });
    },
    [currentUser, effectiveRole, privateClasses],
  );

  useEffect(() => {
    if (activeView === 'portal' && activeTeacherClassObj) {
      lastTeacherClassIdRef.current = activeTeacherClassObj.id;
    }
  }, [activeTeacherClassObj, activeView]);

  useEffect(() => {
    if (
      activeTeacherClassId &&
      (!activeTeacherClassObj || (role !== 'teacher' && role !== 'admin'))
    ) {
      setActiveTeacherClassId(null);
      setActiveTeacherClassTab(null);
    }
  }, [activeTeacherClassId, activeTeacherClassObj, role]);

  const activeStudentClassObj = useMemo(() => {
    if (
      effectiveRole !== 'student' ||
      (activeView !== 'portal' && activeView !== 'results') ||
      !activeStudentClassId
    ) {
      return null;
    }
    const studentKey = currentUser?.id ?? 'guest_student';
    const isApproved = classJoinRequests.some(
      (r) =>
        r.classId === activeStudentClassId &&
        r.studentUserId === studentKey &&
        r.status === 'approved',
    );
    if (!isApproved) return null;
    return privateClasses.find((pc) => pc.id === activeStudentClassId) ?? null;
  }, [
    activeStudentClassId,
    activeView,
    classJoinRequests,
    currentUser,
    effectiveRole,
    privateClasses,
  ]);

  const activeStudentClassSummary = useMemo<ClassroomSidebarInfo | null>(() => {
    if (!activeStudentClassObj) return null;
    const subjectMeta = getSubjectMeta(activeStudentClassObj.subject ?? 'toan');
    const examsCount = exams.filter(
      (ex) =>
        ex.status === 'active' &&
        !ex.isPrivate &&
        ex.privateClassId === activeStudentClassObj.id,
    ).length;
    const materialsCount = classMaterials.filter(
      (m) => m.classId === activeStudentClassObj.id,
    ).length;
    const assignmentsCount = classAssignments.filter(
      (a) => a.classId === activeStudentClassObj.id,
    ).length;
    return {
      id: activeStudentClassObj.id,
      name: activeStudentClassObj.name,
      code: derivePrivateClassCode(activeStudentClassObj),
      avatarUrl: activeStudentClassObj.avatarUrl,
      subjectName: localizeSubjectName(subjectMeta.id, subjectMeta.name, language),
      gradeLabel: localizeGradeText(formatGradeLabel(activeStudentClassObj.grade), language),
      teacherName: activeStudentClassObj.ownerTeacherName || tx('Giáo viên', 'Teacher'),
      description: activeStudentClassObj.description,
      createdAt: activeStudentClassObj.createdAt,
      examsCount,
      materialsCount,
      assignmentsCount,
    };
  }, [
    activeStudentClassObj,
    classAssignments,
    classMaterials,
    exams,
    language,
    tx,
  ]);

  useEffect(() => {
    if (activeStudentClassId && (!activeStudentClassObj || role !== 'student')) {
      setActiveStudentClassId(null);
      setActiveStudentClassTab(null);
    }
  }, [activeStudentClassId, activeStudentClassObj, role]);

  const allExamMap = useMemo(() => new Map(exams.map((e) => [e.id, e])), [exams]);

  const visibleQuestions = useMemo(() => {
    if (effectiveRole === 'admin') return questions;
    if (effectiveRole === 'teacher') {
      return questions.filter((q) => canTeacherViewResource(q, currentUser));
    }
    return questions;
  }, [questions, currentUser, effectiveRole]);

  const visibleQuestionBankFiles = useMemo(
    () =>
      filterVisibleQuestionBankFiles(
        questionBankFiles,
        currentUser,
        effectiveRole,
        accounts,
      ),
    [accounts, currentUser, effectiveRole, questionBankFiles],
  );

  const visibleExams = useMemo(
    () =>
      exams.filter((ex) =>
        canUserViewExam(ex, currentUser, effectiveRole, accessibleClassIds),
      ),
    [exams, currentUser, effectiveRole, accessibleClassIds],
  );

  const visibleClassMaterials = useMemo(() => {
    if (effectiveRole === 'admin' || effectiveRole === 'student') return classMaterials;
    return classMaterials.filter((m) =>
      canTeacherViewResource(m, currentUser, accessibleClassIds, m.classId),
    );
  }, [classMaterials, currentUser, effectiveRole, accessibleClassIds]);

  const visibleClassAssignments = useMemo(() => {
    if (effectiveRole === 'admin' || effectiveRole === 'student') return classAssignments;
    return classAssignments.filter((a) =>
      canTeacherViewResource(a, currentUser, accessibleClassIds, a.classId),
    );
  }, [classAssignments, currentUser, effectiveRole, accessibleClassIds]);

  const visibleAssignmentSubmissions = useMemo(() => {
    if (effectiveRole === 'admin') return assignmentSubmissions;
    if (effectiveRole === 'teacher') {
      const visibleAsgIds = new Set(visibleClassAssignments.map((a) => a.id));
      return assignmentSubmissions.filter((s) => visibleAsgIds.has(s.assignmentId));
    }
    const studentId = currentUser?.id ?? 'guest_student';
    return assignmentSubmissions.filter((s) => s.studentUserId === studentId);
  }, [assignmentSubmissions, visibleClassAssignments, currentUser, effectiveRole]);

  const visibleClassSchedules = useMemo(() => {
    if (effectiveRole === 'admin' || effectiveRole === 'student') return classSchedules;
    return classSchedules.filter((s) =>
      canTeacherViewResource(s, currentUser, accessibleClassIds, s.classId),
    );
  }, [classSchedules, currentUser, effectiveRole, accessibleClassIds]);

  const visibleClassFeedPosts = useMemo(() => {
    if (effectiveRole === 'admin' || effectiveRole === 'student') return classFeedPosts;
    return classFeedPosts.filter((p) =>
      canTeacherViewResource(p, currentUser, accessibleClassIds, p.classId),
    );
  }, [classFeedPosts, currentUser, effectiveRole, accessibleClassIds]);

  const visibleSubmissions = useMemo(
    () =>
      submissions.filter((sub) =>
        canUserViewSubmission(
          sub,
          allExamMap.get(sub.examId),
          currentUser,
          role,
          guestSubmissionIds,
          accessibleClassIds,
        ),
      ),
    [submissions, allExamMap, currentUser, role, guestSubmissionIds, accessibleClassIds],
  );

  const selectedExamAttempts = useMemo(() => {
    if (!selectedSubmission) return [];
    const targetSbd = selectedSubmission.studentSbd.trim().toUpperCase();
    const targetName = selectedSubmission.studentName.trim().toLowerCase();
    const matched = visibleSubmissions.filter((sub) => {
      if (sub.examId !== selectedSubmission.examId) return false;
      if (effectiveRole === 'student') return true;
      if (selectedSubmission.submittedByUserId && sub.submittedByUserId) {
        return sub.submittedByUserId === selectedSubmission.submittedByUserId;
      }
      if (targetSbd && sub.studentSbd.trim().toUpperCase() === targetSbd) {
        return true;
      }
      return (
        sub.id === selectedSubmission.id ||
        sub.studentName.trim().toLowerCase() === targetName
      );
    });
    const list = matched.some((s) => s.id === selectedSubmission.id)
      ? matched
      : [selectedSubmission, ...matched];
    return [...list].sort(
      (a, b) =>
        new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime(),
    );
  }, [effectiveRole, selectedSubmission, visibleSubmissions]);

  const visibleAlerts = useMemo(() => {
    if (effectiveRole === 'student') return [];
    if (effectiveRole === 'admin') return alerts;
    return alerts.filter((al) => {
      if (al.alertCategory === 'class_join' && al.classId) {
        return accessibleClassIds.has(al.classId);
      }
      const ex = allExamMap.get(al.examId);
      if (!ex) return false;
      return canUserViewExam(ex, currentUser, effectiveRole, accessibleClassIds);
    });
  }, [alerts, allExamMap, currentUser, effectiveRole, accessibleClassIds]);

  const headerAlerts = useMemo(
    () =>
      visibleAlerts.filter((al) => {
        const isClassAlert =
          al.alertCategory === 'class_join' ||
          al.actionType === 'class_join_request' ||
          al.actionType === 'class_joined';
        return isClassAlert
          ? notificationPrefs.classNotifications
          : notificationPrefs.examNotifications;
      }),
    [visibleAlerts, notificationPrefs.classNotifications, notificationPrefs.examNotifications],
  );

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    activeViewRef.current = activeView;
    if (activeView !== 'results') {
      prevNonResultsViewRef.current = activeView;
    }
  }, [activeView]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    allExamMapRef.current = allExamMap;
  }, [allExamMap]);

  useEffect(() => {
    alertSoundRef.current = alertSoundEnabled;
    try {
      localStorage.setItem(TEACHER_ALERT_SOUND_KEY, String(alertSoundEnabled));
    } catch {
      // Ignore storage error
    }
  }, [alertSoundEnabled]);

  useEffect(() => {
    notificationPrefsRef.current = notificationPrefs;
    setLiveToasts((prev) =>
      prev.filter((al) => {
        const isClassAlert =
          al.alertCategory === 'class_join' ||
          al.actionType === 'class_join_request' ||
          al.actionType === 'class_joined';
        return isClassAlert
          ? notificationPrefs.classNotifications
          : notificationPrefs.examNotifications;
      }),
    );
  }, [notificationPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(
        RIGHT_SIDEBAR_COLLAPSED_KEY,
        String(rightSidebarCollapsed),
      );
    } catch {
      // Ignore storage error
    }
  }, [rightSidebarCollapsed]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        GUEST_SUBMISSION_IDS_KEY,
        JSON.stringify(Array.from(guestSubmissionIds)),
      );
    } catch {
      // Ignore storage error
    }
  }, [guestSubmissionIds]);

  const playTeacherAlertTone = useCallback(() => {
    if (!alertSoundRef.current || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      const playNotes = () => {
        const now = ctx.currentTime;
        [
          { freq: 784, offset: 0, dur: 0.12 },
          { freq: 1046.5, offset: 0.14, dur: 0.2 },
        ].forEach(({ freq, offset, dur }) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + offset);
          gain.gain.setValueAtTime(0.0001, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.09, now + offset + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + dur + 0.02);
        });
        window.setTimeout(() => {
          ctx.close().catch(() => {});
        }, 600);
      };
      if (ctx.state === 'suspended') {
        ctx.resume().then(playNotes).catch(() => {});
      } else {
        playNotes();
      }
    } catch {
      // Ignore audio errors
    }
  }, []);

  useEffect(() => {
    return subscribeTeacherAlerts(
      (incoming) => {
        if (activeSessionRef.current) return;
        const effRole = currentUserRef.current?.role ?? roleRef.current;
        if (effRole !== 'admin') {
          if (incoming.alertCategory === 'class_join') {
            if (
              !incoming.classId ||
              !accessibleClassIdsRef.current.has(incoming.classId)
            ) {
              return;
            }
          } else {
            const incomingExam = allExamMapRef.current.get(incoming.examId);
            if (
              !incomingExam ||
              !canUserViewExam(
                incomingExam,
                currentUserRef.current,
                effRole,
                accessibleClassIdsRef.current,
              )
            ) {
              return;
            }
          }
        }

        const isClassAlert =
          incoming.alertCategory === 'class_join' ||
          incoming.actionType === 'class_join_request' ||
          incoming.actionType === 'class_joined';
        if (isClassAlert && !notificationPrefsRef.current.classNotifications) {
          return;
        }
        if (!isClassAlert && !notificationPrefsRef.current.examNotifications) {
          return;
        }

        const shouldShowToast =
          roleRef.current === 'teacher' ||
          roleRef.current === 'admin' ||
          activeViewRef.current === 'results' ||
          activeViewRef.current === 'exam_manager' ||
          activeViewRef.current === 'question_bank' ||
          activeViewRef.current === 'admin';
        if (!shouldShowToast) return;

        setLiveToasts((prev) => {
          if (prev.some((t) => t.id === incoming.id)) return prev;
          return [incoming, ...prev].slice(0, 4);
        });
        playTeacherAlertTone();
        window.setTimeout(() => {
          setLiveToasts((prev) => prev.filter((t) => t.id !== incoming.id));
        }, 8500);
      },
      (synced) => {
        setAlerts(synced);
      },
    );
  }, [playTeacherAlertTone]);

  useEffect(() => {
    return subscribeSystemLogs((synced) => {
      setSystemLogs(synced);
    });
  }, []);

  useEffect(() => {
    const viewerKey = `${currentUser?.id ?? 'guest'}:${effectiveRole}`;
    if (prevSupportViewerKeyRef.current !== viewerKey) {
      prevSupportViewerKeyRef.current = viewerKey;
      dismissedSupportMsgIdsRef.current.clear();
    }

    if (activeSession || !notificationPrefs.otherNotifications || supportChatOpen) {
      setSupportToasts([]);
      return;
    }

    const viewerIsAdmin =
      currentUser?.role === 'admin' || (!currentUser && role === 'admin');
    const myThreadId = getSupportThreadIdForUser(currentUser);
    const nextToasts: SupportChatToastItem[] = [];

    for (const thread of supportThreads) {
      if (viewerIsAdmin) {
        if ((thread.unreadForAdmin || 0) <= 0) continue;
        const latestIncoming = [...thread.messages]
          .reverse()
          .find((m) => m.senderRole !== 'admin');
        if (!latestIncoming || dismissedSupportMsgIdsRef.current.has(latestIncoming.id)) {
          continue;
        }
        nextToasts.push({
          id: latestIncoming.id,
          threadId: thread.id,
          senderId: latestIncoming.senderId,
          senderName: latestIncoming.senderName,
          senderRole: latestIncoming.senderRole,
          threadUserId: thread.userId,
          threadUserName: thread.userName,
          threadUserEmail: thread.userEmail,
          threadUserRole: thread.userRole,
          text:
            latestIncoming.text ||
            (latestIncoming.attachments?.length
              ? `📎 ${latestIncoming.attachments.map((a) => a.name).join(', ')}`
              : ''),
          createdAt: latestIncoming.createdAt,
        });
      } else {
        if (thread.id !== myThreadId || (thread.unreadForUser || 0) <= 0) continue;
        const latestIncoming = [...thread.messages]
          .reverse()
          .find((m) => m.senderRole === 'admin');
        if (!latestIncoming || dismissedSupportMsgIdsRef.current.has(latestIncoming.id)) {
          continue;
        }
        nextToasts.push({
          id: latestIncoming.id,
          threadId: thread.id,
          senderId: latestIncoming.senderId,
          senderName: latestIncoming.senderName,
          senderRole: latestIncoming.senderRole,
          threadUserId: thread.userId,
          threadUserName: thread.userName,
          threadUserEmail: thread.userEmail,
          threadUserRole: thread.userRole,
          text:
            latestIncoming.text ||
            (latestIncoming.attachments?.length
              ? `📎 ${latestIncoming.attachments.map((a) => a.name).join(', ')}`
              : ''),
          createdAt: latestIncoming.createdAt,
        });
      }
    }

    nextToasts.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
    setSupportToasts(nextToasts.slice(0, 2));
  }, [
    activeSession,
    currentUser,
    effectiveRole,
    notificationPrefs.otherNotifications,
    role,
    supportChatOpen,
    supportThreads,
  ]);

  const handleInspectAlert = useCallback((alert: TeacherAlert) => {
    setAlerts(markTeacherAlertRead(alert.id));
    setLiveToasts((prev) => prev.filter((t) => t.id !== alert.id));
    setSelectedSubmission(null);
    setLobbyExam(null);
    setPrintableExam(null);
    setTeacherScoreExamRequest(null);
    if (
      (alert.alertCategory === 'class_join' ||
        alert.actionType === 'class_join_request' ||
        alert.actionType === 'class_joined') &&
      alert.classId
    ) {
      setActiveView('portal');
      setActiveTeacherClassId(alert.classId);
      setActiveTeacherClassTab('students');
      return;
    }
    setActiveView('results');
    setAlertFocus({ sbd: alert.studentSbd, nonce: Date.now() });
  }, []);

  const handleApproveClassJoinAlert = useCallback(
    (alert: TeacherAlert) => {
      if (alert.joinRequestId) {
        reviewClassJoinRequest(alert.joinRequestId, 'approved', {
          name: currentUser?.fullName ?? 'Giáo viên',
          role: currentUser?.role ?? role,
          id: currentUser?.id,
        });
      }
      setAlerts(markTeacherAlertRead(alert.id));
      setLiveToasts((prev) => prev.filter((t) => t.id !== alert.id));
    },
    [currentUser, reviewClassJoinRequest, role],
  );

  const handleDismissClassJoinAlert = useCallback((alert: TeacherAlert) => {
    setAlerts(markTeacherAlertRead(alert.id));
    setLiveToasts((prev) => prev.filter((t) => t.id !== alert.id));
  }, []);

  const handleConsumeRequestedTeacherScoreExam = useCallback(() => {
    setTeacherScoreExamRequest(null);
  }, []);

  const handleViewPortalSubmission = useCallback(
    (sub: ExamSubmission) => {
      if ((effectiveRole === 'teacher' || effectiveRole === 'admin') && activeTeacherClassId) {
        submissionFromClassroomScoresRef.current = true;
      } else if (effectiveRole === 'student' && activeStudentClassId) {
        submissionFromClassroomScoresRef.current = true;
      } else {
        submissionFromClassroomScoresRef.current = false;
      }
      setSelectedSubmission(sub);
    },
    [activeStudentClassId, activeTeacherClassId, effectiveRole],
  );

  const handleCloseSelectedSubmission = useCallback(() => {
    if (!selectedSubmission) return;
    submissionFromClassroomScoresRef.current = false;
    const subExam = allExamMap.get(selectedSubmission.examId);
    const examPrivateClassId = subExam?.privateClassId;

    if (effectiveRole === 'teacher' || effectiveRole === 'admin') {
      const targetClassId =
        (activeTeacherClassId &&
        accessiblePrivateClasses.some((pc) => pc.id === activeTeacherClassId)
          ? activeTeacherClassId
          : null) ??
        (examPrivateClassId &&
        accessiblePrivateClasses.some((pc) => pc.id === examPrivateClassId)
          ? examPrivateClassId
          : null);
      if (targetClassId && activeView === 'portal') {
        setActiveStudentSection(null);
        setStudentSectionRequest(null);
        setActiveTeacherClassId(targetClassId);
        setActiveTeacherClassTab('exams');
        setTeacherScoreExamRequest(null);
        setSelectedSubmission(null);
        return;
      }
    } else if (effectiveRole === 'student') {
      const studentKey = currentUser?.id ?? 'guest_student';
      const isApprovedInClass = (clsId: string | null | undefined) =>
        Boolean(
          clsId &&
            privateClasses.some((pc) => pc.id === clsId) &&
            classJoinRequests.some(
              (r) =>
                r.classId === clsId &&
                r.studentUserId === studentKey &&
                r.status === 'approved',
            ),
        );
      const targetClassId =
        (isApprovedInClass(activeStudentClassId) ? activeStudentClassId : null) ??
        (isApprovedInClass(examPrivateClassId) ? examPrivateClassId : null);
      if (targetClassId && (activeView === 'portal' || activeView === 'results')) {
        setActiveStudentSection(null);
        setStudentSectionRequest(null);
        setActiveStudentClassId(targetClassId);
        setActiveStudentClassTab('exams');
        setActiveView('portal');
        setSelectedSubmission(null);
        return;
      }
    }

    setSelectedSubmission(null);
  }, [
    accessiblePrivateClasses,
    activeStudentClassId,
    activeTeacherClassId,
    activeView,
    allExamMap,
    classJoinRequests,
    currentUser,
    effectiveRole,
    privateClasses,
    selectedSubmission,
  ]);

  const handleTriggerTestAlert = useCallback(() => {
    const sampleEvents = [
      {
        actionType: 'violation' as const,
        title: 'Chuyển tab trình duyệt',
        detail: 'Phát hiện thí sinh rời thẻ trình duyệt phòng thi trong khi đang làm bài',
        severity: 'critical' as const,
      },
      {
        actionType: 'network_offline' as const,
        title: 'Mất kết nối mạng',
        detail: 'Thí sinh bị mất kết nối mạng Internet trong phòng thi trực tuyến',
        severity: 'critical' as const,
      },
      {
        actionType: 'paused_exam' as const,
        title: 'Tạm dừng bài thi',
        detail: 'Thí sinh tạm dừng làm bài (thời gian còn lại 32:15)',
        severity: 'warning' as const,
      },
    ];
    const picked = sampleEvents[Math.floor(Math.random() * sampleEvents.length)];
    const refSub = visibleSubmissions[2] ?? visibleSubmissions[0];
    pushTeacherAlert({
      studentName: refSub?.studentName ?? 'Lê Hoàng Nam',
      studentSbd: refSub?.studentSbd ?? '0102483',
      studentClass: refSub?.studentClass ?? '12A2',
      examId: refSub?.examId ?? 'exam_toan_tn2025',
      examTitle: refSub?.examTitle ?? 'Đề tham khảo Tốt nghiệp THPT 2025 — Môn Toán',
      roomCode: refSub?.roomCode ?? 'TOAN2025',
      variantCode: refSub?.variantCode ?? '0103',
      ...picked,
    });
  }, [visibleSubmissions]);

  // Global keyboard shortcuts when outside active ExamRoom
  useEffect(() => {
    if (activeSession || showIntroOnStart || (!currentUser && !guestMode)) return;

    const VIEW_BY_DIGIT: Record<string, AppView> = {
      '0': 'intro',
      '1': 'portal',
      '2': 'exam_manager',
      '3': 'question_bank',
      '4': 'results',
      '5': 'admin',
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (isEditable && target) {
          target.blur();
          return;
        }
        if (mobileRightSidebarOpen) {
          setMobileRightSidebarOpen(false);
        } else if (profileModalTab) {
          setProfileModalTab(null);
        } else if (accountModalTab) {
          setAccountModalTab(null);
        } else if (supportChatOpen) {
          setSupportChatOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (lobbyExam) {
          setLobbyExam(null);
        } else if (printableExam) {
          setPrintableExam(null);
        } else if (selectedSubmission) {
          handleCloseSelectedSubmission();
        }
        return;
      }

      if (isEditable) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      // Skip background shortcuts while any overlay modal is open
      if (
        profileModalTab ||
        accountModalTab ||
        supportChatOpen ||
        settingsOpen ||
        shortcutsOpen ||
        lobbyExam ||
        printableExam
      ) {
        return;
      }

      const targetView = VIEW_BY_DIGIT[e.key];
      if (targetView) {
        if (
          role === 'student' &&
          (targetView === 'exam_manager' ||
            targetView === 'question_bank' ||
            targetView === 'admin')
        ) {
          return;
        }
        if (targetView === 'admin' && role !== 'admin') {
          return;
        }
        e.preventDefault();
        if (targetView === 'results') {
          resultsOriginTeacherClassIdRef.current = lastTeacherClassIdRef.current;
          resultsOriginStudentClassIdRef.current = null;
          setResultsInitialFilter(null);
        } else {
          resultsOriginTeacherClassIdRef.current = null;
          resultsOriginStudentClassIdRef.current = null;
          if (targetView === 'portal') {
            lastTeacherClassIdRef.current = null;
          }
        }
        setSelectedSubmission(null);
        setActiveStudentSection(null);
        if (targetView === 'portal') {
          setStudentOverviewResetNonce((n) => n + 1);
        }
        setActiveStudentClassId(null);
        setActiveStudentClassTab(null);
        setActiveTeacherClassId(null);
        setActiveTeacherClassTab(null);
        setTeacherScoreExamRequest(null);
        setActiveView(targetView);
        return;
      }

      if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleTheme();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setRightSidebarCollapsed((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    accountModalTab,
    activeSession,
    currentUser,
    guestMode,
    lobbyExam,
    mobileRightSidebarOpen,
    printableExam,
    profileModalTab,
    role,
    handleCloseSelectedSubmission,
    selectedSubmission,
    settingsOpen,
    shortcutsOpen,
    showIntroOnStart,
    supportChatOpen,
    toggleTheme,
  ]);

  const firstActiveExam = useMemo(
    () => visibleExams.find((e) => e.status === 'active') ?? null,
    [visibleExams],
  );

  const handlePrimaryAction = () => {
    setSelectedSubmission(null);
    setActiveStudentClassId(null);
    setActiveStudentClassTab(null);
    setActiveTeacherClassId(null);
    setActiveTeacherClassTab(null);
    setTeacherScoreExamRequest(null);
    if (role === 'teacher' || role === 'admin') {
      setActiveView('exam_manager');
    } else if (firstActiveExam) {
      setLobbyExam(firstActiveExam);
    } else {
      setActiveView('portal');
    }
  };

  const handleJoinByRoomCode = (code: string): string | null => {
    const found = visibleExams.find(
      (ex) => ex.roomCode.toUpperCase() === code.toUpperCase(),
    );
    if (!found) {
      return tx(
        `Không tìm thấy phòng thi mang mã "${code}". Hãy thử TOAN2025, VATLI25, HOAHOC25 hoặc TINHOC15.`,
        `Exam room "${code}" was not found. Try TOAN2025, VATLI25, HOAHOC25, or TINHOC15.`,
      );
    }
    if (found.status !== 'active') {
      return tx(
        `Phòng thi "${code}" hiện đang đóng.`,
        `Exam room "${code}" is currently closed.`,
      );
    }
    if (
      role === 'student' &&
      found.privateClassId &&
      getExamVisibilityScope(found) === 'class'
    ) {
      const userKey = currentUser?.id ?? 'guest_student';
      const isEnrolled = classJoinRequests.some(
        (r) =>
          r.classId === found.privateClassId &&
          r.studentUserId === userKey &&
          r.status === 'approved',
      );
      if (!isEnrolled) {
        const cls = privateClasses.find((c) => c.id === found.privateClassId);
        return tx(
          cls
            ? `Bài thi "${code}" chỉ dành cho học sinh trong lớp "${cls.name}". Hãy tham gia lớp học này trước.`
            : `Bài thi "${code}" thuộc phạm vi Trong lớp học. Bạn cần tham gia lớp trước khi vào phòng thi.`,
          cls
            ? `Exam "${code}" is restricted to students in class "${cls.name}". Please join the class first.`
            : `Exam "${code}" is restricted to class members. Please join the class first.`,
        );
      }
    }
    setLobbyExam(found);
    return null;
  };

  const handleStartExam = (candidate: {
    studentName: string;
    studentSbd: string;
    studentClass: string;
    schoolName?: string;
    variantCode: string;
  }) => {
    if (!lobbyExam) return;
    if (
      effectiveRole === 'student' &&
      lobbyExam.privateClassId &&
      getExamVisibilityScope(lobbyExam) === 'public'
    ) {
      const targetClass = privateClasses.find((c) => c.id === lobbyExam.privateClassId);
      if (targetClass) {
        const joinRes = autoJoinClassFromPublicExam({
          targetClass,
          studentUserId: currentUser?.id ?? 'guest_student',
          studentName: candidate.studentName,
          studentSbd: candidate.studentSbd,
          studentClass: candidate.studentClass,
          studentEmail: currentUser?.email,
          examRoomCode: lobbyExam.roomCode,
          examTitle: lobbyExam.title,
          actorRole: currentUser?.role ?? 'guest',
        });
        if (joinRes.joined && currentUser) {
          setCurrentUser((prev) =>
            prev
              ? {
                  ...prev,
                  enrolledClassIds: Array.from(
                    new Set([...(prev.enrolledClassIds ?? []), targetClass.id]),
                  ),
                }
              : prev,
          );
        }
      }
    }
    const attemptSeed = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const variant = generateExamVariant(
      lobbyExam,
      questionMap,
      candidate.variantCode,
      attemptSeed,
    );
    appendSystemLog({
      category: 'exam',
      level: 'info',
      action: 'Vào phòng thi trực tuyến',
      detail: `${candidate.studentName} (${candidate.studentSbd} · ${candidate.studentClass}) bắt đầu làm đề "${lobbyExam.title}".`,
      actorName: candidate.studentName,
      actorRole: currentUser?.role ?? role,
      actorId: currentUser?.id,
      targetLabel: `${lobbyExam.roomCode} · Mã đề ${candidate.variantCode}`,
    });
    if (!isMobileOrTablet() && isFullscreenSupported()) {
      try {
        const rootEl = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        if (!document.fullscreenElement) {
          if (rootEl.requestFullscreen) {
            void rootEl.requestFullscreen().catch(() => {});
          } else if (rootEl.webkitRequestFullscreen) {
            void rootEl.webkitRequestFullscreen();
          }
        }
        const navWithKeyboard = navigator as Navigator & {
          keyboard?: { lock?: (keys: string[]) => Promise<void> };
        };
        void navWithKeyboard.keyboard?.lock?.(['Escape', 'F11', 'F12']).catch(() => {});
      } catch {
        // Fullscreen enforcement fallback is handled inside ExamRoom
      }
    }
    setActiveSession({
      exam: lobbyExam,
      variant,
      candidate: {
        studentName: candidate.studentName,
        studentSbd: candidate.studentSbd,
        studentClass: candidate.studentClass,
        schoolName: candidate.schoolName,
      },
    });
    setLobbyExam(null);
    setSelectedSubmission(null);
  };

  const handleSubmitComplete = (submission: ExamSubmission) => {
    const resolvedClass = currentUser
      ? currentUser.role === 'student'
        ? currentUser.studentClass?.trim().toUpperCase() || ''
        : ''
      : activeSession?.candidate.studentClass?.trim() ?? submission.studentClass;
    const resolvedSchool = currentUser
      ? currentUser.schoolName?.trim() || undefined
      : activeSession?.candidate.schoolName?.trim() || submission.schoolName;
    const stampedSubmission: ExamSubmission = {
      ...submission,
      studentClass: resolvedClass,
      submittedByUserId: currentUser?.id ?? submission.submittedByUserId,
      submittedByRole: currentUser ? currentUser.role : 'guest',
      schoolName: resolvedSchool,
    };
    if (!currentUser && role === 'student') {
      setGuestSubmissionIds((prev) => {
        const next = new Set(prev);
        next.add(stampedSubmission.id);
        return next;
      });
    }
    addSubmission(stampedSubmission);
    submissionFromClassroomScoresRef.current = false;
    setActiveSession(null);
    setSelectedSubmission(stampedSubmission);
  };

  const handleAuthenticated = (user: UserAccount) => {
    setCurrentUser(user);
    setGuestMode(false);
    setShowIntroOnStart(false);
    setRole(user.role);
    setSelectedSubmission(null);
    setActiveStudentClassId(null);
    setActiveStudentClassTab(null);
    setActiveTeacherClassId(null);
    setActiveTeacherClassTab(null);
    setTeacherScoreExamRequest(null);
    lastTeacherClassIdRef.current = null;
    resultsOriginTeacherClassIdRef.current = null;
    resultsOriginStudentClassIdRef.current = null;
    setLobbyExam(null);
    setPrintableExam(null);
    setActiveView(user.role === 'admin' ? 'admin' : 'portal');
  };

  const handleLogout = () => {
    if (currentUser) {
      appendSystemLog({
        category: 'auth',
        level: 'info',
        action: 'Đăng xuất tài khoản',
        detail: `${currentUser.fullName} (${currentUser.email}) đã đăng xuất khỏi hệ thống.`,
        actorName: currentUser.fullName,
        actorRole: currentUser.role,
        actorId: currentUser.id,
        targetLabel: currentUser.email,
      });
    }
    setCurrentSessionUserId(null);
    setCurrentUser(null);
    setSettingsOpen(false);
    setProfileModalTab(null);
    setGuestMode(false);
    setShowIntroOnStart(true);
    setSelectedSubmission(null);
    setActiveStudentClassId(null);
    setActiveStudentClassTab(null);
    setActiveTeacherClassId(null);
    setActiveTeacherClassTab(null);
    setTeacherScoreExamRequest(null);
    lastTeacherClassIdRef.current = null;
    resultsOriginTeacherClassIdRef.current = null;
    resultsOriginStudentClassIdRef.current = null;
    setLobbyExam(null);
    setPrintableExam(null);
    setAuthInitialMode('login');
  };

  const handleAccountDeleted = () => {
    setCurrentSessionUserId(null);
    setCurrentUser(null);
    setSettingsOpen(false);
    setSupportChatOpen(false);
    setProfileModalTab(null);
    setAccountModalTab(null);
    setGuestMode(false);
    setShowIntroOnStart(true);
    setSelectedSubmission(null);
    setActiveStudentClassId(null);
    setActiveStudentClassTab(null);
    setActiveTeacherClassId(null);
    setActiveTeacherClassTab(null);
    setTeacherScoreExamRequest(null);
    lastTeacherClassIdRef.current = null;
    resultsOriginTeacherClassIdRef.current = null;
    resultsOriginStudentClassIdRef.current = null;
    setLobbyExam(null);
    setPrintableExam(null);
    setActiveView('portal');
    setAuthInitialMode('login');
  };

  const handleOpenAuth = (mode: 'login' | 'register' = 'login') => {
    setAuthInitialMode(mode);
    setShowIntroOnStart(true);
    setGuestMode(false);
  };

  // Live Examination Room takes full distraction-free viewport
  if (activeSession) {
    return (
      <ExamRoom
        exam={activeSession.exam}
        variant={activeSession.variant}
        candidate={activeSession.candidate}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onSubmitComplete={handleSubmitComplete}
        onAbortExit={() => {
          appendSystemLog({
            category: 'exam',
            level: 'warning',
            action: 'Thoát phòng thi giữa chừng',
            detail: `${activeSession.candidate.studentName} (${activeSession.candidate.studentSbd}) đã rời phòng thi "${activeSession.exam.title}" trước khi nộp bài.`,
            actorName: activeSession.candidate.studentName,
            actorRole: currentUser?.role ?? role,
            actorId: currentUser?.id,
            targetLabel: activeSession.exam.roomCode,
          });
          setActiveSession(null);
        }}
      />
    );
  }

  // Show unified NTPEXION Landing & Login page on initial entry or when unauthenticated
  if (showIntroOnStart || (!currentUser && !guestMode)) {
    return (
      <IntroLandingPage
        currentUser={currentUser}
        role={role}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        initialAuthMode={authInitialMode}
        allowSelfRegistration={systemConfig.allowSelfRegistration}
        stats={{
          examsCount: visibleExams.length,
          questionsCount: questions.length,
          classesCount: privateClasses.length,
          submissionsCount: visibleSubmissions.length,
        }}
        onAuthenticated={handleAuthenticated}
        onLogout={handleLogout}
        onOpenAuth={(mode = 'login') => handleOpenAuth(mode)}
        onEnterWorkspace={(preferredRole) => {
          if (preferredRole) setRole(preferredRole);
          setShowIntroOnStart(false);
          if (!currentUser) {
            setGuestMode(true);
            setActiveView('portal');
          } else {
            setActiveView(currentUser.role === 'admin' ? 'admin' : 'portal');
          }
        }}
      />
    );
  }

  return (
    <div className="flex min-h-dvh max-w-full flex-col overflow-x-clip bg-slate-50 text-slate-900 transition-colors duration-150 dark:bg-[#040D22] dark:text-slate-100">
      <Header
        activeView={activeView}
        onNavigate={(view) => {
          if (view === 'results') {
            resultsOriginTeacherClassIdRef.current = activeTeacherClassId;
            resultsOriginStudentClassIdRef.current = activeStudentClassId;
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveStudentSection(null);
            setStudentSectionRequest(null);
            setTeacherScoreExamRequest(null);
            if (activeTeacherClassId) {
              setActiveTeacherClassTab('scores');
            }
            if (activeStudentClassId) {
              setActiveStudentClassTab('scores');
            }
            setActiveView('results');
            return;
          }
          lastTeacherClassIdRef.current = null;
          resultsOriginTeacherClassIdRef.current = null;
          resultsOriginStudentClassIdRef.current = null;
          submissionFromClassroomScoresRef.current = false;
          setSelectedSubmission(null);
          setActiveStudentSection(null);
          setStudentSectionRequest(null);
          if (view === 'portal') {
            setStudentOverviewResetNonce((n) => n + 1);
          }
          setActiveStudentClassId(null);
          setActiveStudentClassTab(null);
          setActiveTeacherClassId(null);
          setActiveTeacherClassTab(null);
          setTeacherScoreExamRequest(null);
          setActiveView(view);
        }}
        role={role}
        currentUser={currentUser}
        onPrimaryAction={handlePrimaryAction}
        onOpenAuth={handleOpenAuth}
        onOpenProfile={(tab = 'view_edit') => setProfileModalTab(tab)}
        onOpenAccountManager={(tab) => setAccountModalTab(tab)}
        onLogout={handleLogout}
        alerts={headerAlerts}
        classJoinRequests={notificationPrefs.classNotifications ? classJoinRequests : []}
        alertSoundEnabled={alertSoundEnabled}
        onToggleAlertSound={() => setAlertSoundEnabled((v) => !v)}
        onMarkAlertRead={(id) => setAlerts(markTeacherAlertRead(id))}
        onMarkAllAlertsRead={() => setAlerts(markAllTeacherAlertsRead())}
        onClearAlerts={() => {
          setAlerts(clearAllTeacherAlerts());
          setLiveToasts([]);
        }}
        onInspectAlert={handleInspectAlert}
        onApproveClassJoin={handleApproveClassJoinAlert}
        onDismissClassJoin={handleDismissClassJoinAlert}
        onTriggerTestAlert={handleTriggerTestAlert}
        onOpenMobileRightSidebar={() => setMobileRightSidebarOpen(true)}
        activePortalSection={
          activeView === 'portal'
            ? activeStudentClassSummary
              ? activeStudentClassTab === 'exams' || activeStudentClassTab === 'schedule'
                ? activeStudentClassTab
                : 'classes'
              : activeTeacherClassSummary
                ? 'classes'
                : activeStudentSection
            : null
        }
        onSelectPortalSection={(sectionId) => {
          setSelectedSubmission(null);
          setActiveView('portal');
          if (
            effectiveRole === 'student' &&
            activeStudentClassSummary &&
            (sectionId === 'exams' || sectionId === 'schedule')
          ) {
            setActiveStudentClassTab(sectionId);
            return;
          }
          setActiveStudentClassId(null);
          setActiveStudentClassTab(null);
          setActiveTeacherClassId(null);
          setActiveTeacherClassTab(null);
          setTeacherScoreExamRequest(null);
          setActiveStudentSection(sectionId);
          setStudentSectionRequest({ sectionId, nonce: Date.now() });
        }}
        studentClasses={privateClasses}
        studentMaterials={visibleClassMaterials}
        studentAssignments={visibleClassAssignments}
        studentExams={visibleExams}
        studentSubmissions={visibleSubmissions}
        notificationPrefs={notificationPrefs}
        onOpenSupportChat={() => {
          setSupportChatInitialThreadId(null);
          setSupportChatOpen(true);
        }}
        activeAdminTab={activeAdminTab}
        onSelectAdminTab={(tab) => {
          lastTeacherClassIdRef.current = null;
          resultsOriginTeacherClassIdRef.current = null;
          resultsOriginStudentClassIdRef.current = null;
          submissionFromClassroomScoresRef.current = false;
          setSelectedSubmission(null);
          setActiveStudentSection(null);
          setStudentSectionRequest(null);
          setActiveStudentClassId(null);
          setActiveStudentClassTab(null);
          setActiveTeacherClassId(null);
          setActiveTeacherClassTab(null);
          setTeacherScoreExamRequest(null);
          setActiveAdminTab(tab);
          setAdminTabRequest({ tab, nonce: Date.now() });
          setActiveView('admin');
        }}
      />

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col bg-gradient-to-b from-slate-50 via-slate-50/95 to-slate-100/75 transition-colors duration-200 dark:from-[#040D22] dark:via-[#040D22] dark:to-[#03091A]">
          <main
            key={selectedSubmission ? `sub-${selectedSubmission.examId}` : activeView}
            className="animate-view-enter flex w-full flex-1 flex-col"
          >
        {selectedSubmission ? (
          <ExamResultView
            submission={selectedSubmission}
            attemptSubmissions={selectedExamAttempts}
            showSolutions={
              visibleExams.find((e) => e.id === selectedSubmission.examId)
                ?.showSolutionsAfterSubmit ?? true
            }
            onSelectSubmission={(sub) => setSelectedSubmission(sub)}
            onBack={handleCloseSelectedSubmission}
          />
        ) : activeView === 'intro' ? (
          <IntroLandingPage
            embedded
            currentUser={currentUser}
            role={role}
            isDark={isDark}
            onToggleTheme={toggleTheme}
            stats={{
              examsCount: visibleExams.length,
              questionsCount: visibleQuestions.length,
              classesCount:
                effectiveRole === 'teacher'
                  ? accessiblePrivateClasses.length
                  : privateClasses.length,
              submissionsCount: visibleSubmissions.length,
            }}
            onOpenAuth={handleOpenAuth}
            onEnterWorkspace={(preferredRole) => {
              if (!currentUser && preferredRole) {
                setRole(preferredRole);
              }
              setActiveView('portal');
            }}
          />
        ) : activeView === 'portal' ? (
          <PortalOverview
            role={role}
            currentUser={currentUser}
            systemConfig={systemConfig}
            privateClasses={accessiblePrivateClasses}
            allPrivateClasses={privateClasses}
            classJoinRequests={classJoinRequests}
            classMaterials={visibleClassMaterials}
            classAssignments={visibleClassAssignments}
            assignmentSubmissions={visibleAssignmentSubmissions}
            classSchedules={visibleClassSchedules}
            classFeedPosts={visibleClassFeedPosts}
            onAddPrivateClass={addPrivateClass}
            onUpdatePrivateClass={updatePrivateClass}
            onDeletePrivateClass={deletePrivateClass}
            onRequestJoinClass={(targetClass) =>
              requestJoinClass({
                targetClass,
                studentUserId: currentUser?.id ?? 'guest_student',
                studentName: currentUser?.fullName ?? 'Học sinh (Xem thử)',
                studentSbd: currentUser?.studentSbd,
                studentEmail: currentUser?.email,
                actorRole: currentUser?.role ?? 'guest',
              })
            }
            onCancelJoinRequest={(reqId) =>
              cancelJoinRequest(reqId, {
                name: currentUser?.fullName ?? 'Học sinh (Xem thử)',
                role: currentUser?.role ?? 'guest',
                id: currentUser?.id,
              })
            }
            onReviewJoinRequest={(reqId, decision) =>
              reviewClassJoinRequest(reqId, decision, {
                name: currentUser?.fullName ?? 'Giáo viên',
                role: currentUser?.role ?? role,
                id: currentUser?.id,
              })
            }
            onRemoveClassMember={(classId, studentUserId) =>
              removeClassMembership(classId, studentUserId, {
                name: currentUser?.fullName ?? 'Người dùng',
                role: currentUser?.role ?? role,
                id: currentUser?.id,
                reason:
                  role === 'teacher' || role === 'admin'
                    ? 'teacher_removed'
                    : 'student_left',
              })
            }
            onAddClassMaterial={addClassMaterial}
            onUpdateClassMaterial={updateClassMaterial}
            onDeleteClassMaterial={deleteClassMaterial}
            onAddClassAssignment={addClassAssignment}
            onUpdateClassAssignment={updateClassAssignment}
            onDeleteClassAssignment={deleteClassAssignment}
            onAddAssignmentSubmission={addAssignmentSubmission}
            onDeleteAssignmentSubmission={deleteAssignmentSubmission}
            onAddScheduleSlot={addClassScheduleSlot}
            onUpdateScheduleSlot={updateClassScheduleSlot}
            onDeleteScheduleSlot={deleteClassScheduleSlot}
            onAddClassFeedPost={addClassFeedPost}
            onUpdateClassFeedPost={updateClassFeedPost}
            onDeleteClassFeedPost={deleteClassFeedPost}
            onToggleClassFeedPostReaction={toggleClassFeedPostReaction}
            onChangeRole={(nextRole) => {
              setSelectedSubmission(null);
              setRole(nextRole);
            }}
            onOpenAuth={handleOpenAuth}
            exams={visibleExams}
            questions={visibleQuestions}
            submissions={visibleSubmissions}
            onAddExam={addExam}
            onUpdateExam={updateExam}
            onDeleteExam={deleteExam}
            onDeleteSubmission={deleteSubmission}
            onAddQuestion={addQuestion}
            onImportQuestions={importQuestions}
            onRecordUploadedFiles={addQuestionBankFiles}
            onSelectExamToStart={(exam) => setLobbyExam(exam)}
            onJoinByRoomCode={handleJoinByRoomCode}
            onOpenPrintableExam={(exam) => setPrintableExam(exam)}
            onViewExamResults={(examId, className) => {
              resultsOriginTeacherClassIdRef.current = activeTeacherClassId;
              resultsOriginStudentClassIdRef.current = activeStudentClassId;
              setTeacherScoreExamRequest(null);
              setSelectedSubmission(null);
              setResultsInitialFilter({ examId, className, nonce: Date.now() });
              setActiveView('results');
            }}
            onNavigate={(view) => {
              if (view === 'results') {
                resultsOriginTeacherClassIdRef.current = activeTeacherClassId;
                resultsOriginStudentClassIdRef.current = activeStudentClassId;
                setResultsInitialFilter(null);
              }
              if (view === 'admin') {
                setActiveAdminTab('overview');
                setAdminTabRequest({ tab: 'overview', nonce: Date.now() });
              }
              setTeacherScoreExamRequest(null);
              setActiveView(view);
            }}
            onCreateExam={() => {
              setTeacherScoreExamRequest(null);
              setActiveView('exam_manager');
            }}
            onViewSubmission={handleViewPortalSubmission}
            activeStudentSection={activeStudentSection}
            onClearStudentSection={() => {
              setActiveStudentSection(null);
              setStudentOverviewResetNonce((n) => n + 1);
            }}
            studentOverviewResetNonce={studentOverviewResetNonce}
            requestedStudentSection={studentSectionRequest}
            onStudentSectionActivated={(sec) => setActiveStudentSection(sec)}
            activeStudentClassId={activeStudentClassId}
            onActiveStudentClassChange={(clsId) => {
              setActiveStudentClassId(clsId);
              setActiveStudentClassTab(clsId === null ? null : (prev) => prev ?? 'overview');
            }}
            activeStudentClassTab={activeStudentClassTab}
            onActiveStudentClassTabChange={(tab) => setActiveStudentClassTab(tab)}
            activeTeacherClassId={activeTeacherClassId}
            onActiveTeacherClassChange={(clsId) => {
              if (clsId !== activeTeacherClassId) {
                setTeacherScoreExamRequest(null);
              }
              adminClassOriginRef.current = 'portal';
              setActiveTeacherClassId(clsId);
              setActiveTeacherClassTab(clsId === null ? null : (prev) => prev ?? 'overview');
            }}
            activeTeacherClassTab={activeTeacherClassTab}
            onActiveTeacherClassTabChange={(tab) => {
              if (tab !== 'scores') {
                setTeacherScoreExamRequest(null);
              }
              setActiveTeacherClassTab(tab);
            }}
            teacherClassEditNonce={teacherClassEditNonce}
            teacherClassShareNonce={teacherClassShareNonce}
            teacherClassAvatarNonce={teacherClassAvatarNonce}
            requestedTeacherScoreExam={teacherScoreExamRequest}
            onConsumeRequestedTeacherScoreExam={handleConsumeRequestedTeacherScoreExam}
          />
        ) : activeView === 'question_bank' && effectiveRole !== 'student' ? (
          <QuestionBankManager
            questions={visibleQuestions}
            exams={visibleExams}
            role={effectiveRole}
            currentUser={currentUser}
            privateClasses={accessiblePrivateClasses}
            questionBankFiles={visibleQuestionBankFiles}
            onAddQuestion={addQuestion}
            onUpdateQuestion={updateQuestion}
            onDeleteQuestion={deleteQuestion}
            onDeleteAllQuestions={deleteAllQuestions}
            onImportQuestions={importQuestions}
            onAddQuestionBankFiles={addQuestionBankFiles}
            onDeleteQuestionBankFile={deleteQuestionBankFile}
            onCreateExam={addExam}
            onNavigateAdmin={
              effectiveRole === 'admin'
                ? () => {
                    setActiveAdminTab('overview');
                    setAdminTabRequest({ tab: 'overview', nonce: Date.now() });
                    setActiveView('admin');
                  }
                : undefined
            }
          />
        ) : activeView === 'exam_manager' && effectiveRole !== 'student' ? (
          <ExamManager
            exams={visibleExams}
            questions={visibleQuestions}
            submissions={visibleSubmissions}
            role={role}
            currentUser={currentUser}
            privateClasses={accessiblePrivateClasses}
            classMaterials={visibleClassMaterials}
            classAssignments={visibleClassAssignments}
            classSchedules={visibleClassSchedules}
            onAddExam={addExam}
            onUpdateExam={updateExam}
            onDeleteExam={deleteExam}
            onAddQuestion={addQuestion}
            onUpdateQuestion={updateQuestion}
            onAddPrivateClass={addPrivateClass}
            onUpdatePrivateClass={updatePrivateClass}
            onDeletePrivateClass={deletePrivateClass}
            onAddClassMaterial={addClassMaterial}
            onDeleteClassMaterial={deleteClassMaterial}
            onAddClassAssignment={addClassAssignment}
            onDeleteClassAssignment={deleteClassAssignment}
            onAddClassScheduleSlot={addClassScheduleSlot}
            onUpdateClassScheduleSlot={updateClassScheduleSlot}
            onDeleteClassScheduleSlot={deleteClassScheduleSlot}
            onImportQuestions={importQuestions}
            onRecordUploadedFiles={addQuestionBankFiles}
            onPrintExam={(exam) => setPrintableExam(exam)}
            onStartExam={(exam) => setLobbyExam(exam)}
            onViewExamResults={(examId, className) => {
              resultsOriginTeacherClassIdRef.current = null;
              resultsOriginStudentClassIdRef.current = null;
              setSelectedSubmission(null);
              setResultsInitialFilter({ examId, className, nonce: Date.now() });
              setActiveView('results');
            }}
            onOpenAuth={handleOpenAuth}
            onNavigateAdmin={
              effectiveRole === 'admin'
                ? () => {
                    setActiveAdminTab('overview');
                    setAdminTabRequest({ tab: 'overview', nonce: Date.now() });
                    setActiveView('admin');
                  }
                : undefined
            }
          />
        ) : activeView === 'results' ? (
          <ResultsLedger
            submissions={visibleSubmissions}
            exams={visibleExams}
            questions={visibleQuestions}
            role={role}
            currentUser={currentUser}
            isDark={isDark}
            alerts={visibleAlerts.filter((a) => a.alertCategory !== 'class_join')}
            focusAlert={alertFocus}
            initialFilter={resultsInitialFilter}
            onMarkAlertRead={(id) => setAlerts(markTeacherAlertRead(id))}
            onViewSubmission={(sub) => {
              submissionFromClassroomScoresRef.current = false;
              setSelectedSubmission(sub);
            }}
            onBack={(examPrivateClassId) => {
              setResultsInitialFilter(null);
              if (effectiveRole === 'teacher' || effectiveRole === 'admin') {
                const originClassId = resultsOriginTeacherClassIdRef.current;
                resultsOriginTeacherClassIdRef.current = null;
                const fallbackAccessibleClassId =
                  effectiveRole === 'teacher'
                    ? lastTeacherClassIdRef.current &&
                      accessiblePrivateClasses.some((pc) => pc.id === lastTeacherClassIdRef.current)
                      ? lastTeacherClassIdRef.current
                      : accessiblePrivateClasses[0]?.id ?? null
                    : null;
                const candidateClassId =
                  (activeTeacherClassId &&
                  accessiblePrivateClasses.some((pc) => pc.id === activeTeacherClassId)
                    ? activeTeacherClassId
                    : null) ??
                  (originClassId &&
                  accessiblePrivateClasses.some((pc) => pc.id === originClassId)
                    ? originClassId
                    : null) ??
                  (effectiveRole === 'teacher' &&
                  examPrivateClassId &&
                  accessiblePrivateClasses.some((pc) => pc.id === examPrivateClassId)
                    ? examPrivateClassId
                    : null) ??
                  fallbackAccessibleClassId;
                if (candidateClassId) {
                  setActiveStudentSection(null);
                  setStudentSectionRequest(null);
                  setActiveTeacherClassId(candidateClassId);
                  setActiveTeacherClassTab('exams');
                  setTeacherScoreExamRequest(null);
                  setActiveView('portal');
                  return;
                }
              }

              if (effectiveRole === 'student') {
                const originStudentClassId = resultsOriginStudentClassIdRef.current;
                resultsOriginStudentClassIdRef.current = null;
                const studentKey = currentUser?.id ?? 'guest_student';
                const isApprovedInClass = (clsId: string | null | undefined) =>
                  Boolean(
                    clsId &&
                      privateClasses.some((pc) => pc.id === clsId) &&
                      classJoinRequests.some(
                        (r) =>
                          r.classId === clsId &&
                          r.studentUserId === studentKey &&
                          r.status === 'approved',
                      ),
                  );
                const firstApprovedClassId =
                  privateClasses.find((pc) => isApprovedInClass(pc.id))?.id ?? null;
                const candidateClassId =
                  (isApprovedInClass(activeStudentClassId) ? activeStudentClassId : null) ??
                  (isApprovedInClass(originStudentClassId) ? originStudentClassId : null) ??
                  (isApprovedInClass(examPrivateClassId) ? examPrivateClassId : null) ??
                  firstApprovedClassId;
                if (candidateClassId) {
                  setActiveStudentSection(null);
                  setStudentSectionRequest(null);
                  setActiveStudentClassId(candidateClassId);
                  setActiveStudentClassTab('exams');
                  setActiveView('portal');
                  return;
                }
              }

              const target = prevNonResultsViewRef.current;
              if (target && target !== 'results' && target !== 'intro') {
                if (target === 'admin' && effectiveRole !== 'admin') {
                  setActiveView('portal');
                  return;
                }
                if (
                  effectiveRole === 'student' &&
                  (target === 'exam_manager' || target === 'question_bank')
                ) {
                  setActiveView('portal');
                  return;
                }
                setActiveView(target);
                return;
              }
              setActiveView(effectiveRole === 'admin' ? 'admin' : 'portal');
            }}
          />
        ) : activeView === 'admin' && role === 'admin' ? (
          <AdminDashboard
            currentUser={currentUser}
            isDark={isDark}
            questions={questions}
            exams={visibleExams}
            submissions={visibleSubmissions}
            questionBankFiles={visibleQuestionBankFiles}
            alerts={visibleAlerts.filter((a) => a.alertCategory !== 'class_join')}
            systemLogs={systemLogs}
            systemConfig={systemConfig}
            privateClasses={privateClasses}
            classJoinRequests={classJoinRequests}
            classMaterials={visibleClassMaterials}
            classAssignments={visibleClassAssignments}
            assignmentSubmissions={visibleAssignmentSubmissions}
            classSchedules={visibleClassSchedules}
            classFeedPosts={visibleClassFeedPosts}
            requestedTab={adminTabRequest}
            onTabChange={setActiveAdminTab}
            onUpdateSystemConfig={updateSystemConfig}
            onNavigate={(view) => setActiveView(view)}
            onOpenClassesSection={() => {
              setSelectedSubmission(null);
              setActiveView('portal');
              setActiveStudentClassId(null);
              setActiveStudentClassTab(null);
              setActiveTeacherClassId(null);
              setActiveTeacherClassTab(null);
              setTeacherScoreExamRequest(null);
              setActiveStudentSection('classes');
              setStudentSectionRequest({ sectionId: 'classes', nonce: Date.now() });
            }}
            onUpdateExam={updateExam}
            onDeleteExam={deleteExam}
            onStartExam={(exam) => setLobbyExam(exam)}
            onDeleteAllExams={() => {
              deleteAllExams(visibleExams.map((e) => e.id));
              setLobbyExam(null);
              setPrintableExam(null);
            }}
            onAddQuestion={addQuestion}
            onUpdateQuestion={updateQuestion}
            onDeleteQuestion={deleteQuestion}
            onDeleteAllQuestions={deleteAllQuestions}
            onImportQuestions={importQuestions}
            onAddQuestionBankFiles={addQuestionBankFiles}
            onDeleteQuestionBankFile={deleteQuestionBankFile}
            onCreateExam={addExam}
            onPrintExam={(exam) => setPrintableExam(exam)}
            onViewSubmission={(sub) => {
              submissionFromClassroomScoresRef.current = false;
              setSelectedSubmission(sub);
            }}
            onDeleteSubmission={deleteSubmission}
            onAddPrivateClass={addPrivateClass}
            onUpdatePrivateClass={updatePrivateClass}
            onDeletePrivateClass={deletePrivateClass}
            onReviewJoinRequest={(reqId, decision) =>
              reviewClassJoinRequest(reqId, decision, {
                name: currentUser?.fullName ?? 'Quản trị viên',
                role: currentUser?.role ?? role,
                id: currentUser?.id,
              })
            }
            onRemoveClassMember={(classId, studentUserId) =>
              removeClassMembership(classId, studentUserId, {
                name: currentUser?.fullName ?? 'Quản trị viên',
                role: currentUser?.role ?? role,
                id: currentUser?.id,
                reason: 'teacher_removed',
              })
            }
            onDeleteClassMaterial={deleteClassMaterial}
            onDeleteClassAssignment={deleteClassAssignment}
            onDeleteAssignmentSubmission={deleteAssignmentSubmission}
            onAddScheduleSlot={addClassScheduleSlot}
            onUpdateScheduleSlot={updateClassScheduleSlot}
            onDeleteScheduleSlot={deleteClassScheduleSlot}
            onAddClassFeedPost={addClassFeedPost}
            onUpdateClassFeedPost={updateClassFeedPost}
            onDeleteClassFeedPost={deleteClassFeedPost}
            onEnterClass={(classId) => {
              logAdminClassAccess(classId);
              adminClassOriginRef.current = 'admin';
              setSelectedSubmission(null);
              setActiveStudentSection(null);
              setStudentSectionRequest(null);
              setActiveStudentClassId(null);
              setActiveStudentClassTab(null);
              setActiveTeacherClassId(classId);
              setActiveTeacherClassTab('overview');
              setTeacherScoreExamRequest(null);
              setActiveView('portal');
            }}
            onMarkAlertRead={(id) => setAlerts(markTeacherAlertRead(id))}
            onMarkAllAlertsRead={() => setAlerts(markAllTeacherAlertsRead())}
            onClearAlerts={() => {
              setAlerts(clearAllTeacherAlerts());
              setLiveToasts([]);
            }}
            onTriggerTestAlert={handleTriggerTestAlert}
            onClearSystemLogs={() => setSystemLogs(clearSystemLogs())}
            onSwitchAccount={(user) => {
              setCurrentUser(user);
              setRole(user.role);
              setSelectedSubmission(null);
              setActiveStudentClassId(null);
              setActiveStudentClassTab(null);
              setActiveTeacherClassId(null);
              setActiveTeacherClassTab(null);
              setTeacherScoreExamRequest(null);
              adminClassOriginRef.current = 'portal';
              lastTeacherClassIdRef.current = null;
              resultsOriginTeacherClassIdRef.current = null;
              resultsOriginStudentClassIdRef.current = null;
              setLobbyExam(null);
              setPrintableExam(null);
              setActiveView(user.role === 'admin' ? 'admin' : 'portal');
            }}
            onResetAllData={() => {
              resetAllDemoData();
              setAlerts(resetSeedTeacherAlerts({ skipRemote: true }));
              setSystemLogs(resetSeedSystemLogs({ skipRemote: true }));
              setLiveToasts([]);
            }}
          />
        ) : (
          <PortalOverview
            role={role}
            currentUser={currentUser}
            systemConfig={systemConfig}
            privateClasses={accessiblePrivateClasses}
            allPrivateClasses={privateClasses}
            classJoinRequests={classJoinRequests}
            classMaterials={visibleClassMaterials}
            classAssignments={visibleClassAssignments}
            assignmentSubmissions={visibleAssignmentSubmissions}
            classSchedules={visibleClassSchedules}
            classFeedPosts={visibleClassFeedPosts}
            onAddPrivateClass={addPrivateClass}
            onUpdatePrivateClass={updatePrivateClass}
            onDeletePrivateClass={deletePrivateClass}
            onRequestJoinClass={(targetClass) =>
              requestJoinClass({
                targetClass,
                studentUserId: currentUser?.id ?? 'guest_student',
                studentName: currentUser?.fullName ?? 'Học sinh (Xem thử)',
                studentSbd: currentUser?.studentSbd,
                studentEmail: currentUser?.email,
                actorRole: currentUser?.role ?? 'guest',
              })
            }
            onCancelJoinRequest={(reqId) =>
              cancelJoinRequest(reqId, {
                name: currentUser?.fullName ?? 'Học sinh (Xem thử)',
                role: currentUser?.role ?? 'guest',
                id: currentUser?.id,
              })
            }
            onReviewJoinRequest={(reqId, decision) =>
              reviewClassJoinRequest(reqId, decision, {
                name: currentUser?.fullName ?? 'Giáo viên',
                role: currentUser?.role ?? role,
                id: currentUser?.id,
              })
            }
            onRemoveClassMember={(classId, studentUserId) =>
              removeClassMembership(classId, studentUserId, {
                name: currentUser?.fullName ?? 'Người dùng',
                role: currentUser?.role ?? role,
                id: currentUser?.id,
                reason:
                  role === 'teacher' || role === 'admin'
                    ? 'teacher_removed'
                    : 'student_left',
              })
            }
            onAddClassMaterial={addClassMaterial}
            onUpdateClassMaterial={updateClassMaterial}
            onDeleteClassMaterial={deleteClassMaterial}
            onAddClassAssignment={addClassAssignment}
            onUpdateClassAssignment={updateClassAssignment}
            onDeleteClassAssignment={deleteClassAssignment}
            onDeleteAssignmentSubmission={deleteAssignmentSubmission}
            onAddScheduleSlot={addClassScheduleSlot}
            onUpdateScheduleSlot={updateClassScheduleSlot}
            onDeleteScheduleSlot={deleteClassScheduleSlot}
            onAddClassFeedPost={addClassFeedPost}
            onUpdateClassFeedPost={updateClassFeedPost}
            onDeleteClassFeedPost={deleteClassFeedPost}
            onToggleClassFeedPostReaction={toggleClassFeedPostReaction}
            onChangeRole={(nextRole) => {
              setSelectedSubmission(null);
              setRole(nextRole);
            }}
            onOpenAuth={handleOpenAuth}
            exams={visibleExams}
            questions={visibleQuestions}
            submissions={visibleSubmissions}
            onAddExam={addExam}
            onUpdateExam={updateExam}
            onDeleteExam={deleteExam}
            onDeleteSubmission={deleteSubmission}
            onAddQuestion={addQuestion}
            onUpdateQuestion={updateQuestion}
            onImportQuestions={importQuestions}
            onRecordUploadedFiles={addQuestionBankFiles}
            onSelectExamToStart={(exam) => setLobbyExam(exam)}
            onJoinByRoomCode={handleJoinByRoomCode}
            onOpenPrintableExam={(exam) => setPrintableExam(exam)}
            onViewExamResults={(examId, className) => {
              resultsOriginTeacherClassIdRef.current = activeTeacherClassId;
              resultsOriginStudentClassIdRef.current = activeStudentClassId;
              setTeacherScoreExamRequest(null);
              setSelectedSubmission(null);
              setResultsInitialFilter({ examId, className, nonce: Date.now() });
              setActiveView('results');
            }}
            onNavigate={(view) => {
              if (view === 'results') {
                resultsOriginTeacherClassIdRef.current = activeTeacherClassId;
                resultsOriginStudentClassIdRef.current = activeStudentClassId;
                setResultsInitialFilter(null);
              }
              if (view === 'admin') {
                setActiveAdminTab('overview');
                setAdminTabRequest({ tab: 'overview', nonce: Date.now() });
              }
              setTeacherScoreExamRequest(null);
              setActiveView(view);
            }}
            onCreateExam={() => {
              setTeacherScoreExamRequest(null);
              setActiveView('exam_manager');
            }}
            onViewSubmission={handleViewPortalSubmission}
            activeStudentSection={activeStudentSection}
            onClearStudentSection={() => {
              setActiveStudentSection(null);
              setStudentOverviewResetNonce((n) => n + 1);
            }}
            studentOverviewResetNonce={studentOverviewResetNonce}
            requestedStudentSection={studentSectionRequest}
            onStudentSectionActivated={(sec) => setActiveStudentSection(sec)}
            activeStudentClassId={activeStudentClassId}
            onActiveStudentClassChange={(clsId) => {
              setActiveStudentClassId(clsId);
              setActiveStudentClassTab(clsId === null ? null : (prev) => prev ?? 'overview');
            }}
            activeStudentClassTab={activeStudentClassTab}
            onActiveStudentClassTabChange={(tab) => setActiveStudentClassTab(tab)}
            activeTeacherClassId={activeTeacherClassId}
            onActiveTeacherClassChange={(clsId) => {
              if (clsId) {
                setStudentSectionRequest(null);
                setActiveStudentClassId(null);
                setActiveStudentClassTab(null);
              }
              if (clsId && clsId !== activeTeacherClassId) {
                logAdminClassAccess(clsId);
                setTeacherScoreExamRequest(null);
              }
              adminClassOriginRef.current = 'portal';
              setActiveTeacherClassId(clsId);
              setActiveTeacherClassTab(clsId === null ? null : (prev) => prev ?? 'overview');
            }}
            activeTeacherClassTab={activeTeacherClassTab}
            onActiveTeacherClassTabChange={(tab) => {
              if (tab !== 'scores') {
                setTeacherScoreExamRequest(null);
              }
              setActiveTeacherClassTab(tab);
            }}
            teacherClassEditNonce={teacherClassEditNonce}
            teacherClassShareNonce={teacherClassShareNonce}
            teacherClassAvatarNonce={teacherClassAvatarNonce}
            requestedTeacherScoreExam={teacherScoreExamRequest}
            onConsumeRequestedTeacherScoreExam={handleConsumeRequestedTeacherScoreExam}
          />
        )}
      </main>

      <AppFooter className="no-print mt-auto" />
        </div>

        <RightSidebar
          activeView={activeView}
          onNavigate={(view) => {
            if (view === 'results') {
              resultsOriginTeacherClassIdRef.current = activeTeacherClassId;
              resultsOriginStudentClassIdRef.current = activeStudentClassId;
            } else {
              lastTeacherClassIdRef.current = null;
              resultsOriginTeacherClassIdRef.current = null;
              resultsOriginStudentClassIdRef.current = null;
            }
            setSelectedSubmission(null);
            setActiveStudentSection(null);
            setStudentSectionRequest(null);
            if (view === 'portal') {
              setStudentOverviewResetNonce((n) => n + 1);
            }
            setActiveStudentClassId(null);
            setActiveStudentClassTab(null);
            setActiveTeacherClassId(null);
            setActiveTeacherClassTab(null);
            setTeacherScoreExamRequest(null);
            setActiveView(view);
          }}
          role={role}
          currentUser={currentUser}
          collapsed={rightSidebarCollapsed}
          onToggleCollapse={() => setRightSidebarCollapsed((v) => !v)}
          mobileOpen={mobileRightSidebarOpen}
          onCloseMobile={() => setMobileRightSidebarOpen(false)}
          onOpenAuth={handleOpenAuth}
          onOpenProfile={(tab = 'view_edit') => setProfileModalTab(tab)}
          onOpenSettings={() => setSettingsOpen(true)}
          onLogout={handleLogout}
          unreadAlertsCount={headerAlerts.filter((a) => !a.read).length}
          pendingJoinRequestsCount={
            notificationPrefs.classNotifications ? pendingJoinRequestsCount : 0
          }
          activeStudentSection={
            activeView === 'portal' && !selectedSubmission ? activeStudentSection : null
          }
          onSelectStudentSection={(sectionId) => {
            setSelectedSubmission(null);
            setActiveView('portal');
            setActiveStudentClassId(null);
            setActiveStudentClassTab(null);
            setActiveTeacherClassId(null);
            setActiveTeacherClassTab(null);
            setTeacherScoreExamRequest(null);
            if (sectionId === 'materials' || sectionId === 'assignments') {
              setActiveStudentSection(null);
            } else {
              setActiveStudentSection(sectionId);
            }
            setStudentSectionRequest({ sectionId, nonce: Date.now() });
          }}
          activeStudentClass={activeStudentClassSummary}
          activeStudentClassTab={activeStudentClassTab}
          onSelectStudentClassTab={(tab) => {
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveView('portal');
            setActiveStudentClassTab(tab);
          }}
          onExitStudentClass={() => {
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveStudentClassId(null);
            setActiveStudentClassTab(null);
          }}
          onLeaveStudentClass={() => {
            if (!activeStudentClassObj) return;
            removeClassMembership(
              activeStudentClassObj.id,
              currentUser?.id ?? 'guest_student',
              {
                name: currentUser?.fullName ?? 'Học sinh (Xem thử)',
                role: currentUser?.role ?? 'guest',
                id: currentUser?.id,
                reason: 'student_left',
              },
            );
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveStudentClassId(null);
            setActiveStudentClassTab(null);
          }}
          activeTeacherClass={activeTeacherClassSummary}
          activeTeacherClassTab={activeTeacherClassTab}
          activeTeacherClassPendingCount={activeTeacherClassPendingCount}
          onSelectTeacherClassTab={(tab) => {
            if (tab !== 'scores') {
              setTeacherScoreExamRequest(null);
            }
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveView('portal');
            setActiveTeacherClassTab(tab);
          }}
          onOpenTeacherClassEdit={() => {
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveView('portal');
            setTeacherClassEditNonce((n) => n + 1);
          }}
          onOpenTeacherClassShare={() => {
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveView('portal');
            setTeacherClassShareNonce((n) => n + 1);
          }}
          onOpenTeacherClassAvatar={() => {
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveView('portal');
            setTeacherClassAvatarNonce((n) => n + 1);
          }}
          onStopShareTeacherClass={() => {
            if (!activeTeacherClassObj) return;
            const ownerOrAdmin =
              isResourceOwner(activeTeacherClassObj, currentUser) ||
              isAdminUser(currentUser);
            if (ownerOrAdmin) {
              updatePrivateClass({
                ...activeTeacherClassObj,
                sharedWith: [],
              });
            } else if (currentUser) {
              updatePrivateClass({
                ...activeTeacherClassObj,
                sharedWith: (activeTeacherClassObj.sharedWith ?? []).filter(
                  (g) => g.teacherId !== currentUser.id,
                ),
              });
              submissionFromClassroomScoresRef.current = false;
              setSelectedSubmission(null);
              setTeacherScoreExamRequest(null);
              setActiveTeacherClassId(null);
              setActiveTeacherClassTab(null);
            }
          }}
          onExitTeacherClass={() => {
            lastTeacherClassIdRef.current = null;
            resultsOriginTeacherClassIdRef.current = null;
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setTeacherScoreExamRequest(null);
            setActiveTeacherClassId(null);
            setActiveTeacherClassTab(null);
            if (effectiveRole === 'admin' && adminClassOriginRef.current === 'admin') {
              adminClassOriginRef.current = 'portal';
              setAdminTabRequest({ tab: 'classes', nonce: Date.now() });
              setActiveView('admin');
            }
          }}
          activeAdminTab={activeAdminTab}
          onSelectAdminTab={(tab) => {
            lastTeacherClassIdRef.current = null;
            resultsOriginTeacherClassIdRef.current = null;
            resultsOriginStudentClassIdRef.current = null;
            submissionFromClassroomScoresRef.current = false;
            setSelectedSubmission(null);
            setActiveStudentSection(null);
            setStudentSectionRequest(null);
            setActiveStudentClassId(null);
            setActiveStudentClassTab(null);
            setActiveTeacherClassId(null);
            setActiveTeacherClassTab(null);
            setTeacherScoreExamRequest(null);
            setActiveAdminTab(tab);
            setAdminTabRequest({ tab, nonce: Date.now() });
            setActiveView('admin');
          }}
        />
      </div>

      {lobbyExam && (
        <ExamLobbyModal
          exam={lobbyExam}
          currentUser={currentUser}
          submissions={submissions}
          guestSubmissionIds={guestSubmissionIds}
          privateClasses={privateClasses}
          classJoinRequests={classJoinRequests}
          onCancel={() => setLobbyExam(null)}
          onStartExam={handleStartExam}
        />
      )}

      {printableExam && (
        <PrintableExamModal
          exam={printableExam}
          questionMap={questionMap}
          onClose={() => setPrintableExam(null)}
        />
      )}

      {shortcutsOpen && (
        <KeyboardShortcutsModal
          mode="portal"
          onClose={() => setShortcutsOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          role={role}
          currentUser={currentUser}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          fontSize={fontSize}
          onChangeFontSize={setFontSize}
          rightSidebarCollapsed={rightSidebarCollapsed}
          onToggleRightSidebar={() => setRightSidebarCollapsed((v) => !v)}
          alertSoundEnabled={alertSoundEnabled}
          onToggleAlertSound={() => setAlertSoundEnabled((v) => !v)}
          notificationPrefs={notificationPrefs}
          onToggleNotificationPref={toggleNotificationPref}
          onSetAllNotifications={(enabled) => {
            setAllNotificationPrefs(enabled);
            if (role === 'teacher' || role === 'admin') {
              setAlertSoundEnabled(enabled);
            }
          }}
          onOpenAuth={handleOpenAuth}
          onOpenProfile={(tab = 'view_edit') => setProfileModalTab(tab)}
          onOpenAccountManager={(tab) => setAccountModalTab(tab)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenSupportChat={() => {
            setSupportChatInitialThreadId(null);
            setSupportChatOpen(true);
          }}
          onOpenIntro={() => {
            setSelectedSubmission(null);
            setActiveView('intro');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onResetDemoData={() => {
            resetAllDemoData();
            setAlerts(resetSeedTeacherAlerts({ skipRemote: true }));
            setSystemLogs(resetSeedSystemLogs({ skipRemote: true }));
            setLiveToasts([]);
          }}
          onLogout={handleLogout}
          onAccountDeleted={handleAccountDeleted}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {supportChatOpen && (
        <SupportChatModal
          currentUser={currentUser}
          role={role}
          initialThreadId={supportChatInitialThreadId}
          onOpenAdminSupport={
            role === 'admin'
              ? () => {
                  setActiveView('admin');
                  setAdminTabRequest({ tab: 'support', nonce: Date.now() });
                }
              : undefined
          }
          onClose={() => {
            setSupportChatOpen(false);
            setSupportChatInitialThreadId(null);
          }}
        />
      )}

      {profileModalTab && currentUser && (
        <UserProfileModal
          currentUser={currentUser}
          initialTab={profileModalTab}
          onClose={() => setProfileModalTab(null)}
          onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
        />
      )}

      {accountModalTab && (
        <AccountManagerModal
          initialTab={accountModalTab}
          currentUser={currentUser}
          onClose={() => setAccountModalTab(null)}
          onAccountChanged={(user) => {
            setCurrentUser(user);
            setSelectedSubmission(null);
            setActiveStudentClassId(null);
            setActiveStudentClassTab(null);
            setActiveTeacherClassId(null);
            setActiveTeacherClassTab(null);
            setTeacherScoreExamRequest(null);
            lastTeacherClassIdRef.current = null;
            resultsOriginTeacherClassIdRef.current = null;
            resultsOriginStudentClassIdRef.current = null;
            setLobbyExam(null);
            setPrintableExam(null);
            if (user) {
              setRole(user.role);
              setActiveView(user.role === 'admin' ? 'admin' : 'portal');
            }
          }}
        />
      )}

      <div className="no-print pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5">
        <SupportChatToastStack
          toasts={supportToasts}
          currentUser={currentUser}
          role={role}
          onDismiss={(msgId) => {
            dismissedSupportMsgIdsRef.current.add(msgId);
            setSupportToasts((prev) => prev.filter((item) => item.id !== msgId));
          }}
          onOpenThread={(threadId) => {
            setSettingsOpen(false);
            setSupportChatInitialThreadId(threadId);
            setSupportChatOpen(true);
          }}
        />
        <TeacherAlertToastStack
          embedded
          toasts={liveToasts}
          classJoinRequests={classJoinRequests}
          onDismiss={(id) => setLiveToasts((prev) => prev.filter((t) => t.id !== id))}
          onInspectAlert={handleInspectAlert}
          onApproveClassJoin={handleApproveClassJoinAlert}
          onDismissClassJoin={handleDismissClassJoinAlert}
        />
      </div>
    </div>
  );
}
