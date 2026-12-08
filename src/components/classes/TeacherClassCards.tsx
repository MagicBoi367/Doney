import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  DoorOpen,
  FileText,
  GraduationCap,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import type {
  GradeLevel,
  SubjectId,
  TeacherPrivateClass,
  UserAccount,
} from '../../types/exam';
import {
  canActorManageClass,
  getTeacherDisplayMeta,
  type TeacherClassGroup,
} from '../../utils/classManagement';
import { localizeGradeText, useLanguage } from '../../utils/i18n';
import {
  formatGradeLabel,
  isValidClassCode5,
  sanitizeClassCodeInput,
} from '../../utils/scoring2025';
import { highlightNormalizedViMatch } from '../../utils/textSearch';
import { ClassAvatar } from '../ClassAvatar';
import { GradeInputControl } from '../GradeInputControl';
import { SubjectSearchSelect } from '../SubjectSearchSelect';

interface TeacherClassCardsProps {
  groups: TeacherClassGroup[];
  allClasses: readonly TeacherPrivateClass[];
  staffAccounts?: readonly UserAccount[];
  currentUser: UserAccount | null;
  searchQuery: string;
  expandedTeacherIds: ReadonlySet<string>;
  isLoading?: boolean;
  loadError?: string | null;
  onRetryLoad?: () => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onToggleTeacherExpand: (teacherId: string) => void;
  onEnterClass?: (classId: string) => void;
  onUpdatePrivateClass?: (cls: TeacherPrivateClass) => void;
  onDeletePrivateClass?: (id: string) => void;
  onOpenExams?: (classId: string) => void;
  onOpenCreateClass?: () => void;
  showMaterialsAndAssignments?: boolean;
}

