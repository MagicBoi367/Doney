import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit3,
  FolderLock,
  Lock,
  LogIn,
  Play,
  Plus,
  Printer,
  Search,
  Share2,
  Trash2,
  Upload,
  UserX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { derivePrivateClassCode } from '../../data/studentPortalData';
import type {
  ClassAssignment,
  ClassMaterial,
  Exam,
  ExamSubmission,
  TeacherPrivateClass,
  UserAccount,
  UserRole,
} from '../../types/exam';
import { localizeGradeText, localizeSubjectName, useLanguage } from '../../utils/i18n';
import {
  canManageResourceSharing,
  canTeacherEditResource,
  formatGradeLabel,
  getSubjectMeta,
  getTeacherSharePermission,
  isAdminUser,
  isResourceOwner,
} from '../../utils/scoring2025';
import {
  highlightNormalizedViMatch,
  includesNormalizedVi,
  normalizeVietnameseSearch,
} from '../../utils/textSearch';

const TEACHERS_PAGE_SIZE = 20;

interface TeacherGroup {
  teacherId: string;
  teacherName: string;
  teacherRole: UserRole;
  avatarUrl?: string;
  classes: TeacherPrivateClass[];
  totalExamsCount: number;
  totalSubmissionsCount: number;
}

interface PrivateTeacherClassesSectionProps {
  currentUser: UserAccount | null;
  role?: UserRole;
  accounts: UserAccount[];
  privateClasses: TeacherPrivateClass[];
  exams: Exam[];
  submissions: ExamSubmission[];
  classMaterials: ClassMaterial[];
  classAssignments: ClassAssignment[];
  privateClassFilter: string;
  confirmStopShareClassId: string | null;
  ownedPrivateClassesCount: number;
  onSetPrivateClassFilter: (classId: string) => void;
  onSetVisibilityAll: () => void;
  onSetConfirmStopShareClassId: (classId: string | null) => void;
  onOpenCreateClass?: () => void;
  onEditClass: (pc: TeacherPrivateClass) => void;
  onUpdatePrivateClass?: (cls: TeacherPrivateClass) => void;
  onDeleteClass: (classId: string) => void;
  onShareClass: (pc: TeacherPrivateClass) => void;
  onManageClassContent: (pc: TeacherPrivateClass) => void;
  onAddExamForClass: (pc: TeacherPrivateClass) => void;
  onImportForClass?: (pc: TeacherPrivateClass) => void;
  onViewExamResultsModal: (exam: Exam, pc: TeacherPrivateClass) => void;
  onStartExam: (exam: Exam) => void;
  onPrintExam: (exam: Exam) => void;
  onEditExam: (exam: Exam) => void;
  onToggleExamStatus: (exam: Exam) => void;
  onShareExam: (exam: Exam) => void;
  onDeleteExam: (examId: string) => void;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

function getInitials(fullName: string): string {
  const cleaned = fullName.trim();
  if (!cleaned) return 'GV';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const first = parts[0].charAt(0);
  const last = parts[parts.length - 1].charAt(0);
  return `${first}${last}`.toUpperCase();
}

export function PrivateTeacherClassesSection({
  currentUser,
  role,
  accounts,
  privateClasses,
  exams,
  submissions,
  classMaterials,
  classAssignments,
  privateClassFilter,
  confirmStopShareClassId,
  ownedPrivateClassesCount,
  onSetPrivateClassFilter,
  onSetVisibilityAll,
  onSetConfirmStopShareClassId,
  onOpenCreateClass,
  onEditClass,
  onUpdatePrivateClass,
  onDeleteClass,
  onShareClass,
  onManageClassContent,
  onAddExamForClass,
  onImportForClass,
  onViewExamResultsModal,
  onStartExam,
  onPrintExam,
  onEditExam,
  onToggleExamStatus,
  onShareExam,
  onDeleteExam,
  onOpenAuth,
}: PrivateTeacherClassesSectionProps) {
  const { language, tx } = useLanguage();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [expandedTeacherIds, setExpandedTeacherIds] = useState<Record<string, boolean>>({});
  const [visibleTeachersLimit, setVisibleTeachersLimit] = useState(TEACHERS_PAGE_SIZE);

  const effectiveRole = currentUser?.role ?? role;
  const isStudent = effectiveRole === 'student';
  const isAdmin = isAdminUser(currentUser);

  // Debounce search input by 300ms
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset pagination when search query changes
  useEffect(() => {
    setVisibleTeachersLimit(TEACHERS_PAGE_SIZE);
  }, [debouncedSearch]);

  const accountMap = useMemo(
    () => new Map(accounts.map((acc) => [acc.id, acc])),
    [accounts],
  );

  const examsByClassId = useMemo(() => {
    const map = new Map<string, Exam[]>();
    for (const ex of exams) {
      if (!ex.privateClassId) continue;
      const arr = map.get(ex.privateClassId);
      if (arr) {
        arr.push(ex);
      } else {
        map.set(ex.privateClassId, [ex]);
      }
    }
    return map;
  }, [exams]);

  const submissionsCountByExamId = useMemo(() => {
    const map = new Map<string, number>();
    for (const sub of submissions) {
      map.set(sub.examId, (map.get(sub.examId) ?? 0) + 1);
    }
    return map;
  }, [submissions]);

  const existingStaffAccountIds = useMemo(() => {
    const ids = new Set(
      accounts
        .filter((acc) => acc.role === 'teacher' || acc.role === 'admin')
        .map((acc) => acc.id),
    );
    if (
      currentUser &&
      (currentUser.role === 'teacher' || currentUser.role === 'admin')
    ) {
      ids.add(currentUser.id);
    }
    return ids;
  }, [accounts, currentUser]);

  const visiblePrivateClasses = useMemo(() => {
    if (!currentUser) return [];
    const base = isAdmin
      ? privateClasses
      : privateClasses.filter(
          (pc) =>
            isResourceOwner(pc, currentUser) ||
            getTeacherSharePermission(pc, currentUser) !== null,
        );
    if (accounts.length === 0) return base;
    return base.filter((pc) => existingStaffAccountIds.has(pc.ownerTeacherId));
  }, [
    currentUser,
    isAdmin,
    privateClasses,
    accounts.length,
    existingStaffAccountIds,
  ]);

  const editableClassIds = useMemo(
    () =>
      new Set(
        visiblePrivateClasses
          .filter((pc) => canTeacherEditResource(pc, currentUser))
          .map((pc) => pc.id),
      ),
    [visiblePrivateClasses, currentUser],
  );

  const teacherGroups = useMemo<TeacherGroup[]>(() => {
    const grouped = new Map<string, TeacherPrivateClass[]>();
    for (const pc of visiblePrivateClasses) {
      const key = pc.ownerTeacherId || pc.ownerTeacherName || 'unknown';
      const list = grouped.get(key);
      if (list) {
        list.push(pc);
      } else {
        grouped.set(key, [pc]);
      }
    }

    const result: TeacherGroup[] = [];
    for (const [teacherId, classes] of grouped.entries()) {
      const acc = accountMap.get(teacherId);
      const teacherName =
        acc?.fullName?.trim() ||
        classes[0]?.ownerTeacherName?.trim() ||
        tx('Giáo viên', 'Teacher');
      const teacherRole: UserRole = acc?.role ?? 'teacher';

      let totalExamsCount = 0;
      let totalSubmissionsCount = 0;
      for (const pc of classes) {
        const clsExams = examsByClassId.get(pc.id) ?? [];
        totalExamsCount += clsExams.length;
        for (const ex of clsExams) {
          totalSubmissionsCount += submissionsCountByExamId.get(ex.id) ?? 0;
        }
      }

      result.push({
        teacherId,
        teacherName,
        teacherRole,
        avatarUrl: acc?.avatarUrl,
        classes,
        totalExamsCount,
        totalSubmissionsCount,
      });
    }

    // Put current user's group first, then sort alphabetically by Vietnamese name
    result.sort((a, b) => {
      if (currentUser) {
        if (a.teacherId === currentUser.id && b.teacherId !== currentUser.id) return -1;
        if (b.teacherId === currentUser.id && a.teacherId !== currentUser.id) return 1;
      }
      return a.teacherName.localeCompare(b.teacherName, 'vi', { sensitivity: 'base' });
    });

    return result;
  }, [
    visiblePrivateClasses,
    accountMap,
    examsByClassId,
    submissionsCountByExamId,
    currentUser,
    tx,
  ]);

  const normalizedQuery = useMemo(
    () => normalizeVietnameseSearch(debouncedSearch),
    [debouncedSearch],
  );

  interface FilteredTeacherResult {
    group: TeacherGroup;
    teacherMatched: boolean;
    matchedClassIds: Set<string>;
    matchedExamIds: Set<string>;
    shouldAutoExpand: boolean;
  }

  const filteredTeachers = useMemo<FilteredTeacherResult[]>(() => {
    if (!normalizedQuery) {
      return teacherGroups.map((group) => ({
        group,
        teacherMatched: false,
        matchedClassIds: new Set<string>(),
        matchedExamIds: new Set<string>(),
        shouldAutoExpand: false,
      }));
    }

    const out: FilteredTeacherResult[] = [];
    for (const group of teacherGroups) {
      const teacherMatched = includesNormalizedVi(group.teacherName, normalizedQuery);
      const matchedClassIds = new Set<string>();
      const matchedExamIds = new Set<string>();

      for (const pc of group.classes) {
        const classCode = derivePrivateClassCode(pc);
        if (
          includesNormalizedVi(classCode, normalizedQuery) ||
          includesNormalizedVi(pc.name, normalizedQuery)
        ) {
          matchedClassIds.add(pc.id);
        }
        const clsExams = examsByClassId.get(pc.id) ?? [];
        for (const ex of clsExams) {
          if (
            includesNormalizedVi(ex.roomCode, normalizedQuery) ||
            includesNormalizedVi(ex.title, normalizedQuery)
          ) {
            matchedExamIds.add(ex.id);
          }
        }
      }

      if (teacherMatched || matchedClassIds.size > 0 || matchedExamIds.size > 0) {
        out.push({
          group,
          teacherMatched,
          matchedClassIds,
          matchedExamIds,
          shouldAutoExpand: matchedClassIds.size > 0 || matchedExamIds.size > 0,
        });
      }
    }
    return out;
  }, [teacherGroups, normalizedQuery, examsByClassId]);

  // Auto-expand teachers whose exams or class codes match the active search query
  useEffect(() => {
    if (!normalizedQuery) return;
    setExpandedTeacherIds((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of filteredTeachers) {
        if (item.shouldAutoExpand && !next[item.group.teacherId]) {
          next[item.group.teacherId] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [normalizedQuery, filteredTeachers]);

  const totalMatchedExamsCount = useMemo(() => {
    if (!normalizedQuery) return 0;
    const seen = new Set<string>();
    for (const item of filteredTeachers) {
      for (const exId of item.matchedExamIds) {
        seen.add(exId);
      }
    }
    return seen.size;
  }, [filteredTeachers, normalizedQuery]);

  const displayedTeachers = useMemo(() => {
    if (filteredTeachers.length <= TEACHERS_PAGE_SIZE) {
      return filteredTeachers;
    }
    return filteredTeachers.slice(0, visibleTeachersLimit);
  }, [filteredTeachers, visibleTeachersLimit]);

  const totalPrivateExamsCount = useMemo(
    () =>
      teacherGroups.reduce((acc, g) => acc + g.totalExamsCount, 0),
    [teacherGroups],
  );

  // Students must never see this section
  if (isStudent) return null;

  const remainingTeachers = Math.max(
    0,
    filteredTeachers.length - displayedTeachers.length,
  );

  return (
    <section
      aria-label={tx('Lớp thi riêng của giáo viên', 'Teacher Private Classes')}
      className="mt-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FolderLock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
              {tx('Lớp thi riêng của giáo viên', 'Teacher Private Classes')}
            </h2>
            {currentUser && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                  {isAdmin
                    ? tx(
                        `${teacherGroups.length} giáo viên · ${visiblePrivateClasses.length} lớp riêng · ${totalPrivateExamsCount} đề thi`,
                        `${teacherGroups.length} teachers · ${visiblePrivateClasses.length} classes · ${totalPrivateExamsCount} exams`,
                      )
                    : `${currentUser.fullName} · ${ownedPrivateClassesCount} ${tx('lớp riêng', 'private classes')} · ${totalPrivateExamsCount} ${tx('đề thi', 'exams')}`}
                </span>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {isAdmin
              ? tx(
                  'Quản trị viên xem toàn bộ danh sách giáo viên, lớp thi riêng, đề thi và kết quả làm bài trên hệ thống.',
                  'Administrators can view all teachers, private classes, exams, and student results across the platform.',
                )
              : tx(
                  'Mọi đề thi thêm vào lớp thi riêng được khóa theo tài khoản giáo viên tạo: học sinh và các giáo viên khác sẽ không nhìn thấy nếu chưa được chia sẻ.',
                  'Exams added to a private class are restricted to the creator teacher account: students and other teachers cannot view them unless shared.',
                )}
          </p>
        </div>

        {!currentUser && onOpenAuth && (
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="inline-flex cursor-pointer items-center gap-1.5 self-start whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 sm:self-auto dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>{tx('Đăng nhập tài khoản Giáo viên', 'Sign In as Teacher')}</span>
          </button>
        )}
      </div>

      {/* Prominent Search Bar */}
      {currentUser && visiblePrivateClasses.length > 0 && (
        <div className="mt-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label={tx(
                'Tìm theo tên giáo viên hoặc mã đề thi',
                'Search by teacher name or exam code',
              )}
              placeholder={tx(
                'Tìm theo tên giáo viên hoặc mã đề thi...',
                'Search by teacher name or exam code...',
              )}
              className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50/70 pr-10 pl-10 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:bg-slate-950"
            />
            {searchInput && (
              <button
                type="button"
                aria-label={tx('Xóa tìm kiếm', 'Clear search')}
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {normalizedQuery && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <p className="tabular-nums">
                {tx('Tìm thấy', 'Found')}{' '}
                <strong className="font-semibold text-slate-900 dark:text-slate-100">
                  {filteredTeachers.length}
                </strong>{' '}
                {tx('giáo viên', 'teachers')}
                {totalMatchedExamsCount > 0 && (
                  <>
                    {' '}
                    ·{' '}
                    <strong className="font-semibold text-blue-700 dark:text-blue-400">
                      {totalMatchedExamsCount}
                    </strong>{' '}
                    {tx('đề thi khớp', 'matching exams')}
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                className="cursor-pointer font-semibold text-blue-700 hover:underline dark:text-blue-400"
              >
                {tx('Xóa tìm kiếm', 'Clear search')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Body States */}
      {!currentUser ? (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
          {language === 'en' ? (
            <>
              You are browsing in Guest mode. Please sign in with a{' '}
              <strong className="text-slate-900 dark:text-slate-100">Teacher</strong> account to
              create private classes and manage private exams.
            </>
          ) : (
            <>
              Bạn đang xem ở chế độ khách. Hãy đăng nhập bằng tài khoản{' '}
              <strong className="text-slate-900 dark:text-slate-100">Giáo viên</strong> để tạo
              lớp thi riêng và thêm đề thi bảo mật theo từng tài khoản giáo viên.
            </>
          )}
        </div>
      ) : visiblePrivateClasses.length === 0 ? (
        <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4 sm:flex-row sm:items-center dark:border-slate-700 dark:bg-slate-950/40">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isAdmin
              ? tx(
                  'Chưa có giáo viên nào tạo lớp thi riêng trên hệ thống.',
                  'No teachers have created any private classes on the platform yet.',
                )
              : language === 'en'
                ? `Account ${currentUser.fullName} has no private classes yet. Create your first class to organize private exams.`
                : `Tài khoản ${currentUser.fullName} chưa có lớp thi riêng nào. Hãy tạo lớp đầu tiên (VD: "12A1 - Nhóm Ôn HSG") để lưu trữ đề thi riêng của bạn.`}
          </p>
          {onOpenCreateClass && (
            <button
              type="button"
              onClick={onOpenCreateClass}
              className="cursor-pointer whitespace-nowrap shrink-0 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
            >
              {tx('+ Tạo lớp đầu tiên', '+ Create First Class')}
            </button>
          )}
        </div>
      ) : filteredTeachers.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-slate-700 dark:bg-slate-950/40">
          <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-100">
            {tx(
              'Không tìm thấy giáo viên hoặc mã đề phù hợp',
              'No matching teacher or exam code found',
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {tx(
              'Thử tìm theo tên không dấu, mã đề thi, mã lớp hoặc tên đề khác.',
              'Try searching by teacher name, exam code, class code, or exam title.',
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchInput('');
              setDebouncedSearch('');
            }}
            className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <X className="h-3.5 w-3.5" />
            <span>{tx('Xóa tìm kiếm', 'Clear search')}</span>
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {displayedTeachers.map(
            ({ group, matchedClassIds, matchedExamIds }) => {
              const isExpanded = Boolean(expandedTeacherIds[group.teacherId]);
              const initials = getInitials(group.teacherName);

              return (
                <div
                  key={group.teacherId}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 transition-colors dark:border-slate-800 dark:bg-slate-950/40"
                >
                  {/* Teacher Summary Card Header */}
                  <div className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 items-center gap-3.5">
                      {group.avatarUrl ? (
                        <img
                          src={group.avatarUrl}
                          alt={group.teacherName}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-700 font-display text-sm font-bold text-white dark:bg-blue-600"
                        >
                          {initials}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-50">
                            {highlightNormalizedViMatch(group.teacherName, debouncedSearch)}
                          </h3>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {group.teacherRole === 'admin'
                              ? tx('Quản trị viên', 'Administrator')
                              : tx('Giáo viên', 'Teacher')}
                          </span>
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                          <span>
                            <strong className="font-semibold text-slate-900 dark:text-slate-100">
                              {group.classes.length}
                            </strong>{' '}
                            {tx('lớp riêng', 'private classes')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            <strong className="font-semibold text-slate-900 dark:text-slate-100">
                              {group.totalExamsCount}
                            </strong>{' '}
                            {tx('đề thi', 'exams')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            <strong className="font-semibold text-blue-700 dark:text-blue-400">
                              {group.totalSubmissionsCount}
                            </strong>{' '}
                            {tx('bài thi đã nộp', 'submissions')}
                          </span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedTeacherIds((prev) => ({
                          ...prev,
                          [group.teacherId]: !prev[group.teacherId],
                        }))
                      }
                      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 self-start whitespace-nowrap shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors sm:self-auto ${
                        isExpanded
                          ? 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800 dark:border-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isExpanded
                          ? tx('Thu gọn', 'Collapse')
                          : tx('Xem chi tiết', 'View details')}
                      </span>
                    </button>
                  </div>

                  {/* Expanded Teacher Accordion Content (unbounded, flows naturally down page) */}
                  {isExpanded && (
                    <div
                      className={`grid grid-cols-1 gap-4 border-t border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900 ${
                        group.classes.length > 1 ? 'lg:grid-cols-2' : ''
                      }`}
                    >
                      {group.classes.map((pc) => {
                        const clsExams = examsByClassId.get(pc.id) ?? [];
                        const matCount = classMaterials.filter(
                          (m) => m.classId === pc.id,
                        ).length;
                        const assignCount = classAssignments.filter(
                          (a) => a.classId === pc.id,
                        ).length;
                        const classCode = derivePrivateClassCode(pc);
                        const subjectName = pc.subject
                          ? localizeSubjectName(
                              pc.subject,
                              getSubjectMeta(pc.subject).name,
                              language,
                            )
                          : null;

                        const isSelected = privateClassFilter === pc.id;
                        const isClassMatched = matchedClassIds.has(pc.id);
                        const canEditCls = canTeacherEditResource(pc, currentUser);
                        const canShareCls = canManageResourceSharing(pc, currentUser);
                        const isOwnerOrAdminCls =
                          isResourceOwner(pc, currentUser) || isAdmin;
                        const sharePermCls = getTeacherSharePermission(pc, currentUser);
                        const shareCountCls = pc.sharedWith?.length ?? 0;

                        return (
                          <div
                            key={pc.id}
                            className={`flex min-w-0 flex-col gap-3 rounded-lg border p-4 transition-colors ${
                              isSelected || isClassMatched
                                ? 'border-amber-400 bg-amber-50/40 dark:border-amber-600/80 dark:bg-amber-950/20'
                                : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/50'
                            }`}
                          >
                            {/* Class Header & Metadata */}
                            <div className="flex flex-col gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                                  <Lock className="h-3.5 w-3.5 shrink-0" />
                                  <span className="font-mono font-bold tabular-nums">
                                    {highlightNormalizedViMatch(classCode, debouncedSearch)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {localizeGradeText(
                                      formatGradeLabel(pc.grade),
                                      language,
                                    )}
                                  </span>
                                  {subjectName && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{subjectName}</span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span className="text-slate-600 tabular-nums dark:text-slate-400">
                                    {clsExams.length} {tx('đề thi', 'exams')} ·{' '}
                                    {matCount} {tx('tài liệu', 'materials')} ·{' '}
                                    {assignCount} {tx('bài tập', 'assignments')}
                                  </span>
                                </div>

                                <h4 className="mt-1 break-words font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-50">
                                  {highlightNormalizedViMatch(pc.name, debouncedSearch)}
                                </h4>

                                {pc.description && (
                                  <p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-400">
                                    {pc.description}
                                  </p>
                                )}

                                <p className="mt-1 text-[11px] font-medium">
                                  {isOwnerOrAdminCls ? (
                                    shareCountCls > 0 ? (
                                      <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300">
                                        <Share2 className="h-3 w-3" />
                                        <span>
                                          {tx(
                                            `Đã chia sẻ (${shareCountCls} GV)`,
                                            `Shared (${shareCountCls} teachers)`,
                                          )}
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                        <Lock className="h-3 w-3" />
                                        <span>{tx('Riêng tư', 'Private')}</span>
                                      </span>
                                    )
                                  ) : sharePermCls ? (
                                    <span className="inline-flex items-center gap-1 text-cyan-700 dark:text-cyan-300">
                                      <Share2 className="h-3 w-3" />
                                      <span>
                                        {tx(
                                          `Chia sẻ bởi ${pc.ownerTeacherName} (${sharePermCls === 'edit' ? 'Được sửa' : 'Chỉ xem'})`,
                                          `Shared by ${pc.ownerTeacherName} (${sharePermCls === 'edit' ? 'Can edit' : 'View only'})`,
                                        )}
                                      </span>
                                    </span>
                                  ) : null}
                                </p>
                              </div>

                              {/* Preserved Class Action Buttons */}
                              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2.5 dark:border-slate-800/80">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isSelected) {
                                      onSetPrivateClassFilter('all');
                                    } else {
                                      onSetPrivateClassFilter(pc.id);
                                      onSetVisibilityAll();
                                    }
                                  }}
                                  className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-semibold tabular-nums transition-colors ${
                                    isSelected
                                      ? 'bg-amber-600 text-white'
                                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {isSelected
                                    ? tx('Đang lọc lớp này', 'Filtering this class')
                                    : tx(`Xem đề (${clsExams.length})`, `View exams (${clsExams.length})`)}
                                </button>

                                {canEditCls && (
                                  <button
                                    type="button"
                                    onClick={() => onAddExamForClass(pc)}
                                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950"
                                  >
                                    <Plus className="h-3 w-3" />
                                    <span>{tx('Thêm đề', 'Add Exam')}</span>
                                  </button>
                                )}

                                {canEditCls && onImportForClass && (
                                  <button
                                    type="button"
                                    onClick={() => onImportForClass(pc)}
                                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    <Upload className="h-3 w-3" />
                                    <span>{tx('Nhập file', 'Import')}</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => onManageClassContent(pc)}
                                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950"
                                >
                                  <BookOpen className="h-3 w-3" />
                                  <span>{tx('Tài liệu · Bài tập · Lịch', 'Materials · Tasks · Schedule')}</span>
                                </button>

                                {canShareCls && onUpdatePrivateClass && (
                                  <button
                                    type="button"
                                    onClick={() => onShareClass(pc)}
                                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800/70 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-blue-950/40"
                                  >
                                    <Share2 className="h-3 w-3" />
                                    <span>{tx('Chia sẻ', 'Share')}</span>
                                  </button>
                                )}

                                {canShareCls && shareCountCls > 0 && onUpdatePrivateClass && (
                                  confirmStopShareClassId === pc.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onUpdatePrivateClass({ ...pc, sharedWith: [] });
                                          onSetConfirmStopShareClassId(null);
                                        }}
                                        className="cursor-pointer whitespace-nowrap rounded-md bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                                      >
                                        {tx('Xác nhận dừng', 'Confirm stop')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onSetConfirmStopShareClassId(null)}
                                        className="cursor-pointer whitespace-nowrap rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                      >
                                        {tx('Hủy', 'Cancel')}
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => onSetConfirmStopShareClassId(pc.id)}
                                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
                                    >
                                      <Lock className="h-3 w-3" />
                                      <span>{tx('Dừng chia sẻ', 'Stop sharing')}</span>
                                    </button>
                                  )
                                )}

                                {!isOwnerOrAdminCls &&
                                  sharePermCls &&
                                  currentUser &&
                                  onUpdatePrivateClass &&
                                  (confirmStopShareClassId === pc.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onUpdatePrivateClass({
                                            ...pc,
                                            sharedWith: (pc.sharedWith ?? []).filter(
                                              (g) => g.teacherId !== currentUser.id,
                                            ),
                                          });
                                          if (privateClassFilter === pc.id) {
                                            onSetPrivateClassFilter('all');
                                          }
                                          onSetConfirmStopShareClassId(null);
                                        }}
                                        className="cursor-pointer whitespace-nowrap rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                                      >
                                        {tx('Xác nhận dừng', 'Confirm stop')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onSetConfirmStopShareClassId(null)}
                                        className="cursor-pointer whitespace-nowrap rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                      >
                                        {tx('Hủy', 'Cancel')}
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => onSetConfirmStopShareClassId(pc.id)}
                                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                                    >
                                      <UserX className="h-3 w-3" />
                                      <span>{tx('Dừng chia sẻ', 'Stop sharing')}</span>
                                    </button>
                                  ))}

                                {canEditCls && onUpdatePrivateClass && (
                                  <button
                                    type="button"
                                    onClick={() => onEditClass(pc)}
                                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                    <span>{tx('Sửa', 'Edit')}</span>
                                  </button>
                                )}

                                {canShareCls && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteClass(pc.id)}
                                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>{tx('Xóa', 'Delete')}</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Exams List Inside Class (unbounded) */}
                            {clsExams.length === 0 ? (
                              <div
                                id={`private-class-exams-${pc.id}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3.5 py-3 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400"
                              >
                                <span>
                                  {tx(
                                    'Chưa có đề thi nào trong lớp này.',
                                    'No exams in this class yet.',
                                  )}
                                </span>
                                {canEditCls && (
                                  <button
                                    type="button"
                                    onClick={() => onAddExamForClass(pc)}
                                    className="cursor-pointer font-semibold text-blue-700 hover:underline dark:text-blue-400"
                                  >
                                    {tx('+ Thêm đề ngay', '+ Add exam')}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div
                                id={`private-class-exams-${pc.id}`}
                                className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
                              >
                                {clsExams.map((exam) => {
                                  const totalQ =
                                    exam.part1QuestionIds.length +
                                    exam.part2QuestionIds.length +
                                    exam.part3QuestionIds.length;
                                  const durationMins =
                                    exam.duration ?? exam.durationMinutes;
                                  const attemptsCount =
                                    submissionsCountByExamId.get(exam.id) ?? 0;
                                  const isExamMatched = matchedExamIds.has(exam.id);

                                  const canEditExam = canTeacherEditResource(
                                    exam,
                                    currentUser,
                                    editableClassIds,
                                    exam.privateClassId,
                                  );
                                  const canShareExam = canManageResourceSharing(
                                    exam,
                                    currentUser,
                                  );
                                  const canViewResults =
                                    isAdmin ||
                                    isResourceOwner(exam, currentUser) ||
                                    isResourceOwner(pc, currentUser);

                                  return (
                                    <div
                                      key={exam.id}
                                      className={`flex min-w-0 flex-col gap-2.5 p-3.5 transition-colors ${
                                        isExamMatched
                                          ? 'bg-amber-50/75 ring-1 ring-inset ring-amber-400 dark:bg-amber-950/30 dark:ring-amber-600/70'
                                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                                      }`}
                                    >
                                      <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                          <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                                            {highlightNormalizedViMatch(
                                              exam.roomCode,
                                              debouncedSearch,
                                            )}
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span
                                            className={`font-semibold ${
                                              exam.status === 'active'
                                                ? 'text-emerald-700 dark:text-emerald-400'
                                                : 'text-slate-500 dark:text-slate-400'
                                            }`}
                                          >
                                            {exam.status === 'active'
                                              ? tx('Đang mở', 'Open')
                                              : tx('Đã đóng', 'Closed')}
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span className="inline-flex items-center gap-1 tabular-nums">
                                            <Clock className="h-3 w-3" />
                                            <span>
                                              {durationMins} {tx('phút', 'min')}
                                            </span>
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span className="tabular-nums">
                                            {totalQ} {tx('câu', 'qs')}
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                                            {attemptsCount} {tx('học sinh đã nộp', 'submissions')}
                                          </span>
                                        </div>

                                        <p className="break-words font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                                          {highlightNormalizedViMatch(
                                            exam.title,
                                            debouncedSearch,
                                          )}
                                        </p>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {canViewResults && (
                                          <button
                                            type="button"
                                            onClick={() => onViewExamResultsModal(exam, pc)}
                                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950"
                                          >
                                            <BarChart3 className="h-3.5 w-3.5" />
                                            <span>{tx('Xem kết quả', 'View Results')}</span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => onPrintExam(exam)}
                                          className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                        >
                                          <Printer className="h-3 w-3" />
                                          <span>{tx('In đề', 'Print')}</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => onStartExam(exam)}
                                          className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md bg-blue-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                                        >
                                          <Play className="h-3 w-3" />
                                          <span>{tx('Thi thử', 'Preview')}</span>
                                        </button>

                                        {canEditExam && (
                                          <button
                                            type="button"
                                            onClick={() => onEditExam(exam)}
                                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                          >
                                            <Edit3 className="h-3 w-3" />
                                            <span>{tx('Sửa', 'Edit')}</span>
                                          </button>
                                        )}

                                        {canEditExam && (
                                          <button
                                            type="button"
                                            onClick={() => onToggleExamStatus(exam)}
                                            className="cursor-pointer whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                          >
                                            {exam.status === 'active'
                                              ? tx('Đóng phòng', 'Close')
                                              : tx('Mở phòng', 'Open')}
                                          </button>
                                        )}

                                        {canShareExam && (
                                          <button
                                            type="button"
                                            onClick={() => onShareExam(exam)}
                                            aria-label={tx(`Chia sẻ đề ${exam.title}`, `Share ${exam.title}`)}
                                            className="cursor-pointer rounded-md border border-slate-200 bg-white p-1.5 text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-blue-950/40"
                                          >
                                            <Share2 className="h-3.5 w-3.5" />
                                          </button>
                                        )}

                                        {canShareExam && (
                                          <button
                                            type="button"
                                            onClick={() => onDeleteExam(exam.id)}
                                            aria-label={tx(`Xóa đề ${exam.title}`, `Delete ${exam.title}`)}
                                            className="cursor-pointer rounded-md border border-slate-200 bg-white p-1.5 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            },
          )}

          {/* Load More Pagination when > 20 teachers */}
          {remainingTeachers > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  setVisibleTeachersLimit((prev) => prev + TEACHERS_PAGE_SIZE)
                }
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {tx(
                  `Tải thêm giáo viên (còn ${remainingTeachers})`,
                  `Load more teachers (${remainingTeachers} remaining)`,
                )}
              </button>
              <button
                type="button"
                onClick={() => setVisibleTeachersLimit(filteredTeachers.length)}
                className="cursor-pointer text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
              >
                {tx(`Hiển thị tất cả (${filteredTeachers.length})`, `Show all (${filteredTeachers.length})`)}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
