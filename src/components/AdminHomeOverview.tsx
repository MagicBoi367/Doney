import {
  ArrowRight,
  CalendarDays,
  Check,
  ClipboardList,
  DoorOpen,
  GraduationCap,
  Newspaper,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { derivePrivateClassCode } from '../data/studentPortalData';
import type {
  ClassFeedPost,
  ClassJoinRequest,
  ClassScheduleSlot,
  Exam,
  ExamSubmission,
  FeedPostImage,
  FeedReactionKey,
  GradeLevel,
  Question,
  SubjectId,
  TeacherPrivateClass,
  UserAccount,
} from '../types/exam';
import { listAccountsSync, subscribeAccounts } from '../utils/authStore';
import {
  buildTeacherClassGroups,
  filterValidClasses,
  filterValidStudentJoinRequests,
} from '../utils/classManagement';
import {
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import { useRealtimeSyncState } from '../utils/realtimeClient';
import {
  ALLOWED_GRADES,
  formatGradeLabel,
  generateClassCode5,
} from '../utils/scoring2025';
import { useSubjects } from '../utils/subjectStore';
import { ClassAvatar } from './ClassAvatar';
import { FeedReactionBar } from './FeedReactionBar';
import { GradeInputControl } from './GradeInputControl';
import type { AppView } from './Header';
import type { StudentHomeSectionId } from './StudentHomeDashboard';
import { SubjectSearchSelect } from './SubjectSearchSelect';
import { WeeklyCalendarSchedule } from './WeeklyCalendarSchedule';
import { TeacherClassCards } from './classes/TeacherClassCards';

interface AdminHomeOverviewProps {
  currentUser: UserAccount | null;
  exams: Exam[];
  questions: Question[];
  submissions: ExamSubmission[];
  allPrivateClasses: TeacherPrivateClass[];
  classJoinRequests: ClassJoinRequest[];
  classSchedules: ClassScheduleSlot[];
  classFeedPosts: ClassFeedPost[];
  overviewResetNonce?: number;
  activeSection?: StudentHomeSectionId | null;
  requestedSection?: { sectionId: StudentHomeSectionId; nonce: number } | null;
  onAddPrivateClass?: (cls: TeacherPrivateClass) => { ok: boolean; error?: string } | void;
  onUpdatePrivateClass?: (cls: TeacherPrivateClass) => void;
  onDeletePrivateClass?: (id: string) => void;
  onAddClassFeedPost?: (post: ClassFeedPost) => void;
  onUpdateClassFeedPost?: (post: ClassFeedPost) => void;
  onDeleteClassFeedPost?: (id: string) => void;
  onToggleClassFeedPostReaction?: (
    postId: string,
    reaction: FeedReactionKey,
    userId: string,
  ) => void;
  onEnterClass?: (classId: string) => void;
  onReviewJoinRequest?: (requestId: string, decision: 'approved' | 'rejected') => void;
  onAddScheduleSlot?: (slot: ClassScheduleSlot) => void;
  onUpdateScheduleSlot?: (slot: ClassScheduleSlot) => void;
  onDeleteScheduleSlot?: (id: string) => void;
  onSelectExamToStart: (exam: Exam) => void;
  onOpenPrintableExam: (exam: Exam) => void;
  onNavigate: (view: AppView) => void;
  onCreateExam: () => void;
  onViewSubmission: (sub: ExamSubmission) => void;
}

function formatOverviewDateTime(iso: string, language: 'vi' | 'en'): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString(language === 'en' ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminHomeOverview({
  currentUser,
  exams,
  questions: _questions,
  submissions: _submissions,
  allPrivateClasses,
  classJoinRequests,
  classSchedules,
  classFeedPosts,
  overviewResetNonce = 0,
  activeSection = null,
  requestedSection,
  onAddPrivateClass,
  onUpdatePrivateClass,
  onDeletePrivateClass,
  onAddClassFeedPost,
  onUpdateClassFeedPost,
  onDeleteClassFeedPost,
  onToggleClassFeedPostReaction,
  onEnterClass,
  onReviewJoinRequest,
  onAddScheduleSlot,
  onUpdateScheduleSlot,
  onDeleteScheduleSlot,
  onSelectExamToStart: _onSelectExamToStart,
  onOpenPrintableExam: _onOpenPrintableExam,
  onNavigate,
  onCreateExam: _onCreateExam,
  onViewSubmission: _onViewSubmission,
}: AdminHomeOverviewProps) {
  const subjects = useSubjects();
  const { language, tx } = useLanguage();
  const { status: realtimeStatus, error: realtimeError, retry: retryRealtime } =
    useRealtimeSyncState();
  const [accounts, setAccounts] = useState<UserAccount[]>(() => listAccountsSync());
  useEffect(() => subscribeAccounts(setAccounts), []);

  const userKey = currentUser?.id ?? 'admin_guest';
  const [activeFeedLightboxImage, setActiveFeedLightboxImage] =
    useState<FeedPostImage | null>(null);
  const [feedSearchInput, setFeedSearchInput] = useState('');
  const [feedClassFilter, setFeedClassFilter] = useState<string>('all');
  const [feedPinnedOnly, setFeedPinnedOnly] = useState(false);
  const [classSearchInput, setClassSearchInput] = useState('');
  const [classGradeFilter, setClassGradeFilter] = useState<string>('all');
  const [classSubjectFilter, setClassSubjectFilter] = useState<string>('all');
  const [expandedTeacherIds, setExpandedTeacherIds] = useState<Set<string>>(() => new Set());
  const autoExpandedTeacherIdsRef = useRef<Set<string>>(new Set());

  // Admin feed announcement composer & inline editor
  const [feedComposerOpen, setFeedComposerOpen] = useState(false);
  const [feedClassId, setFeedClassId] = useState<string>('');
  const [feedTitle, setFeedTitle] = useState('');
  const [feedContent, setFeedContent] = useState('');
  const [feedPinned, setFeedPinned] = useState(false);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostTitle, setEditPostTitle] = useState('');
  const [editPostContent, setEditPostContent] = useState('');
  const [editPostPinned, setEditPostPinned] = useState(false);

  // Admin class create inline form
  const [createClassOpen, setCreateClassOpen] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassCode, setNewClassCode] = useState(() =>
    generateClassCode5({ grade: 12, subject: 'toan', name: '' }),
  );
  const [newClassSubject, setNewClassSubject] = useState<SubjectId>('toan');
  const [newClassGrade, setNewClassGrade] = useState<GradeLevel>(12);
  const [newClassOwnerId, setNewClassOwnerId] = useState<string>(currentUser?.id ?? '');
  const [newClassDesc, setNewClassDesc] = useState('');
  const [newClassRequireApproval, setNewClassRequireApproval] = useState(true);
  const [createClassError, setCreateClassError] = useState<string | null>(null);

  const isOverviewPage =
    activeSection !== 'classes' && activeSection !== 'schedule';
  const isStandaloneClassesPage = activeSection === 'classes';
  const isStandaloneSchedulePage = activeSection === 'schedule';

  useEffect(() => {
    if (!overviewResetNonce) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [overviewResetNonce]);

  useEffect(() => {
    if (!requestedSection) return;
    if (
      requestedSection.sectionId === 'classes' ||
      requestedSection.sectionId === 'schedule'
    ) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [requestedSection]);

  const staffAccounts = useMemo(
    () => accounts.filter((a) => a.role === 'teacher' || a.role === 'admin'),
    [accounts],
  );

  useEffect(() => {
    if (
      staffAccounts.length > 0 &&
      !staffAccounts.some((a) => a.id === newClassOwnerId)
    ) {
      setNewClassOwnerId(currentUser?.id ?? staffAccounts[0].id);
    }
  }, [currentUser?.id, newClassOwnerId, staffAccounts]);

  const validClasses = useMemo(
    () => filterValidClasses(allPrivateClasses, accounts),
    [accounts, allPrivateClasses],
  );

  const classMap = useMemo(
    () => new Map(validClasses.map((pc) => [pc.id, pc])),
    [validClasses],
  );

  const validClassIds = useMemo(
    () => new Set(validClasses.map((pc) => pc.id)),
    [validClasses],
  );

  const validJoinRequests = useMemo(
    () => filterValidStudentJoinRequests(classJoinRequests, accounts, validClassIds),
    [accounts, classJoinRequests, validClassIds],
  );

  const totalApprovedStudents = useMemo(
    () => validJoinRequests.filter((r) => r.status === 'approved').length,
    [validJoinRequests],
  );

  const teacherClassStats = useMemo(
    () =>
      buildTeacherClassGroups({
        classes: validClasses,
        accounts,
        joinRequests: validJoinRequests,
        exams,
        searchQuery: classSearchInput,
        gradeFilter: classGradeFilter,
        subjectFilter: classSubjectFilter,
        language,
      }),
    [
      accounts,
      classGradeFilter,
      classSearchInput,
      classSubjectFilter,
      exams,
      language,
      validClasses,
      validJoinRequests,
    ],
  );

  const matchedAutoExpandKey = useMemo(
    () => teacherClassStats.matchedTeacherIdsToAutoExpand.join('|'),
    [teacherClassStats.matchedTeacherIdsToAutoExpand],
  );

  useEffect(() => {
    const matchedIds = teacherClassStats.matchedTeacherIdsToAutoExpand;
    const prevAuto = autoExpandedTeacherIdsRef.current;

    if (!classSearchInput.trim()) {
      if (prevAuto.size > 0) {
        setExpandedTeacherIds((prev) => {
          const next = new Set(prev);
          for (const id of prevAuto) next.delete(id);
          return next;
        });
        autoExpandedTeacherIdsRef.current = new Set();
      }
      return;
    }

    const nextAuto = new Set(matchedIds);
    setExpandedTeacherIds((prev) => {
      const next = new Set(prev);
      for (const id of prevAuto) {
        if (!nextAuto.has(id)) next.delete(id);
      }
      for (const id of nextAuto) {
        next.add(id);
      }
      return next;
    });
    autoExpandedTeacherIdsRef.current = nextAuto;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classSearchInput, matchedAutoExpandKey]);

  const hasActiveClassFilters =
    Boolean(classSearchInput.trim()) ||
    classGradeFilter !== 'all' ||
    classSubjectFilter !== 'all';

  const allTeacherGroupsExpanded =
    teacherClassStats.groups.length > 0 &&
    teacherClassStats.groups.every((g) => expandedTeacherIds.has(g.teacher.id));

  const handleToggleAllTeachersExpand = () => {
    if (allTeacherGroupsExpanded) {
      setExpandedTeacherIds(new Set());
      autoExpandedTeacherIdsRef.current = new Set();
    } else {
      setExpandedTeacherIds(
        new Set(teacherClassStats.groups.map((g) => g.teacher.id)),
      );
    }
  };

  const handleToggleSingleTeacherExpand = (teacherId: string) => {
    setExpandedTeacherIds((prev) => {
      const next = new Set(prev);
      if (next.has(teacherId)) {
        next.delete(teacherId);
        autoExpandedTeacherIdsRef.current.delete(teacherId);
      } else {
        next.add(teacherId);
      }
      return next;
    });
  };

  const systemFeedItems = useMemo(() => {
    const items = classFeedPosts.map((post) => ({
      id: `admin_feed_${post.id}`,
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
  }, [classFeedPosts, tx]);

  const filteredFeedItems = useMemo(() => {
    const q = feedSearchInput.trim().toLowerCase();
    return systemFeedItems.filter((item) => {
      if (feedPinnedOnly && !item.pinned) return false;
      if (feedClassFilter !== 'all' && item.classId !== feedClassFilter) return false;
      if (!q) return true;
      const cls = classMap.get(item.classId);
      const className = (cls?.name ?? item.classId).toLowerCase();
      const classCode = cls ? derivePrivateClassCode(cls).toLowerCase() : '';
      return (
        item.title.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        (item.teacherName ?? '').toLowerCase().includes(q) ||
        className.includes(q) ||
        classCode.includes(q)
      );
    });
  }, [systemFeedItems, feedPinnedOnly, feedClassFilter, feedSearchInput, classMap]);

  const pendingJoinRequests = useMemo(
    () => validJoinRequests.filter((r) => r.status === 'pending'),
    [validJoinRequests],
  );

  const hasActiveFeedFilters =
    Boolean(feedSearchInput.trim()) || feedClassFilter !== 'all' || feedPinnedOnly;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <MotionConfig reducedMotion="user">
        <div
          key={isOverviewPage ? `overview-${overviewResetNonce}` : `section-${activeSection}`}
          className="flex flex-1 flex-col gap-6"
        >
          {isOverviewPage && (
            <div id="portal-overview-feed" className="scroll-mt-20 flex flex-col gap-5">
              {/* Header & Controls Card */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="classroom-section-card relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] dark:border-slate-800 dark:bg-slate-900/95 dark:shadow-none"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none h-1 w-full shrink-0 bg-gradient-to-r from-[#0057FF] via-[#06B6D4] to-amber-400"
                />
                <div className="p-4 sm:px-6 sm:py-5">
                  <div className="flex flex-col justify-between gap-4 border-b border-slate-200/85 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#0057FF] uppercase dark:text-[#22D3EE]">
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#0057FF] dark:bg-[#22D3EE]" />
                        {tx(
                          'Trung tâm Quản trị Hệ thống · Admin Control Panel',
                          'System Administration · Admin Control Panel',
                        )}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0057FF] to-[#06B6D4] text-white shadow-sm shadow-[#0057FF]/25">
                          <Newspaper className="h-4.5 w-4.5" />
                        </span>
                        <h2 className="font-display text-xl font-extrabold tracking-tight sm:text-2xl">
                          <span className="bg-gradient-to-r from-[#061844] via-[#0057FF] to-[#0284C7] bg-clip-text text-transparent dark:from-white dark:via-[#60A5FA] dark:to-[#22D3EE]">
                            {tx('Bảng tin toàn hệ thống', 'System-wide News Feed')}
                          </span>
                        </h2>
                        <span className="font-mono text-xs font-semibold text-[#0057FF] tabular-nums dark:text-[#22D3EE]">
                          {filteredFeedItems.length} / {systemFeedItems.length}{' '}
                          {tx('bài viết', 'posts')}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {onAddClassFeedPost && allPrivateClasses.length > 0 && (
                        <motion.button
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => {
                            setFeedClassId((prev) =>
                              prev && allPrivateClasses.some((c) => c.id === prev)
                                ? prev
                                : allPrivateClasses[0]?.id ?? '',
                            );
                            setFeedComposerOpen((v) => !v);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#0057FF] px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-[#0057FF]/20 transition-colors hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{tx('Đăng thông báo mới', 'New Announcement')}</span>
                        </motion.button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('admin')}
                        className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-amber-400 bg-gradient-to-r from-yellow-400 to-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm shadow-amber-500/20 transition-all duration-150 hover:-translate-y-0.5 hover:from-yellow-300 hover:to-amber-300 hover:shadow-md hover:shadow-amber-500/25 active:translate-y-0 dark:border-amber-400/80 dark:from-amber-400 dark:to-yellow-400 dark:text-slate-950 dark:hover:from-amber-300 dark:hover:to-yellow-300"
                      >
                        <ShieldCheck className="h-4 w-4 shrink-0 text-slate-950" />
                        <span>{tx('Quản trị Admin', 'Admin Console')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Filter & Search Bar */}
                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                    <div className="relative min-w-0 flex-1 sm:min-w-[240px]">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                      <input
                        type="text"
                        value={feedSearchInput}
                        onChange={(e) => setFeedSearchInput(e.target.value)}
                        aria-label={tx(
                          'Tìm kiếm bảng tin theo tiêu đề, nội dung, giáo viên hoặc lớp học',
                          'Search feed by title, content, author, or class',
                        )}
                        placeholder={tx(
                          'Tìm tiêu đề, nội dung, người đăng hoặc tên/mã lớp...',
                          'Search title, content, author, or class...',
                        )}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-slate-50/70 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:bg-slate-950"
                      />
                      {feedSearchInput && (
                        <button
                          type="button"
                          onClick={() => setFeedSearchInput('')}
                          aria-label={tx('Xóa từ khóa tìm kiếm', 'Clear search')}
                          className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <select
                      value={feedClassFilter}
                      onChange={(e) => setFeedClassFilter(e.target.value)}
                      aria-label={tx('Lọc bảng tin theo lớp học', 'Filter feed by class')}
                      className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none sm:w-56 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
                    >
                      <option value="all">
                        {tx('Tất cả lớp học', 'All classes')} ({allPrivateClasses.length})
                      </option>
                      {allPrivateClasses.map((pc) => (
                        <option key={pc.id} value={pc.id}>
                          {pc.name} ({derivePrivateClassCode(pc)})
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setFeedPinnedOnly((v) => !v)}
                      aria-pressed={feedPinnedOnly}
                      className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
                        feedPinnedOnly
                          ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-cyan-500/70 dark:bg-cyan-950/40 dark:text-cyan-300'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                      <span>{tx('Chỉ tin đã ghim', 'Pinned only')}</span>
                    </button>

                    {hasActiveFeedFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setFeedSearchInput('');
                          setFeedClassFilter('all');
                          setFeedPinnedOnly(false);
                        }}
                        className="inline-flex h-9 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>{tx('Xóa lọc', 'Reset')}</span>
                      </button>
                    )}
                  </div>

                  {/* Admin Feed Composer */}
                  <AnimatePresence initial={false}>
                    {feedComposerOpen && onAddClassFeedPost && allPrivateClasses.length > 0 && (
                      <motion.form
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18 }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const targetCls =
                            allPrivateClasses.find((c) => c.id === feedClassId) ??
                            allPrivateClasses[0];
                          if (!targetCls || !feedTitle.trim() || !feedContent.trim()) return;
                          onAddClassFeedPost({
                            id: `cfeed_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                            classId: targetCls.id,
                            title: feedTitle.trim(),
                            content: feedContent.trim(),
                            pinned: feedPinned,
                            ownerTeacherId: currentUser?.id ?? targetCls.ownerTeacherId,
                            ownerTeacherName:
                              currentUser?.fullName ?? targetCls.ownerTeacherName,
                            createdAt: new Date().toISOString(),
                          });
                          setFeedTitle('');
                          setFeedContent('');
                          setFeedPinned(false);
                          setFeedComposerOpen(false);
                        }}
                        className="mt-4 rounded-xl border border-blue-200/80 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20"
                      >
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {tx('Đăng thông báo mới lên bảng tin', 'Publish New Feed Announcement')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setFeedComposerOpen(false)}
                            className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <select
                            value={feedClassId}
                            onChange={(e) => setFeedClassId(e.target.value)}
                            aria-label={tx('Chọn lớp nhận thông báo', 'Select target class')}
                            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          >
                            {allPrivateClasses.map((pc) => (
                              <option key={pc.id} value={pc.id}>
                                {pc.name} ({derivePrivateClassCode(pc)})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            required
                            value={feedTitle}
                            onChange={(e) => setFeedTitle(e.target.value)}
                            placeholder={tx('Tiêu đề thông báo...', 'Announcement title...')}
                            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <textarea
                          required
                          rows={3}
                          value={feedContent}
                          onChange={(e) => setFeedContent(e.target.value)}
                          placeholder={tx('Nội dung chi tiết bài viết...', 'Announcement details...')}
                          className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={feedPinned}
                              onChange={(e) => setFeedPinned(e.target.checked)}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                            />
                            <span>{tx('Ghim lên đầu bảng tin', 'Pin to top of feed')}</span>
                          </label>
                          <button
                            type="submit"
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0057FF] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>{tx('Đăng ngay', 'Publish')}</span>
                          </button>
                        </div>
                      </motion.form>
                    )}
                  </AnimatePresence>
                </div>
              </motion.section>

              {/* Unbounded Full-Length Feed Stream */}
              {filteredFeedItems.length === 0 ? (
                <div className="group/empty classroom-empty-box flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-white px-6 py-12 text-center dark:border-slate-700/85 dark:bg-slate-900/60">
                  <div className="classroom-empty-badge mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 shadow-xs dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
                    <Newspaper className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {systemFeedItems.length === 0
                      ? tx(
                          'Chưa có bài viết bảng tin nào được tạo trên hệ thống.',
                          'No feed posts have been created on the platform yet.',
                        )
                      : tx(
                          'Không tìm thấy bài viết nào khớp với bộ lọc hiện tại.',
                          'No feed posts match your current filters.',
                        )}
                  </p>
                  <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
                    {systemFeedItems.length === 0
                      ? tx(
                          'Khi giáo viên hoặc quản trị viên đăng thông báo mới, toàn bộ bài viết sẽ hiển thị nối tiếp tại đây.',
                          'When teachers or admins publish new announcements, every post will appear sequentially here.',
                        )
                      : tx(
                          'Thử thay đổi từ khóa tìm kiếm, lớp học hoặc tắt chế độ chỉ xem tin đã ghim.',
                          'Try adjusting your search query, selected class, or pinned filter.',
                        )}
                  </p>
                  {hasActiveFeedFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setFeedSearchInput('');
                        setFeedClassFilter('all');
                        setFeedPinnedOnly(false);
                      }}
                      className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>{tx('Xóa bộ lọc', 'Clear filters')}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <AnimatePresence initial={false}>
                    {filteredFeedItems.map((item, idx) => {
                      const cls = classMap.get(item.classId);
                      const className = cls?.name ?? item.classId;
                      const classCode = cls ? derivePrivateClassCode(cls) : '';
                      const dateTimeText = formatOverviewDateTime(item.createdAt, language);
                      const isEditing = editingPostId === item.postId;

                      return (
                        <motion.article
                          key={item.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{
                            duration: 0.22,
                            delay: Math.min(idx * 0.025, 0.18),
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className={`group rounded-xl border bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors duration-150 sm:p-6 dark:bg-slate-900 dark:shadow-none ${
                            item.pinned
                              ? 'border-blue-200/90 hover:border-blue-300 dark:border-blue-900/70 dark:hover:border-blue-800'
                              : 'border-slate-200 hover:border-slate-300/90 dark:border-slate-800 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-start gap-4">
                            <div className="shrink-0 transition-transform duration-200 group-hover:scale-[1.03]">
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
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  {className}
                                </span>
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
                                      {tx('Người đăng:', 'By')}{' '}
                                      <strong className="font-semibold text-slate-700 dark:text-slate-200">
                                        {item.teacherName}
                                      </strong>
                                    </span>
                                  </>
                                )}
                                {dateTimeText && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums">{dateTimeText}</span>
                                  </>
                                )}
                              </div>

                              {isEditing && onUpdateClassFeedPost ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const orig = classFeedPosts.find(
                                      (p) => p.id === item.postId,
                                    );
                                    if (!orig || !editPostTitle.trim() || !editPostContent.trim()) {
                                      return;
                                    }
                                    onUpdateClassFeedPost({
                                      ...orig,
                                      title: editPostTitle.trim(),
                                      content: editPostContent.trim(),
                                      pinned: editPostPinned,
                                      updatedAt: new Date().toISOString(),
                                    });
                                    setEditingPostId(null);
                                  }}
                                  className="mt-3 space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20"
                                >
                                  <input
                                    type="text"
                                    required
                                    value={editPostTitle}
                                    onChange={(e) => setEditPostTitle(e.target.value)}
                                    placeholder={tx('Tiêu đề bài viết...', 'Post title...')}
                                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                  />
                                  <textarea
                                    required
                                    rows={4}
                                    value={editPostContent}
                                    onChange={(e) => setEditPostContent(e.target.value)}
                                    placeholder={tx('Nội dung chi tiết...', 'Post content...')}
                                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                  />
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                                      <input
                                        type="checkbox"
                                        checked={editPostPinned}
                                        onChange={(e) => setEditPostPinned(e.target.checked)}
                                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                                      />
                                      <span>{tx('Ghim lên đầu bảng tin', 'Pin to top')}</span>
                                    </label>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="submit"
                                        className="cursor-pointer rounded-lg bg-[#0057FF] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                                      >
                                        {tx('Lưu thay đổi', 'Save changes')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingPostId(null)}
                                        className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                      >
                                        {tx('Hủy', 'Cancel')}
                                      </button>
                                    </div>
                                  </div>
                                </form>
                              ) : (
                                <>
                                  <h3 className="mt-2 font-display text-lg font-bold text-slate-900 transition-colors group-hover:text-[#0057FF] dark:text-slate-50 dark:group-hover:text-[#22D3EE]">
                                    {item.title}
                                  </h3>
                                  {item.detail && (
                                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                                      {item.detail}
                                    </p>
                                  )}

                                  {item.images.length > 0 && (
                                    <div
                                      className={`mt-4 grid gap-3 ${
                                        item.images.length === 1
                                          ? 'max-w-2xl grid-cols-1'
                                          : 'max-w-3xl grid-cols-1 sm:grid-cols-2'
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
                                            className="max-h-96 w-full object-cover transition-transform duration-300 ease-out group-hover/img:scale-[1.02]"
                                          />
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </>
                              )}

                              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800/80">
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
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {onEnterClass && cls && (
                                    <button
                                      type="button"
                                      onClick={() => onEnterClass(cls.id)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-700 dark:hover:text-blue-300"
                                    >
                                      <DoorOpen className="h-3 w-3" />
                                      <span>{tx('Vào lớp', 'Open class')}</span>
                                    </button>
                                  )}
                                  {onUpdateClassFeedPost && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isEditing) {
                                          setEditingPostId(null);
                                          return;
                                        }
                                        setEditingPostId(item.postId);
                                        setEditPostTitle(item.title);
                                        setEditPostContent(item.detail);
                                        setEditPostPinned(Boolean(item.pinned));
                                      }}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-700 dark:hover:text-blue-300"
                                    >
                                      <Pencil className="h-3 w-3" />
                                      <span>{tx('Sửa', 'Edit')}</span>
                                    </button>
                                  )}
                                  {onUpdateClassFeedPost && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const orig = classFeedPosts.find(
                                          (p) => p.id === item.postId,
                                        );
                                        if (!orig) return;
                                        onUpdateClassFeedPost({
                                          ...orig,
                                          pinned: !orig.pinned,
                                          updatedAt: new Date().toISOString(),
                                        });
                                      }}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-amber-300 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-amber-700 dark:hover:text-amber-300"
                                    >
                                      <Pin className="h-3 w-3" />
                                      <span>{item.pinned ? tx('Bỏ ghim', 'Unpin') : tx('Ghim', 'Pin')}</span>
                                    </button>
                                  )}
                                  {onDeleteClassFeedPost &&
                                    (confirmDeletePostId === item.postId ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onDeleteClassFeedPost(item.postId);
                                            setConfirmDeletePostId(null);
                                          }}
                                          className="cursor-pointer rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                                        >
                                          {tx('Xóa', 'Delete')}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeletePostId(null)}
                                          className="cursor-pointer rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                        >
                                          {tx('Hủy', 'Cancel')}
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeletePostId(item.postId)}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        <span>{tx('Xóa', 'Delete')}</span>
                                      </button>
                                    ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        </motion.article>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* TRANG LỚP HỌC (KHI CHỌN "LỚP HỌC" TRÊN THANH ĐIỀU HƯỚNG)         */}
          {/* ================================================================= */}
          {isStandaloneClassesPage && (
          <motion.section
            id="portal-section-classes"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            className="classroom-section-card scroll-mt-20 relative flex flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900/95 dark:shadow-none dark:hover:border-slate-700"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none h-1 w-full shrink-0 bg-gradient-to-r from-[#0057FF] via-[#06B6D4] to-amber-400"
            />
            <div className="flex flex-1 flex-col p-4 sm:px-6 sm:py-5">
              <div className="flex shrink-0 flex-col justify-between gap-4 border-b border-slate-200/85 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
                <div className="min-w-0 flex-1">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#0057FF] uppercase dark:text-[#22D3EE]">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#0057FF] dark:bg-[#22D3EE]" />
                    {tx(
                      'Trung tâm Quản trị Hệ thống · Admin Control Panel',
                      'System Administration · Admin Control Panel',
                    )}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0057FF] to-[#06B6D4] text-white shadow-sm shadow-[#0057FF]/25">
                      <GraduationCap className="h-4.5 w-4.5" />
                    </span>
                    <h2 className="font-display text-xl font-extrabold tracking-tight sm:text-2xl">
                      <span className="bg-gradient-to-r from-[#061844] via-[#0057FF] to-[#0284C7] bg-clip-text text-transparent dark:from-white dark:via-[#60A5FA] dark:to-[#22D3EE]">
                        {tx('Lớp học', 'Classes')}
                      </span>
                    </h2>
                    <p className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                      {validClasses.length} {tx('lớp', 'classes')} ·{' '}
                      {totalApprovedStudents} {tx('học sinh', 'students')}
                      {pendingJoinRequests.length > 0
                        ? ` · ${pendingJoinRequests.length} ${tx('chờ duyệt', 'pending')}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                  {onAddPrivateClass && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreateClassError(null);
                        setCreateClassOpen((v) => !v);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#0057FF] px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-[#0057FF]/20 transition-colors hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{tx('Tạo lớp học', 'Create Class')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('admin')}
                    className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-amber-400 bg-gradient-to-r from-yellow-400 to-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm shadow-amber-500/20 transition-all duration-150 hover:-translate-y-0.5 hover:from-yellow-300 hover:to-amber-300 hover:shadow-md hover:shadow-amber-500/25 active:translate-y-0 dark:border-amber-400/80 dark:from-amber-400 dark:to-yellow-400 dark:text-slate-950 dark:hover:from-amber-300 dark:hover:to-yellow-300"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0 text-slate-950" />
                    <span>{tx('Quản trị Admin', 'Admin Console')}</span>
                  </button>
                </div>
              </div>

              <AnimatePresence initial={false}>
                {createClassOpen && onAddPrivateClass && (
                  <motion.form
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      setCreateClassError(null);
                      const cleanName = newClassName.trim();
                      const cleanCode = newClassCode.trim().toUpperCase();
                      if (!cleanName) {
                        setCreateClassError(tx('Vui lòng nhập tên lớp học.', 'Please enter a class name.'));
                        return;
                      }
                      if (!cleanCode) {
                        setCreateClassError(tx('Vui lòng nhập mã lớp.', 'Please enter a class code.'));
                        return;
                      }
                      const selectedOwner =
                        staffAccounts.find((a) => a.id === newClassOwnerId) ?? currentUser;
                      const res = onAddPrivateClass({
                        id: `pclass_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        classCode: cleanCode,
                        name: cleanName,
                        grade: newClassGrade,
                        subject: newClassSubject,
                        description: newClassDesc.trim() || undefined,
                        requireApproval: newClassRequireApproval,
                        ownerTeacherId: selectedOwner?.id ?? currentUser?.id ?? 'AD0001',
                        ownerTeacherName:
                          selectedOwner?.fullName ??
                          currentUser?.fullName ??
                          tx('Quản trị viên', 'Administrator'),
                        createdAt: new Date().toISOString(),
                      });
                      if (res && !res.ok) {
                        setCreateClassError(res.error ?? tx('Không thể tạo lớp học.', 'Could not create class.'));
                        return;
                      }
                      setNewClassName('');
                      setNewClassDesc('');
                      setNewClassCode(
                        generateClassCode5({
                          grade: newClassGrade,
                          subject: newClassSubject,
                          name: '',
                        }),
                      );
                      setCreateClassOpen(false);
                    }}
                    className="mt-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                        {tx('Tạo lớp học mới (Quyền Admin)', 'Create New Class (Admin)')}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setCreateClassOpen(false)}
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {createClassError && (
                      <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                        {createClassError}
                      </p>
                    )}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {tx('Tên lớp học', 'Class name')}
                        </label>
                        <input
                          type="text"
                          required
                          value={newClassName}
                          onChange={(e) => setNewClassName(e.target.value)}
                          placeholder={tx('VD: Toán 12A2 — Luyện đề', 'e.g., Math 12A2 — Practice')}
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {tx('Mã lớp', 'Class code')}
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            required
                            value={newClassCode}
                            onChange={(e) => setNewClassCode(e.target.value.toUpperCase())}
                            className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold uppercase text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            title={tx('Tạo mã ngẫu nhiên', 'Randomize code')}
                            onClick={() =>
                              setNewClassCode(
                                generateClassCode5({
                                  grade: newClassGrade,
                                  subject: newClassSubject,
                                  name: newClassName,
                                }),
                              )
                            }
                            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {tx('Khối lớp', 'Grade')}
                        </label>
                        <GradeInputControl
                          compact
                          value={newClassGrade}
                          onChange={setNewClassGrade}
                          className="w-full"
                        />
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {tx('Môn học', 'Subject')}
                        </label>
                        <SubjectSearchSelect
                          compact
                          value={newClassSubject}
                          onChange={(val) => setNewClassSubject((val || 'toan') as SubjectId)}
                          currentUser={currentUser}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {tx('Giáo viên phụ trách', 'Assigned Teacher')}
                        </label>
                        <select
                          value={newClassOwnerId}
                          onChange={(e) => setNewClassOwnerId(e.target.value)}
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          {staffAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.fullName} ({acc.role === 'admin' ? 'Admin' : 'GV'} · {acc.id})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {tx('Mô tả ngắn (tuỳ chọn)', 'Short description (optional)')}
                        </label>
                        <input
                          type="text"
                          value={newClassDesc}
                          onChange={(e) => setNewClassDesc(e.target.value)}
                          placeholder={tx('Mục tiêu hoặc lưu ý lớp học...', 'Class goals or notes...')}
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={newClassRequireApproval}
                          onChange={(e) => setNewClassRequireApproval(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        <span>{tx('Yêu cầu duyệt khi học sinh xin vào lớp', 'Require approval for student join requests')}</span>
                      </label>
                      <button
                        type="submit"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0057FF] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{tx('Xác nhận tạo lớp', 'Create Class')}</span>
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Search, Quick Filters, Totals & Bulk Toggle */}
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/35">
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="relative flex-1 lg:max-w-md">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      type="text"
                      aria-label={tx(
                        'Tìm theo tên giáo viên, tên lớp, mã lớp hoặc môn học',
                        'Search by teacher name, class name, code, or subject',
                      )}
                      value={classSearchInput}
                      onChange={(e) => setClassSearchInput(e.target.value)}
                      placeholder={tx(
                        'Tìm theo tên giáo viên, tên lớp, mã lớp hoặc môn học...',
                        'Search by teacher name, class name, code, or subject...',
                      )}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-8 pl-10 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    {classSearchInput && (
                      <button
                        type="button"
                        aria-label={tx('Xóa tìm kiếm', 'Clear search')}
                        onClick={() => setClassSearchInput('')}
                        className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={tx('Lọc theo khối', 'Filter by grade')}
                      value={classGradeFilter}
                      onChange={(e) => setClassGradeFilter(e.target.value)}
                      className="h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <option value="all">{tx('Tất cả khối', 'All grades')}</option>
                      {ALLOWED_GRADES.map((g) => (
                        <option key={String(g)} value={String(g)}>
                          {localizeGradeText(formatGradeLabel(g), language)}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={tx('Lọc theo môn học', 'Filter by subject')}
                      value={classSubjectFilter}
                      onChange={(e) => setClassSubjectFilter(e.target.value)}
                      className="h-9 max-w-[180px] cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <option value="all">{tx('Tất cả môn học', 'All subjects')}</option>
                      {subjects.map((subj) => (
                        <option key={subj.id} value={subj.id}>
                          {localizeSubjectName(subj.id, subj.name, language)}
                        </option>
                      ))}
                    </select>

                    {hasActiveClassFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setClassSearchInput('');
                          setClassGradeFilter('all');
                          setClassSubjectFilter('all');
                        }}
                        className="h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {tx('Xóa lọc', 'Reset')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/75 pt-2.5 text-xs dark:border-slate-800">
                  <p className="font-mono font-semibold text-slate-600 tabular-nums dark:text-slate-300">
                    <span className="text-[#0057FF] dark:text-[#22D3EE]">
                      {teacherClassStats.totalTeachers}
                    </span>{' '}
                    {tx('giáo viên', 'teachers')} ·{' '}
                    <span className="text-[#0057FF] dark:text-[#22D3EE]">
                      {teacherClassStats.totalClasses}
                    </span>{' '}
                    {tx('lớp đang hiển thị', 'classes shown')}
                  </p>

                  {teacherClassStats.groups.length > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleAllTeachersExpand}
                      className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {allTeacherGroupsExpanded
                        ? tx('Thu gọn tất cả', 'Collapse all')
                        : tx('Mở rộng tất cả', 'Expand all')}
                    </button>
                  )}
                </div>
              </div>

              {pendingJoinRequests.length > 0 && (
                <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/45 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ClipboardList className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                        {tx('Yêu cầu vào lớp chờ duyệt', 'Pending Join Requests')}
                      </h3>
                    </div>
                    <span className="font-mono text-xs font-bold text-amber-700 tabular-nums dark:text-amber-300">
                      {pendingJoinRequests.length} {tx('chờ duyệt', 'pending')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {pendingJoinRequests.map((req) => {
                      const cls = classMap.get(req.classId);
                      const classCode = cls ? derivePrivateClassCode(cls) : '';
                      return (
                        <div
                          key={req.id}
                          className="flex flex-col justify-between gap-2.5 rounded-lg border border-amber-200/80 bg-white p-3.5 dark:border-amber-900/50 dark:bg-slate-900"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-semibold text-[#0057FF] dark:text-[#22D3EE]">
                                {cls?.name ?? req.classId}
                              </span>
                              {classCode && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">{classCode}</span>
                                </>
                              )}
                              {req.studentSbd && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {tx('SBD', 'ID')} {req.studentSbd}
                                  </span>
                                </>
                              )}
                            </div>
                            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                              {req.studentName}
                            </p>
                          </div>
                          {onReviewJoinRequest && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onReviewJoinRequest(req.id, 'approved')}
                                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-[#0057FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>{tx('Duyệt vào lớp', 'Approve')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onReviewJoinRequest(req.id, 'rejected')}
                                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-red-300 hover:bg-red-50/70 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>{tx('Từ chối', 'Decline')}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <TeacherClassCards
                groups={teacherClassStats.groups}
                allClasses={validClasses}
                staffAccounts={staffAccounts}
                currentUser={currentUser}
                searchQuery={classSearchInput}
                expandedTeacherIds={expandedTeacherIds}
                isLoading={realtimeStatus === 'loading'}
                loadError={realtimeStatus === 'error' ? realtimeError : null}
                onRetryLoad={retryRealtime}
                hasActiveFilters={hasActiveClassFilters}
                onResetFilters={() => {
                  setClassSearchInput('');
                  setClassGradeFilter('all');
                  setClassSubjectFilter('all');
                }}
                onToggleTeacherExpand={handleToggleSingleTeacherExpand}
                onEnterClass={onEnterClass}
                onUpdatePrivateClass={onUpdatePrivateClass}
                onDeletePrivateClass={onDeletePrivateClass}
                onOpenExams={() => onNavigate('exam_manager')}
                onOpenCreateClass={
                  onAddPrivateClass
                    ? () => {
                        setCreateClassError(null);
                        setCreateClassOpen(true);
                      }
                    : undefined
                }
              />
            </div>
          </motion.section>
          )}

          {/* ================================================================= */}
          {/* TRANG LỊCH HỌC: LỊCH HỌC CÁC LỚP (Thứ 2 – Chủ nhật)               */}
          {/* ================================================================= */}
          {isStandaloneSchedulePage && (
          <motion.section
            id="portal-section-schedule"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="classroom-section-card relative flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900 dark:shadow-none"
          >
            <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-[#0057FF] ring-1 ring-cyan-200/70 dark:bg-cyan-500/15 dark:text-[#22D3EE] dark:ring-cyan-500/30">
                  <CalendarDays className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    {tx('Lịch học các lớp (Thứ 2 – Chủ nhật)', 'Class Weekly Schedule (Mon – Sun)')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      'Quản trị viên có quyền thêm, sửa hoặc xóa lịch học của tất cả lớp học trên hệ thống.',
                      'Administrators can add, edit, or delete schedules across all classes.',
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('exam_manager')}
                className="inline-flex cursor-pointer items-center gap-1.5 self-start whitespace-nowrap text-xs font-semibold text-blue-700 hover:underline sm:self-auto dark:text-blue-400"
              >
                <span>{tx('Quản lý lớp & Tài liệu lớp học', 'Manage Classes & Materials')}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <WeeklyCalendarSchedule
              slots={classSchedules}
              classes={allPrivateClasses}
              canEdit
              currentUser={currentUser}
              fillHeight
              onAddSlot={onAddScheduleSlot}
              onUpdateSlot={onUpdateScheduleSlot}
              onDeleteSlot={onDeleteScheduleSlot}
              emptyNotice={tx(
                "Chưa có lịch học nào trên hệ thống. Nhấn '+ Thêm lịch' ở từng ngày để xếp lịch.",
                "No weekly schedule entries yet. Click '+ Add slot' on any day to create one.",
              )}
            />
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
    </div>
  );
}