export function TeacherClassCards({
  groups,
  allClasses,
  staffAccounts = [],
  currentUser,
  searchQuery,
  expandedTeacherIds,
  isLoading = false,
  loadError = null,
  onRetryLoad,
  hasActiveFilters,
  onResetFilters,
  onToggleTeacherExpand,
  onEnterClass,
  onUpdatePrivateClass,
  onDeletePrivateClass,
  onOpenExams,
  onOpenCreateClass,
  showMaterialsAndAssignments = false,
}: TeacherClassCardsProps) {
  const { language, tx } = useLanguage();
  const [failedAvatarIds, setFailedAvatarIds] = useState<Set<string>>(() => new Set());

  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editClassName, setEditClassName] = useState('');
  const [editClassCode, setEditClassCode] = useState('');
  const [editClassSubject, setEditClassSubject] = useState<SubjectId>('toan');
  const [editClassGrade, setEditClassGrade] = useState<GradeLevel>(12);
  const [editClassDesc, setEditClassDesc] = useState('');
  const [editClassOwnerId, setEditClassOwnerId] = useState('');
  const [editClassRequireApproval, setEditClassRequireApproval] = useState(true);
  const [editClassError, setEditClassError] = useState<string | null>(null);
  const [confirmDeleteClassId, setConfirmDeleteClassId] = useState<string | null>(null);

  if (isLoading && groups.length === 0) {
    return (
      <div className="mt-5 space-y-4" aria-busy="true" aria-live="polite">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-4.5 w-4.5 animate-spin text-[#0057FF] dark:text-[#22D3EE]" />
          <span>
            {tx(
              'Đang tải danh sách giáo viên và lớp học...',
              'Loading teachers and classes...',
            )}
          </span>
        </div>
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="animate-pulse rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-4">
              <div className="h-11 w-11 rounded-full bg-slate-200 dark:bg-slate-800" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-64 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (loadError && groups.length === 0) {
    return (
      <div
        role="alert"
        className="mt-5 rounded-xl border border-red-200 bg-red-50/70 p-8 text-center dark:border-red-900/60 dark:bg-red-950/30"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-300">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="mt-3 font-display text-base font-bold text-slate-900 dark:text-slate-100">
          {tx('Không thể tải dữ liệu lớp học', 'Unable to load classes')}
        </p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-red-700 dark:text-red-300">
          {loadError}
        </p>
        {onRetryLoad && (
          <button
            type="button"
            onClick={onRetryLoad}
            className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{tx('Thử tải lại', 'Retry')}</span>
          </button>
        )}
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="group/empty classroom-empty-box mt-6 flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/90 bg-gradient-to-b from-slate-50/75 via-slate-50/40 to-white p-8 text-center dark:border-slate-700/85 dark:from-slate-950/45 dark:via-slate-950/20 dark:to-slate-900/35">
        <div className="classroom-empty-badge mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-cyan-50/70 text-[#0057FF] ring-1 ring-blue-200/75 dark:from-blue-950/70 dark:to-cyan-950/40 dark:text-[#22D3EE] dark:ring-blue-800/60">
          <GraduationCap className="h-5 w-5" />
        </div>
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {hasActiveFilters
            ? tx(
                'Không tìm thấy giáo viên hoặc lớp học phù hợp bộ lọc.',
                'No matching teachers or classes found.',
              )
            : tx(
                'Chưa có giáo viên nào đang phụ trách lớp học.',
                'No teachers currently managing any classes.',
              )}
        </p>
        <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {hasActiveFilters
            ? tx(
                'Thử điều chỉnh từ khóa tìm kiếm hoặc đặt lại bộ lọc khối và môn học.',
                'Try adjusting your search keywords or resetting the grade and subject filters.',
              )
            : tx(
                'Chỉ hiển thị những giáo viên đang hoạt động có ít nhất 1 lớp học trên hệ thống.',
                'Only active teachers with at least one class are displayed.',
              )}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {tx('Đặt lại bộ lọc', 'Reset filters')}
            </button>
          )}
          {onOpenCreateClass && (
            <button
              type="button"
              onClick={onOpenCreateClass}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0057FF] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{tx('Tạo lớp học', 'Create Class')}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const isAdmin = currentUser?.role === 'admin';

  return (
    <div className="mt-5 space-y-4">
      {groups.map((group) => {
        const { teacher, classes: teacherClasses } = group;
        const isExpanded = expandedTeacherIds.has(teacher.id);
        const meta = getTeacherDisplayMeta(teacher.fullName, teacher.role);
        const showAvatarImg =
          Boolean(teacher.avatarUrl) && !failedAvatarIds.has(teacher.id);

        return (
          <section
            key={teacher.id}
            aria-label={teacher.fullName}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700"
          >
            {/* Teacher Card Header */}
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => onToggleTeacherExpand(teacher.id)}
              className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                {showAvatarImg ? (
                  <img
                    src={teacher.avatarUrl}
                    alt={teacher.fullName}
                    loading="lazy"
                    onError={() =>
                      setFailedAvatarIds((prev) => {
                        const next = new Set(prev);
                        next.add(teacher.id);
                        return next;
                      })
                    }
                    className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0057FF]/12 to-[#22D3EE]/15 font-display text-sm font-bold text-[#0057FF] ring-1 ring-blue-200/80 dark:from-[#0057FF]/25 dark:to-[#22D3EE]/20 dark:text-[#22D3EE] dark:ring-blue-500/30">
                    {meta.initials}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-slate-50">
                      {searchQuery
                        ? highlightNormalizedViMatch(teacher.fullName, searchQuery)
                        : teacher.fullName}
                    </h3>
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        teacher.role === 'admin'
                          ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/60'
                          : 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/80 dark:bg-blue-950/50 dark:text-blue-300 dark:ring-blue-800/60'
                      }`}
                    >
                      {language === 'en' ? meta.roleTitleEn : meta.roleTitleVi}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                      <GraduationCap className="h-3.5 w-3.5 text-[#0057FF] dark:text-[#22D3EE]" />
                      {group.totalClasses} {tx('lớp phụ trách', 'classes')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {group.totalStudents} {tx('học sinh', 'students')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5 text-slate-400" />
                      {group.totalExams} {tx('đề thi', 'exams')}
                    </span>
                    {group.totalPending > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-amber-700 dark:text-amber-400">
                          {group.totalPending} {tx('chờ duyệt', 'pending')}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition-colors dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {/* Expanded Scrollable Class List */}
            {isExpanded && (
              <div className="qb-scroll-area max-h-[60dvh] md:max-h-[450px] touch-pan-y overflow-y-auto border-t border-slate-200/85 bg-slate-50/40 p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-950/30">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {teacherClasses.map((item) => {
                    const { classItem: pc, classCode: code, subjectName: subjName } = item;
                    const canManage = canActorManageClass(currentUser, pc);
                    const isEditing = editingClassId === pc.id;
                    const isConfirmDelete = confirmDeleteClassId === pc.id;

                    return (
                      <article
                        key={pc.id}
                        className={`flex min-w-0 flex-col justify-between rounded-xl border p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color] duration-200 ${
                          item.isMatched
                            ? 'border-amber-300 bg-amber-50/55 ring-1 ring-amber-200/80 dark:border-amber-700/70 dark:bg-amber-950/25 dark:ring-amber-700/40'
                            : 'border-slate-200 bg-white hover:border-blue-200/90 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {searchQuery
                                  ? highlightNormalizedViMatch(subjName, searchQuery)
                                  : subjName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {localizeGradeText(formatGradeLabel(pc.grade), language)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-[11px]">
                                {pc.requireApproval !== false ? (
                                  <>
                                    <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                                    <span>{tx('Cần duyệt', 'Approval')}</span>
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                    <span>{tx('Tự động', 'Auto-join')}</span>
                                  </>
                                )}
                              </span>
                            </div>
                            <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                              {tx('Mã lớp', 'Code')}:{' '}
                              {searchQuery
                                ? highlightNormalizedViMatch(code, searchQuery)
                                : code}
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
                              <h4 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                                {searchQuery
                                  ? highlightNormalizedViMatch(pc.name, searchQuery)
                                  : pc.name}
                              </h4>
                              {pc.description && (
                                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                  {pc.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                              <Users className="h-3.5 w-3.5" />
                              {item.studentCount} {tx('học sinh', 'students')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <BookOpen className="h-3.5 w-3.5" />
                              {item.examCount} {tx('đề thi', 'exams')}
                            </span>
                            {showMaterialsAndAssignments && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {item.materialCount} {tx('tài liệu', 'materials')}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {item.assignmentCount} {tx('bài tập', 'assignments')}
                                </span>
                              </>
                            )}
                            {item.pendingCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-amber-700 dark:text-amber-400">
                                  {item.pendingCount} {tx('chờ duyệt', 'pending')}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {isEditing && canManage && onUpdatePrivateClass && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              setEditClassError(null);
                              const cleanName = editClassName.trim();
                              const cleanCode = sanitizeClassCodeInput(editClassCode) || editClassCode.trim().toUpperCase();
                              if (cleanName.length < 2) {
                                setEditClassError(
                                  tx(
                                    'Tên lớp phải có ít nhất 2 ký tự.',
                                    'Class name must be at least 2 characters.',
                                  ),
                                );
                                return;
                              }
                              const origCode = derivePrivateClassCodeLocal(pc);
                              if (cleanCode !== origCode && !isValidClassCode5(cleanCode)) {
                                setEditClassError(
                                  tx(
                                    'Mã lớp mới phải gồm 5 ký tự (3 chữ hoa + 2 số), VD: 4T9KA.',
                                    'New class code must be 5 chars (3 letters + 2 digits), e.g., 4T9KA.',
                                  ),
                                );
                                return;
                              }
                              const duplicate = allClasses.some(
                                (other) =>
                                  other.id !== pc.id &&
                                  derivePrivateClassCodeLocal(other) === cleanCode,
                              );
                              if (duplicate) {
                                setEditClassError(
                                  tx(
                                    'Mã lớp này đã được sử dụng bởi lớp khác.',
                                    'Class code is already used by another class.',
                                  ),
                                );
                                return;
                              }
                              const selectedOwner =
                                isAdmin && editClassOwnerId
                                  ? staffAccounts.find((a) => a.id === editClassOwnerId)
                                  : undefined;
                              onUpdatePrivateClass({
                                ...pc,
                                name: cleanName,
                                classCode: cleanCode,
                                subject: editClassSubject,
                                grade: editClassGrade,
                                description: editClassDesc.trim() || undefined,
                                requireApproval: editClassRequireApproval,
                                ownerTeacherId: selectedOwner?.id ?? pc.ownerTeacherId,
                                ownerTeacherName:
                                  selectedOwner?.fullName ?? pc.ownerTeacherName,
                              });
                              setEditingClassId(null);
                            }}
                            className="mt-3 space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/40 p-3 dark:border-blue-900/60 dark:bg-blue-950/20"
                          >
                            {editClassError && (
                              <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                                {editClassError}
                              </p>
                            )}
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                required
                                value={editClassName}
                                onChange={(e) => setEditClassName(e.target.value)}
                                placeholder={tx('Tên lớp', 'Class name')}
                                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                              <input
                                type="text"
                                required
                                maxLength={5}
                                value={editClassCode}
                                onChange={(e) =>
                                  setEditClassCode(e.target.value.toUpperCase())
                                }
                                placeholder={tx('Mã lớp', 'Class code')}
                                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold uppercase text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                              <SubjectSearchSelect
                                compact
                                value={editClassSubject}
                                onChange={(val) =>
                                  setEditClassSubject((val || 'toan') as SubjectId)
                                }
                                currentUser={currentUser}
                                className="w-full"
                              />
                              <GradeInputControl
                                compact
                                value={editClassGrade}
                                onChange={setEditClassGrade}
                                className="w-full"
                              />
                            </div>
                            {isAdmin && staffAccounts.length > 0 && (
                              <div>
                                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                  {tx('Giáo viên phụ trách', 'Assigned Teacher')}
                                </label>
                                <select
                                  value={editClassOwnerId}
                                  onChange={(e) => setEditClassOwnerId(e.target.value)}
                                  className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  {staffAccounts.map((acc) => (
                                    <option key={acc.id} value={acc.id}>
                                      {acc.fullName} (
                                      {acc.role === 'admin' ? 'Admin' : 'GV'} · {acc.id})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            <input
                              type="text"
                              value={editClassDesc}
                              onChange={(e) => setEditClassDesc(e.target.value)}
                              placeholder={tx('Mô tả lớp học...', 'Class description...')}
                              className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                <input
                                  type="checkbox"
                                  checked={editClassRequireApproval}
                                  onChange={(e) =>
                                    setEditClassRequireApproval(e.target.checked)
                                  }
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                                />
                                <span>{tx('Duyệt thủ công', 'Require approval')}</span>
                              </label>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="submit"
                                  className="cursor-pointer rounded-md bg-[#0057FF] px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700"
                                >
                                  {tx('Lưu', 'Save')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingClassId(null);
                                    setEditClassError(null);
                                  }}
                                  className="cursor-pointer rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  {tx('Hủy', 'Cancel')}
                                </button>
                              </div>
                            </div>
                          </form>
                        )}

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {onEnterClass && canManage && (
                              <button
                                type="button"
                                onClick={() => onEnterClass(pc.id)}
                                className="inline-flex min-h-[44px] sm:min-h-0 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#0057FF] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                              >
                                <DoorOpen className="h-3.5 w-3.5" />
                                <span>{tx('Vào quản lý lớp', 'Open Classroom')}</span>
                              </button>
                            )}
                            {onUpdatePrivateClass && canManage && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingClassId(null);
                                  } else {
                                    setEditClassError(null);
                                    setEditingClassId(pc.id);
                                    setEditClassName(pc.name);
                                    setEditClassCode(code);
                                    setEditClassSubject(pc.subject ?? 'toan');
                                    setEditClassGrade(pc.grade);
                                    setEditClassDesc(pc.description ?? '');
                                    setEditClassOwnerId(pc.ownerTeacherId);
                                    setEditClassRequireApproval(
                                      pc.requireApproval !== false,
                                    );
                                  }
                                }}
                                className="inline-flex min-h-[44px] sm:min-h-0 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>{tx('Sửa', 'Edit')}</span>
                              </button>
                            )}
                            {onOpenExams && (
                              <button
                                type="button"
                                onClick={() => onOpenExams(pc.id)}
                                className="inline-flex min-h-[44px] sm:min-h-0 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                <span>{tx('Đề thi', 'Exams')}</span>
                              </button>
                            )}
                          </div>

                          {onDeletePrivateClass &&
                            canManage &&
                            (isConfirmDelete ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeletePrivateClass(pc.id);
                                    setConfirmDeleteClassId(null);
                                  }}
                                  className="min-h-[44px] sm:min-h-0 cursor-pointer whitespace-nowrap rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                                >
                                  {tx('Xác nhận xóa', 'Confirm delete')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteClassId(null)}
                                  className="min-h-[44px] sm:min-h-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                >
                                  {tx('Hủy', 'Cancel')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteClassId(pc.id)}
                                className="inline-flex min-h-[44px] sm:min-h-0 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>{tx('Xóa lớp', 'Delete class')}</span>
                              </button>
                            ))}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function derivePrivateClassCodeLocal(pc: TeacherPrivateClass): string {
  return (pc.classCode ?? pc.id).trim().toUpperCase();
}
