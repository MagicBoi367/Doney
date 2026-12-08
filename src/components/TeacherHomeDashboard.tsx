import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Copy,
  DoorOpen,
  Download,
  Eye,
  FileText,
  Globe,
  GraduationCap,
  ImagePlus,
  Info,
  KeyRound,
  Lock,
  LogIn,
  Newspaper,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClassAvatar, ClassAvatarPickerModal } from './ClassAvatar';
import { FeedReactionBar } from './FeedReactionBar';
import {
  derivePrivateClassCode,
  downloadAttachedDocumentFile,
  downloadClassMaterialTxt,
  formatMaterialFileSize,
  getMaterialFileExtension,
  readClassMaterialFile,
  readFeedImageFile,
} from '../data/studentPortalData';
import type {
  AssignmentSubmission,
  AttachedDocumentFile,
  ClassAssignment,
  ClassFeedPost,
  ClassJoinRequest,
  ClassMaterial,
  ClassScheduleSlot,
  Exam,
  ExamSubmission,
  FeedPostImage,
  FeedReactionKey,
  GradeLevel,
  Question,
  QuestionBankFileRecord,
  ResourceShareGrant,
  SubjectId,
  TeacherPrivateClass,
  UserAccount,
} from '../types/exam';
import {
  ALLOWED_GRADES,
  calculateExamMaxRawScore,
  canManageResourceSharing,
  canTeacherEditResource,
  classifyAcademicRankTT22,
  formatGradeLabel,
  formatScheduledDateTime,
  formatScoreVi,
  generateClassCode5,
  getExamDurationMinutes,
  getExamVisibilityScope,
  getSubjectMeta,
  getTeacherSharePermission,
  isAdminUser,
  isExamScheduledLocked,
  isResourceOwner,
  isShortAnswerCorrect,
  isValidAllowedGrade,
  isValidClassCode5,
  OPTION_LETTERS,
  sanitizeClassCodeInput,
} from '../utils/scoring2025';
import { listAccountsSync, subscribeAccounts } from '../utils/authStore';
import {
  filterNonAdminAssignmentSubmissions,
  filterNonAdminExamSubmissions,
  filterValidStudentJoinRequests,
} from '../utils/classManagement';
import { resolvePart2Explanation } from '../utils/examFileParser';
import {
  localizeAcademicRank,
  localizeExamCategory,
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import { useSubjects } from '../utils/subjectStore';
import { includesNormalizedVi, normalizeVietnameseSearch } from '../utils/textSearch';
import { AddSubjectModal } from './AddSubjectModal';
import { AssignmentQuestionBuilder } from './AssignmentQuestionBuilder';
import { GradeInputControl } from './GradeInputControl';
import type { AppView } from './Header';
import { ExamBuilderModal } from './ExamManager';
import { ResourceShareModal } from './ResourceShareModal';
import type { StudentHomeSectionId } from './StudentHomeDashboard';
import { SubjectSearchSelect } from './SubjectSearchSelect';
import { WeeklyCalendarSchedule } from './WeeklyCalendarSchedule';

interface TeacherHomeDashboardProps {
  currentUser: UserAccount | null;
  exams: Exam[];
  questions?: Question[];
  submissions: ExamSubmission[];
  privateClasses: TeacherPrivateClass[];
  allPrivateClasses: TeacherPrivateClass[];
  classJoinRequests: ClassJoinRequest[];
  classMaterials: ClassMaterial[];
  classAssignments: ClassAssignment[];
  assignmentSubmissions?: AssignmentSubmission[];
  classSchedules: ClassScheduleSlot[];
  classFeedPosts?: ClassFeedPost[];
  onAddPrivateClass: (cls: TeacherPrivateClass) => { ok: boolean; error?: string } | void;
  onUpdatePrivateClass?: (cls: TeacherPrivateClass) => void;
  onDeletePrivateClass: (id: string) => void;
  onReviewJoinRequest: (requestId: string, decision: 'approved' | 'rejected') => void;
  onRemoveClassMember: (classId: string, studentUserId: string) => void;
  onAddClassMaterial: (material: ClassMaterial) => void;
  onUpdateClassMaterial?: (material: ClassMaterial) => void;
  onDeleteClassMaterial: (id: string) => void;
  onAddClassAssignment: (assignment: ClassAssignment) => void;
  onUpdateClassAssignment?: (assignment: ClassAssignment) => void;
  onDeleteClassAssignment: (id: string) => void;
  onDeleteAssignmentSubmission?: (id: string) => void;
  onAddScheduleSlot: (slot: ClassScheduleSlot) => void;
  onUpdateScheduleSlot: (slot: ClassScheduleSlot) => void;
  onDeleteScheduleSlot: (id: string) => void;
  onAddClassFeedPost?: (post: ClassFeedPost) => void;
  onUpdateClassFeedPost?: (post: ClassFeedPost) => void;
  onDeleteClassFeedPost?: (id: string) => void;
  onToggleClassFeedPostReaction?: (
    postId: string,
    reaction: FeedReactionKey,
    userId: string,
  ) => void;
  onAddExam?: (exam: Exam) => void;
  onUpdateExam?: (exam: Exam) => void;
  onDeleteExam?: (id: string) => void;
  onDeleteSubmission?: (id: string) => void;
  onAddQuestion?: (question: Question) => void;
  onUpdateQuestion?: (question: Question) => void;
  onImportQuestions?: (incoming: Question[]) => void;
  onRecordUploadedFiles?: (files: QuestionBankFileRecord[]) => void;
  onSelectExamToStart: (exam: Exam) => void;
  onOpenPrintableExam: (exam: Exam) => void;
  onViewExamResults?: (examId: string, className?: string) => void;
  onNavigate: (view: AppView) => void;
  onViewSubmission: (sub: ExamSubmission) => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  activeSection?: StudentHomeSectionId | null;
  onClearSection?: () => void;
  overviewResetNonce?: number;
  requestedSection?: { sectionId: StudentHomeSectionId; nonce: number } | null;
  onSectionActivated?: (sectionId: StudentHomeSectionId) => void;
  activeClassId?: string | null;
  onActiveClassChange?: (classId: string | null) => void;
  activeClassTab?: TeacherClassRoomTab | null;
  onActiveClassTabChange?: (tab: TeacherClassRoomTab | null) => void;
  editClassModalRequest?: number;
  shareClassModalRequest?: number;
  avatarClassModalRequest?: number;
  requestedScoreExam?: { examId: string; nonce: number } | null;
  onConsumeRequestedScoreExam?: () => void;
}

export type TeacherClassRoomTab =
  | 'overview'
  | 'feed'
  | 'students'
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

function formatOverviewDate(iso: string, language: 'vi' | 'en'): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString(language === 'en' ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function suggestClassCode(
  grade: GradeLevel,
  subject: SubjectId,
  name = '',
  excludeCodes?: ReadonlySet<string>,
  previousCode?: string,
): string {
  return generateClassCode5({
    grade,
    subject,
    name,
    excludeCodes,
    previousCode,
  });
}

export function TeacherHomeDashboard({
  currentUser,
  exams,
  questions = [],
  submissions,
  privateClasses,
  allPrivateClasses,
  classJoinRequests,
  classMaterials,
  classAssignments,
  assignmentSubmissions = [],
  classSchedules,
  classFeedPosts = [],
  onAddPrivateClass,
  onUpdatePrivateClass,
  onDeletePrivateClass,
  onReviewJoinRequest,
  onRemoveClassMember,
  onAddClassMaterial,
  onUpdateClassMaterial,
  onDeleteClassMaterial,
  onAddClassAssignment,
  onUpdateClassAssignment,
  onDeleteClassAssignment,
  onDeleteAssignmentSubmission,
  onAddScheduleSlot,
  onUpdateScheduleSlot,
  onDeleteScheduleSlot,
  onAddClassFeedPost,
  onUpdateClassFeedPost,
  onDeleteClassFeedPost,
  onToggleClassFeedPostReaction,
  onAddExam,
  onUpdateExam,
  onDeleteExam,
  onDeleteSubmission,
  onAddQuestion,
  onUpdateQuestion,
  onImportQuestions,
  onRecordUploadedFiles,
  onSelectExamToStart,
  onOpenPrintableExam,
  onViewExamResults,
  onNavigate,
  onViewSubmission,
  onOpenAuth,
  activeSection = null,
  onClearSection: _onClearSection,
  overviewResetNonce = 0,
  requestedSection,
  onSectionActivated,
  activeClassId: controlledClassId,
  onActiveClassChange,
  activeClassTab: controlledClassTab,
  onActiveClassTabChange,
  editClassModalRequest = 0,
  shareClassModalRequest = 0,
  avatarClassModalRequest = 0,
  requestedScoreExam = null,
  onConsumeRequestedScoreExam,
}: TeacherHomeDashboardProps) {
  const subjects = useSubjects();
  const { language, tx } = useLanguage();
  const [accounts, setAccounts] = useState<UserAccount[]>(() => listAccountsSync());
  useEffect(() => subscribeAccounts(setAccounts), []);
  const [addSubjectModalOpen, setAddSubjectModalOpen] = useState(false);
  const [createExamModalOpen, setCreateExamModalOpen] = useState(false);
  const [editingClassExam, setEditingClassExam] = useState<Exam | null>(null);
  const [confirmDeleteExam, setConfirmDeleteExam] = useState<Exam | null>(null);
  const [showAllFeedItems, setShowAllFeedItems] = useState(false);
  const [internalClassId, setInternalClassId] = useState<string | null>(null);
  const [internalClassTab, setInternalClassTab] =
    useState<TeacherClassRoomTab | null>('overview');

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

  const setClassRoomTab = (nextTab: TeacherClassRoomTab | null) => {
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
  const [shareModalTarget, setShareModalTarget] = useState<
    | { kind: 'class'; item: TeacherPrivateClass }
    | { kind: 'material'; item: ClassMaterial }
    | { kind: 'assignment'; item: ClassAssignment }
    | null
  >(null);

  // Search & filter teacher's classes
  const [classSearchInput, setClassSearchInput] = useState('');
  const [classGradeFilter, setClassGradeFilter] = useState<string>('all');
  const [classSubjectFilter, setClassSubjectFilter] = useState<string>('all');
  const [copiedClassId, setCopiedClassId] = useState<string | null>(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<
    | { kind: 'class'; item: TeacherPrivateClass }
    | { kind: 'feedPost'; id: string; title: string }
    | { kind: 'material'; id: string; title: string }
    | { kind: 'assignment'; id: string; title: string }
    | { kind: 'member'; classId: string; studentUserId: string; studentName: string }
    | {
        kind: 'scoreExam';
        examId: string;
        exam: Exam | null;
        examTitle: string;
        submissionIds: string[];
      }
    | null
  >(null);
  const [deleteToastMessage, setDeleteToastMessage] = useState<string | null>(null);
  const [confirmStopShareClassId, setConfirmStopShareClassId] = useState<string | null>(null);

  useEffect(() => {
    if (!deleteToastMessage) return;
    const timer = window.setTimeout(() => setDeleteToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [deleteToastMessage]);

  useEffect(() => {
    if (!deleteConfirmTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDeleteConfirmTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [deleteConfirmTarget]);

  // Create new class inline form state
  const [createClassOpen, setCreateClassOpen] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassCode, setNewClassCode] = useState(() => suggestClassCode(12, ''));
  const [newClassSubject, setNewClassSubject] = useState<SubjectId>('');
  const [newClassGrade, setNewClassGrade] = useState<GradeLevel>(12);
  const [newClassDesc, setNewClassDesc] = useState('');
  const [newClassAvatarUrl, setNewClassAvatarUrl] = useState('');
  const [createClassError, setCreateClassError] = useState<string | null>(null);

  // Edit active class info modal state
  const [editClassModalOpen, setEditClassModalOpen] = useState(false);
  const [editClassName, setEditClassName] = useState('');
  const [editClassCode, setEditClassCode] = useState('');
  const [editClassSubject, setEditClassSubject] = useState<SubjectId>('');
  const [editClassGrade, setEditClassGrade] = useState<GradeLevel>(12);
  const [editClassDesc, setEditClassDesc] = useState('');
  const [editClassAvatarUrl, setEditClassAvatarUrl] = useState('');
  const [editClassRequireApproval, setEditClassRequireApproval] = useState(true);
  const [editClassError, setEditClassError] = useState<string | null>(null);
  const [editClassSavedNotice, setEditClassSavedNotice] = useState(false);
  const lastHandledEditReqRef = useRef(editClassModalRequest);
  const lastHandledShareReqRef = useRef(shareClassModalRequest);
  const lastHandledAvatarReqRef = useRef(avatarClassModalRequest);
  const [avatarModalState, setAvatarModalState] = useState<
    | { mode: 'class'; item: TeacherPrivateClass }
    | { mode: 'create_draft' }
    | { mode: 'edit_draft' }
    | null
  >(null);

  // Create Material form state (used inside class room)
  const [matTitle, setMatTitle] = useState('');
  const [matKeyPoints, setMatKeyPoints] = useState('');
  const [matContent, setMatContent] = useState('');
  const [matAttachmentName, setMatAttachmentName] = useState<string | undefined>(undefined);
  const [matAttachmentMimeType, setMatAttachmentMimeType] = useState<string | undefined>(undefined);
  const [matAttachmentSize, setMatAttachmentSize] = useState<number | undefined>(undefined);
  const [matAttachmentDataUrl, setMatAttachmentDataUrl] = useState<string | undefined>(undefined);
  const [matError, setMatError] = useState<string | null>(null);
  const [activeMaterial, setActiveMaterial] = useState<ClassMaterial | null>(null);
  const matFileInputRef = useRef<HTMLInputElement | null>(null);

  // Create Assignment form state (used inside class room)
  const [asgTitle, setAsgTitle] = useState('');
  const [asgDue, setAsgDue] = useState('');
  const [asgMinutes, setAsgMinutes] = useState(20);
  const [asgRoomCode, setAsgRoomCode] = useState('');
  const [asgDesc, setAsgDesc] = useState('');
  const [asgQuestions, setAsgQuestions] = useState<Question[]>([]);
  const [asgQuestionCount, setAsgQuestionCount] = useState<number>(0);
  const [previewAssignment, setPreviewAssignment] = useState<ClassAssignment | null>(null);
  const [selectedResultAssignmentId, setSelectedResultAssignmentId] = useState<string | null>(null);
  const [selectedAssignmentSubmissionDetail, setSelectedAssignmentSubmissionDetail] =
    useState<AssignmentSubmission | null>(null);
  const [asgError, setAsgError] = useState<string | null>(null);

  // Class Feed ("Bảng tin lớp học") composer & filter state
  const [feedComposerOpen, setFeedComposerOpen] = useState(false);
  const [feedPostTitle, setFeedPostTitle] = useState('');
  const [feedPostContent, setFeedPostContent] = useState('');
  const [feedPostPinned, setFeedPostPinned] = useState(false);
  const [feedPostImages, setFeedPostImages] = useState<FeedPostImage[]>([]);
  const [feedPostError, setFeedPostError] = useState<string | null>(null);
  const [editingFeedPostId, setEditingFeedPostId] = useState<string | null>(null);
  const [activeFeedLightboxImage, setActiveFeedLightboxImage] = useState<FeedPostImage | null>(null);
  const feedImageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFeedComposerOpen(false);
    setFeedPostTitle('');
    setFeedPostContent('');
    setFeedPostPinned(false);
    setFeedPostImages([]);
    setFeedPostError(null);
    setEditingFeedPostId(null);
    setActiveFeedLightboxImage(null);
    setSelectedResultAssignmentId(null);
    setSelectedAssignmentSubmissionDetail(null);
  }, [activeClassId]);

  const myClassIds = useMemo(
    () => new Set(privateClasses.map((pc) => pc.id)),
    [privateClasses],
  );

  const editableClasses = useMemo(
    () => privateClasses.filter((pc) => canTeacherEditResource(pc, currentUser)),
    [privateClasses, currentUser],
  );

  const editableClassIds = useMemo(
    () => new Set(editableClasses.map((pc) => pc.id)),
    [editableClasses],
  );

  const ownedClassesCount = useMemo(
    () => privateClasses.filter((pc) => isResourceOwner(pc, currentUser)).length,
    [privateClasses, currentUser],
  );

  const classMap = useMemo(
    () => new Map(privateClasses.map((pc) => [pc.id, pc])),
    [privateClasses],
  );

  const allClassCodesSet = useMemo(
    () => new Set(allPrivateClasses.map((pc) => derivePrivateClassCode(pc))),
    [allPrivateClasses],
  );

  useEffect(() => {
    if (!createClassOpen) return;
    const hasName = newClassName.trim().length >= 2;
    const hasSubject = newClassSubject.trim().length > 0;
    const hasValidGrade = isValidAllowedGrade(newClassGrade);
    if (hasName && hasSubject && hasValidGrade) {
      setNewClassCode((prev) =>
        suggestClassCode(
          newClassGrade,
          newClassSubject,
          newClassName,
          allClassCodesSet,
          prev,
        ),
      );
    }
  }, [createClassOpen, newClassName, newClassSubject, newClassGrade, allClassCodesSet]);

  const validJoinRequests = useMemo(
    () => filterValidStudentJoinRequests(classJoinRequests, accounts, myClassIds),
    [accounts, classJoinRequests, myClassIds],
  );

  const nonAdminSubmissions = useMemo(
    () => filterNonAdminExamSubmissions(submissions, accounts),
    [accounts, submissions],
  );

  const nonAdminAssignmentSubmissions = useMemo(
    () => filterNonAdminAssignmentSubmissions(assignmentSubmissions, accounts),
    [accounts, assignmentSubmissions],
  );

  const myApprovedRequests = useMemo(
    () =>
      validJoinRequests.filter(
        (r) => myClassIds.has(r.classId) && r.status === 'approved',
      ),
    [myClassIds, validJoinRequests],
  );

  const filteredTeacherClasses = useMemo(() => {
    const q = normalizeVietnameseSearch(classSearchInput);
    return privateClasses.filter((pc) => {
      if (classGradeFilter !== 'all' && String(pc.grade) !== classGradeFilter) {
        return false;
      }
      const subjId = pc.subject ?? 'toan';
      if (classSubjectFilter !== 'all' && subjId !== classSubjectFilter) {
        return false;
      }
      if (!q) return true;
      const code = derivePrivateClassCode(pc);
      const subjMeta = getSubjectMeta(subjId);
      const subjectName = localizeSubjectName(subjId, subjMeta.name, language);
      return (
        includesNormalizedVi(code, q) ||
        includesNormalizedVi(pc.name, q) ||
        includesNormalizedVi(subjectName, q) ||
        includesNormalizedVi(subjMeta.name, q)
      );
    });
  }, [classGradeFilter, classSearchInput, classSubjectFilter, language, privateClasses]);

  const myClassSchedules = useMemo(
    () => classSchedules.filter((s) => myClassIds.has(s.classId)),
    [classSchedules, myClassIds],
  );

  const isOverviewPage = activeSection === null;
  const isStandaloneClassesPage = activeSection === 'classes';
  const isStandaloneSchedulePage = activeSection === 'schedule';

  const teacherOverviewFeedItems = useMemo(() => {
    const items = classFeedPosts
      .filter((post) => myClassIds.has(post.classId))
      .map((post) => ({
        id: `tfeed_overview_${post.id}`,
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
  }, [classFeedPosts, myClassIds, tx]);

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
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overviewResetNonce]);

  useEffect(() => {
    if (!requestedSection) return;
    if (controlledClassId) return;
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
    const timer = window.setTimeout(() => {
      const el = document.getElementById(
        `portal-section-${requestedSection.sectionId}`,
      );
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedSection]);

  const handleCopyCode = (classId: string, code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedClassId(classId);
    window.setTimeout(() => {
      setCopiedClassId((prev) => (prev === classId ? null : prev));
    }, 2000);
  };

  const handleCreateClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setCreateClassError(
        tx(
          'Vui lòng đăng nhập tài khoản Giáo viên để tạo lớp học mới.',
          'Please sign in with a Teacher account to create a new class.',
        ),
      );
      return;
    }
    const cleanName = newClassName.trim();
    if (cleanName.length < 2) {
      setCreateClassError(
        tx(
          'Vui lòng nhập tên lớp học (tối thiểu 2 ký tự).',
          'Please enter a class name (at least 2 characters).',
        ),
      );
      return;
    }
    const cleanCode = sanitizeClassCodeInput(newClassCode);
    if (!isValidClassCode5(cleanCode)) {
      setCreateClassError(
        tx(
          'Mã lớp phải gồm đúng 5 ký tự (3 chữ hoa A–Z và 2 số 0–9), VD: 4T9KA.',
          'Class code must be exactly 5 characters (3 uppercase letters A–Z and 2 digits 0–9), e.g. 4T9KA.',
        ),
      );
      return;
    }
    if (allClassCodesSet.has(cleanCode)) {
      setCreateClassError(
        tx(
          `Mã lớp "${cleanCode}" đã tồn tại. Vui lòng chọn mã khác.`,
          `Class code "${cleanCode}" already exists. Please choose another code.`,
        ),
      );
      return;
    }
    if (!newClassSubject.trim()) {
      setCreateClassError(
        tx(
          'Vui lòng tìm kiếm và chọn môn học cho lớp.',
          'Please search and select a subject for the class.',
        ),
      );
      return;
    }

    const created: TeacherPrivateClass = {
      id: `pclass_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      classCode: cleanCode,
      name: cleanName,
      subject: newClassSubject,
      grade: newClassGrade,
      description: newClassDesc.trim() || undefined,
      avatarUrl: newClassAvatarUrl.trim() || undefined,
      ownerTeacherId: currentUser.id,
      ownerTeacherName: currentUser.fullName,
      createdAt: new Date().toISOString(),
    };
    const result = onAddPrivateClass(created);
    if (result && !result.ok) {
      setCreateClassError(
        result.error ??
          tx(
            'Không thể tạo lớp học mới.',
            'Unable to create a new class.',
          ),
      );
      return;
    }
    setNewClassName('');
    setNewClassDesc('');
    setNewClassAvatarUrl('');
    setNewClassSubject('');
    setNewClassCode(suggestClassCode(newClassGrade, '', '', allClassCodesSet));
    setCreateClassError(null);
    setCreateClassOpen(false);
  };

  const handleMaterialFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await readClassMaterialFile(file);
      setMatAttachmentName(parsed.name);
      setMatAttachmentMimeType(parsed.mimeType);
      setMatAttachmentSize(parsed.size);
      setMatAttachmentDataUrl(parsed.dataUrl);
      if (!matTitle.trim()) {
        setMatTitle(parsed.name.replace(/\.[^/.]+$/, ''));
      }
      if (parsed.textPreview && !matContent.trim()) {
        setMatContent(parsed.textPreview);
      }
      setMatError(null);
    } catch (err) {
      setMatError(
        err instanceof Error
          ? err.message
          : tx('Không thể đọc file tài liệu.', 'Failed to read material file.'),
      );
    }
  };

  const clearMaterialAttachment = () => {
    setMatAttachmentName(undefined);
    setMatAttachmentMimeType(undefined);
    setMatAttachmentSize(undefined);
    setMatAttachmentDataUrl(undefined);
  };

  const handleCreateMaterialSubmit = (e: React.FormEvent, targetClassId: string) => {
    e.preventDefault();
    if (!currentUser) {
      setMatError(
        tx(
          'Vui lòng đăng nhập tài khoản Giáo viên để gửi tài liệu.',
          'Please sign in with a Teacher account to post materials.',
        ),
      );
      return;
    }
    const targetCls = classMap.get(targetClassId);
    if (!targetCls) {
      setMatError(tx('Không tìm thấy lớp học nhận tài liệu.', 'Target class not found.'));
      return;
    }
    if (!canTeacherEditResource(targetCls, currentUser)) {
      setMatError(
        tx(
          'Bạn chỉ có quyền xem lớp học này nên không thể đăng tài liệu.',
          'You only have view access to this class and cannot post materials.',
        ),
      );
      return;
    }
    const effectiveTitle =
      matTitle.trim() ||
      (matAttachmentName ? matAttachmentName.replace(/\.[^/.]+$/, '') : '');
    if (!effectiveTitle) {
      setMatError(
        tx(
          'Vui lòng nhập tiêu đề hoặc chọn file tài liệu.',
          'Please enter a title or attach a material file.',
        ),
      );
      return;
    }
    const lines = matKeyPoints
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const attachmentNote = matAttachmentName
      ? `${tx('Tệp đính kèm', 'Attached file')}: ${matAttachmentName}${
          matAttachmentSize ? ` (${formatMaterialFileSize(matAttachmentSize)})` : ''
        }`
      : '';
    onAddClassMaterial({
      id: `cmat_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      classId: targetCls.id,
      title: effectiveTitle,
      subject: targetCls.subject ?? currentUser.subject ?? 'toan',
      grade: targetCls.grade,
      category: tx('Tài liệu ôn tập', 'Study Material'),
      summary:
        matContent.trim().split('\n')[0]?.slice(0, 180) ||
        (matAttachmentName
          ? tx(
              `Tài liệu đính kèm "${matAttachmentName}" do ${currentUser.fullName} gửi cho lớp ${targetCls.name}.`,
              `Attached file "${matAttachmentName}" posted by ${currentUser.fullName} for class ${targetCls.name}.`,
            )
          : tx(
              `Tài liệu do ${currentUser.fullName} gửi cho lớp ${targetCls.name}.`,
              `Material posted by ${currentUser.fullName} for class ${targetCls.name}.`,
            )),
      keyPoints: lines,
      contentText:
        matContent.trim() ||
        [
          effectiveTitle.toUpperCase(),
          `${tx('Giáo viên', 'Teacher')}: ${currentUser.fullName}`,
          `${tx('Lớp', 'Class')}: ${targetCls.name}`,
          attachmentNote,
        ]
          .filter(Boolean)
          .join('\n'),
      attachmentName: matAttachmentName,
      attachmentMimeType: matAttachmentMimeType,
      attachmentSize: matAttachmentSize,
      attachmentDataUrl: matAttachmentDataUrl,
      ownerTeacherId: currentUser.id,
      ownerTeacherName: currentUser.fullName,
      createdAt: new Date().toISOString(),
    });
    setMatTitle('');
    setMatKeyPoints('');
    setMatContent('');
    clearMaterialAttachment();
    setMatError(null);
  };

  const handleCreateAssignmentSubmit = (e: React.FormEvent, targetClassId: string) => {
    e.preventDefault();
    if (!currentUser) {
      setAsgError(
        tx(
          'Vui lòng đăng nhập tài khoản Giáo viên để giao bài tập.',
          'Please sign in with a Teacher account to create assignments.',
        ),
      );
      return;
    }
    const targetCls = classMap.get(targetClassId);
    if (!targetCls) {
      setAsgError(tx('Không tìm thấy lớp học nhận bài tập.', 'Target class not found.'));
      return;
    }
    if (!canTeacherEditResource(targetCls, currentUser)) {
      setAsgError(
        tx(
          'Bạn chỉ có quyền xem lớp học này nên không thể giao bài tập.',
          'You only have view access to this class and cannot assign tasks.',
        ),
      );
      return;
    }
    const normalizedCount =
      asgQuestions.length > 0
        ? Math.max(1, Math.min(asgQuestions.length, asgQuestionCount || asgQuestions.length))
        : undefined;
    const effectiveTitle =
      asgTitle.trim() ||
      (asgQuestions.length > 0
        ? tx(
            `Bài tập luyện tập (${normalizedCount} câu)`,
            `Practice Assignment (${normalizedCount} questions)`,
          )
        : '');
    if (!effectiveTitle) {
      setAsgError(
        tx(
          'Vui lòng nhập tiêu đề hoặc soạn câu hỏi.',
          'Please enter a title or add questions.',
        ),
      );
      return;
    }
    const parsedDue = asgDue.trim() ? new Date(asgDue) : null;
    const resolvedDueLabel =
      parsedDue && !Number.isNaN(parsedDue.getTime())
        ? formatScheduledDateTime(parsedDue.toISOString(), language)
        : asgDue.trim() || tx('Chưa đặt hạn nộp', 'No deadline set');
    onAddClassAssignment({
      id: `casg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      classId: targetCls.id,
      title: effectiveTitle,
      subject: targetCls.subject ?? currentUser.subject ?? 'toan',
      grade: targetCls.grade,
      description:
        asgDesc.trim() ||
        tx(
          `Hoàn thành bài tập ôn luyện cho lớp ${targetCls.name} trước thời hạn.`,
          `Complete the practice assignment for ${targetCls.name} before the deadline.`,
        ),
      dueDateLabel: resolvedDueLabel,
      estimatedMinutes: Math.max(5, Number(asgMinutes) || 20),
      relatedRoomCode: asgRoomCode.trim().toUpperCase() || undefined,
      questions: asgQuestions.length > 0 ? asgQuestions : undefined,
      questionCount: normalizedCount,
      ownerTeacherId: currentUser.id,
      ownerTeacherName: currentUser.fullName,
      createdAt: new Date().toISOString(),
    });
    setAsgTitle('');
    setAsgDue('');
    setAsgDesc('');
    setAsgRoomCode('');
    setAsgQuestions([]);
    setAsgQuestionCount(0);
    setAsgError(null);
  };

  // ---------------------------------------------------------------------------
  // TEACHER CLASS ROOM WORKSPACE ("Trang lớp học" khi giáo viên bấm "Vào lớp học")
  // ---------------------------------------------------------------------------
  const activeClassObj = activeClassId ? classMap.get(activeClassId) ?? null : null;

  const syncEditFormFromActiveClass = (cls: TeacherPrivateClass) => {
    setEditClassName(cls.name);
    setEditClassCode(derivePrivateClassCode(cls));
    setEditClassSubject(cls.subject ?? 'toan');
    setEditClassGrade(cls.grade);
    setEditClassDesc(cls.description ?? '');
    setEditClassAvatarUrl(cls.avatarUrl ?? '');
    setEditClassRequireApproval(cls.requireApproval !== false);
    setEditClassError(null);
  };

  useEffect(() => {
    if (!activeClassObj) {
      setEditClassModalOpen(false);
      return;
    }
    syncEditFormFromActiveClass(activeClassObj);
    setEditClassSavedNotice(false);
  }, [activeClassObj]);

  useEffect(() => {
    if (editClassModalRequest > lastHandledEditReqRef.current) {
      lastHandledEditReqRef.current = editClassModalRequest;
      if (activeClassObj) {
        setShareModalTarget(null);
        setAvatarModalState(null);
        syncEditFormFromActiveClass(activeClassObj);
        setEditClassModalOpen(true);
      }
    }
  }, [editClassModalRequest, activeClassObj]);

  useEffect(() => {
    if (shareClassModalRequest > lastHandledShareReqRef.current) {
      lastHandledShareReqRef.current = shareClassModalRequest;
      if (activeClassObj) {
        setEditClassModalOpen(false);
        setAvatarModalState(null);
        setShareModalTarget({ kind: 'class', item: activeClassObj });
      }
    }
  }, [shareClassModalRequest, activeClassObj]);

  useEffect(() => {
    if (avatarClassModalRequest > lastHandledAvatarReqRef.current) {
      lastHandledAvatarReqRef.current = avatarClassModalRequest;
      if (activeClassObj) {
        setAvatarModalState({ mode: 'class', item: activeClassObj });
      }
    }
  }, [avatarClassModalRequest, activeClassObj]);

  useEffect(() => {
    if (!editClassModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setEditClassModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [editClassModalOpen]);

  const handleSaveClassInfoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClassObj || !onUpdatePrivateClass) return;
    if (!canTeacherEditResource(activeClassObj, currentUser)) {
      setEditClassError(
        tx(
          'Bạn chỉ có quyền xem lớp học này nên không thể chỉnh sửa thông tin lớp.',
          'You only have view access to this class and cannot edit class details.',
        ),
      );
      return;
    }
    const cleanName = editClassName.trim();
    if (cleanName.length < 2) {
      setEditClassError(
        tx(
          'Vui lòng nhập tên lớp học (tối thiểu 2 ký tự).',
          'Please enter a class name (at least 2 characters).',
        ),
      );
      return;
    }
    const originalCode = derivePrivateClassCode(activeClassObj);
    const isCodeModified = editClassCode.trim().toUpperCase() !== originalCode;
    const cleanCode = isCodeModified
      ? sanitizeClassCodeInput(editClassCode)
      : originalCode;
    if (isCodeModified && !isValidClassCode5(cleanCode)) {
      setEditClassError(
        tx(
          'Mã lớp phải gồm đúng 5 ký tự (3 chữ hoa A–Z và 2 số 0–9), VD: 4T9KA.',
          'Class code must be exactly 5 characters (3 uppercase letters A–Z and 2 digits 0–9), e.g. 4T9KA.',
        ),
      );
      return;
    }
    const duplicateCode = allPrivateClasses.some(
      (pc) => pc.id !== activeClassObj.id && derivePrivateClassCode(pc) === cleanCode,
    );
    if (duplicateCode) {
      setEditClassError(
        tx(
          `Mã lớp "${cleanCode}" đã tồn tại ở một lớp khác. Vui lòng chọn mã khác.`,
          `Class code "${cleanCode}" is already used by another class. Please choose another.`,
        ),
      );
      return;
    }
    if (!editClassSubject.trim()) {
      setEditClassError(
        tx(
          'Vui lòng tìm kiếm và chọn môn học cho lớp.',
          'Please search and select a subject for the class.',
        ),
      );
      return;
    }

    onUpdatePrivateClass({
      ...activeClassObj,
      name: cleanName,
      classCode: cleanCode,
      subject: editClassSubject,
      grade: editClassGrade,
      description: editClassDesc.trim() || undefined,
      avatarUrl: editClassAvatarUrl.trim() || undefined,
      requireApproval: editClassRequireApproval,
    });
    setEditClassCode(cleanCode);
    setEditClassError(null);
    setEditClassModalOpen(false);
    setEditClassSavedNotice(true);
    window.setTimeout(() => {
      setEditClassSavedNotice(false);
    }, 3500);
  };

  const activeClassPendingRequests = useMemo(() => {
    if (!activeClassObj) return [];
    return validJoinRequests.filter(
      (r) => r.classId === activeClassObj.id && r.status === 'pending',
    );
  }, [activeClassObj, validJoinRequests]);

  const activeClassApprovedStudents = useMemo(() => {
    if (!activeClassObj) return [];
    return validJoinRequests.filter(
      (r) => r.classId === activeClassObj.id && r.status === 'approved',
    );
  }, [activeClassObj, validJoinRequests]);

  const activeClassExams = useMemo(() => {
    if (!activeClassObj) return [];
    return exams.filter((ex) => ex.privateClassId === activeClassObj.id);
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

  const activeClassFeedPosts = useMemo(() => {
    if (!activeClassObj) return [];
    return classFeedPosts.filter((p) => p.classId === activeClassObj.id);
  }, [activeClassObj, classFeedPosts]);

  const activeClassFeedItems = useMemo(() => {
    if (!activeClassObj) return [];

    const items = activeClassFeedPosts.map((post) => ({
      id: `tfeed_post_${post.id}`,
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
  }, [activeClassFeedPosts, activeClassObj, tx]);

  const handleFeedImageFilesChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    const remainingSlots = Math.max(0, 4 - feedPostImages.length);
    if (remainingSlots === 0) {
      setFeedPostError(
        tx(
          'Mỗi bài đăng bảng tin đính kèm tối đa 4 ảnh.',
          'Each feed post supports up to 4 attached images.',
        ),
      );
      return;
    }
    try {
      const selected = files.slice(0, remainingSlots);
      const loaded = await Promise.all(selected.map((f) => readFeedImageFile(f)));
      setFeedPostImages((prev) => [...prev, ...loaded]);
      if (files.length > remainingSlots) {
        setFeedPostError(
          tx(
            'Đã thêm tối đa 4 ảnh cho bài đăng này.',
            'Added up to the maximum of 4 images for this post.',
          ),
        );
      } else {
        setFeedPostError(null);
      }
    } catch (err) {
      setFeedPostError(
        err instanceof Error
          ? err.message
          : tx('Không thể tải file ảnh lên.', 'Unable to load image file.'),
      );
    }
  };

  const handleSaveFeedPost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClassObj || !currentUser) {
      setFeedPostError(
        tx(
          'Vui lòng đăng nhập tài khoản Giáo viên để đăng thông báo.',
          'Please sign in with a Teacher account to post announcements.',
        ),
      );
      return;
    }
    if (!canTeacherEditResource(activeClassObj, currentUser)) {
      setFeedPostError(
        tx(
          'Bạn chỉ có quyền xem lớp học này nên không thể đăng hoặc sửa thông báo.',
          'You only have view access to this class and cannot post announcements.',
        ),
      );
      return;
    }
    const cleanTitle = feedPostTitle.trim();
    const cleanContent = feedPostContent.trim();
    if (cleanTitle.length < 2) {
      setFeedPostError(
        tx(
          'Vui lòng nhập tiêu đề thông báo (tối thiểu 2 ký tự).',
          'Please enter an announcement title (at least 2 characters).',
        ),
      );
      return;
    }
    if (cleanContent.length < 2 && feedPostImages.length === 0) {
      setFeedPostError(
        tx(
          'Vui lòng nhập nội dung thông báo hoặc đính kèm ít nhất 1 file ảnh.',
          'Please enter announcement content or attach at least 1 image file.',
        ),
      );
      return;
    }

    if (editingFeedPostId) {
      const existing = activeClassFeedPosts.find((p) => p.id === editingFeedPostId);
      if (existing && onUpdateClassFeedPost) {
        onUpdateClassFeedPost({
          ...existing,
          title: cleanTitle,
          content: cleanContent,
          pinned: feedPostPinned,
          images: feedPostImages.length > 0 ? feedPostImages : undefined,
          updatedAt: new Date().toISOString(),
        });
      }
    } else if (onAddClassFeedPost) {
      onAddClassFeedPost({
        id: `cfeed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        classId: activeClassObj.id,
        title: cleanTitle,
        content: cleanContent,
        pinned: feedPostPinned,
        images: feedPostImages.length > 0 ? feedPostImages : undefined,
        ownerTeacherId: currentUser.id,
        ownerTeacherName: currentUser.fullName,
        createdAt: new Date().toISOString(),
      });
    }

    setFeedPostTitle('');
    setFeedPostContent('');
    setFeedPostPinned(false);
    setFeedPostImages([]);
    setFeedPostError(null);
    setEditingFeedPostId(null);
    setFeedComposerOpen(false);
  };

  const handleStartEditFeedPost = (post: ClassFeedPost) => {
    setEditingFeedPostId(post.id);
    setFeedPostTitle(post.title);
    setFeedPostContent(post.content);
    setFeedPostPinned(Boolean(post.pinned));
    setFeedPostImages(post.images ?? []);
    setFeedPostError(null);
    setFeedComposerOpen(true);
  };

  const handleTogglePinFeedPost = (post: ClassFeedPost) => {
    if (!onUpdateClassFeedPost) return;
    onUpdateClassFeedPost({
      ...post,
      pinned: !post.pinned,
      updatedAt: new Date().toISOString(),
    });
  };

  const activeClassSubmissions = useMemo(() => {
    if (!activeClassObj) return [];
    const examIds = new Set(activeClassExams.map((ex) => ex.id));
    const roomCodes = new Set([
      ...activeClassExams.map((ex) => ex.roomCode.trim().toUpperCase()),
      ...activeClassAssignments
        .map((a) => (a.relatedRoomCode ?? '').trim().toUpperCase())
        .filter(Boolean),
    ]);
    const approvedStudentIds = new Set(
      activeClassApprovedStudents.map((s) => s.studentUserId),
    );
    return nonAdminSubmissions.filter((sub) => {
      if (examIds.has(sub.examId)) return true;
      if (roomCodes.has(sub.roomCode.trim().toUpperCase())) return true;
      if (
        sub.submittedByUserId &&
        approvedStudentIds.has(sub.submittedByUserId) &&
        (!activeClassObj.subject || sub.subject === activeClassObj.subject)
      ) {
        return true;
      }
      return false;
    });
  }, [
    activeClassApprovedStudents,
    activeClassAssignments,
    activeClassExams,
    activeClassObj,
    nonAdminSubmissions,
  ]);

  const [selectedScoreExamId, setSelectedScoreExamId] = useState<string | null>(
    () => requestedScoreExam?.examId ?? null,
  );
  const skipNextScoreExamResetRef = useRef(false);
  const prevScoreClassIdRef = useRef(activeClassId);
  const prevScoreTabRef = useRef(classRoomTab);

  useEffect(() => {
    const classChanged = prevScoreClassIdRef.current !== activeClassId;
    const tabChanged = prevScoreTabRef.current !== classRoomTab;
    prevScoreClassIdRef.current = activeClassId;
    prevScoreTabRef.current = classRoomTab;
    if (!classChanged && !tabChanged) {
      return;
    }
    if (!classChanged && skipNextScoreExamResetRef.current) {
      skipNextScoreExamResetRef.current = false;
      return;
    }
    skipNextScoreExamResetRef.current = false;
    setSelectedScoreExamId(null);
  }, [activeClassId, classRoomTab]);

  useEffect(() => {
    if (!requestedScoreExam) return;
    setSelectedScoreExamId(requestedScoreExam.examId);
    onConsumeRequestedScoreExam?.();
  }, [onConsumeRequestedScoreExam, requestedScoreExam]);

  const activeClassScoreExamGroups = useMemo(() => {
    if (!activeClassObj) return [];
    const groupsMap = new Map<
      string,
      {
        examId: string;
        exam: Exam | null;
        examTitle: string;
        roomCode: string;
        subject: SubjectId;
        submissions: ExamSubmission[];
        count: number;
        avg: number;
        best: number;
        passRate: number;
      }
    >();

    for (const ex of activeClassExams) {
      groupsMap.set(ex.id, {
        examId: ex.id,
        exam: ex,
        examTitle: ex.title,
        roomCode: ex.roomCode,
        subject: ex.subject,
        submissions: [],
        count: 0,
        avg: 0,
        best: 0,
        passRate: 0,
      });
    }

    const roomToExamId = new Map<string, string>();
    for (const ex of activeClassExams) {
      roomToExamId.set(ex.roomCode.trim().toUpperCase(), ex.id);
    }

    for (const sub of activeClassSubmissions) {
      let targetKey = groupsMap.has(sub.examId)
        ? sub.examId
        : roomToExamId.get(sub.roomCode.trim().toUpperCase());

      if (!targetKey) {
        targetKey = sub.examId || `room_${sub.roomCode.trim().toUpperCase()}`;
        if (!groupsMap.has(targetKey)) {
          groupsMap.set(targetKey, {
            examId: targetKey,
            exam: null,
            examTitle: sub.examTitle,
            roomCode: sub.roomCode,
            subject: sub.subject,
            submissions: [],
            count: 0,
            avg: 0,
            best: 0,
            passRate: 0,
          });
        }
      }

      groupsMap.get(targetKey)!.submissions.push(sub);
    }

    return Array.from(groupsMap.values()).map((group) => {
      const sortedSubs = [...group.submissions].sort(
        (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
      );
      const count = sortedSubs.length;
      const avg =
        count > 0 ? sortedSubs.reduce((acc, s) => acc + s.totalScore, 0) / count : 0;
      const best = count > 0 ? Math.max(...sortedSubs.map((s) => s.totalScore)) : 0;
      const passCount = sortedSubs.filter((s) => s.totalScore >= 5).length;
      const passRate = count > 0 ? Math.round((passCount / count) * 100) : 0;
      return {
        ...group,
        submissions: sortedSubs,
        count,
        avg,
        best,
        passRate,
      };
    });
  }, [activeClassExams, activeClassObj, activeClassSubmissions]);

  const selectedScoreExamGroup = useMemo(
    () =>
      selectedScoreExamId
        ? activeClassScoreExamGroups.find((g) => g.examId === selectedScoreExamId) ?? null
        : null,
    [activeClassScoreExamGroups, selectedScoreExamId],
  );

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

  const handleSaveShareGrants = (nextSharedWith: ResourceShareGrant[]) => {
    if (!shareModalTarget) return;
    if (shareModalTarget.kind === 'class') {
      onUpdatePrivateClass?.({
        ...shareModalTarget.item,
        sharedWith: nextSharedWith,
      });
    } else if (shareModalTarget.kind === 'material') {
      onUpdateClassMaterial?.({
        ...shareModalTarget.item,
        sharedWith: nextSharedWith,
      });
    } else if (shareModalTarget.kind === 'assignment') {
      onUpdateClassAssignment?.({
        ...shareModalTarget.item,
        sharedWith: nextSharedWith,
      });
    }
  };

  const handleStopShareClass = (pc: TeacherPrivateClass, mode: 'self' | 'all') => {
    if (!onUpdatePrivateClass) return;
    if (mode === 'all') {
      onUpdatePrivateClass({
        ...pc,
        sharedWith: [],
      });
    } else if (currentUser) {
      onUpdatePrivateClass({
        ...pc,
        sharedWith: (pc.sharedWith ?? []).filter((g) => g.teacherId !== currentUser.id),
      });
      if (activeClassId === pc.id) {
        setActiveClassId(null);
        setClassRoomTab(null);
      }
    }
    setConfirmStopShareClassId(null);
  };

  const shareModalNode = (
    <ResourceShareModal
      open={Boolean(shareModalTarget)}
      onClose={() => setShareModalTarget(null)}
      resourceTypeLabel={
        shareModalTarget?.kind === 'class'
          ? tx('lớp học', 'class')
          : shareModalTarget?.kind === 'material'
            ? tx('tài liệu', 'material')
            : tx('bài tập', 'assignment')
      }
      resourceTitle={
        shareModalTarget
          ? shareModalTarget.kind === 'class'
            ? shareModalTarget.item.name
            : shareModalTarget.item.title
          : ''
      }
      ownerTeacherId={shareModalTarget?.item.ownerTeacherId}
      ownerTeacherName={shareModalTarget?.item.ownerTeacherName}
      sharedWith={shareModalTarget?.item.sharedWith}
      currentUser={currentUser}
      onSaveShares={handleSaveShareGrants}
    />
  );

  const avatarModalNode = avatarModalState ? (
    <ClassAvatarPickerModal
      classId={
        avatarModalState.mode === 'class'
          ? avatarModalState.item.id
          : avatarModalState.mode === 'edit_draft' && activeClassObj
            ? activeClassObj.id
            : 'new_class_draft'
      }
      className={
        avatarModalState.mode === 'class'
          ? avatarModalState.item.name
          : avatarModalState.mode === 'edit_draft'
            ? editClassName || activeClassObj?.name || tx('Lớp học', 'Class')
            : newClassName || tx('Lớp học mới', 'New Class')
      }
      classCode={
        avatarModalState.mode === 'class'
          ? derivePrivateClassCode(avatarModalState.item)
          : avatarModalState.mode === 'edit_draft'
            ? editClassCode
            : newClassCode
      }
      currentAvatarUrl={
        avatarModalState.mode === 'class'
          ? avatarModalState.item.avatarUrl
          : avatarModalState.mode === 'edit_draft'
            ? editClassAvatarUrl || undefined
            : newClassAvatarUrl || undefined
      }
      onSave={(nextUrl) => {
        if (avatarModalState.mode === 'create_draft') {
          setNewClassAvatarUrl(nextUrl ?? '');
        } else if (avatarModalState.mode === 'edit_draft') {
          setEditClassAvatarUrl(nextUrl ?? '');
        } else if (onUpdatePrivateClass) {
          onUpdatePrivateClass({
            ...avatarModalState.item,
            avatarUrl: nextUrl,
          });
        }
      }}
      onClose={() => setAvatarModalState(null)}
    />
  ) : null;

  const handleConfirmDeleteTarget = (deleteExamToo = false) => {
    if (!deleteConfirmTarget) return;
    if (deleteConfirmTarget.kind === 'class') {
      const cls = deleteConfirmTarget.item;
      onDeletePrivateClass(cls.id);
      setDeleteToastMessage(
        tx(`Đã xóa lớp học "${cls.name}".`, `Deleted class "${cls.name}".`),
      );
    } else if (deleteConfirmTarget.kind === 'feedPost') {
      onDeleteClassFeedPost?.(deleteConfirmTarget.id);
      setDeleteToastMessage(
        tx('Đã xóa bài đăng khỏi bảng tin lớp.', 'Deleted class feed post.'),
      );
    } else if (deleteConfirmTarget.kind === 'material') {
      onDeleteClassMaterial(deleteConfirmTarget.id);
      setDeleteToastMessage(
        tx(
          `Đã xóa tài liệu "${deleteConfirmTarget.title}".`,
          `Deleted material "${deleteConfirmTarget.title}".`,
        ),
      );
    } else if (deleteConfirmTarget.kind === 'assignment') {
      onDeleteClassAssignment(deleteConfirmTarget.id);
      setDeleteToastMessage(
        tx(
          `Đã xóa bài tập "${deleteConfirmTarget.title}".`,
          `Deleted assignment "${deleteConfirmTarget.title}".`,
        ),
      );
    } else if (deleteConfirmTarget.kind === 'member') {
      onRemoveClassMember(deleteConfirmTarget.classId, deleteConfirmTarget.studentUserId);
      setDeleteToastMessage(
        tx(
          `Đã mời học sinh "${deleteConfirmTarget.studentName}" rời khỏi lớp.`,
          `Removed student "${deleteConfirmTarget.studentName}" from class.`,
        ),
      );
    } else if (deleteConfirmTarget.kind === 'scoreExam') {
      const { examId, exam, examTitle, submissionIds } = deleteConfirmTarget;
      submissionIds.forEach((subId) => onDeleteSubmission?.(subId));
      if (exam && (deleteExamToo || submissionIds.length === 0)) {
        onDeleteExam?.(exam.id);
        if (editingClassExam?.id === exam.id) {
          setEditingClassExam(null);
        }
      }
      if (selectedScoreExamId === examId) {
        setSelectedScoreExamId(null);
      }
      setDeleteToastMessage(
        exam && (deleteExamToo || submissionIds.length === 0)
          ? tx(
              `Đã xóa "${examTitle}" khỏi danh sách kết quả thi.`,
              `Deleted "${examTitle}" from exam results.`,
            )
          : tx(
              `Đã xóa ${submissionIds.length} kết quả bài nộp của "${examTitle}".`,
              `Deleted ${submissionIds.length} submissions for "${examTitle}".`,
            ),
      );
    }
    setDeleteConfirmTarget(null);
  };

  const deleteConfirmModalNode = deleteConfirmTarget
    ? createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tx('Xác nhận xóa', 'Confirm deletion')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs dark:bg-slate-950/75"
          onClick={() => setDeleteConfirmTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 ring-1 ring-red-200/70 dark:bg-red-950/50 dark:text-red-400 dark:ring-red-900/60">
                <Trash2 className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                  {deleteConfirmTarget.kind === 'class'
                    ? tx('Xác nhận xóa lớp học?', 'Confirm deleting class?')
                    : deleteConfirmTarget.kind === 'feedPost'
                      ? tx('Xác nhận xóa bài đăng?', 'Confirm deleting post?')
                      : deleteConfirmTarget.kind === 'material'
                        ? tx('Xác nhận xóa tài liệu?', 'Confirm deleting material?')
                        : deleteConfirmTarget.kind === 'assignment'
                          ? tx('Xác nhận xóa bài tập?', 'Confirm deleting assignment?')
                          : deleteConfirmTarget.kind === 'scoreExam'
                            ? tx('Xác nhận xóa kết quả bài thi?', 'Confirm deleting exam results?')
                            : tx('Xác nhận mời học sinh rời lớp?', 'Confirm removing student?')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {deleteConfirmTarget.kind === 'class'
                    ? tx(
                        `Lớp học "${deleteConfirmTarget.item.name}" (Mã: ${derivePrivateClassCode(deleteConfirmTarget.item)}) sẽ bị xóa khỏi danh sách lớp của bạn. Hành động này không thể hoàn tác.`,
                        `Class "${deleteConfirmTarget.item.name}" (Code: ${derivePrivateClassCode(deleteConfirmTarget.item)}) will be removed from your classes. This action cannot be undone.`,
                      )
                    : deleteConfirmTarget.kind === 'feedPost'
                      ? tx(
                          `Bài đăng "${deleteConfirmTarget.title}" sẽ bị xóa khỏi bảng tin của lớp học.`,
                          `Post "${deleteConfirmTarget.title}" will be removed from the class feed.`,
                        )
                      : deleteConfirmTarget.kind === 'material'
                        ? tx(
                            `Tài liệu "${deleteConfirmTarget.title}" sẽ bị xóa khỏi mục Tài liệu của lớp học.`,
                            `Material "${deleteConfirmTarget.title}" will be removed from class materials.`,
                          )
                        : deleteConfirmTarget.kind === 'assignment'
                          ? tx(
                              `Bài tập "${deleteConfirmTarget.title}" sẽ bị xóa khỏi danh sách bài tập của lớp.`,
                              `Assignment "${deleteConfirmTarget.title}" will be removed from class assignments.`,
                            )
                          : deleteConfirmTarget.kind === 'scoreExam'
                            ? deleteConfirmTarget.exam && deleteConfirmTarget.submissionIds.length > 0
                              ? tx(
                                  `Bài thi "${deleteConfirmTarget.examTitle}" hiện có ${deleteConfirmTarget.submissionIds.length} bài nộp. Bạn có thể chỉ xóa điểm bài nộp (giữ lại đề thi) hoặc xóa cả bài thi và kết quả.`,
                                  `Exam "${deleteConfirmTarget.examTitle}" has ${deleteConfirmTarget.submissionIds.length} submissions. You can delete only the submissions or delete both the exam and results.`,
                                )
                              : deleteConfirmTarget.exam
                                ? tx(
                                    `Bài thi "${deleteConfirmTarget.examTitle}" chưa có bài nộp và sẽ bị xóa khỏi lớp học.`,
                                    `Exam "${deleteConfirmTarget.examTitle}" has no submissions and will be removed from this class.`,
                                  )
                                : tx(
                                    `Toàn bộ ${deleteConfirmTarget.submissionIds.length} kết quả bài nộp của "${deleteConfirmTarget.examTitle}" sẽ bị xóa vĩnh viễn.`,
                                    `All ${deleteConfirmTarget.submissionIds.length} submissions for "${deleteConfirmTarget.examTitle}" will be permanently deleted.`,
                                  )
                            : tx(
                                `Học sinh "${deleteConfirmTarget.studentName}" sẽ bị mời rời khỏi lớp học này.`,
                                `Student "${deleteConfirmTarget.studentName}" will be removed from this class.`,
                              )}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="cursor-pointer rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {tx('Hủy', 'Cancel')}
              </button>
              {deleteConfirmTarget.kind === 'scoreExam' &&
              deleteConfirmTarget.exam &&
              deleteConfirmTarget.submissionIds.length > 0 ? (
                <>
                  {onDeleteSubmission && (
                    <button
                      type="button"
                      onClick={() => handleConfirmDeleteTarget(false)}
                      className="cursor-pointer rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                    >
                      {tx('Chỉ xóa kết quả', 'Clear results only')}
                    </button>
                  )}
                  {onDeleteExam && (
                    <button
                      type="button"
                      onClick={() => handleConfirmDeleteTarget(true)}
                      className="cursor-pointer rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      {tx('Xóa bài thi & kết quả', 'Delete exam & results')}
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleConfirmDeleteTarget(false)}
                  className="cursor-pointer rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  {deleteConfirmTarget.kind === 'class'
                    ? tx('Xóa lớp', 'Delete class')
                    : deleteConfirmTarget.kind === 'member'
                      ? tx('Mời rời lớp', 'Remove')
                      : tx('Xóa', 'Delete')}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  const deleteNoticeToastNode = deleteToastMessage
    ? createPortal(
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-xs font-semibold text-slate-800 shadow-lg dark:border-emerald-900/60 dark:bg-slate-900 dark:text-slate-100"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0 flex-1">{deleteToastMessage}</span>
          <button
            type="button"
            onClick={() => setDeleteToastMessage(null)}
            aria-label={tx('Đóng thông báo', 'Dismiss notification')}
            className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>,
        document.body,
      )
    : null;

  if (activeClassObj) {
    const classCode = derivePrivateClassCode(activeClassObj);
    const subjectMeta = getSubjectMeta(activeClassObj.subject ?? 'toan');
    const subjectName = localizeSubjectName(subjectMeta.id, subjectMeta.name, language);
    const canEditActiveClass = canTeacherEditResource(activeClassObj, currentUser);
    const approvalEnabled = activeClassObj.requireApproval !== false;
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
        {editClassSavedNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>
              {tx('Đã cập nhật thông tin lớp học thành công.', 'Class details updated successfully.')}
            </span>
          </div>
        )}

        {classRoomTab === null && (
          <div className="group/empty classroom-empty-box flex flex-1 min-h-[340px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white px-6 py-10 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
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
                {tx('Thành viên', 'Members')}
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

        {/* Tab 1: Students */}
        {classRoomTab === 'students' && (
          <>
            {activeClassPendingRequests.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {tx(
                      `Yêu cầu học sinh xin vào lớp chờ bạn duyệt (${activeClassPendingRequests.length})`,
                      `Student join requests awaiting your approval (${activeClassPendingRequests.length})`,
                    )}
                  </p>
                  <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    {tx('Học sinh đã nhập đúng mã lớp', 'Student entered valid class code')}
                  </span>
                </div>

                <div className="mt-3 divide-y divide-amber-200/70 rounded-xl border border-amber-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {activeClassPendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {req.studentName}{' '}
                          {req.studentClass ? (
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              · {tx('Lớp', 'Class')} {req.studentClass}
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                          {tx('Xin vào:', 'Requesting:')}{' '}
                          <strong className="text-slate-900 dark:text-slate-100">
                            {activeClassObj.name}
                          </strong>{' '}
                          <span className="font-mono text-blue-700 dark:text-blue-400">
                            ({req.classCode})
                          </span>
                          {req.studentSbd ? ` · ${tx('SBD', 'ID')} ${req.studentSbd}` : ''}
                        </p>
                      </div>
                      {canEditActiveClass && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onReviewJoinRequest(req.id, 'approved')}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>{tx('Duyệt', 'Approve')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onReviewJoinRequest(req.id, 'rejected')}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            <span>{tx('Từ chối', 'Reject')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <section className="classroom-section-card classroom-stagger-1 relative flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700">
              <div
                aria-hidden="true"
                className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/80 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/40"
              />
              <div className="flex flex-1 flex-col p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/85 pb-4 dark:border-slate-800">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0057FF] ring-1 ring-blue-200/70 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                      <Users className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                        {tx(
                          'Danh sách học sinh đã duyệt',
                          'Approved Students',
                        )}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {tx(
                          'Quản lý danh sách học sinh đã tham gia lớp học và phê duyệt yêu cầu vào lớp.',
                          'Manage approved class members and review incoming join requests.',
                        )}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                    {activeClassApprovedStudents.length} {tx('học sinh', 'students')}
                  </span>
                </div>

                {activeClassApprovedStudents.length === 0 ? (
                  <div className="group/empty classroom-empty-box mt-5 flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
                    <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                      <Users className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {tx(
                        'Chưa có học sinh nào được duyệt vào lớp học này',
                        'No approved students in this class yet',
                      )}
                    </p>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {tx(
                        'Hãy chia sẻ mã lớp ',
                        'Share class code ',
                      )}
                      <strong className="font-mono text-blue-700 dark:text-blue-400">
                        {classCode}
                      </strong>
                      {tx(' cho học sinh của bạn để tham gia lớp.', ' with your students to join.')}
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                          <th className="px-4 py-2.5">{tx('Học sinh', 'Student')}</th>
                          <th className="px-4 py-2.5">{tx('SBD / Lớp', 'ID / Class')}</th>
                          <th className="px-4 py-2.5">Email</th>
                          {canEditActiveClass && (
                            <th className="px-4 py-2.5 text-right">{tx('Thao tác', 'Actions')}</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeClassApprovedStudents.map((stu) => (
                          <tr
                            key={stu.id}
                            className="transition-colors hover:bg-blue-50/35 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                              {stu.studentName}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                              {/^(HV|GV|AD)\d{4}$/.test(stu.studentUserId) ? `ID ${stu.studentUserId} · ` : ''}
                              {stu.studentSbd ?? '—'} {stu.studentClass ? `· ${stu.studentClass}` : ''}
                            </td>
                            <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                              {stu.studentEmail ?? '—'}
                            </td>
                            {canEditActiveClass && (
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirmTarget({
                                      kind: 'member',
                                      classId: activeClassObj.id,
                                      studentUserId: stu.studentUserId,
                                      studentName: stu.studentName,
                                    })
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>{tx('Mời rời lớp', 'Remove')}</span>
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </>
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
            id="teacher-class-feed-section"
            className={`classroom-section-card classroom-stagger-1 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/80 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/40"
            />
            <div className={`p-6 ${!isOverviewMode ? 'flex flex-1 flex-col' : ''}`}>
            <div
              className={`flex flex-wrap items-center justify-between gap-3 ${
                !isFeedCollapsed
                  ? 'border-b border-slate-200/85 pb-4 dark:border-slate-800'
                  : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0057FF] ring-1 ring-blue-200/70 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                  <Newspaper className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                      {tx('Bảng tin lớp học', 'Class Feed')}
                    </h2>
                    {isFeedCollapsed && (
                      <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                        ({activeClassFeedItems.length})
                      </span>
                    )}
                  </div>
                  {!isFeedCollapsed && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {tx(
                        'Đăng thông báo tới học sinh trong lớp và theo dõi các cập nhật mới nhất về tài liệu, bài tập, bài thi và lịch học.',
                        'Post announcements to class students and track recent updates across materials, assignments, exams, and schedules.',
                      )}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {!isFeedCollapsed && (
                  <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                    {activeClassFeedItems.length} {tx('bài viết', 'posts')}
                  </span>
                )}
                {!isFeedCollapsed && canEditActiveClass && onAddClassFeedPost && (
                  <button
                    type="button"
                    onClick={() => {
                      if (feedComposerOpen && !editingFeedPostId) {
                        setFeedComposerOpen(false);
                        setFeedPostImages([]);
                        setFeedPostError(null);
                      } else {
                        setEditingFeedPostId(null);
                        setFeedPostTitle('');
                        setFeedPostContent('');
                        setFeedPostPinned(false);
                        setFeedPostImages([]);
                        setFeedPostError(null);
                        setFeedComposerOpen(true);
                      }
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{tx('Đăng thông báo', 'New Announcement')}</span>
                  </button>
                )}
                {renderOverviewCollapseButton('feed', tx('Bảng tin lớp học', 'Class Feed'))}
              </div>
            </div>

            <div
              className={
                isOverviewMode
                  ? `grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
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
                  isOverviewMode ? 'min-h-0 overflow-hidden' : 'flex flex-1 flex-col'
                }
              >
                <div
                  className={`pt-5 ${
                    !isOverviewMode ? 'flex flex-1 flex-col gap-5' : 'space-y-5'
                  }`}
                >
                  {feedComposerOpen && canEditActiveClass && (
                    <form
                      onSubmit={handleSaveFeedPost}
                      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {editingFeedPostId
                            ? tx('Chỉnh sửa thông báo lớp học', 'Edit class announcement')
                            : `+ ${tx('Đăng thông báo mới lên bảng tin lớp', 'Post new announcement to class feed')}`}
                        </p>
                        <div className="flex items-center gap-2">
                          <input
                            ref={feedImageInputRef}
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={handleFeedImageFilesChange}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => feedImageInputRef.current?.click()}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <ImagePlus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                            <span>
                              {tx(
                                `Thêm file ảnh (${feedPostImages.length}/4)`,
                                `Attach images (${feedPostImages.length}/4)`,
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFeedComposerOpen(false);
                              setEditingFeedPostId(null);
                              setFeedPostImages([]);
                              setFeedPostError(null);
                            }}
                            className="cursor-pointer rounded-md p-1 text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
                            aria-label={tx('Đóng khung soạn thông báo', 'Close announcement composer')}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={feedPostTitle}
                        onChange={(e) => {
                          setFeedPostTitle(e.target.value);
                          if (feedPostError) setFeedPostError(null);
                        }}
                        placeholder={tx(
                          'Tiêu đề thông báo (VD: Lịch kiểm tra giữa kỳ & dặn dò ôn tập)...',
                          'Announcement title (e.g., Midterm exam reminder & review plan)...',
                        )}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />

                      <textarea
                        rows={3}
                        value={feedPostContent}
                        onChange={(e) => {
                          setFeedPostContent(e.target.value);
                          if (feedPostError) setFeedPostError(null);
                        }}
                        placeholder={tx(
                          'Nhập nội dung thông báo chi tiết cho học sinh trong lớp...',
                          'Write the announcement details for students in this class...',
                        )}
                        className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs leading-relaxed text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />

                      {feedPostImages.length > 0 && (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {feedPostImages.map((img, idx) => (
                            <div
                              key={`${img.name}-${idx}`}
                              className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                            >
                              <img
                                src={img.dataUrl}
                                alt={img.name}
                                loading="lazy"
                                className="h-28 w-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setFeedPostImages((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                aria-label={tx(`Gỡ ảnh ${img.name}`, `Remove image ${img.name}`)}
                                className="absolute top-1.5 right-1.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                              <p className="truncate px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                                {img.name}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {feedPostError && (
                        <p className="text-xs font-medium text-red-600 dark:text-red-400">
                          {feedPostError}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={feedPostPinned}
                            onChange={(e) => setFeedPostPinned(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-900"
                          />
                          <span>{tx('Ghim lên đầu bảng tin', 'Pin to top of feed')}</span>
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setFeedComposerOpen(false);
                              setEditingFeedPostId(null);
                              setFeedPostImages([]);
                              setFeedPostError(null);
                            }}
                            className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            {tx('Hủy', 'Cancel')}
                          </button>
                          <button
                            type="submit"
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>
                              {editingFeedPostId
                                ? tx('Lưu cập nhật', 'Save changes')
                                : tx('Đăng lên bảng tin', 'Publish to feed')}
                            </span>
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {activeClassFeedItems.length === 0 ? (
                    <div
                      className={`group/empty classroom-empty-box rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20 ${
                        !isOverviewMode
                          ? 'flex flex-1 min-h-[260px] flex-col items-center justify-center'
                          : ''
                      }`}
                    >
                      <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                        <Newspaper className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {tx(
                          'Chưa có nội dung nào trong bảng tin lớp học',
                          'No items in this class feed yet',
                        )}
                      </p>
                      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {canEditActiveClass
                          ? tx(
                              'Nhấn “Đăng thông báo” hoặc thêm tài liệu, bài tập, bài thi và lịch học để học sinh theo dõi.',
                              'Click “New Announcement” or add materials, assignments, exams, and schedules for students.',
                            )
                          : tx(
                              'Các thông báo và hoạt động của lớp sẽ hiển thị tại đây.',
                              'Class announcements and updates will appear here.',
                            )}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {activeClassFeedItems.map((item) => {
                        const dateObj = new Date(item.createdAt);
                        const dateStr = Number.isNaN(dateObj.getTime())
                          ? ''
                          : dateObj.toLocaleDateString(
                              language === 'en' ? 'en-GB' : 'vi-VN',
                              { day: '2-digit', month: '2-digit', year: 'numeric' },
                            );
                        const canEditPost =
                          item.kind === 'announcement' &&
                          canTeacherEditResource(
                            item.post,
                            currentUser,
                            editableClassIds,
                            item.post.classId,
                          );

                        return (
                          <article
                            key={item.id}
                            className="-mx-3 flex flex-col justify-between gap-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 sm:flex-row sm:items-start dark:hover:bg-slate-800/40"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                <span
                                  className={`font-semibold ${
                                    item.kind === 'announcement'
                                      ? 'text-[#0057FF] dark:text-[#22D3EE]'
                                      : 'text-blue-700 dark:text-blue-400'
                                  }`}
                                >
                                  {item.kindLabel}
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

                              <h3 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                                {item.title}
                              </h3>
                              {item.detail && (
                                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                  {item.detail}
                                </p>
                              )}
                              {item.kind === 'announcement' &&
                                item.post.images &&
                                item.post.images.length > 0 && (
                                  <div
                                    className={`mt-3 grid gap-2.5 ${
                                      item.post.images.length === 1
                                        ? 'max-w-md grid-cols-1'
                                        : 'max-w-2xl grid-cols-1 sm:grid-cols-2'
                                    }`}
                                  >
                                    {item.post.images.map((img, idx) => (
                                      <button
                                        key={`${img.name}-${idx}`}
                                        type="button"
                                        onClick={() => setActiveFeedLightboxImage(img)}
                                        className="group cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-left dark:border-slate-700 dark:bg-slate-950"
                                      >
                                        <img
                                          src={img.dataUrl}
                                          alt={img.name}
                                          loading="lazy"
                                          className="max-h-60 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                                        />
                                      </button>
                                    ))}
                                  </div>
                                )}
                              {item.kind === 'announcement' && (
                                <FeedReactionBar
                                  reactions={item.post.reactions}
                                  currentUserId={currentUser?.id}
                                  language={language}
                                  canReact={Boolean(
                                    currentUser && onToggleClassFeedPostReaction,
                                  )}
                                  onToggleReaction={(reaction) =>
                                    currentUser &&
                                    onToggleClassFeedPostReaction?.(
                                      item.post.id,
                                      reaction,
                                      currentUser.id,
                                    )
                                  }
                                />
                              )}
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                              {item.kind === 'announcement' && canEditPost && (
                                <>
                                  {onUpdateClassFeedPost && (
                                    <button
                                      type="button"
                                      onClick={() => handleTogglePinFeedPost(item.post)}
                                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                    >
                                      <Pin className="h-3.5 w-3.5" />
                                      <span>
                                        {item.post.pinned
                                          ? tx('Bỏ ghim', 'Unpin')
                                          : tx('Ghim', 'Pin')}
                                      </span>
                                    </button>
                                  )}
                                  {onUpdateClassFeedPost && (
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditFeedPost(item.post)}
                                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                      <span>{tx('Sửa', 'Edit')}</span>
                                    </button>
                                  )}
                                  {onDeleteClassFeedPost && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteConfirmTarget({
                                          kind: 'feedPost',
                                          id: item.post.id,
                                          title:
                                            item.post.content.trim().slice(0, 60) ||
                                            tx('bài đăng này', 'this post'),
                                        })
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                      <span>{tx('Xóa', 'Delete')}</span>
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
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

        {/* Tab 2: Exams */}
        {(classRoomTab === 'exams' || classRoomTab === 'overview') && (
          <section
            className={`classroom-section-card classroom-stagger-2 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/80 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/40"
            />
            <div className={`p-6 ${!isOverviewMode ? 'flex flex-1 flex-col' : ''}`}>
            <div
              className={`flex flex-wrap items-center justify-between gap-3 ${
                !isExamsCollapsed
                  ? 'border-b border-slate-200/85 pb-4 dark:border-slate-800'
                  : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0057FF] ring-1 ring-blue-200/70 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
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
                        'Tạo đề thi mới cho lớp để học sinh được duyệt làm bài trực tuyến.',
                        'Create a new exam for this class so approved students can take it online.',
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
                {!isExamsCollapsed && canEditActiveClass && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingClassExam(null);
                      setCreateExamModalOpen(true);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{tx('Tạo đề thi', 'Create Exam')}</span>
                  </button>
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
                    'Chưa có bài thi nào được gắn vào lớp học này.',
                    'No exams assigned to this class yet.',
                  )}
                </p>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {tx(
                    'Nhấn "Tạo đề thi" để thiết lập đề kiểm tra và giao cho học sinh trong lớp làm bài.',
                    'Click "Create Exam" to configure and assign an exam to students in this class.',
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
                  const subCount = nonAdminSubmissions.filter((s) => s.examId === exam.id).length;
                  return (
                    <article
                      key={exam.id}
                      className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{localizeExamCategory(exam.category, language)}</span>
                            <span aria-hidden="true">·</span>
                            {(() => {
                              const scope = getExamVisibilityScope(exam);
                              if (scope === 'private') {
                                return (
                                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                                    <Lock className="h-3 w-3" />
                                    <span>{tx('Riêng tư', 'Private')}</span>
                                  </span>
                                );
                              }
                              if (scope === 'public') {
                                return (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                    <Globe className="h-3 w-3" />
                                    <span>{tx('Công khai', 'Public')}</span>
                                  </span>
                                );
                              }
                              return (
                                <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-400">
                                  <Users className="h-3 w-3" />
                                  <span>{tx('Trong lớp', 'In class')}</span>
                                </span>
                              );
                            })()}
                            {isExamScheduledLocked(exam) && exam.scheduledStartAt && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-300">
                                  <Calendar className="h-3 w-3" />
                                  <span>
                                    {tx('Mở:', 'Opens:')}{' '}
                                    {formatScheduledDateTime(exam.scheduledStartAt, language)}
                                  </span>
                                </span>
                              </>
                            )}
                          </div>
                          <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                            {tx('Mã phòng', 'Room code')}: {exam.roomCode}
                          </span>
                        </div>
                        <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-slate-50">
                          {exam.title}
                        </h3>
                        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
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
                          <span>
                            {subCount} {tx('bài nộp', 'submissions')}
                          </span>
                        </p>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenPrintableExam(exam)}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>{tx('Đề A4', 'Print A4')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              skipNextScoreExamResetRef.current = true;
                              setClassRoomTab('scores');
                              setSelectedScoreExamId(exam.id);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950"
                          >
                            <BarChart3 className="h-3.5 w-3.5" />
                            <span>{tx('Xem kết quả', 'View Results')}</span>
                          </button>
                          {canTeacherEditResource(
                            exam,
                            currentUser,
                            editableClassIds,
                            exam.privateClassId,
                          ) && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingClassExam(exam);
                                  setCreateExamModalOpen(true);
                                }}
                                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                <Settings className="h-3.5 w-3.5" />
                                <span>{tx('Cấu hình', 'Configure')}</span>
                              </button>
                              {onDeleteExam && (
                                <button
                                  type="button"
                                  aria-label={tx('Xóa bài thi', 'Delete exam')}
                                  onClick={() => setConfirmDeleteExam(exam)}
                                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>{tx('Xóa', 'Delete')}</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectExamToStart(exam)}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                        >
                          <span>{tx('Thi thử', 'Preview Exam')}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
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

        {/* Tab 3: Materials */}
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
                        'Đăng tải và chia sẻ tài liệu học tập hoặc tệp đính kèm cho học sinh trong lớp.',
                        'Publish and share study materials or attachments with students in this class.',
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
                {canEditActiveClass && (
              <form
                onSubmit={(e) => handleCreateMaterialSubmit(e, activeClassObj.id)}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    + {tx('Gửi tài liệu mới vào lớp', 'Add new study material to class')}
                  </p>
                  <input
                    ref={matFileInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp,.zip,.rar"
                    onChange={handleMaterialFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => matFileInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Upload className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{tx('Thêm file tài liệu', 'Attach material file')}</span>
                  </button>
                </div>

                {matAttachmentName && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs dark:border-blue-900/60 dark:bg-blue-950/35">
                    <div className="flex min-w-0 items-center gap-2 text-blue-800 dark:text-blue-200">
                      <Paperclip className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate font-semibold">{matAttachmentName}</span>
                      {matAttachmentSize && (
                        <span className="shrink-0 font-mono text-[11px] text-blue-600 tabular-nums dark:text-blue-300">
                          · {formatMaterialFileSize(matAttachmentSize)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={clearMaterialAttachment}
                      aria-label={tx('Gỡ file đính kèm', 'Remove attached file')}
                      className="cursor-pointer rounded p-1 text-blue-700 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-900/60"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <input
                  type="text"
                  value={matTitle}
                  onChange={(e) => {
                    setMatTitle(e.target.value);
                    if (matError) setMatError(null);
                  }}
                  placeholder={tx('Tiêu đề tài liệu...', 'Material title...')}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={3}
                  value={matContent}
                  onChange={(e) => setMatContent(e.target.value)}
                  placeholder={tx(
                    'Nội dung chi tiết / ghi chú (hoặc chọn file PDF, Word, Excel, PowerPoint, .txt ở nút Thêm file tài liệu)...',
                    'Full content / notes (or attach PDF, Word, Excel, PowerPoint, .txt via Attach material file)...',
                  )}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                {matError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {matError}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tx(
                      'Hỗ trợ PDF, DOCX, PPTX, XLSX, TXT, ảnh, ZIP (tối đa 2.5 MB).',
                      'Supports PDF, DOCX, PPTX, XLSX, TXT, images, ZIP (max 2.5 MB).',
                    )}
                  </span>
                  <button
                    type="submit"
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{tx('Đăng tài liệu vào lớp', 'Publish material')}</span>
                  </button>
                </div>
              </form>
            )}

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
                    'Thêm tài liệu mới ở biểu mẫu phía trên để chia sẻ cho học sinh trong lớp.',
                    'Use the form above to upload study materials for students in this class.',
                  )}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeClassMaterials.map((mat) => {
                  const canDeleteMat = canTeacherEditResource(
                    mat,
                    currentUser,
                    editableClassIds,
                    mat.classId,
                  );
                  const matShareCount = mat.sharedWith?.length ?? 0;
                  return (
                    <div key={mat.id} className="-mx-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40">
                      <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{mat.category}</span>
                        {(isResourceOwner(mat, currentUser) || isAdminUser(currentUser)) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[11px]">
                              {matShareCount > 0 ? (
                                <>
                                  <Share2 className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                                  <span className="text-blue-700 dark:text-blue-300">
                                    {tx('Đã chia sẻ', 'Shared')} ({matShareCount}{' '}
                                    {tx('GV', 'teachers')})
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Lock className="h-3 w-3" />
                                  <span>{tx('Riêng tư', 'Private')}</span>
                                </>
                              )}
                            </span>
                          </>
                        )}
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
                          onClick={() => setActiveMaterial(mat)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>{tx('Xem nội dung', 'View content')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadClassMaterialTxt(mat)}
                          title={mat.attachmentName}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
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
                        {canDeleteMat && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteConfirmTarget({
                                kind: 'material',
                                id: mat.id,
                                title: mat.title,
                              })
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{tx('Xóa', 'Delete')}</span>
                          </button>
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

        {/* Tab 4: Assignments */}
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
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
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
                        'Giao bài tập luyện tập hoặc đính kèm phiếu câu hỏi để học sinh ôn luyện theo lớp.',
                        'Assign practice tasks or attach question sheets for students in this class.',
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
                {(() => {
                  const selectedResultAssignment = selectedResultAssignmentId
                    ? activeClassAssignments.find((a) => a.id === selectedResultAssignmentId) ?? null
                    : null;

                  if (selectedResultAssignment) {
                    const asgSubs = nonAdminAssignmentSubmissions
                      .filter((s) => s.assignmentId === selectedResultAssignment.id)
                      .sort(
                        (a, b) =>
                          new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
                      );
                    const subCount = asgSubs.length;
                    const avgScore =
                      subCount > 0
                        ? asgSubs.reduce((sum, s) => sum + s.score10, 0) / subCount
                        : 0;
                    const bestScore =
                      subCount > 0 ? Math.max(...asgSubs.map((s) => s.score10)) : 0;
                    const passCount = asgSubs.filter((s) => s.score10 >= 5).length;
                    const passRate = subCount > 0 ? Math.round((passCount / subCount) * 100) : 0;
                    const canManageAsgSubs = canTeacherEditResource(
                      selectedResultAssignment,
                      currentUser,
                      editableClassIds,
                      selectedResultAssignment.classId,
                    );

                    return (
                      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setSelectedResultAssignmentId(null)}
                              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:text-blue-300"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                              <span>{tx('Danh sách bài tập', 'All assignments')}</span>
                            </button>
                            <div className="min-w-0">
                              <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                                {selectedResultAssignment.title}
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                {tx('Hạn', 'Due')}: {selectedResultAssignment.dueDateLabel} · ~
                                {selectedResultAssignment.estimatedMinutes} {tx('phút', 'min')}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 text-xs">
                            <span className="text-slate-500 dark:text-slate-400">
                              {tx('Bài nộp', 'Submissions')}:{' '}
                              <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                                {subCount}
                              </strong>
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {tx('TB', 'Avg')}:{' '}
                              <strong className="font-mono text-blue-700 tabular-nums dark:text-blue-400">
                                {subCount > 0 ? formatScoreVi(avgScore) : '—'}
                              </strong>
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {tx('Cao nhất', 'Highest')}:{' '}
                              <strong className="font-mono text-emerald-700 tabular-nums dark:text-emerald-400">
                                {subCount > 0 ? formatScoreVi(bestScore) : '—'}
                              </strong>
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {tx('Đạt (≥5)', 'Pass')}:{' '}
                              <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                                {subCount > 0 ? `${passRate}%` : '—'}
                              </strong>
                            </span>
                          </div>
                        </div>

                        {asgSubs.length === 0 ? (
                          <div className="group/empty classroom-empty-box m-5 rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35">
                            <div className="classroom-empty-badge mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                              <BarChart3 className="h-5 w-5" />
                            </div>
                            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                              {tx(
                                'Chưa có học sinh nào nộp bài tập này.',
                                'No students have submitted this assignment yet.',
                              )}
                            </p>
                            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                              {tx(
                                'Kết quả và bài làm chi tiết của học sinh sẽ hiển thị ngay tại đây sau khi các em bấm hoàn thành.',
                                'Student scores and answer details will appear here automatically once they submit.',
                              )}
                            </p>
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                              <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                                  <th className="px-4 py-3">{tx('Học sinh', 'Student')}</th>
                                  <th className="px-4 py-3">{tx('SBD / Lớp', 'ID / Class')}</th>
                                  <th className="px-4 py-3 text-right">
                                    {tx('Số câu đúng', 'Correct')}
                                  </th>
                                  <th className="px-4 py-3 text-right">{tx('Điểm', 'Score')}</th>
                                  <th className="px-4 py-3">{tx('Xếp loại', 'Rank')}</th>
                                  <th className="px-4 py-3">{tx('Thời gian nộp', 'Submitted')}</th>
                                  <th className="px-4 py-3 text-right">{tx('Thao tác', 'Actions')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {asgSubs.map((sub) => {
                                  const rank = classifyAcademicRankTT22(sub.score10);
                                  const submittedLabel =
                                    formatScheduledDateTime(sub.submittedAt, language) ||
                                    formatOverviewDate(sub.submittedAt, language);
                                  return (
                                    <tr
                                      key={sub.id}
                                      className="transition-colors hover:bg-blue-50/35 dark:hover:bg-slate-800/50"
                                    >
                                      <td className="px-4 py-3 text-xs font-semibold text-slate-900 dark:text-slate-100">
                                        {sub.studentName}
                                      </td>
                                      <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                                        {sub.studentSbd || '—'}
                                        {sub.studentClass ? ` · ${sub.studentClass}` : ''}
                                      </td>
                                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                                        {sub.correctCount}/{sub.totalQuestions}
                                      </td>
                                      <td className="px-4 py-3 text-right font-mono text-sm font-bold text-blue-700 tabular-nums dark:text-blue-400">
                                        {formatScoreVi(sub.score10)}
                                      </td>
                                      <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                        {localizeAcademicRank(rank.label, language)}
                                      </td>
                                      <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                        {submittedLabel || '—'}
                                      </td>
                                      <td className="px-4 py-3 text-right">
                                        <div className="inline-flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => setSelectedAssignmentSubmissionDetail(sub)}
                                            className="cursor-pointer text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                                          >
                                            {tx('Xem bài', 'View')}
                                          </button>
                                          {canManageAsgSubs && onDeleteAssignmentSubmission && (
                                            <button
                                              type="button"
                                              onClick={() => onDeleteAssignmentSubmission(sub.id)}
                                              aria-label={tx('Xóa kết quả bài tập', 'Delete result')}
                                              className="cursor-pointer text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                                            >
                                              {tx('Xóa', 'Delete')}
                                            </button>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <>
                {canEditActiveClass && (
              <form
                onSubmit={(e) => handleCreateAssignmentSubmit(e, activeClassObj.id)}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    + {tx('Giao bài tập mới cho lớp', 'Assign new task to class')}
                  </p>
                  {asgQuestions.length > 0 && (
                    <span className="font-mono text-[11px] font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                      {asgQuestions.length} {tx('câu hỏi', 'questions')}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="space-y-1 sm:col-span-5">
                    <label
                      htmlFor="teacher-asg-title"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {tx('Tên bài tập', 'Assignment title')}
                    </label>
                    <input
                      id="teacher-asg-title"
                      type="text"
                      value={asgTitle}
                      onChange={(e) => {
                        setAsgTitle(e.target.value);
                        if (asgError) setAsgError(null);
                      }}
                      placeholder={tx('Nhập tên bài tập...', 'Assignment title...')}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-4">
                    <label
                      htmlFor="teacher-asg-due"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {tx('Chọn thời gian nộp bài', 'Submission deadline')}
                    </label>
                    <input
                      id="teacher-asg-due"
                      type="datetime-local"
                      value={asgDue}
                      onChange={(e) => setAsgDue(e.target.value)}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {asgDue
                        ? `${tx('Hạn nộp:', 'Due:')} ${formatScheduledDateTime(new Date(asgDue).toISOString(), language) || asgDue}`
                        : tx('Chọn ngày và giờ hạn nộp bài', 'Select due date and time')}
                    </p>
                  </div>

                  <div className="space-y-1 sm:col-span-3">
                    <label
                      htmlFor="teacher-asg-minutes"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {tx('Thời gian làm bài (phút)', 'Estimated time (min)')}
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="teacher-asg-minutes"
                        type="number"
                        min={5}
                        max={180}
                        value={asgMinutes}
                        onChange={(e) => setAsgMinutes(Number(e.target.value))}
                        placeholder={tx('Phút', 'Min')}
                        title={tx('Số phút dự kiến học sinh làm bài', 'Estimated minutes for students')}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-11 pl-3 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <span className="pointer-events-none absolute right-2.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        {tx('phút', 'min')}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {tx(
                        'Số phút dự kiến để hoàn thành bài tập',
                        'Estimated minutes to complete this task',
                      )}
                    </p>
                  </div>

                  <div className="space-y-1 sm:col-span-12">
                    <input
                      type="text"
                      value={asgDesc}
                      onChange={(e) => setAsgDesc(e.target.value)}
                      placeholder={tx('Mô tả / yêu cầu bài tập (tùy chọn)...', 'Assignment instructions (optional)...')}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      <strong className="font-semibold text-slate-700 dark:text-slate-300">
                        {tx('Số câu hỏi:', 'Question count:')}
                      </strong>{' '}
                      {asgQuestions.length > 0
                        ? tx(
                            `Đã có ${asgQuestions.length} câu hỏi; có thể chỉnh số câu học sinh cần làm ở mục "Số câu muốn cho làm bài" bên dưới.`,
                            `${asgQuestions.length} questions loaded; adjust how many students receive in the builder below.`,
                          )
                        : tx(
                            'Thêm câu hỏi bằng nút "Tạo câu hỏi" hoặc "Nhập Word / Excel" bên dưới để chọn số câu học sinh cần làm.',
                            'Use "New Question" or "Import Word / Excel" below to add questions and set how many students answer.',
                          )}
                    </p>
                  </div>
                </div>

                <AssignmentQuestionBuilder
                  embedded
                  subject={activeClassObj.subject ?? currentUser?.subject ?? 'toan'}
                  grade={activeClassObj.grade}
                  currentUser={currentUser}
                  questionBank={questions}
                  questions={asgQuestions}
                  questionCount={asgQuestionCount}
                  onChange={(next) => {
                    setAsgQuestions(next);
                    if (asgError) setAsgError(null);
                  }}
                  onQuestionCountChange={(nextCount) => {
                    setAsgQuestionCount(nextCount);
                  }}
                  onSuggestTitle={(suggested) => {
                    if (!asgTitle.trim()) {
                      setAsgTitle(suggested);
                    }
                  }}
                  trailingActionSlot={
                    <button
                      type="submit"
                      className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{tx('Giao bài tập', 'Create assignment')}</span>
                    </button>
                  }
                />

                {asgError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {asgError}
                  </p>
                )}
              </form>
            )}

            {activeClassAssignments.length === 0 ? (
              <div
                className={`group/empty classroom-empty-box rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20 ${
                  !isOverviewMode
                    ? 'flex flex-1 min-h-[260px] flex-col items-center justify-center'
                    : ''
                }`}
              >
                <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 text-amber-600 ring-1 ring-amber-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(245,158,11,0.22)] dark:from-amber-950/70 dark:to-orange-950/40 dark:text-amber-400 dark:ring-amber-800/60">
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
                    'Tạo bài tập mới ở biểu mẫu phía trên để giao cho học sinh trong lớp.',
                    'Create a new assignment above to assign tasks to students.',
                  )}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeClassAssignments.map((asg) => {
                  const canDeleteAsg = canTeacherEditResource(
                    asg,
                    currentUser,
                    editableClassIds,
                    asg.classId,
                  );
                  const asgSubs = nonAdminAssignmentSubmissions.filter(
                    (s) => s.assignmentId === asg.id,
                  );
                  const avgAsgScore =
                    asgSubs.length > 0
                      ? asgSubs.reduce((sum, s) => sum + s.score10, 0) / asgSubs.length
                      : 0;
                  return (
                    <div
                      key={asg.id}
                      className="-mx-3 flex flex-wrap items-start justify-between gap-3 rounded-xl px-3 py-4 transition-colors duration-150 first:pt-2 last:pb-2 hover:bg-slate-50/85 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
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
                          {' '}
                          ·{' '}
                          <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                            {asgSubs.length} {tx('bài nộp', 'submissions')}
                          </span>
                          {asgSubs.length > 0 && (
                            <>
                              {' '}
                              ·{' '}
                              <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                                {tx('TB', 'Avg')} {formatScoreVi(avgAsgScore)}
                              </span>
                            </>
                          )}
                        </p>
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
                        <button
                          type="button"
                          onClick={() => setSelectedResultAssignmentId(asg.id)}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950"
                        >
                          <BarChart3 className="h-3.5 w-3.5" />
                          <span>
                            {tx(
                              `Xem kết quả (${asgSubs.length})`,
                              `View Results (${asgSubs.length})`,
                            )}
                          </span>
                        </button>
                        {asg.questions && asg.questions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setPreviewAssignment(asg)}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>
                              {tx(
                                `Xem câu hỏi (${asg.questions.length})`,
                                `View Qs (${asg.questions.length})`,
                              )}
                            </span>
                          </button>
                        )}
                        {canDeleteAsg && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteConfirmTarget({
                                kind: 'assignment',
                                id: asg.id,
                                title: asg.title,
                              })
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{tx('Xóa', 'Delete')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
                    </>
                  );
                })()}
                </div>
              </div>
            </div>
            </div>
          </section>
        )}

        {/* Tab 5: Scores */}
        {(classRoomTab === 'scores' || classRoomTab === 'overview') && (
          <section
            className={`classroom-section-card classroom-stagger-5 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
              !isOverviewMode ? 'flex flex-1 flex-col' : ''
            }`}
          >
            <div
              aria-hidden="true"
              className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/80 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/40"
            />
            <div className="flex flex-col justify-between gap-3 px-6 pt-6 pb-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0057FF] ring-1 ring-blue-200/70 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                  <Award className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                      {tx('Bảng điểm', 'Grades')}
                    </h2>
                    {isScoresCollapsed && (
                      <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                        ({activeClassScoreExamGroups.length} {tx('bài thi', 'exams')} · {activeClassScoreStats.count})
                      </span>
                    )}
                  </div>
                  {!isScoresCollapsed && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {selectedScoreExamGroup
                        ? tx(
                            `Kết quả chi tiết bài thi "${selectedScoreExamGroup.examTitle}" (Mã phòng ${selectedScoreExamGroup.roomCode}).`,
                            `Detailed results for "${selectedScoreExamGroup.examTitle}" (Room ${selectedScoreExamGroup.roomCode}).`,
                          )
                        : tx(
                            'Chọn từng bài thi bên dưới để xem danh sách điểm và chi tiết bài làm của học sinh.',
                            'Select an exam below to view student scores and detailed submission results.',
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
                        {tx('Bài thi', 'Exams')}:{' '}
                        <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                          {activeClassScoreExamGroups.length}
                        </strong>
                      </span>
                    </div>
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
                  className={`border-t border-slate-200 dark:border-slate-800 ${
                    !isOverviewMode ? 'flex flex-1 flex-col' : ''
                  }`}
                >
                  {selectedScoreExamGroup ? (
                    <div className={!isOverviewMode ? 'flex flex-1 flex-col' : ''}>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setSelectedScoreExamId(null)}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:text-blue-300"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            <span>{tx('Danh sách bài thi', 'All exams')}</span>
                          </button>
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                              {selectedScoreExamGroup.examTitle}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              {localizeSubjectName(
                                selectedScoreExamGroup.subject,
                                getSubjectMeta(selectedScoreExamGroup.subject).name,
                                language,
                              )}{' '}
                              · {tx('Mã phòng', 'Room')}:{' '}
                              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                                {selectedScoreExamGroup.roomCode}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">
                            {tx('Bài nộp', 'Submissions')}:{' '}
                            <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                              {selectedScoreExamGroup.count}
                            </strong>
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {tx('TB', 'Avg')}:{' '}
                            <strong className="font-mono text-blue-700 tabular-nums dark:text-blue-400">
                              {selectedScoreExamGroup.count > 0
                                ? formatScoreVi(selectedScoreExamGroup.avg)
                                : '—'}
                            </strong>
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {tx('Cao nhất', 'Highest')}:{' '}
                            <strong className="font-mono text-emerald-700 tabular-nums dark:text-emerald-400">
                              {selectedScoreExamGroup.count > 0
                                ? formatScoreVi(selectedScoreExamGroup.best)
                                : '—'}
                            </strong>
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {tx('Đạt (≥5)', 'Pass')}:{' '}
                            <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                              {selectedScoreExamGroup.count > 0
                                ? `${selectedScoreExamGroup.passRate}%`
                                : '—'}
                            </strong>
                          </span>
                          {selectedScoreExamGroup.exam && onViewExamResults && (
                            <button
                              type="button"
                              onClick={() => onViewExamResults(selectedScoreExamGroup.examId)}
                              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                            >
                              <BarChart3 className="h-3.5 w-3.5" />
                              <span>{tx('Phân tích & Xuất PDF/Excel', 'Analytics & PDF/Excel')}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {selectedScoreExamGroup.submissions.length === 0 ? (
                        <div
                          className={`group/empty classroom-empty-box m-6 rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20 ${
                            !isOverviewMode
                              ? 'flex flex-1 min-h-[240px] flex-col items-center justify-center'
                              : ''
                          }`}
                        >
                          <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                            <Award className="h-5 w-5" />
                          </div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {tx(
                              'Chưa có học sinh nào nộp bài cho bài thi này.',
                              'No students have submitted this exam yet.',
                            )}
                          </p>
                          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            {tx(
                              'Kết quả của thí sinh sau khi hoàn thành bài thi sẽ hiển thị ngay tại đây.',
                              'Student scores will appear here automatically once they submit.',
                            )}
                          </p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                                <th className="px-6 py-3">{tx('SBD', 'ID')}</th>
                                <th className="px-6 py-3">{tx('Thí sinh', 'Student')}</th>
                                <th className="px-6 py-3">{tx('Mã đề', 'Code')}</th>
                                <th className="px-6 py-3 text-right">
                                  {(!selectedScoreExamGroup.exam ||
                                    selectedScoreExamGroup.exam.part3QuestionIds.length > 0 ||
                                    selectedScoreExamGroup.submissions.some(
                                      (s) => s.part3Total > 0,
                                    ))
                                    ? tx('Phần I / II / III', 'Part I / II / III')
                                    : tx('Phần I / II', 'Part I / II')}
                                </th>
                                <th className="px-6 py-3 text-right">{tx('Tổng điểm', 'Total')}</th>
                                <th className="px-6 py-3">{tx('Xếp loại', 'Rank')}</th>
                                <th className="px-6 py-3 text-right">{tx('Chi tiết', 'Details')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {selectedScoreExamGroup.submissions.map((sub) => {
                                const rank = classifyAcademicRankTT22(sub.totalScore);
                                const showPart3 =
                                  !selectedScoreExamGroup.exam ||
                                  selectedScoreExamGroup.exam.part3QuestionIds.length > 0 ||
                                  selectedScoreExamGroup.submissions.some(
                                    (s) => s.part3Total > 0,
                                  );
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
                                    <td className="px-6 py-3.5 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                                      {sub.variantCode}
                                    </td>
                                    <td className="px-6 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                                      {formatScoreVi(sub.part1Score)} /{' '}
                                      {formatScoreVi(sub.part2Score)}
                                      {showPart3 ? ` / ${formatScoreVi(sub.part3Score)}` : ''}
                                    </td>
                                    <td className="px-6 py-3.5 text-right font-mono text-sm font-bold text-blue-700 tabular-nums dark:text-blue-400">
                                      {formatScoreVi(sub.totalScore)}
                                    </td>
                                    <td className="px-6 py-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                      {localizeAcademicRank(rank.label, language)}
                                    </td>
                                    <td className="px-6 py-3.5 text-right">
                                      <span className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400">
                                        {tx('Xem bài', 'View')}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : activeClassScoreExamGroups.length === 0 ? (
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
                          'Chưa có bài thi nào trong lớp học này.',
                          'No exams in this class yet.',
                        )}
                      </p>
                      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {tx(
                          'Tạo bài thi trong mục Bài thi; sau khi học sinh làm bài, kết quả từng bài thi sẽ hiển thị tại đây.',
                          'Create an exam in the Exams tab; student results grouped by each exam will appear here.',
                        )}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 md:grid-cols-2">
                      {activeClassScoreExamGroups.map((group) => {
                        const subjMeta = getSubjectMeta(group.subject);
                        const subjLabel = localizeSubjectName(
                          group.subject,
                          subjMeta.name,
                          language,
                        );
                        const totalQ = group.exam
                          ? group.exam.part1QuestionIds.length +
                            group.exam.part2QuestionIds.length +
                            group.exam.part3QuestionIds.length
                          : null;

                        const canDeleteScoreGroup = group.exam
                          ? canTeacherEditResource(
                              group.exam,
                              currentUser,
                              editableClassIds,
                              group.exam.privateClassId,
                            )
                          : canEditActiveClass;
                        const hasDeleteAction =
                          canDeleteScoreGroup &&
                          ((group.submissions.length > 0 && Boolean(onDeleteSubmission)) ||
                            (Boolean(group.exam) && Boolean(onDeleteExam)));

                        return (
                          <div
                            key={group.examId}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedScoreExamId(group.examId)}
                            onKeyDown={(e) => {
                              if (
                                (e.key === 'Enter' || e.key === ' ') &&
                                e.target === e.currentTarget
                              ) {
                                e.preventDefault();
                                setSelectedScoreExamId(group.examId);
                              }
                            }}
                            className="group flex min-w-0 cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(0,87,255,0.16)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-blue-700/70 dark:hover:bg-slate-900/90"
                          >
                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                                    {subjLabel}
                                  </span>
                                  {group.exam && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>
                                        {localizeExamCategory(group.exam.category, language)}
                                      </span>
                                    </>
                                  )}
                                  {totalQ !== null && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums">
                                        {totalQ} {tx('câu', 'qs')}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                                  {tx('Mã phòng', 'Room')}: {group.roomCode}
                                </span>
                              </div>

                              <h3 className="mt-2 font-display text-base font-bold text-slate-900 transition-colors group-hover:text-blue-700 dark:text-slate-50 dark:group-hover:text-blue-400">
                                {group.examTitle}
                              </h3>

                              <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-slate-200/80 bg-white/80 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/70">
                                <div>
                                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                    {tx('Bài nộp', 'Submissions')}
                                  </span>
                                  <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                                    {group.count}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                    {tx('Điểm TB', 'Avg Score')}
                                  </span>
                                  <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                                    {group.count > 0 ? formatScoreVi(group.avg) : '—'}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                    {tx('Cao nhất', 'Highest')}
                                  </span>
                                  <span className="font-mono font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                                    {group.count > 0 ? formatScoreVi(group.best) : '—'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
                                <span>
                                  {group.count > 0
                                    ? tx('Bấm để xem kết quả bài thi', 'Click to view exam results')
                                    : tx('Chưa có bài nộp · Bấm để xem', 'No submissions yet · Click to view')}
                                </span>
                                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                              </span>
                              {hasDeleteAction && (
                                <button
                                  type="button"
                                  aria-label={tx('Xóa kết quả bài thi', 'Delete exam results')}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteConfirmTarget({
                                      kind: 'scoreExam',
                                      examId: group.examId,
                                      exam: group.exam,
                                      examTitle: group.examTitle,
                                      submissionIds: group.submissions.map((s) => s.id),
                                    });
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>{tx('Xóa', 'Delete')}</span>
                                </button>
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
          </section>
        )}

        {/* Tab 6: Schedule */}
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
                        'Nhấn “+ Thêm lịch” ở từng ngày để cập nhật thời khóa biểu; học sinh đã duyệt vào lớp sẽ xem ở chế độ chỉ đọc.',
                        'Click “+ Add slot” on any day to update the timetable; approved students view it in read-only mode.',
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
                    canEdit={canEditActiveClass}
                    currentUser={currentUser}
                    fillHeight={!isOverviewMode}
                    onAddSlot={onAddScheduleSlot}
                    onUpdateSlot={onUpdateScheduleSlot}
                    onDeleteSlot={onDeleteScheduleSlot}
                    emptyNotice={tx(
                      "Lớp học này chưa có lịch học tuần. Nhấn '+ Thêm lịch' để tạo.",
                      "No weekly schedule for this class yet. Click '+ Add slot' to create one.",
                    )}
                  />
                </div>
              </div>
            </div>
            </div>
          </section>
        )}

        {editClassModalOpen &&
          createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={tx('Thông tin lớp học', 'Class information')}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/75"
            onClick={() => setEditClassModalOpen(false)}
          >
            <div
              className="flex max-h-[90dvh] w-[95vw] sm:w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <Info className="h-5 w-5 text-blue-700 dark:text-blue-400" />
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                      {canEditActiveClass
                        ? tx('Chỉnh sửa thông tin lớp học', 'Edit class information')
                        : tx('Thông tin lớp học', 'Class information')}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {canEditActiveClass
                      ? tx(
                          'Cập nhật tên lớp, mã tham gia, môn học, khối/bậc học, mô tả và chế độ phê duyệt học sinh.',
                          'Update class name, join code, subject, grade level, description, and student approval mode.',
                        )
                      : tx(
                          'Thông tin chi tiết về lớp học (chế độ chỉ xem).',
                          'Detailed class information (read-only).',
                        )}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={tx('Đóng bảng thông tin lớp học', 'Close class info modal')}
                  onClick={() => setEditClassModalOpen(false)}
                  className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="overflow-y-auto p-6">
                {canEditActiveClass && onUpdatePrivateClass ? (
                  <form id="edit-class-info-modal-form" onSubmit={handleSaveClassInfoSubmit} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                      <div className="flex items-center gap-3">
                        <ClassAvatar
                          classId={activeClassObj.id}
                          className={editClassName || activeClassObj.name}
                          avatarUrl={editClassAvatarUrl || undefined}
                          size="md"
                          editable
                          editTitle={tx('Đổi ảnh đại diện lớp', 'Change class avatar')}
                          onEditClick={() => setAvatarModalState({ mode: 'edit_draft' })}
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {tx('Ảnh đại diện lớp học', 'Class Avatar')}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tx(
                              'Hiển thị trên thẻ lớp học của giáo viên và học sinh.',
                              'Shown on class cards for teachers and students.',
                            )}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAvatarModalState({ mode: 'edit_draft' })}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Camera className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                        <span>{tx('Đổi ảnh lớp', 'Change avatar')}</span>
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tx('Tên lớp học *', 'Class Name *')}
                      </label>
                      <input
                        type="text"
                        value={editClassName}
                        onChange={(e) => {
                          setEditClassName(e.target.value);
                          if (editClassError) setEditClassError(null);
                        }}
                        placeholder={tx(
                          'VD: Toán 12A2 — Luyện đề THPT 2025',
                          'e.g., Math 12A2 — 2025 Exam Prep',
                        )}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <label className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {tx('Mã lớp * (3 chữ hoa + 2 số)', 'Class Code * (3 letters + 2 digits)')}
                        </label>
                        <div className="mt-1 flex gap-1.5">
                          <input
                            type="text"
                            maxLength={9}
                            value={editClassCode}
                            onChange={(e) => {
                              setEditClassCode(sanitizeClassCodeInput(e.target.value));
                              if (editClassError) setEditClassError(null);
                            }}
                            placeholder="VD: 4T9KA"
                            className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs font-bold tracking-wider text-slate-900 uppercase focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            title={tx(
                              'Tạo mã lớp mới (trộn 3 chữ hoa + 2 số)',
                              'Generate a new class code (3 letters + 2 digits)',
                            )}
                            onClick={() => {
                              const otherCodes = new Set(
                                allPrivateClasses
                                  .filter((pc) => pc.id !== activeClassObj.id)
                                  .map((pc) => derivePrivateClassCode(pc)),
                              );
                              setEditClassCode(
                                suggestClassCode(
                                  editClassGrade,
                                  editClassSubject,
                                  editClassName,
                                  otherCodes,
                                  editClassCode,
                                ),
                              );
                              if (editClassError) setEditClassError(null);
                            }}
                            className="h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            {tx('Đổi mã', 'New code')}
                          </button>
                        </div>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {tx('Môn học *', 'Subject *')}
                        </label>
                        <SubjectSearchSelect
                          value={editClassSubject}
                          onChange={(nextSubj) => {
                            setEditClassSubject(nextSubj);
                            if (editClassError) setEditClassError(null);
                          }}
                          placeholder={tx('Tìm tên môn...', 'Search subject...')}
                          ariaLabel={tx(
                            'Tìm kiếm và chọn môn học cho lớp',
                            'Search and select class subject',
                          )}
                          currentUser={currentUser}
                          onOpenAdvancedAdd={() => setAddSubjectModalOpen(true)}
                          className="mt-1"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {tx('Khối / Bậc học', 'Grade / Level')}
                        </label>
                        <GradeInputControl
                          value={editClassGrade}
                          onChange={(nextGrade) => setEditClassGrade(nextGrade)}
                          ariaLabel={tx(
                            'Chọn hoặc nhập khối từ 1 đến 12, Đại học hoặc Cao đẳng',
                            'Select or enter grade 1-12, University, College, or Other',
                          )}
                          className="mt-1"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tx('Mô tả lớp học', 'Class Description')}
                      </label>
                      <textarea
                        rows={3}
                        value={editClassDesc}
                        onChange={(e) => setEditClassDesc(e.target.value)}
                        placeholder={tx(
                          'Nhập mô tả mục tiêu, nội dung ôn luyện hoặc lưu ý chung của lớp học...',
                          'Describe class goals, study focus, or general notes...',
                        )}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {tx(
                            'Phê duyệt học sinh trước khi vào lớp',
                            'Require teacher approval before joining',
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {editClassRequireApproval
                            ? tx(
                                'Học sinh nhập đúng mã lớp sẽ ở trạng thái chờ bạn duyệt.',
                                'Students entering the right code will wait for your approval.',
                              )
                            : tx(
                                'Học sinh nhập đúng mã lớp sẽ được vào lớp ngay lập tức.',
                                'Students entering the right code will join immediately.',
                              )}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={editClassRequireApproval}
                        onClick={() => setEditClassRequireApproval((v) => !v)}
                        className="inline-flex cursor-pointer items-center gap-2.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                            editClassRequireApproval
                              ? 'bg-[#0057FF]'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                              editClassRequireApproval ? 'translate-x-4.5' : 'translate-x-1'
                            }`}
                          />
                        </span>
                        <span>
                          {editClassRequireApproval
                            ? tx('Đang bật phê duyệt', 'Approval On')
                            : tx('Đang tắt phê duyệt', 'Approval Off')}
                        </span>
                      </button>
                    </div>

                    {editClassError && (
                      <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                        {editClassError}
                      </p>
                    )}
                  </form>
                ) : (
                  <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                      <dt className="font-semibold text-slate-500 dark:text-slate-400">
                        {tx('Tên lớp học', 'Class Name')}
                      </dt>
                      <dd className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeClassObj.name}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                      <dt className="font-semibold text-slate-500 dark:text-slate-400">
                        {tx('Mã lớp tham gia', 'Join Code')}
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-bold text-blue-700 dark:text-blue-400">
                        {classCode}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                      <dt className="font-semibold text-slate-500 dark:text-slate-400">
                        {tx('Môn học · Khối / Bậc học', 'Subject · Grade / Level')}
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {subjectName} · {localizeGradeText(formatGradeLabel(activeClassObj.grade), language)}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                      <dt className="font-semibold text-slate-500 dark:text-slate-400">
                        {tx('Chế độ phê duyệt', 'Approval Mode')}
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {approvalEnabled
                          ? tx('Cần giáo viên duyệt vào lớp', 'Teacher approval required')
                          : tx('Tự động vào lớp khi đúng mã', 'Auto-join with valid code')}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 sm:col-span-2 dark:border-slate-800 dark:bg-slate-950/40">
                      <dt className="font-semibold text-slate-500 dark:text-slate-400">
                        {tx('Mô tả lớp học', 'Class Description')}
                      </dt>
                      <dd className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                        {activeClassObj.description?.trim() ||
                          tx('Chưa có mô tả cho lớp học này.', 'No description provided.')}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditClassModalOpen(false)}
                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {canEditActiveClass && onUpdatePrivateClass
                    ? tx('Hủy', 'Cancel')
                    : tx('Đóng', 'Close')}
                </button>
                {canEditActiveClass && onUpdatePrivateClass && (
                  <button
                    type="submit"
                    form="edit-class-info-modal-form"
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{tx('Lưu thông tin lớp', 'Save class info')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
            document.body,
          )}

        {activeMaterial && (
          <TeacherMaterialReaderModal
            material={activeMaterial}
            onClose={() => setActiveMaterial(null)}
          />
        )}
        {previewAssignment && (
          <TeacherAssignmentQuestionsModal
            assignment={previewAssignment}
            onClose={() => setPreviewAssignment(null)}
          />
        )}
        {selectedAssignmentSubmissionDetail && (
          <TeacherAssignmentSubmissionModal
            submission={selectedAssignmentSubmissionDetail}
            assignment={
              activeClassAssignments.find(
                (a) => a.id === selectedAssignmentSubmissionDetail.assignmentId,
              ) ?? null
            }
            onClose={() => setSelectedAssignmentSubmissionDetail(null)}
          />
        )}
        <AddSubjectModal
          open={addSubjectModalOpen}
          onClose={() => setAddSubjectModalOpen(false)}
          currentUser={currentUser}
          onSubjectAdded={(created) => {
            setEditClassSubject(created.id);
            setAddSubjectModalOpen(false);
          }}
        />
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
        {shareModalNode}
        {avatarModalNode}
        {deleteConfirmModalNode}
        {deleteNoticeToastNode}

        {createExamModalOpen && (
          <ExamBuilderModal
            initialExam={editingClassExam}
            existingExams={exams}
            questions={questions}
            currentUser={currentUser}
            privateClasses={editableClasses.length > 0 ? editableClasses : privateClasses}
            defaultPrivate={false}
            defaultPrivateClassId={activeClassObj.id}
            defaultGrade={activeClassObj.grade}
            onAddQuestion={onAddQuestion}
            onUpdateQuestion={onUpdateQuestion}
            onImportQuestions={onImportQuestions}
            onRecordUploadedFiles={onRecordUploadedFiles}
            onClose={() => {
              setCreateExamModalOpen(false);
              setEditingClassExam(null);
            }}
            onSave={(savedExam) => {
              if (editingClassExam) {
                onUpdateExam?.(savedExam);
              } else {
                onAddExam?.(savedExam);
              }
              setCreateExamModalOpen(false);
              setEditingClassExam(null);
            }}
          />
        )}

        {confirmDeleteExam &&
          onDeleteExam &&
          createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={tx('Xác nhận xóa bài thi?', 'Confirm deleting exam?')}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs dark:bg-slate-950/75"
              onClick={() => setConfirmDeleteExam(null)}
            >
              <div
                className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                onClick={(e) => e.stopPropagation()}
              >
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                  {tx('Xác nhận xóa bài thi?', 'Confirm deleting exam?')}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {tx(
                    `Bài thi "${confirmDeleteExam.title}" sẽ bị xóa khỏi danh sách phòng thi. Lịch sử điểm đã nộp của thí sinh vẫn được giữ nguyên.`,
                    `Exam "${confirmDeleteExam.title}" will be removed from the exam list. Existing student submission scores will be preserved.`,
                  )}
                </p>
                <div className="mt-5 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteExam(null)}
                    className="cursor-pointer rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {tx('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const deletedTitle = confirmDeleteExam.title;
                      onDeleteExam(confirmDeleteExam.id);
                      if (editingClassExam?.id === confirmDeleteExam.id) {
                        setEditingClassExam(null);
                        setCreateExamModalOpen(false);
                      }
                      setConfirmDeleteExam(null);
                      setDeleteToastMessage(
                        tx(
                          `Đã xóa bài thi "${deletedTitle}".`,
                          `Deleted exam "${deletedTitle}".`,
                        ),
                      );
                    }}
                    className="cursor-pointer rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    {tx('Xóa bài thi', 'Delete Exam')}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )}
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-8">
      <MotionConfig reducedMotion="user">
        <div
          key={isOverviewPage ? `overview-${overviewResetNonce}` : `section-${activeSection}`}
          className="flex flex-1 flex-col gap-8"
        >
      {isOverviewPage && (
        <>
            {/* ================================================================= */}
            {/* MỤC 1: BẢNG TIN CÁC LỚP ĐANG GIẢNG DẠY                            */}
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
                          {tx('Bảng tin lớp học đang giảng dạy', 'Teaching Classes Feed')}
                        </h2>
                        {teacherOverviewFeedItems.length > 0 && (
                          <span className="font-mono text-xs font-semibold text-[#0057FF] tabular-nums dark:text-[#22D3EE]">
                            {teacherOverviewFeedItems.length} {tx('bài viết', 'posts')}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        {tx(
                          'Các thông báo và bài viết mới nhất trên bảng tin các lớp học bạn đang phụ trách.',
                          'Latest announcements and posts published across the classes you teach.',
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
                      <span>{tx('Quản lý Lớp học', 'Manage Classes')}</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                    </motion.button>
                  )}
                </div>

                {privateClasses.length === 0 ? (
                  <div className="group/empty classroom-empty-box mt-6 flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white px-6 py-12 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
                    <div className="classroom-empty-badge mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                      <GraduationCap className="h-5 w-5" />
                    </div>
                    <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {tx(
                        'Bạn chưa có lớp học nào đang giảng dạy',
                        'You have not created any classes yet',
                      )}
                    </p>
                    <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                      {tx(
                        'Hãy vào mục Lớp học để tạo lớp mới kèm mã lớp riêng, đăng thông báo và mời học sinh tham gia.',
                        'Go to Classes to create a new class with a join code, post announcements, and invite students.',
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
                ) : teacherOverviewFeedItems.length === 0 ? (
                  <div className="group/empty classroom-empty-box mt-6 flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white px-6 py-12 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
                    <div className="classroom-empty-badge mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                      <Newspaper className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {tx(
                        'Chưa có thông báo nào được đăng trên bảng tin các lớp học của bạn.',
                        'No announcements posted on your class feeds yet.',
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
                        <span>{tx('Mở Lớp học để đăng bài', 'Open Classes to Post')}</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                      </motion.button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="mt-4 -mx-3 min-h-0 max-h-[55dvh] flex-1 touch-pan-y divide-y divide-slate-100 overflow-y-auto md:max-h-[500px] md:overscroll-y-contain pr-1 dark:divide-slate-800/80">
                      <AnimatePresence initial={false}>
                        {(showAllFeedItems
                          ? teacherOverviewFeedItems
                          : teacherOverviewFeedItems.slice(0, 8)
                        ).map((item, idx) => {
                          const cls = classMap.get(item.classId);
                          const className = cls?.name ?? item.classId;
                          const classCode = cls ? derivePrivateClassCode(cls) : '';
                          const dateText = formatOverviewDate(item.createdAt, language);
                          const userKey = currentUser?.id ?? 'guest_teacher';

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
                                      onClick={() => {
                                        setActiveClassId(item.classId);
                                        setClassRoomTab('feed');
                                        window.scrollTo({ top: 0, behavior: 'smooth' });
                                      }}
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

                    {teacherOverviewFeedItems.length > 8 && (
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
                                  `Xem tất cả ${teacherOverviewFeedItems.length} tin lớp học`,
                                  `View all ${teacherOverviewFeedItems.length} class updates`,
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
        </>
      )}

      {/* ===================================================================== */}
      {/* MỤC 2 (TỔNG QUAN) / TRANG LỚP HỌC: LỚP HỌC                           */}
      {/* ===================================================================== */}
      {(isOverviewPage || isStandaloneClassesPage) && (
      <motion.section
        id={isOverviewPage ? 'portal-overview-classes' : 'portal-section-classes'}
        initial={isOverviewPage ? { opacity: 0, y: 14 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: isOverviewPage ? 0.06 : 0, ease: [0.22, 1, 0.36, 1] }}
        className={`classroom-section-card classroom-stagger-1 relative overflow-hidden scroll-mt-20 flex flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
          isStandaloneClassesPage ? 'flex-1' : ''
        }`}
      >
        <div
          aria-hidden="true"
          className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/80 via-[#06B6D4]/55 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/40"
        />
        <div className="flex flex-1 flex-col p-6">
        <div className="flex shrink-0 flex-col justify-between gap-3 border-b border-slate-200/85 pb-4 lg:flex-row lg:items-end dark:border-slate-800">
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
                  'Tạo lớp học mới kèm mã lớp riêng. Học sinh chỉ vào được khi nhập đúng mã lớp và được bạn duyệt trực tiếp tại đây.',
                  'Create a new class with a unique join code. Students can only enter after joining with the code and receiving approval.',
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <p className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
              {ownedClassesCount} {tx('lớp', 'classes')} ·{' '}
              {myApprovedRequests.length} {tx('học sinh', 'students')}
            </p>
            {currentUser ? (
              <button
                type="button"
                onClick={() => {
                  setCreateClassOpen((v) => !v);
                  setCreateClassError(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Plus className="h-4 w-4" />
                <span>
                  {createClassOpen
                    ? tx('Đóng biểu mẫu', 'Close form')
                    : tx('Tạo lớp học mới', 'Create new class')}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <LogIn className="h-4 w-4" />
                <span>
                  {tx('Đăng nhập Giáo viên để tạo lớp', 'Sign in as Teacher to create')}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Form Tạo lớp học mới */}
        {createClassOpen && currentUser && (
          <form
            onSubmit={handleCreateClassSubmit}
            className="mt-5 shrink-0 space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-5 dark:border-blue-900/60 dark:bg-blue-950/20"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                {tx(
                  `Tạo lớp học mới của giáo viên (${currentUser.fullName})`,
                  `Create new class (${currentUser.fullName})`,
                )}
              </h3>
              <button
                type="button"
                aria-label={tx('Đóng biểu mẫu', 'Close form')}
                onClick={() => setCreateClassOpen(false)}
                className="shrink-0 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12">
              <div className="md:col-span-7">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tx('Tên lớp học *', 'Class Name *')}
                </label>
                <input
                  type="text"
                  value={newClassName}
                  onChange={(e) => {
                    setNewClassName(e.target.value);
                    if (createClassError) setCreateClassError(null);
                  }}
                  placeholder={tx(
                    'VD: Toán 12A2 — Luyện đề THPT 2025',
                    'e.g., Math 12A2 — 2025 Exam Prep',
                  )}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="md:col-span-5">
                <label className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tx('Mã lớp * (3 chữ hoa + 2 số)', 'Class Code * (3 letters + 2 digits)')}
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    type="text"
                    maxLength={5}
                    value={newClassCode}
                    onChange={(e) => {
                      setNewClassCode(sanitizeClassCodeInput(e.target.value));
                      if (createClassError) setCreateClassError(null);
                    }}
                    placeholder="VD: 4T9KA"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs font-bold tracking-wider text-slate-900 uppercase dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    title={tx(
                      'Tạo mã lớp mới (trộn 3 chữ hoa + 2 số)',
                      'Generate new class code (3 letters + 2 digits)',
                    )}
                    onClick={() =>
                      setNewClassCode((prev) =>
                        suggestClassCode(
                          newClassGrade,
                          newClassSubject,
                          newClassName,
                          allClassCodesSet,
                          prev,
                        ),
                      )
                    }
                    className="h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {tx('Đổi mã', 'New code')}
                  </button>
                </div>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tx('Môn học', 'Subject')}
                </label>
                <SubjectSearchSelect
                  value={newClassSubject}
                  onChange={(nextSubj) => {
                    setNewClassSubject(nextSubj);
                    if (createClassError) setCreateClassError(null);
                  }}
                  placeholder={tx('Tìm tên môn...', 'Search subject...')}
                  ariaLabel={tx(
                    'Tìm kiếm và chọn môn học cho lớp',
                    'Search and select class subject',
                  )}
                  currentUser={currentUser}
                  onOpenAdvancedAdd={() => setAddSubjectModalOpen(true)}
                  className="mt-1"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tx('Khối / Bậc học', 'Grade / Level')}
                </label>
                <GradeInputControl
                  value={newClassGrade}
                  onChange={(nextGrade) => setNewClassGrade(nextGrade)}
                  ariaLabel={tx(
                    'Chọn hoặc nhập khối từ 1 đến 12, Đại học hoặc Cao đẳng',
                    'Select or enter grade 1-12, University, College, or Other',
                  )}
                  className="mt-1"
                />
              </div>

              <div className="md:col-span-6">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tx('Mô tả lớp học (tùy chọn)', 'Class description (optional)')}
                </label>
                <input
                  type="text"
                  value={newClassDesc}
                  onChange={(e) => setNewClassDesc(e.target.value)}
                  placeholder={tx(
                    'VD: Lớp ôn thi TN THPT theo cấu trúc 3 dạng thức 2025...',
                    'e.g., 2025 High School exam prep class...',
                  )}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {createClassError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {createClassError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2.5">
                <ClassAvatar
                  classId="new_class_draft"
                  className={newClassName || tx('Lớp học mới', 'New Class')}
                  avatarUrl={newClassAvatarUrl || undefined}
                  size="sm"
                  editable
                  editTitle={tx('Chọn ảnh đại diện lớp', 'Choose class avatar')}
                  onEditClick={() => setAvatarModalState({ mode: 'create_draft' })}
                />
                <button
                  type="button"
                  onClick={() => setAvatarModalState({ mode: 'create_draft' })}
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Camera className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                  <span>{tx('Chọn avt lớp', 'Class avatar')}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCreateClassOpen(false)}
                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {tx('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{tx('Lưu & Mở lớp học', 'Save & Open Class')}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Thanh tìm kiếm & bộ lọc lớp học của giáo viên */}
        {privateClasses.length > 0 && (
          <div className="mt-5 shrink-0 space-y-2.5">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  aria-label={tx(
                    'Tìm lớp học theo tên lớp, mã lớp hoặc môn học',
                    'Search your classes by name, code, or subject',
                  )}
                  value={classSearchInput}
                  onChange={(e) => setClassSearchInput(e.target.value)}
                  placeholder={tx(
                    'Tìm theo tên lớp, mã lớp hoặc môn học (hỗ trợ không dấu)...',
                    'Search by class name, code, or subject...',
                  )}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                {classSearchInput && (
                  <button
                    type="button"
                    aria-label={tx('Xóa từ khóa lọc lớp', 'Clear class filter')}
                    onClick={() => setClassSearchInput('')}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={tx('Lọc theo khối', 'Filter by grade')}
                  value={classGradeFilter}
                  onChange={(e) => setClassGradeFilter(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="all">{tx('Tất cả khối', 'All grades')}</option>
                  {ALLOWED_GRADES.map((g) => (
                    <option key={g} value={String(g)}>
                      {localizeGradeText(formatGradeLabel(g), language)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={tx('Lọc theo môn học', 'Filter by subject')}
                  value={classSubjectFilter}
                  onChange={(e) => setClassSubjectFilter(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="all">{tx('Tất cả môn học', 'All subjects')}</option>
                  {subjects.map((subj) => (
                    <option key={subj.id} value={subj.id}>
                      {localizeSubjectName(subj.id, subj.name, language)}
                    </option>
                  ))}
                </select>

                {(classSearchInput || classGradeFilter !== 'all' || classSubjectFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setClassSearchInput('');
                      setClassGradeFilter('all');
                      setClassSubjectFilter('all');
                    }}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{tx('Đặt lại', 'Reset')}</span>
                  </button>
                )}
              </div>
            </div>

            <p className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
              {filteredTeacherClasses.length} {tx('lớp học đang hiển thị', 'classes shown')}
            </p>
          </div>
        )}

        {/* Danh sách lớp học giáo viên đang quản lý */}
        {filteredTeacherClasses.length === 0 ? (
          <div className="group/empty classroom-empty-box mt-6 flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center hover:border-blue-300/90 hover:from-blue-50/40 hover:via-slate-50/30 hover:to-white hover:shadow-[0_6px_22px_-12px_rgba(0,87,255,0.18)] dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35 dark:hover:border-blue-700/70 dark:hover:from-blue-950/30 dark:hover:via-slate-950/20">
            <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs transition-[transform,box-shadow] duration-200 ease-out group-hover/empty:-translate-y-0.5 group-hover/empty:scale-105 group-hover/empty:shadow-[0_6px_16px_-4px_rgba(0,87,255,0.22)] dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
              <Users className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {currentUser
                ? tx(
                    'Bạn chưa có lớp học nào khớp bộ lọc.',
                    'No classes match your filter.',
                  )
                : tx(
                    'Đăng nhập tài khoản Giáo viên để tạo và quản lý lớp học.',
                    'Sign in as a Teacher to create and manage classes.',
                  )}
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {currentUser
                ? tx(
                    'Nhấn "Tạo lớp học mới" ở góc trên để tạo lớp và nhận mã lớp cấp cho học sinh.',
                    'Click "Create new class" above to create a class and get a join code for students.',
                  )
                : tx(
                    'Tài khoản giáo viên mẫu: giaovien@kythi2025.edu.vn / 123456.',
                    'Demo teacher account: giaovien@kythi2025.edu.vn / 123456.',
                  )}
            </p>
          </div>
        ) : (
          <div className="qb-scroll-area mt-5 grid max-h-[60dvh] md:max-h-[540px] grid-cols-1 gap-4 overflow-y-auto pr-1 md:grid-cols-2">
            {filteredTeacherClasses.map((pc) => {
              const code = derivePrivateClassCode(pc);
              const subjMeta = getSubjectMeta(pc.subject ?? 'toan');
              const subjectName = localizeSubjectName(subjMeta.id, subjMeta.name, language);
              const approvedCount = validJoinRequests.filter(
                (r) => r.classId === pc.id && r.status === 'approved',
              ).length;
              const pendingCount = validJoinRequests.filter(
                (r) => r.classId === pc.id && r.status === 'pending',
              ).length;
              const clsExamCount = exams.filter(
                (ex) => ex.privateClassId === pc.id,
              ).length;
              const clsMatCount = classMaterials.filter((m) => m.classId === pc.id).length;
              const clsAsgCount = classAssignments.filter(
                (a) => a.classId === pc.id,
              ).length;
              const canShareCls = canManageResourceSharing(pc, currentUser);
              const isOwnerOrAdminCls =
                isResourceOwner(pc, currentUser) || isAdminUser(currentUser);
              const sharePermCls = getTeacherSharePermission(pc, currentUser);
              const shareCountCls = pc.sharedWith?.length ?? 0;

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
                        <span aria-hidden="true">·</span>
                        {isOwnerOrAdminCls ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {shareCountCls > 0 ? (
                              <>
                                <Share2 className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                                <span className="text-blue-700 dark:text-blue-300">
                                  {tx('Đã chia sẻ', 'Shared')} ({shareCountCls}{' '}
                                  {tx('GV', 'teachers')})
                                </span>
                              </>
                            ) : (
                              <>
                                <Lock className="h-3 w-3" />
                                <span>{tx('Riêng tư', 'Private')}</span>
                              </>
                            )}
                          </span>
                        ) : sharePermCls ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                            <Share2 className="h-3 w-3" />
                            <span>
                              {tx('Chia sẻ bởi', 'Shared by')} {pc.ownerTeacherName} (
                              {sharePermCls === 'edit'
                                ? tx('Được sửa', 'Can edit')
                                : tx('Chỉ xem', 'View only')}
                              )
                            </span>
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(pc.id, code)}
                        title={tx('Sao chép mã lớp', 'Copy class code')}
                        className="inline-flex cursor-pointer items-center gap-1 font-mono font-bold text-blue-700 hover:underline tabular-nums dark:text-blue-400"
                      >
                        <Copy className="h-3 w-3" />
                        <span>
                          {copiedClassId === pc.id
                            ? tx('Đã chép', 'Copied')
                            : `${tx('Mã', 'Code')}: ${code}`}
                        </span>
                      </button>
                    </div>

                    <div className="mt-2.5 flex items-start gap-3.5">
                      <ClassAvatar
                        classId={pc.id}
                        className={pc.name}
                        avatarUrl={pc.avatarUrl}
                        size="md"
                        editable={
                          canTeacherEditResource(pc, currentUser) && Boolean(onUpdatePrivateClass)
                        }
                        editTitle={tx('Đổi ảnh đại diện lớp', 'Change class avatar')}
                        onEditClick={() =>
                          setAvatarModalState({ mode: 'class', item: pc })
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveClassId(pc.id);
                              setClassRoomTab('overview');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="cursor-pointer text-left transition-colors hover:text-blue-700 dark:hover:text-blue-400"
                          >
                            {pc.name}
                          </button>
                        </h3>

                        {pc.description && (
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {pc.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {approvedCount} {tx('học sinh', 'students')}
                      </span>
                      {pendingCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            {pendingCount} {tx('chờ duyệt', 'pending')}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        {clsExamCount} {tx('bài thi', 'exams')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {clsMatCount} {tx('tài liệu', 'materials')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {clsAsgCount} {tx('bài tập', 'assignments')}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveClassId(pc.id);
                          setClassRoomTab('overview');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <DoorOpen className="h-3.5 w-3.5" />
                        <span>{tx('Vào lớp học', 'Enter Class')}</span>
                      </button>

                      {canShareCls && onUpdatePrivateClass && (
                        <>
                          <button
                            type="button"
                            onClick={() => setShareModalTarget({ kind: 'class', item: pc })}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            <span>
                              {tx('Chia sẻ', 'Share')}
                              {shareCountCls > 0 ? ` (${shareCountCls})` : ''}
                            </span>
                          </button>

                          {shareCountCls > 0 &&
                            (confirmStopShareClassId === pc.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleStopShareClass(pc, 'all')}
                                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-amber-600 px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700"
                                >
                                  {tx('Xác nhận dừng', 'Confirm stop')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmStopShareClassId(null)}
                                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  {tx('Hủy', 'Cancel')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmStopShareClassId(pc.id)}
                                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
                              >
                                <Lock className="h-3.5 w-3.5" />
                                <span>{tx('Dừng chia sẻ', 'Stop sharing')}</span>
                              </button>
                            ))}
                        </>
                      )}
                    </div>

                    {!isOwnerOrAdminCls &&
                      sharePermCls &&
                      onUpdatePrivateClass &&
                      (confirmStopShareClassId === pc.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStopShareClass(pc, 'self')}
                            className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-red-600 px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                          >
                            {tx('Xác nhận dừng chia sẻ', 'Confirm stop sharing')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmStopShareClassId(null)}
                            className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            {tx('Hủy', 'Cancel')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmStopShareClassId(pc.id)}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          <span>{tx('Dừng chia sẻ', 'Stop sharing')}</span>
                        </button>
                      ))}

                    {canShareCls && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteConfirmTarget({ kind: 'class', item: pc })
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{tx('Xóa lớp', 'Delete class')}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        </div>
      </motion.section>
      )}

      {/* ===================================================================== */}
      {/* MỤC 3 (TỔNG QUAN) / TRANG LỊCH HỌC: LỊCH HỌC                         */}
      {/* ===================================================================== */}
      {(isOverviewPage || isStandaloneSchedulePage) && (
      <motion.section
        id={isOverviewPage ? 'portal-overview-schedule' : 'portal-section-schedule'}
        initial={isOverviewPage ? { opacity: 0, y: 14 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: isOverviewPage ? 0.12 : 0, ease: [0.22, 1, 0.36, 1] }}
        className={`classroom-section-card classroom-stagger-2 relative overflow-hidden scroll-mt-20 flex flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700 ${
          isStandaloneSchedulePage ? 'flex-1' : ''
        }`}
      >
        <div
          aria-hidden="true"
          className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#06B6D4]/80 via-[#0057FF]/45 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/35"
        />
        <div className="flex flex-1 flex-col p-6">
        <div className="mb-5 flex flex-col justify-between gap-2 border-b border-slate-200/85 pb-4 sm:flex-row sm:items-end dark:border-slate-800">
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
                  'Lịch giảng dạy tuần từ Thứ 2 đến Chủ nhật. Bạn có quyền thêm, sửa, xóa lịch học cho các lớp của mình.',
                  'Weekly teaching timetable (Mon–Sun). You can add, edit, or delete slots for your classes.',
                )}
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
            {tx('Quyền giáo viên · Chỉnh sửa trực tiếp', 'Teacher access · Direct editing')}
          </span>
        </div>

        <WeeklyCalendarSchedule
          slots={myClassSchedules}
          classes={privateClasses}
          canEdit={Boolean(
            currentUser && (editableClasses.length > 0 || privateClasses.length === 0),
          )}
          currentUser={currentUser}
          fillHeight={isStandaloneSchedulePage}
          onAddSlot={onAddScheduleSlot}
          onUpdateSlot={onUpdateScheduleSlot}
          onDeleteSlot={onDeleteScheduleSlot}
          emptyNotice={tx(
            "Chưa có lịch học nào cho các lớp của bạn. Nhấn '+ Thêm lịch' ở từng ngày để xếp lịch.",
            "No weekly schedule for your classes yet. Click '+ Add slot' on any day to create one.",
          )}
        />
        </div>
      </motion.section>
      )}
        </div>
      </MotionConfig>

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

      {activeMaterial && (
        <TeacherMaterialReaderModal
          material={activeMaterial}
          onClose={() => setActiveMaterial(null)}
        />
      )}

      <AddSubjectModal
        open={addSubjectModalOpen}
        onClose={() => setAddSubjectModalOpen(false)}
        currentUser={currentUser}
        onSubjectAdded={(created) => {
          setNewClassSubject(created.id);
          setNewClassCode((prev) =>
            suggestClassCode(
              newClassGrade,
              created.id,
              newClassName,
              allClassCodesSet,
              prev,
            ),
          );
          setAddSubjectModalOpen(false);
        }}
      />
      {shareModalNode}
      {avatarModalNode}
      {deleteConfirmModalNode}
      {deleteNoticeToastNode}
    </div>
  );
}

function TeacherMaterialReaderModal({
  material,
  onClose,
}: {
  material: ClassMaterial;
  onClose: () => void;
}) {
  const { language, tx } = useLanguage();
  const subjMeta = getSubjectMeta(material.subject);
  const subjName = localizeSubjectName(subjMeta.id, subjMeta.name, language);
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
              {subjName} · {material.category}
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

          <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
            {material.contentText}
          </pre>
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
            className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            {tx('Đóng', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}

function TeacherAssignmentQuestionsModal({
  assignment,
  onClose,
}: {
  assignment: ClassAssignment;
  onClose: () => void;
}) {
  const { tx } = useLanguage();
  const list = assignment.questions ?? [];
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
            <p className="text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
              {tx('Danh sách câu hỏi bài tập', 'Assignment Questions')} ·{' '}
              {assignment.questionCount && assignment.questionCount < list.length
                ? tx(
                    `Học sinh làm ${assignment.questionCount}/${list.length} câu`,
                    `Students complete ${assignment.questionCount}/${list.length} questions`,
                  )
                : `${list.length} ${tx('câu', 'questions')}`}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              {assignment.title}
            </h3>
          </div>
          <button
            type="button"
            aria-label={tx('Đóng xem trước', 'Close preview')}
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto p-6">
          {list.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                  {tx('Câu', 'Q')} {idx + 1}
                </span>
                <span>·</span>
                <span>
                  {q.type === 'multiple_choice'
                    ? tx('Trắc nghiệm', 'Multiple choice')
                    : q.type === 'true_false'
                      ? tx('Đúng / Sai', 'True / False')
                      : tx('Trả lời ngắn', 'Short answer')}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {q.prompt}
              </p>

              {q.type === 'multiple_choice' && q.options && (
                <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {q.options.map((opt, optIdx) => {
                    const isKey = q.correctOptionIndex === optIdx;
                    return (
                      <div
                        key={optIdx}
                        className={`rounded-lg border px-2.5 py-1.5 ${
                          isKey
                            ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-200'
                            : 'border-slate-200 bg-slate-50/50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                        }`}
                      >
                        <span className="mr-1.5 font-mono font-bold">
                          {OPTION_LETTERS[optIdx]}.
                        </span>
                        <span>{opt}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {q.type === 'true_false' && q.statements && (
                <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {q.statements.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <span className="min-w-0 flex-1 text-slate-800 dark:text-slate-200">
                        <strong>{st.id})</strong> {st.text}
                      </span>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-bold ${
                          st.isTrue
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {st.isTrue ? tx('Đúng', 'True') : tx('Sai', 'False')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {q.type === 'short_answer' && (
                <p className="mt-2 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {tx('Đáp án:', 'Answer:')} {q.shortAnswer}
                </p>
              )}

              {(() => {
                const displayExplanation =
                  q.type === 'true_false'
                    ? resolvePart2Explanation(q.statements, q.explanation)
                    : q.explanation;
                return displayExplanation ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                    <strong className="text-slate-800 dark:text-slate-200">
                      {tx('Lời giải:', 'Explanation:')}
                    </strong>{' '}
                    {displayExplanation}
                  </p>
                ) : null;
              })()}
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            {tx('Đóng', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}

function TeacherAssignmentSubmissionModal({
  submission,
  assignment,
  onClose,
}: {
  submission: AssignmentSubmission;
  assignment: ClassAssignment | null;
  onClose: () => void;
}) {
  const { language, tx } = useLanguage();
  const list =
    submission.questionsSnapshot && submission.questionsSnapshot.length > 0
      ? submission.questionsSnapshot
      : assignment?.questions ?? [];
  const p1 = submission.answers?.part1 ?? {};
  const p2 = submission.answers?.part2 ?? {};
  const p3 = submission.answers?.part3 ?? {};
  const submittedLabel =
    formatScheduledDateTime(submission.submittedAt, language) ||
    formatOverviewDate(submission.submittedAt, language);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={submission.studentName}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/75"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-[95vw] sm:w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
              {submission.studentName}
              {submission.studentSbd ? ` · SBD ${submission.studentSbd}` : ''}
              {submission.studentClass ? ` · ${submission.studentClass}` : ''}
              {submittedLabel ? ` · ${submittedLabel}` : ''}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              {assignment?.title ?? tx('Chi tiết bài làm', 'Assignment Submission')}
            </h3>
            <p className="mt-1 text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              {tx('Điểm:', 'Score:')} {formatScoreVi(submission.score10)}/10 ·{' '}
              {submission.correctCount}/{submission.totalQuestions} {tx('câu đúng', 'correct')}
            </p>
          </div>
          <button
            type="button"
            aria-label={tx('Đóng chi tiết bài làm', 'Close submission detail')}
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto p-6">
          {list.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                'Không có dữ liệu câu hỏi chi tiết cho lượt nộp này.',
                'No detailed question snapshot stored for this submission.',
              )}
            </p>
          ) : (
            list.map((q, idx) => {
              const chosenIdx = p1[q.id];
              const tfChosen = p2[q.id] ?? {};
              const shortVal = p3[q.id] ?? '';
              const shortOk = isShortAnswerCorrect(shortVal, q.shortAnswer, q.acceptedAnswers);

              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800"
                >
                  <p className="font-mono text-[11px] font-bold text-blue-700 tabular-nums dark:text-blue-400">
                    {tx('Câu', 'Q')} {idx + 1}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {q.prompt}
                  </p>

                  {q.type === 'multiple_choice' && q.options && (
                    <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {q.options.map((opt, optIdx) => {
                        const isKey = q.correctOptionIndex === optIdx;
                        const isChosen = chosenIdx === optIdx;
                        let cls =
                          'border-slate-200 bg-slate-50/50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300';
                        if (isKey) {
                          cls =
                            'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-200';
                        } else if (isChosen && !isKey) {
                          cls =
                            'border-red-400 bg-red-50 font-semibold text-red-800 dark:border-red-700 dark:bg-red-950/40 dark:text-red-300';
                        }
                        return (
                          <div key={optIdx} className={`rounded-lg border px-2.5 py-1.5 ${cls}`}>
                            <span className="mr-1.5 font-mono font-bold">
                              {OPTION_LETTERS[optIdx]}.
                            </span>
                            <span>{opt}</span>
                            {isChosen && (
                              <span className="ml-1.5 text-[10px] font-bold uppercase">
                                ({tx('HS chọn', 'Chosen')})
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'true_false' && q.statements && (
                    <div className="mt-2.5 space-y-1.5">
                      {q.statements.map((st) => {
                        const studentChoice = tfChosen[st.id];
                        const isRight = studentChoice === st.isTrue;
                        return (
                          <div
                            key={st.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950"
                          >
                            <span className="min-w-0 flex-1 text-slate-800 dark:text-slate-200">
                              <strong>{st.id})</strong> {st.text}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] tabular-nums">
                              <span
                                className={
                                  isRight
                                    ? 'font-bold text-emerald-700 dark:text-emerald-400'
                                    : 'font-bold text-rose-700 dark:text-rose-400'
                                }
                              >
                                {tx('HS:', 'Student:')}{' '}
                                {studentChoice === undefined
                                  ? '—'
                                  : studentChoice
                                    ? tx('Đúng', 'True')
                                    : tx('Sai', 'False')}
                              </span>
                              {' · '}
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                {tx('Đáp án:', 'Key:')}{' '}
                                {st.isTrue ? tx('Đúng', 'True') : tx('Sai', 'False')}
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'short_answer' && (
                    <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs">
                      <span
                        className={
                          shortOk
                            ? 'font-bold text-emerald-700 dark:text-emerald-400'
                            : 'font-bold text-rose-700 dark:text-rose-400'
                        }
                      >
                        {tx('HS trả lời:', 'Student answer:')} {shortVal || '—'}
                      </span>
                      {q.shortAnswer && (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {tx('Đáp án đúng:', 'Correct:')} {q.shortAnswer}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            {tx('Đóng', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
