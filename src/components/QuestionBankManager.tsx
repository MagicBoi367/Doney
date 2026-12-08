import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Edit3,
  Folder,
  FolderOpen,
  Layers,
  Lock,
  Plus,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CognitiveLevel,
  Exam,
  GradeLevel,
  Question,
  QuestionBankFileKind,
  QuestionBankFileRecord,
  QuestionType,
  SubjectId,
  TeacherPrivateClass,
  TrueFalseStatement,
  UserAccount,
  UserRole,
} from '../types/exam';
import { listAccountsSync, subscribeAccounts } from '../utils/authStore';
import { useRealtimeSyncState } from '../utils/realtimeClient';
import {
  canDeleteQuestionBankFile,
  downloadQuestionBankFile,
  filterVisibleQuestionBankFiles,
} from '../utils/questionBankFiles';
import {
  includesNormalizedVi,
  normalizeVietnameseSearch,
} from '../utils/textSearch';
import {
  areGradesEqual,
  canManageResourceSharing,
  canTeacherEditResource,
  collectAvailableGrades,
  formatGradeLabel,
  getSubjectMeta,
  getTeacherSharePermission,
  isResourceOwner,
  normalizeGradeValue,
  OPTION_LETTERS,
} from '../utils/scoring2025';
import {
  localizeCognitiveLevel,
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import { useSubjects } from '../utils/subjectStore';
import {
  formatPart2AnswerString,
  resolvePart2Explanation,
} from '../utils/examFileParser';
import { AddSubjectModal } from './AddSubjectModal';
import { GradeInputControl } from './GradeInputControl';
import { ImportExamFilesModal } from './ImportExamFilesModal';
import { ResourceShareModal } from './ResourceShareModal';
import { SubjectSearchSelect } from './SubjectSearchSelect';
import { QuestionBankFilePreviewModal } from './questionBank/QuestionBankFilePreviewModal';
import {
  QuestionBankUploaderCards,
  type UploaderCardGroup,
} from './questionBank/QuestionBankUploaderCards';

interface QuestionBankManagerProps {
  questions: Question[];
  exams?: Exam[];
  role?: UserRole;
  currentUser?: UserAccount | null;
  privateClasses?: TeacherPrivateClass[];
  questionBankFiles?: QuestionBankFileRecord[];
  onAddQuestion: (q: Question) => void;
  onUpdateQuestion: (q: Question) => void;
  onDeleteQuestion: (id: string) => void;
  onDeleteAllQuestions?: (questionIds?: string[]) => void;
  onImportQuestions: (incoming: Question[]) => void;
  onAddQuestionBankFiles?: (files: QuestionBankFileRecord[]) => void;
  onDeleteQuestionBankFile?: (fileId: string, actor?: UserAccount | null) => boolean | void;
  onCreateExam?: (exam: Exam) => void;
  embedded?: boolean;
  onNavigateAdmin?: () => void;
}

interface ExamGroupOption {
  key: string;
  id: string;
  title: string;
  subject: SubjectId;
  grade: GradeLevel;
  roomCode?: string;
  sortTime: string;
}

interface ExamQuestionGroup {
  key: string;
  kind: 'exam' | 'imported' | 'standalone';
  examId?: string;
  title: string;
  roomCode?: string;
  subject?: SubjectId;
  grade?: GradeLevel;
  questions: Question[];
  p1Count: number;
  p2Count: number;
  p3Count: number;
  sortTime: string;
}

const STANDALONE_GROUP_KEY = '__standalone__';

export function QuestionBankManager({
  questions,
  exams = [],
  role = 'student',
  currentUser = null,
  privateClasses = [],
  questionBankFiles = [],
  onAddQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onDeleteAllQuestions,
  onImportQuestions,
  onAddQuestionBankFiles,
  onDeleteQuestionBankFile,
  onCreateExam,
  embedded = false,
  onNavigateAdmin,
}: QuestionBankManagerProps) {
  useSubjects();
  const { language, tx } = useLanguage();
  const effectiveRole: UserRole = currentUser?.role ?? role;
  const isStudent = effectiveRole === 'student';

  const [accounts, setAccounts] = useState<UserAccount[]>(() => listAccountsSync());
  useEffect(() => {
    return subscribeAccounts(setAccounts);
  }, []);

  const {
    status: realtimeSyncStatus,
    error: realtimeSyncError,
    retry: retryRealtimeSync,
  } = useRealtimeSyncState();

  // Default view: Uploader cards list ('uploaders'); secondary tab keeps full raw question bank ('questions')
  const [bankTab, setBankTab] = useState<'uploaders' | 'questions'>('uploaders');

  // Uploader cards search & filter state
  const [fileSearch, setFileSearch] = useState('');
  const [fileKindFilter, setFileKindFilter] = useState<'all' | QuestionBankFileKind>('all');
  const [fileSubjectFilter, setFileSubjectFilter] = useState<'all' | SubjectId>('all');
  const [expandedUploaderIds, setExpandedUploaderIds] = useState<Set<string>>(() => new Set());
  const preSearchExpandedRef = useRef<Set<string> | null>(null);
  const lastAutoExpandQueryRef = useRef<string>('');
  const [previewFile, setPreviewFile] = useState<QuestionBankFileRecord | null>(null);
  const [deleteFileTarget, setDeleteFileTarget] = useState<QuestionBankFileRecord | null>(null);
  const [fileActionError, setFileActionError] = useState<string | null>(null);

  const getQuestionTypeLabel = (type: QuestionType) => {
    if (type === 'multiple_choice') return tx('Phần I · Nhiều lựa chọn', 'Part I · Multiple Choice');
    if (type === 'true_false') return tx('Phần II · Đúng / Sai (4 ý)', 'Part II · True / False (4 items)');
    return tx('Phần III · Trả lời ngắn', 'Part III · Short Answer');
  };
  const [addSubjectModalOpen, setAddSubjectModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<'all' | SubjectId>('all');
  const [gradeFilter, setGradeFilter] = useState<'all' | GradeLevel>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | CognitiveLevel>('all');
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Set<string>>(() => new Set());

  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [presetGroupKey, setPresetGroupKey] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteGroupTarget, setDeleteGroupTarget] = useState<{
    title: string;
    ids: string[];
  } | null>(null);
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);
  const [shareTargetQuestion, setShareTargetQuestion] = useState<Question | null>(null);

  useEffect(() => {
    if (!confirmDeleteAllOpen && !deleteGroupTarget && !deleteFileTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setConfirmDeleteAllOpen(false);
        setDeleteGroupTarget(null);
        setDeleteFileTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [confirmDeleteAllOpen, deleteFileTarget, deleteGroupTarget]);

  // Strict RBAC + account-existence filtering at data layer
  const scopedUploadedFiles = useMemo(
    () =>
      filterVisibleQuestionBankFiles(
        questionBankFiles,
        currentUser,
        effectiveRole,
        accounts,
      ),
    [accounts, currentUser, effectiveRole, questionBankFiles],
  );

  const accountLookup = useMemo(() => {
    const map = new Map<string, UserAccount>();
    for (const acc of accounts) {
      if (acc.role === 'admin' || acc.role === 'teacher') {
        map.set(acc.id, acc);
      }
    }
    return map;
  }, [accounts]);

  const normalizedFileQuery = useMemo(
    () => normalizeVietnameseSearch(fileSearch),
    [fileSearch],
  );

  const uploaderCardGroups = useMemo<UploaderCardGroup[]>(() => {
    const groupedByUploader = new Map<string, QuestionBankFileRecord[]>();

    for (const file of scopedUploadedFiles) {
      if (!accountLookup.has(file.uploaderId)) continue;
      if (fileKindFilter !== 'all' && file.kind !== fileKindFilter) continue;
      if (fileSubjectFilter !== 'all' && file.subject !== fileSubjectFilter) continue;

      const existing = groupedByUploader.get(file.uploaderId);
      if (existing) {
        existing.push(file);
      } else {
        groupedByUploader.set(file.uploaderId, [file]);
      }
    }

    const cards: UploaderCardGroup[] = [];
    for (const [uploaderId, files] of groupedByUploader.entries()) {
      const account = accountLookup.get(uploaderId);
      if (!account) continue;

      const sortedNewestFirst = [...files].sort(
        (a, b) =>
          (Date.parse(b.uploadedAt) || 0) - (Date.parse(a.uploadedAt) || 0),
      );

      let matchedFiles = sortedNewestFirst;
      let matchedByContentOrCode = false;

      if (normalizedFileQuery) {
        const uploaderMatches = includesNormalizedVi(
          account.fullName,
          normalizedFileQuery,
        );
        const contentMatchedFiles = sortedNewestFirst.filter(
          (f) =>
            includesNormalizedVi(f.fileName, normalizedFileQuery) ||
            includesNormalizedVi(f.examCode, normalizedFileQuery) ||
            includesNormalizedVi(f.pairedFileName, normalizedFileQuery) ||
            includesNormalizedVi(f.examTitle, normalizedFileQuery),
        );
        matchedByContentOrCode = contentMatchedFiles.length > 0;

        if (!uploaderMatches && !matchedByContentOrCode) {
          continue;
        }
        matchedFiles = uploaderMatches ? sortedNewestFirst : contentMatchedFiles;
      }

      if (matchedFiles.length === 0) continue;

      const questionFiles = matchedFiles.filter((f) => f.kind === 'question');
      const answerFiles = matchedFiles.filter((f) => f.kind === 'answer');
      cards.push({
        account,
        allFiles: matchedFiles,
        questionFiles,
        answerFiles,
        matchedByContentOrCode,
        latestUploadedAt: matchedFiles[0]?.uploadedAt ?? '',
      });
    }

    return cards.sort(
      (a, b) =>
        (Date.parse(b.latestUploadedAt) || 0) -
        (Date.parse(a.latestUploadedAt) || 0),
    );
  }, [
    accountLookup,
    fileKindFilter,
    fileSubjectFilter,
    normalizedFileQuery,
    scopedUploadedFiles,
  ]);

  const totalDisplayedFiles = useMemo(
    () => uploaderCardGroups.reduce((acc, g) => acc + g.allFiles.length, 0),
    [uploaderCardGroups],
  );

  const hasFileFilters =
    fileSearch.trim() !== '' ||
    fileKindFilter !== 'all' ||
    fileSubjectFilter !== 'all';

  const resetFileFilters = () => {
    setFileSearch('');
    setFileKindFilter('all');
    setFileSubjectFilter('all');
  };

  useEffect(() => {
    const prevQuery = lastAutoExpandQueryRef.current;
    if (prevQuery === normalizedFileQuery) return;
    lastAutoExpandQueryRef.current = normalizedFileQuery;

    if (!normalizedFileQuery) {
      if (preSearchExpandedRef.current) {
        setExpandedUploaderIds(new Set(preSearchExpandedRef.current));
        preSearchExpandedRef.current = null;
      }
      return;
    }

    if (!prevQuery && preSearchExpandedRef.current === null) {
      preSearchExpandedRef.current = new Set(expandedUploaderIds);
    }

    const matchedCardIds = uploaderCardGroups
      .filter((g) => g.matchedByContentOrCode)
      .map((g) => g.account.id);

    setExpandedUploaderIds(new Set(matchedCardIds));
  }, [expandedUploaderIds, normalizedFileQuery, uploaderCardGroups]);

  const allUploadersExpanded =
    uploaderCardGroups.length > 0 &&
    uploaderCardGroups.every((g) => expandedUploaderIds.has(g.account.id));

  const anyUploaderExpanded = uploaderCardGroups.some((g) =>
    expandedUploaderIds.has(g.account.id),
  );

  const toggleUploaderExpand = (userId: string) => {
    setExpandedUploaderIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const expandAllUploaders = () => {
    setExpandedUploaderIds(new Set(uploaderCardGroups.map((g) => g.account.id)));
  };

  const collapseAllUploaders = () => {
    setExpandedUploaderIds(new Set());
  };

  const handleDownloadQuestionBankFile = (file: QuestionBankFileRecord) => {
    setFileActionError(null);
    const res = downloadQuestionBankFile(file);
    if (!res.ok) {
      setFileActionError(
        res.error ||
          tx(
            `Không thể tải xuống tệp "${file.fileName}".`,
            `Unable to download "${file.fileName}".`,
          ),
      );
    }
  };

  const questionMap = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions],
  );

  const previewLinkedQuestions = useMemo(() => {
    if (!previewFile?.questionIds?.length) return [];
    const list: Question[] = [];
    for (const qId of previewFile.questionIds) {
      const found = questionMap.get(qId);
      if (found) list.push(found);
    }
    return list;
  }, [previewFile, questionMap]);

  const examLookup = useMemo(() => {
    const byId = new Map<string, Exam>();
    const byQuestionId = new Map<string, Exam>();
    const sortedExams = [...exams].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    for (const ex of sortedExams) {
      byId.set(ex.id, ex);
      const qIds = [
        ...ex.part1QuestionIds,
        ...ex.part2QuestionIds,
        ...ex.part3QuestionIds,
      ];
      for (const qId of qIds) {
        if (!byQuestionId.has(qId)) {
          byQuestionId.set(qId, ex);
        }
      }
    }
    return { byId, byQuestionId };
  }, [exams]);

  const resolveQuestionGroupMeta = (q: Question): {
    key: string;
    kind: 'exam' | 'imported' | 'standalone';
    examId?: string;
    title: string;
    roomCode?: string;
    subject?: SubjectId;
    grade?: GradeLevel;
    sortTime: string;
  } => {
    const linkedExam =
      (q.sourceExamId ? examLookup.byId.get(q.sourceExamId) : undefined) ??
      examLookup.byQuestionId.get(q.id);

    if (linkedExam) {
      return {
        key: `exam:${linkedExam.id}`,
        kind: 'exam',
        examId: linkedExam.id,
        title: linkedExam.title,
        roomCode: linkedExam.roomCode,
        subject: linkedExam.subject,
        grade: linkedExam.grade,
        sortTime: linkedExam.createdAt,
      };
    }

    if (q.sourceExamTitle || q.sourceExamId) {
      const idOrTitle = q.sourceExamId || q.sourceExamTitle || 'imported';
      return {
        key: `import:${idOrTitle}`,
        kind: 'imported',
        examId: q.sourceExamId,
        title: q.sourceExamTitle || tx('Bộ đề nhập từ file', 'Imported exam set'),
        subject: q.subject,
        grade: q.grade,
        sortTime: q.createdAt,
      };
    }

    return {
      key: STANDALONE_GROUP_KEY,
      kind: 'standalone',
      title: tx('Câu hỏi lẻ (Chưa gắn đề thi)', 'Standalone questions (Unlinked)'),
      sortTime: '',
    };
  };

  const examGroupOptions = useMemo<ExamGroupOption[]>(() => {
    const map = new Map<string, ExamGroupOption>();

    for (const ex of exams) {
      const key = `exam:${ex.id}`;
      map.set(key, {
        key,
        id: ex.id,
        title: ex.title,
        subject: ex.subject,
        grade: ex.grade,
        roomCode: ex.roomCode,
        sortTime: ex.createdAt,
      });
    }

    for (const q of questions) {
      const meta = resolveQuestionGroupMeta(q);
      if (meta.kind === 'standalone') continue;
      const existing = map.get(meta.key);
      if (!existing) {
        map.set(meta.key, {
          key: meta.key,
          id: meta.examId ?? meta.key,
          title: meta.title,
          subject: meta.subject ?? q.subject,
          grade: meta.grade ?? q.grade,
          roomCode: meta.roomCode,
          sortTime: meta.sortTime || q.createdAt,
        });
      } else if (q.createdAt > existing.sortTime) {
        existing.sortTime = q.createdAt;
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.sortTime).getTime() - new Date(a.sortTime).getTime(),
    );
  }, [exams, questions, examLookup, language]);

  const hasStandaloneQuestions = useMemo(
    () => questions.some((q) => resolveQuestionGroupMeta(q).kind === 'standalone'),
    [questions, examLookup],
  );

  const filtered = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return questions.filter((q) => {
      if (groupFilter !== 'all') {
        const meta = resolveQuestionGroupMeta(q);
        if (meta.key !== groupFilter) return false;
      }
      if (subjectFilter !== 'all' && q.subject !== subjectFilter) return false;
      if (gradeFilter !== 'all' && !areGradesEqual(q.grade, gradeFilter)) return false;
      if (typeFilter !== 'all' && q.type !== typeFilter) return false;
      if (levelFilter !== 'all' && q.level !== levelFilter) return false;
      if (
        qLower &&
        !q.prompt.toLowerCase().includes(qLower) &&
        !q.topic.toLowerCase().includes(qLower)
      ) {
        return false;
      }
      return true;
    });
  }, [
    questions,
    groupFilter,
    subjectFilter,
    gradeFilter,
    typeFilter,
    levelFilter,
    search,
    examLookup,
  ]);

  const groupedExams = useMemo<ExamQuestionGroup[]>(() => {
    const groupMap = new Map<string, ExamQuestionGroup>();

    for (const q of filtered) {
      const meta = resolveQuestionGroupMeta(q);
      let group = groupMap.get(meta.key);
      if (!group) {
        group = {
          key: meta.key,
          kind: meta.kind,
          examId: meta.examId,
          title: meta.title,
          roomCode: meta.roomCode,
          subject: meta.subject,
          grade: meta.grade,
          questions: [],
          p1Count: 0,
          p2Count: 0,
          p3Count: 0,
          sortTime: meta.sortTime || q.createdAt,
        };
        groupMap.set(meta.key, group);
      }
      group.questions.push(q);
      if (q.type === 'multiple_choice') group.p1Count += 1;
      else if (q.type === 'true_false') group.p2Count += 1;
      else group.p3Count += 1;
      if (meta.kind !== 'standalone' && q.createdAt > group.sortTime) {
        group.sortTime = q.createdAt;
      }
    }

    return Array.from(groupMap.values()).sort((a, b) => {
      if (a.kind === 'standalone' && b.kind !== 'standalone') return 1;
      if (b.kind === 'standalone' && a.kind !== 'standalone') return -1;
      return new Date(b.sortTime).getTime() - new Date(a.sortTime).getTime();
    });
  }, [filtered, examLookup, language]);

  const hasActiveFilter =
    search.trim() !== '' ||
    groupFilter !== 'all' ||
    subjectFilter !== 'all' ||
    gradeFilter !== 'all' ||
    typeFilter !== 'all' ||
    levelFilter !== 'all';

  const isGroupExpanded = (key: string) => {
    if (hasActiveFilter) return true;
    if (groupedExams.length === 1) return true;
    return expandedGroupKeys.has(key);
  };

  const toggleGroupExpand = (key: string) => {
    setExpandedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const expandAllGroups = () => {
    setExpandedGroupKeys(new Set(groupedExams.map((g) => g.key)));
  };

  const collapseAllGroups = () => {
    setExpandedGroupKeys(new Set());
  };

  const deletableQuestionIds = useMemo(
    () =>
      questions
        .filter((q) => canManageResourceSharing(q, currentUser))
        .map((q) => q.id),
    [questions, currentUser],
  );

  const deletableFilteredIds = useMemo(
    () =>
      filtered
        .filter((q) => canManageResourceSharing(q, currentUser))
        .map((q) => q.id),
    [filtered, currentUser],
  );

  const handleExportJson = (listToExport: Question[] = filtered, customPrefix?: string) => {
    const blob = new Blob([JSON.stringify(listToExport, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safePrefix = customPrefix
      ? customPrefix
          .toLowerCase()
          .replace(/[^a-z0-9]+/gi, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 40)
      : 'ngan_hang_cau_hoi_2025';
    a.download = `${safePrefix || 'bo_de'}_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderQuestionRow = (q: Question, indexInList: number, borderless = false) => {
    const canEditQ = canTeacherEditResource(q, currentUser);
    const canShareQ = canManageResourceSharing(q, currentUser);
    const isOwnerQ = isResourceOwner(q, currentUser);
    const sharePermQ = getTeacherSharePermission(q, currentUser);
    const shareCountQ = q.sharedWith?.length ?? 0;

    return (
      <article
        key={q.id}
        className={
          borderless
            ? 'px-5 py-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
            : 'rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
        }
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                {tx('Câu', 'Question')} {indexInList + 1}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {localizeSubjectName(q.subject, getSubjectMeta(q.subject).name, language)} ·{' '}
                {localizeGradeText(formatGradeLabel(q.grade), language)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {getQuestionTypeLabel(q.type)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{localizeCognitiveLevel(q.level, language)}</span>
              <span aria-hidden="true">·</span>
              <span>{q.topic}</span>
              {(isOwnerQ || currentUser?.role === 'admin' || sharePermQ) && (
                <>
                  <span aria-hidden="true">·</span>
                  {isOwnerQ || currentUser?.role === 'admin' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {shareCountQ > 0 ? (
                        <>
                          <Share2 className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                          <span className="text-blue-700 tabular-nums dark:text-blue-300">
                            {tx(`Đã chia sẻ (${shareCountQ} GV)`, `Shared (${shareCountQ} teachers)`)}
                          </span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          <span>{tx('Riêng tư', 'Private')}</span>
                        </>
                      )}
                    </span>
                  ) : sharePermQ ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                      <Share2 className="h-3 w-3" />
                      <span>
                        {tx('Chia sẻ bởi', 'Shared by')} {q.ownerTeacherName ?? tx('Giáo viên', 'Teacher')} (
                        {sharePermQ === 'edit' ? tx('Được sửa', 'Can edit') : tx('Chỉ xem', 'View only')})
                      </span>
                    </span>
                  ) : null}
                </>
              )}
            </div>
            <p className="text-sm leading-relaxed font-semibold text-slate-900 dark:text-slate-100">
              {q.prompt}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {canShareQ && (
              <button
                type="button"
                onClick={() => setShareTargetQuestion(q)}
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{tx('Chia sẻ', 'Share')}</span>
              </button>
            )}
            {canEditQ && (
              <button
                type="button"
                onClick={() => {
                  setEditingQuestion(q);
                  setPresetGroupKey(resolveQuestionGroupMeta(q).key);
                  setModalOpen(true);
                }}
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>{tx('Sửa', 'Edit')}</span>
              </button>
            )}
            {canShareQ && (
              <button
                type="button"
                onClick={() => setDeleteTargetId(q.id)}
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{tx('Xóa', 'Delete')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact Answer Preview */}
        <div className="mt-3 text-xs text-slate-600 dark:text-slate-400">
          {q.type === 'multiple_choice' && q.options && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {q.options.map((opt, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2 rounded-md px-3 py-2 ${
                    q.correctOptionIndex === idx
                      ? 'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-slate-50 text-slate-600 dark:bg-slate-800/70 dark:text-slate-300'
                  }`}
                >
                  <strong className="shrink-0 font-mono">{OPTION_LETTERS[idx]}.</strong>
                  <span className="min-w-0 flex-1 leading-snug break-words">{opt}</span>
                </div>
              ))}
            </div>
          )}

          {q.type === 'true_false' && q.statements && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {q.statements.map((st) => (
                <div
                  key={st.id}
                  className="flex items-start justify-between gap-2.5 rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2 dark:text-slate-200">
                    <strong className="shrink-0 font-mono">{st.id})</strong>
                    <span className="min-w-0 flex-1 leading-snug break-words">{st.text}</span>
                  </div>
                  <span
                    className={`shrink-0 font-mono font-bold ${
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
            <div className="flex items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">{tx('Đáp án chuẩn:', 'Standard answer:')}</span>
              <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-mono font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                {q.shortAnswer}
              </span>
            </div>
          )}
        </div>
      </article>
    );
  };

  const presetGroupOption = useMemo(() => {
    if (!presetGroupKey) return null;
    return examGroupOptions.find((opt) => opt.key === presetGroupKey) ?? null;
  }, [examGroupOptions, presetGroupKey]);

  if (isStudent) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-slate-50">
            {tx('Không có quyền truy cập', 'Access restricted')}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {tx(
              'Trang Ngân hàng câu hỏi trắc nghiệm 2025 chỉ dành cho Giáo viên và Admin.',
              'The 2025 Question Bank is restricted to Teachers and Administrators.',
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        embedded
          ? 'w-full'
          : 'mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8'
      }
    >
      {!embedded && (
        <>
          {effectiveRole === 'admin' ? (
            <div className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] sm:flex-row sm:items-center sm:px-6 sm:py-5 dark:border-slate-800 dark:bg-slate-900/95">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0057FF] via-[#06B6D4] to-amber-400"
              />
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#0057FF] uppercase dark:text-[#22D3EE]">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#0057FF] dark:bg-[#22D3EE]" />
                  {tx(
                    'Trung tâm Quản trị Hệ thống · Admin Control Panel',
                    'System Administration · Admin Control Panel',
                  )}
                </p>
                <h1 className="mt-2 flex items-center gap-3 font-display text-xl font-extrabold tracking-tight text-[#061844] sm:text-2xl dark:text-white">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0057FF] to-[#06B6D4] text-white shadow-sm shadow-[#0057FF]/25">
                    <Database className="h-4.5 w-4.5" />
                  </span>
                  <span className="truncate bg-gradient-to-r from-[#061844] via-[#0057FF] to-[#0284C7] bg-clip-text text-transparent dark:from-white dark:via-[#60A5FA] dark:to-[#22D3EE]">
                    {tx('Ngân hàng câu hỏi', 'Question Bank')}
                  </span>
                </h1>
              </div>

              {onNavigateAdmin && (
                <button
                  type="button"
                  onClick={onNavigateAdmin}
                  className="inline-flex cursor-pointer items-center gap-2 self-start whitespace-nowrap shrink-0 rounded-xl border border-amber-400 bg-gradient-to-r from-yellow-400 to-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm shadow-amber-500/20 transition-all duration-150 hover:-translate-y-0.5 hover:from-yellow-300 hover:to-amber-300 hover:shadow-md hover:shadow-amber-500/25 active:translate-y-0 sm:self-auto dark:border-amber-400/80 dark:from-amber-400 dark:to-yellow-400 dark:text-slate-950 dark:hover:from-amber-300 dark:hover:to-yellow-300"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0 text-slate-950" />
                  <span>{tx('Quản trị Admin', 'Admin Console')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end dark:border-slate-800">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  {tx('Ngân hàng câu hỏi trắc nghiệm 2025', '2025 Question Bank')}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  {bankTab === 'uploaders'
                    ? tx(
                        'Quản lý các tệp câu hỏi và tệp đáp án do chính bạn đã tải lên.',
                        'Manage question and answer files uploaded by your account.',
                      )
                    : tx(
                        'Phân nhóm gọn gàng theo từng đề thi đã thêm, chuẩn 3 dạng thức và 3 mức độ nhận thức.',
                        'Organized neatly by added exams, covering 3 formats and 3 cognitive levels.',
                      )}
                </p>
              </div>
            </div>
          )}

          {/* Mode Switcher */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setBankTab('uploaders')}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  bankTab === 'uploaders'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tx('File đã tải lên theo giáo viên', 'Uploaded Files by Teacher')}
              </button>
            </div>
          </div>
        </>
      )}

      {importFeedback && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span>{importFeedback}</span>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            aria-label={tx('Đóng thông báo nhập file', 'Close import notice')}
            className="cursor-pointer rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {fileActionError && (
        <div
          role="alert"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{fileActionError}</span>
          </span>
          <button
            type="button"
            onClick={() => setFileActionError(null)}
            aria-label={tx('Đóng thông báo lỗi', 'Dismiss error')}
            className="cursor-pointer rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {bankTab === 'uploaders' ? (
        <>
          {/* Uploader Search & Filter Toolbar */}
          <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="relative md:col-span-2">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  placeholder={tx(
                    'Tìm theo tên giáo viên, tên file hoặc mã đề...',
                    'Search by teacher name, filename, or exam code...',
                  )}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-9 pl-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500"
                />
                {fileSearch && (
                  <button
                    type="button"
                    onClick={() => setFileSearch('')}
                    aria-label={tx('Xóa từ khóa tìm kiếm', 'Clear search')}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <SubjectSearchSelect
                  allowAll
                  allLabel={tx('Tất cả môn học', 'All subjects')}
                  value={fileSubjectFilter}
                  onChange={(val) =>
                    setFileSubjectFilter((val || 'all') as 'all' | SubjectId)
                  }
                  ariaLabel={tx('Lọc môn học của file', 'Filter files by subject')}
                  currentUser={currentUser}
                  onOpenAdvancedAdd={() => setAddSubjectModalOpen(true)}
                  className="min-w-0 flex-1"
                  buttonClassName="!h-10 !rounded-lg !px-3 !text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-3">
                {/* Quick File Kind Filter */}
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setFileKindFilter('all')}
                    className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      fileKindFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tx('Tất cả', 'All')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFileKindFilter('question')}
                    className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      fileKindFilter === 'question'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tx('File câu hỏi', 'Question Files')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFileKindFilter('answer')}
                    className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      fileKindFilter === 'answer'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tx('File đáp án', 'Answer Files')}
                  </button>
                </div>

                {/* Totals */}
                <div className="flex flex-wrap items-center gap-2 text-slate-600 tabular-nums dark:text-slate-400">
                  <span>
                    <strong className="text-slate-900 dark:text-slate-100">
                      {uploaderCardGroups.length}
                    </strong>{' '}
                    {tx('giáo viên', 'teachers')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="text-slate-900 dark:text-slate-100">
                      {totalDisplayedFiles}
                    </strong>{' '}
                    {tx('tệp đang hiển thị', 'files displayed')}
                  </span>
                  {hasFileFilters && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={resetFileFilters}
                        className="cursor-pointer font-semibold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        {tx('Đặt lại bộ lọc', 'Reset filters')}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {uploaderCardGroups.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={allUploadersExpanded}
                    onClick={expandAllUploaders}
                    className="cursor-pointer whitespace-nowrap shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {tx('Mở rộng tất cả', 'Expand all')}
                  </button>
                  <button
                    type="button"
                    disabled={!anyUploaderExpanded}
                    onClick={collapseAllUploaders}
                    className="cursor-pointer whitespace-nowrap shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {tx('Thu gọn tất cả', 'Collapse all')}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="mt-4">
            <QuestionBankUploaderCards
              groups={uploaderCardGroups}
              searchQuery={fileSearch}
              fileKindFilter={fileKindFilter}
              currentUser={currentUser}
              expandedUserIds={expandedUploaderIds}
              isLoading={realtimeSyncStatus === 'loading'}
              loadError={realtimeSyncError}
              onRetryLoad={retryRealtimeSync}
              onToggleUserExpand={toggleUploaderExpand}
              onPreviewFile={(file) => {
                setFileActionError(null);
                setPreviewFile(file);
              }}
              onDownloadFile={handleDownloadQuestionBankFile}
              onDeleteFile={(file) => {
                setFileActionError(null);
                if (canDeleteQuestionBankFile(file, currentUser)) {
                  setDeleteFileTarget(file);
                } else {
                  setFileActionError(
                    tx(
                      'Bạn chỉ có quyền xóa tệp do chính mình tải lên.',
                      'You can only delete files uploaded by your own account.',
                    ),
                  );
                }
              }}
              hasActiveFilters={hasFileFilters}
              onResetFilters={resetFileFilters}
              onOpenImportModal={() => setImportModalOpen(true)}
            />
          </div>
        </>
      ) : (
        <>
          {/* Filters Toolbar (Legacy Detailed Question View) */}
          <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tx('Tìm nội dung hoặc chuyên đề...', 'Search content or topic...')}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500"
            />
          </div>

          <select
            aria-label={tx('Lọc theo bộ đề thi', 'Filter by exam group')}
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
          >
            <option value="all">{tx('Tất cả bộ đề / mục', 'All exam sets / groups')}</option>
            {examGroupOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.title}
              </option>
            ))}
            {hasStandaloneQuestions && (
              <option value={STANDALONE_GROUP_KEY}>
                {tx('Câu hỏi lẻ (Chưa gắn đề thi)', 'Standalone questions (Unlinked)')}
              </option>
            )}
          </select>

          <div className="flex items-center gap-1.5">
            <SubjectSearchSelect
              allowAll
              allLabel={tx('Tất cả môn học', 'All subjects')}
              value={subjectFilter}
              onChange={(val) => setSubjectFilter((val || 'all') as 'all' | SubjectId)}
              ariaLabel={tx('Lọc môn học', 'Filter by subject')}
              currentUser={currentUser}
              onOpenAdvancedAdd={() => setAddSubjectModalOpen(true)}
              className="min-w-0 flex-1"
            />
            <button
              type="button"
              title={tx('Thêm môn học khác', 'Add another subject')}
              onClick={() => setAddSubjectModalOpen(true)}
              className="inline-flex h-10 cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{tx('Môn', 'Subject')}</span>
            </button>
          </div>

          <select
            aria-label={tx('Lọc khối lớp', 'Filter by grade')}
            value={gradeFilter === 'all' ? 'all' : String(gradeFilter)}
            onChange={(e) =>
              setGradeFilter(
                e.target.value === 'all' ? 'all' : normalizeGradeValue(e.target.value),
              )
            }
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
          >
            <option value="all">{tx('Tất cả khối lớp', 'All grades')}</option>
            {collectAvailableGrades(questions, true).map((g) => (
              <option key={String(g)} value={String(g)}>
                {localizeGradeText(formatGradeLabel(g), language)}
              </option>
            ))}
          </select>

          <select
            aria-label={tx('Lọc dạng câu hỏi', 'Filter by question type')}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | QuestionType)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
          >
            <option value="all">{tx('Tất cả 3 dạng câu hỏi', 'All 3 question types')}</option>
            <option value="multiple_choice">{tx('Phần I · Nhiều lựa chọn', 'Part I · Multiple Choice')}</option>
            <option value="true_false">{tx('Phần II · Đúng / Sai', 'Part II · True / False')}</option>
            <option value="short_answer">{tx('Phần III · Trả lời ngắn', 'Part III · Short Answer')}</option>
          </select>

          <select
            aria-label={tx('Lọc mức độ nhận thức', 'Filter by cognitive level')}
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as 'all' | CognitiveLevel)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
          >
            <option value="all">{tx('Tất cả mức độ nhận thức', 'All cognitive levels')}</option>
            <option value="biet">{localizeCognitiveLevel('biet', language)}</option>
            <option value="hieu">{localizeCognitiveLevel('hieu', language)}</option>
            <option value="van_dung">{localizeCognitiveLevel('van_dung', language)}</option>
          </select>
        </div>

        {/* Summary & View Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2 text-slate-600 tabular-nums dark:text-slate-400">
            <span>
              {tx('Hiển thị', 'Showing')}{' '}
              <strong className="text-slate-900 dark:text-slate-100">{groupedExams.length}</strong>{' '}
              {tx('mục đề thi', 'exam groups')}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-slate-900 dark:text-slate-100">{filtered.length}</strong>{' '}
              {tx('câu hỏi', 'questions')}
            </span>
            {hasActiveFilter && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setGroupFilter('all');
                    setSubjectFilter('all');
                    setGradeFilter('all');
                    setTypeFilter('all');
                    setLevelFilter('all');
                  }}
                  className="cursor-pointer font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  {tx('Đặt lại bộ lọc', 'Reset filters')}
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'grouped' && groupedExams.length > 1 && !hasActiveFilter && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={expandAllGroups}
                  className="cursor-pointer whitespace-nowrap shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {tx('Mở rộng tất cả', 'Expand all')}
                </button>
                <button
                  type="button"
                  onClick={collapseAllGroups}
                  className="cursor-pointer whitespace-nowrap shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {tx('Thu gọn tất cả', 'Collapse all')}
                </button>
              </div>
            )}

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  viewMode === 'grouped'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tx('Theo từng đề thi', 'By exam set')}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  viewMode === 'flat'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tx('Tất cả câu hỏi', 'All questions')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Question List */}
      <div className="mt-6 space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {questions.length === 0
                ? tx('Ngân hàng câu hỏi hiện đang trống', 'Question bank is currently empty')
                : tx('Không tìm thấy câu hỏi nào', 'No matching questions found')}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {questions.length === 0
                ? tx(
                    'Nhấn "Nhập file Đề & Đáp án" hoặc "Thêm câu hỏi mới" để tự động tạo mục đề và lưu câu hỏi.',
                    'Click "Import Exam & Key" or "Add Question" to automatically create a group and save questions.',
                  )
                : tx(
                    'Thử nới lỏng bộ lọc hoặc nhấn "Thêm câu hỏi mới" để bổ sung vào ngân hàng.',
                    'Try loosening your filters or click "Add Question" to add new items.',
                  )}
            </p>
          </div>
        ) : viewMode === 'flat' ? (
          <div className="space-y-3">
            {filtered.map((q, idx) => renderQuestionRow(q, idx, false))}
          </div>
        ) : (
          groupedExams.map((group) => {
            const expanded = isGroupExpanded(group.key);
            const groupDeletableIds = group.questions
              .filter((q) => canManageResourceSharing(q, currentUser))
              .map((q) => q.id);

            const partBreakdown = [
              group.p1Count > 0 ? `${group.p1Count} ${tx('Phần I', 'Part I')}` : null,
              group.p2Count > 0 ? `${group.p2Count} ${tx('Phần II', 'Part II')}` : null,
              group.p3Count > 0 ? `${group.p3Count} ${tx('Phần III', 'Part III')}` : null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <section
                key={group.key}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              >
                {/* Accordion Group Header */}
                <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => toggleGroupExpand(group.key)}
                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left"
                  >
                    <span className="mt-0.5 shrink-0 text-slate-400 dark:text-slate-500">
                      {expanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </span>
                    <span className="mt-0.5 shrink-0 text-blue-700 dark:text-blue-400">
                      {group.kind === 'standalone' ? (
                        <Layers className="h-4 w-4" />
                      ) : expanded ? (
                        <FolderOpen className="h-4 w-4" />
                      ) : (
                        <Folder className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-slate-50">
                        {group.title}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {group.subject && group.grade !== undefined && (
                          <>
                            <span className="font-medium text-blue-700 dark:text-blue-400">
                              {localizeSubjectName(group.subject, getSubjectMeta(group.subject).name, language)} ·{' '}
                              {localizeGradeText(formatGradeLabel(group.grade), language)}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {group.roomCode && (
                          <>
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                              {tx('Mã phòng:', 'Room:')} {group.roomCode}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {group.kind === 'imported' && (
                          <>
                            <span>{tx('Bộ đề nhập từ file', 'Imported from file')}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {group.questions.length} {tx('câu hỏi', 'questions')}
                        </span>
                        {partBreakdown && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{partBreakdown}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Group Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2 pl-7 sm:pl-0">
                    {group.kind !== 'standalone' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuestion(null);
                          setPresetGroupKey(group.key);
                          setModalOpen(true);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{tx('Thêm câu', 'Add question')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleExportJson(group.questions, group.title)}
                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{tx('Xuất JSON', 'Export JSON')}</span>
                    </button>
                    {onDeleteAllQuestions && groupDeletableIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteGroupTarget({
                            title: group.title,
                            ids: groupDeletableIds,
                          })
                        }
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{tx('Xóa mục', 'Delete group')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Questions List with Hairline Dividers */}
                {expanded && (
                  <div className="divide-y divide-slate-100 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {group.questions.map((q, idx) => renderQuestionRow(q, idx, true))}
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
        </>
      )}

      {/* Import Question & Answer Files Modal */}
      {importModalOpen && (
        <ImportExamFilesModal
          currentUser={currentUser}
          privateClasses={privateClasses}
          onClose={() => setImportModalOpen(false)}
          onRecordUploadedFiles={(records) => {
            onAddQuestionBankFiles?.(records);
            const uploaderIds = records.map((r) => r.uploaderId).filter(Boolean);
            if (uploaderIds.length > 0) {
              setExpandedUploaderIds((prev) => {
                const next = new Set(prev);
                for (const uid of uploaderIds) next.add(uid);
                return next;
              });
            }
          }}
          onImportQuestions={(incoming) => {
            onImportQuestions(incoming);
            const first = incoming[0];
            if (first) {
              const targetTitle = first.sourceExamTitle || tx('Bộ đề mới', 'New exam set');
              const targetKey = first.sourceExamId
                ? first.sourceExamId.startsWith('exam_')
                  ? `exam:${first.sourceExamId}`
                  : `import:${first.sourceExamId}`
                : `import:${targetTitle}`;
              setExpandedGroupKeys((prev) => {
                const next = new Set(prev);
                next.add(targetKey);
                if (first.sourceExamId) {
                  next.add(`exam:${first.sourceExamId}`);
                  next.add(`import:${first.sourceExamId}`);
                }
                return next;
              });
              setImportFeedback(
                tx(
                  `Đã nhập ${incoming.length} câu hỏi vào mục "${targetTitle}" trong Ngân hàng câu hỏi.`,
                  `Imported ${incoming.length} questions into "${targetTitle}" in the Question Bank.`,
                ),
              );
            } else {
              setImportFeedback(
                tx(
                  `Đã nhập thành công ${incoming.length} câu hỏi từ file vào Ngân hàng câu hỏi.`,
                  `Successfully imported ${incoming.length} questions into the Question Bank.`,
                ),
              );
            }
          }}
          onCreateExam={
            onCreateExam
              ? (exam) => {
                  onCreateExam(exam);
                  setExpandedGroupKeys((prev) => {
                    const next = new Set(prev);
                    next.add(`exam:${exam.id}`);
                    return next;
                  });
                  setImportFeedback(
                    tx(
                      `Đã nhập câu hỏi vào mục "${exam.title}" và tạo phòng thi (Mã phòng ${exam.roomCode}).`,
                      `Imported questions into "${exam.title}" and created exam room (Room ${exam.roomCode}).`,
                    ),
                  );
                }
              : undefined
          }
        />
      )}

      {/* Create / Edit Question Modal */}
      {modalOpen && (
        <QuestionEditorModal
          initial={editingQuestion}
          presetGroup={presetGroupOption}
          examGroupOptions={examGroupOptions}
          currentUser={currentUser}
          onClose={() => {
            setModalOpen(false);
            setEditingQuestion(null);
            setPresetGroupKey(null);
          }}
          onSave={(saved) => {
            if (editingQuestion) {
              onUpdateQuestion(saved);
            } else {
              onAddQuestion(saved);
            }
            const meta = resolveQuestionGroupMeta(saved);
            setExpandedGroupKeys((prev) => {
              const next = new Set(prev);
              next.add(meta.key);
              return next;
            });
            setModalOpen(false);
            setEditingQuestion(null);
            setPresetGroupKey(null);
          }}
        />
      )}

      {/* Delete Single Question Confirmation */}
      {deleteTargetId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
              {tx('Xác nhận xóa câu hỏi?', 'Confirm delete question?')}
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              {tx(
                'Câu hỏi này sẽ bị gỡ khỏi ngân hàng câu hỏi và các đề thi đang liên kết.',
                'This question will be removed from the question bank and linked exams.',
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTargetId(null)}
                className="cursor-pointer rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {tx('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteQuestion(deleteTargetId);
                  setDeleteTargetId(null);
                }}
                className="cursor-pointer rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                {tx('Xóa câu hỏi', 'Delete question')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Exam Group Questions Confirmation */}
      {deleteGroupTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setDeleteGroupTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                  {tx('Xóa toàn bộ câu hỏi trong mục này?', 'Delete all questions in this group?')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {tx('Thao tác này sẽ xóa', 'This action will delete')}{' '}
                  <strong className="font-mono text-red-700 tabular-nums dark:text-red-400">
                    {deleteGroupTarget.ids.length} {tx('câu hỏi', 'questions')}
                  </strong>{' '}
                  {tx('thuộc quyền sở hữu của bạn trong mục', 'owned by you in')}{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    &ldquo;{deleteGroupTarget.title}&rdquo;
                  </strong>
                  .
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteGroupTarget(null)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {tx('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const count = deleteGroupTarget.ids.length;
                  const title = deleteGroupTarget.title;
                  onDeleteAllQuestions?.(deleteGroupTarget.ids);
                  setDeleteGroupTarget(null);
                  setImportFeedback(
                    tx(
                      `Đã xóa ${count} câu hỏi trong mục "${title}".`,
                      `Deleted ${count} questions in "${title}".`,
                    ),
                  );
                }}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                {tx(`Xóa ${deleteGroupTarget.ids.length} câu hỏi`, `Delete ${deleteGroupTarget.ids.length} questions`)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Questions Confirmation */}
      {confirmDeleteAllOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setConfirmDeleteAllOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-all-questions-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="delete-all-questions-title"
                  className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
                >
                  {tx('Xác nhận xóa hết câu hỏi?', 'Confirm delete all questions?')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {tx('Thao tác này sẽ xóa toàn bộ', 'This action will delete all')}{' '}
                  <strong className="font-mono text-red-700 tabular-nums dark:text-red-400">
                    {deletableQuestionIds.length} {tx('câu hỏi', 'questions')}
                  </strong>{' '}
                  {tx(
                    'thuộc quyền sở hữu của bạn và gỡ liên kết khỏi các đề thi tương ứng.',
                    'owned by you and unlink them from their exams.',
                  )}
                </p>
                {deletableFilteredIds.length > 0 &&
                  deletableFilteredIds.length < deletableQuestionIds.length && (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                      {tx('Bộ lọc hiện tại đang hiển thị', 'Current filters show')}{' '}
                      <strong className="tabular-nums">{deletableFilteredIds.length}</strong> /{' '}
                      <strong className="tabular-nums">{deletableQuestionIds.length}</strong>{' '}
                      {tx('câu hỏi thuộc quyền xóa của bạn.', 'questions you can delete.')}
                    </p>
                  )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAllOpen(false)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {tx('Hủy', 'Cancel')}
              </button>
              {deletableFilteredIds.length > 0 &&
                deletableFilteredIds.length < deletableQuestionIds.length && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAllQuestions?.(deletableFilteredIds);
                      setDeleteTargetId(null);
                      setConfirmDeleteAllOpen(false);
                      setImportFeedback(
                        tx(
                          `Đã xóa ${deletableFilteredIds.length} câu hỏi theo bộ lọc khỏi Ngân hàng câu hỏi.`,
                          `Deleted ${deletableFilteredIds.length} filtered questions from the Question Bank.`,
                        ),
                      );
                    }}
                    className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80"
                  >
                    <span className="tabular-nums">
                      {tx('Chỉ xóa đang lọc', 'Delete filtered only')} ({deletableFilteredIds.length})
                    </span>
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  const totalCount = deletableQuestionIds.length;
                  onDeleteAllQuestions?.(deletableQuestionIds);
                  setDeleteTargetId(null);
                  setConfirmDeleteAllOpen(false);
                  setImportFeedback(
                    tx(
                      `Đã xóa ${totalCount} câu hỏi khỏi Ngân hàng câu hỏi.`,
                      `Deleted ${totalCount} questions from the Question Bank.`,
                    ),
                  );
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {tx(`Xóa hết (${deletableQuestionIds.length} câu)`, `Delete all (${deletableQuestionIds.length})`)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <AddSubjectModal
        open={addSubjectModalOpen}
        onClose={() => setAddSubjectModalOpen(false)}
        currentUser={currentUser}
        onSubjectAdded={(created) => {
          setSubjectFilter(created.id);
          setAddSubjectModalOpen(false);
        }}
      />

      {shareTargetQuestion && (
        <ResourceShareModal
          open={Boolean(shareTargetQuestion)}
          onClose={() => setShareTargetQuestion(null)}
          resourceTypeLabel={tx('Câu hỏi', 'Question')}
          resourceTitle={shareTargetQuestion.prompt}
          ownerTeacherId={shareTargetQuestion.ownerTeacherId}
          ownerTeacherName={shareTargetQuestion.ownerTeacherName}
          sharedWith={shareTargetQuestion.sharedWith}
          currentUser={currentUser}
          onSaveShares={(nextSharedWith) => {
            onUpdateQuestion({
              ...shareTargetQuestion,
              sharedWith: nextSharedWith,
            });
            setShareTargetQuestion(null);
          }}
        />
      )}

      {/* Uploaded File Preview Modal */}
      {previewFile && (
        <QuestionBankFilePreviewModal
          file={previewFile}
          linkedQuestions={previewLinkedQuestions}
          canDelete={canDeleteQuestionBankFile(previewFile, currentUser)}
          onClose={() => setPreviewFile(null)}
          onDownload={handleDownloadQuestionBankFile}
          onDelete={(target) => {
            setPreviewFile(null);
            if (canDeleteQuestionBankFile(target, currentUser)) {
              setDeleteFileTarget(target);
            } else {
              setFileActionError(
                tx(
                  'Bạn chỉ có quyền xóa tệp do chính mình tải lên.',
                  'You can only delete files uploaded by your own account.',
                ),
              );
            }
          }}
        />
      )}

      {/* Confirm Delete Uploaded File Modal */}
      {deleteFileTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setDeleteFileTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                  {tx('Xác nhận xóa tệp này?', 'Delete this uploaded file?')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {tx('Tệp', 'File')}{' '}
                  <strong className="break-all text-slate-900 dark:text-slate-100">
                    &ldquo;{deleteFileTarget.fileName}&rdquo;
                  </strong>{' '}
                  {tx(
                    'sẽ bị xóa khỏi danh sách tệp tải lên (các câu hỏi đã nhập vào ngân hàng vẫn được giữ nguyên).',
                    'will be removed from the uploaded files list (already imported questions remain in the bank).',
                  )}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteFileTarget(null)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {tx('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const fileName = deleteFileTarget.fileName;
                  const ok = onDeleteQuestionBankFile?.(
                    deleteFileTarget.id,
                    currentUser,
                  );
                  setDeleteFileTarget(null);
                  if (ok === false) {
                    setImportFeedback(null);
                    setFileActionError(
                      tx(
                        `Bạn không có quyền xóa tệp "${fileName}" hoặc tệp không còn tồn tại.`,
                        `You do not have permission to delete "${fileName}" or the file no longer exists.`,
                      ),
                    );
                  } else {
                    setFileActionError(null);
                    setImportFeedback(
                      tx(
                        `Đã xóa tệp "${fileName}" khỏi danh sách tải lên.`,
                        `Deleted "${fileName}" from uploaded files.`,
                      ),
                    );
                  }
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{tx('Xóa tệp', 'Delete file')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface QuestionEditorModalProps {
  initial: Question | null;
  presetGroup?: ExamGroupOption | null;
  examGroupOptions: ExamGroupOption[];
  currentUser?: UserAccount | null;
  onClose: () => void;
  onSave: (q: Question) => void;
}

function QuestionEditorModal({
  initial,
  presetGroup = null,
  examGroupOptions,
  currentUser = null,
  onClose,
  onSave,
}: QuestionEditorModalProps) {
  useSubjects();
  const { language, tx } = useLanguage();
  const [quickAddSubjectOpen, setQuickAddSubjectOpen] = useState(false);

  const initialSelectedGroupKey = (() => {
    if (initial?.sourceExamId) {
      const match = examGroupOptions.find((g) => g.id === initial.sourceExamId);
      if (match) return match.key;
    }
    if (presetGroup) return presetGroup.key;
    return STANDALONE_GROUP_KEY;
  })();

  const [selectedGroupKey, setSelectedGroupKey] = useState<string>(initialSelectedGroupKey);
  const [subject, setSubject] = useState<SubjectId>(
    initial?.subject ?? presetGroup?.subject ?? '',
  );
  const [grade, setGrade] = useState<GradeLevel>(
    initial?.grade ?? presetGroup?.grade ?? 12,
  );
  const [type, setType] = useState<QuestionType>(
    initial?.type ?? 'multiple_choice',
  );
  const [level, setLevel] = useState<CognitiveLevel>(initial?.level ?? 'biet');
  const [topic, setTopic] = useState(initial?.topic ?? '');
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [options, setOptions] = useState<[string, string, string, string]>(
    initial?.options ?? ['', '', '', ''],
  );
  const [correctIdx, setCorrectIdx] = useState<0 | 1 | 2 | 3>(
    initial?.correctOptionIndex ?? 0,
  );
  const [statements, setStatements] = useState<
    [
      TrueFalseStatement,
      TrueFalseStatement,
      TrueFalseStatement,
      TrueFalseStatement,
    ]
  >(
    initial?.statements ?? [
      { id: 'a', text: '', isTrue: true },
      { id: 'b', text: '', isTrue: false },
      { id: 'c', text: '', isTrue: true },
      { id: 'd', text: '', isTrue: false },
    ],
  );
  const [shortAnswer, setShortAnswer] = useState(initial?.shortAnswer ?? '');
  const [explanation, setExplanation] = useState(initial?.explanation ?? '');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) {
      setError(tx('Vui lòng tìm kiếm và chọn Môn học cho câu hỏi.', 'Please search and select a Subject.'));
      return;
    }
    if (!prompt.trim() || !topic.trim()) {
      setError(tx('Vui lòng nhập đầy đủ Chuyên đề và Nội dung câu hỏi.', 'Please enter both Topic and Question content.'));
      return;
    }

    if (type === 'multiple_choice' && options.some((o) => !o.trim())) {
      setError(tx('Vui lòng nhập đầy đủ 4 phương án A, B, C, D.', 'Please fill in all 4 options A, B, C, D.'));
      return;
    }

    if (type === 'true_false' && statements.some((s) => !s.text.trim())) {
      setError(tx('Vui lòng nhập đầy đủ nội dung cho cả 4 ý a, b, c, d.', 'Please enter content for all 4 statements a, b, c, d.'));
      return;
    }

    if (type === 'short_answer' && (!shortAnswer.trim() || shortAnswer.trim().length > 4)) {
      setError(
        tx(
          'Đáp án Phần III phải có độ dài từ 1 đến 4 ký tự (chuẩn phiếu tô 2025).',
          'Part III answer must be 1 to 4 characters long (2025 bubble-sheet format).',
        ),
      );
      return;
    }

    const chosenGroup =
      selectedGroupKey !== STANDALONE_GROUP_KEY
        ? examGroupOptions.find((g) => g.key === selectedGroupKey)
        : undefined;

    const base: Question = {
      id: initial?.id ?? `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subject,
      grade,
      topic: topic.trim(),
      level,
      type,
      prompt: prompt.trim(),
      explanation:
        explanation.trim() ||
        tx(
          'Đáp án được đối chiếu theo chuẩn chương trình GDPT 2018.',
          'Answer verified against the 2018 General Education Curriculum standard.',
        ),
      isPrivate: initial?.isPrivate ?? true,
      ownerTeacherId: initial?.ownerTeacherId ?? currentUser?.id,
      ownerTeacherName: initial?.ownerTeacherName ?? currentUser?.fullName,
      sharedWith: initial?.sharedWith,
      sourceExamId: chosenGroup ? chosenGroup.id : undefined,
      sourceExamTitle: chosenGroup ? chosenGroup.title : undefined,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    };

    if (type === 'multiple_choice') {
      base.options = options.map((o) => o.trim()) as [string, string, string, string];
      base.correctOptionIndex = correctIdx;
    } else if (type === 'true_false') {
      base.statements = statements.map((s) => ({
        ...s,
        text: s.text.trim(),
      })) as [
        TrueFalseStatement,
        TrueFalseStatement,
        TrueFalseStatement,
        TrueFalseStatement,
      ];
      base.explanation = resolvePart2Explanation(base.statements, explanation);
    } else {
      const normalized = shortAnswer.trim();
      const altDot = normalized.replace(/,/g, '.');
      const altComma = normalized.replace(/\./g, ',');
      base.shortAnswer = normalized;
      base.acceptedAnswers = Array.from(new Set([normalized, altDot, altComma]));
    }

    onSave(base);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/80"
    >
      <div className="max-h-[92dvh] w-[95vw] sm:w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50">
            {initial
              ? tx('Chỉnh sửa câu hỏi', 'Edit Question')
              : tx('Thêm câu hỏi mới vào Ngân hàng 2025', 'Add New Question to 2025 Bank')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 sm:h-8 sm:w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-4 sm:p-6">
          {examGroupOptions.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('Thuộc bộ đề / Mục lưu trong Ngân hàng câu hỏi', 'Exam Set / Folder in Question Bank')}
              </label>
              <select
                value={selectedGroupKey}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedGroupKey(val);
                  const found = examGroupOptions.find((g) => g.key === val);
                  if (found && !initial) {
                    if (!subject) setSubject(found.subject);
                    setGrade(found.grade);
                  }
                }}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value={STANDALONE_GROUP_KEY}>
                  {tx('Câu hỏi lẻ (Chưa gắn đề thi)', 'Standalone questions (Unlinked)')}
                </option>
                {examGroupOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <div className="flex items-center justify-between gap-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tx('Môn học', 'Subject')}
                </label>
                <button
                  type="button"
                  onClick={() => setQuickAddSubjectOpen(true)}
                  className="cursor-pointer whitespace-nowrap text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  {tx('+ Thêm môn', '+ Add subject')}
                </button>
              </div>
              <SubjectSearchSelect
                value={subject}
                onChange={(val) => {
                  setSubject(val);
                  if (error) setError(null);
                }}
                placeholder={tx('Tìm tên môn học...', 'Search subject...')}
                ariaLabel={tx('Tìm kiếm và chọn môn học cho câu hỏi', 'Search and select subject')}
                currentUser={currentUser}
                onOpenAdvancedAdd={() => setQuickAddSubjectOpen(true)}
                className="mt-1"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('Khối / Bậc học', 'Grade / Level')}
              </label>
              <GradeInputControl
                value={grade}
                onChange={setGrade}
                ariaLabel={tx('Chọn hoặc nhập khối từ 1 đến 12, Đại học hoặc Cao đẳng', 'Select or enter grade 1–12, University, or College')}
                className="mt-1"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('Mức độ nhận thức', 'Cognitive Level')}
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as CognitiveLevel)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="biet">{localizeCognitiveLevel('biet', language)}</option>
                <option value="hieu">{localizeCognitiveLevel('hieu', language)}</option>
                <option value="van_dung">{localizeCognitiveLevel('van_dung', language)}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('Dạng thức câu hỏi 2025', '2025 Question Format')}
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as QuestionType)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="multiple_choice">{tx('Phần I · Trắc nghiệm 4 lựa chọn', 'Part I · 4-Option Multiple Choice')}</option>
                <option value="true_false">{tx('Phần II · Trắc nghiệm Đúng / Sai (4 ý)', 'Part II · True / False (4 statements)')}</option>
                <option value="short_answer">{tx('Phần III · Trả lời ngắn (≤ 4 ký tự)', 'Part III · Short Answer (≤ 4 chars)')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('Chuyên đề / Chương', 'Topic / Chapter')}
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={tx('VD: Ứng dụng đạo hàm', 'e.g. Derivative Applications')}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {tx('Nội dung câu hỏi / Đề bài', 'Question Prompt')}
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={tx('Nhập câu hỏi rõ ràng...', 'Enter clear question prompt...')}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {type === 'multiple_choice' && (
            <div className="space-y-2.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('4 Phương án trả lời (chọn đáp án đúng)', '4 Answer Options (select correct answer)')}
              </span>
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="correct-opt"
                    checked={correctIdx === idx}
                    onChange={() => setCorrectIdx(idx as 0 | 1 | 2 | 3)}
                    aria-label={tx(`Chọn ${OPTION_LETTERS[idx]} làm đáp án đúng`, `Select ${OPTION_LETTERS[idx]} as correct answer`)}
                    className="h-4 w-4 text-blue-700"
                  />
                  <span className="w-5 font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                    {OPTION_LETTERS[idx]}.
                  </span>
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...options] as [string, string, string, string];
                      next[idx] = e.target.value;
                      setOptions(next);
                    }}
                    placeholder={tx(`Nội dung phương án ${OPTION_LETTERS[idx]}`, `Option ${OPTION_LETTERS[idx]} text`)}
                    className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
              ))}
            </div>
          )}

          {type === 'true_false' && (
            <div className="space-y-2.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('4 Mệnh đề thành phần a, b, c, d và đáp án Đúng/Sai', '4 Statements a, b, c, d and True/False keys')}
              </span>
              {statements.map((st, idx) => (
                <div key={st.id} className="flex items-center gap-2.5">
                  <span className="w-5 font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                    {st.id})
                  </span>
                  <input
                    type="text"
                    value={st.text}
                    onChange={(e) => {
                      const next = [...statements] as typeof statements;
                      next[idx] = { ...next[idx], text: e.target.value };
                      setStatements(next);
                    }}
                    placeholder={tx(`Nội dung ý ${st.id})`, `Statement ${st.id}) text`)}
                    className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const prevKey = formatPart2AnswerString(statements);
                      const next = [...statements] as typeof statements;
                      next[idx] = { ...next[idx], isTrue: !next[idx].isTrue };
                      setStatements(next);
                      if (!explanation.trim() || explanation.trim().toUpperCase() === prevKey) {
                        setExplanation(formatPart2AnswerString(next));
                      }
                    }}
                    className={`min-w-[68px] cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-semibold ${
                      st.isTrue
                        ? 'border-emerald-700 bg-emerald-600 text-white'
                        : 'border-rose-700 bg-rose-600 text-white'
                    }`}
                  >
                    {st.isTrue ? tx('Đúng', 'True') : tx('Sai', 'False')}
                  </button>
                </div>
              ))}
            </div>
          )}

          {type === 'short_answer' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tx('Đáp án số chuẩn (tối đa 4 ký tự, VD: 12,3 hoặc -5)', 'Standard numeric answer (max 4 chars, e.g. 12.3 or -5)')}
              </label>
              <input
                type="text"
                maxLength={4}
                value={shortAnswer}
                onChange={(e) =>
                  setShortAnswer(e.target.value.replace(/[^0-9.,-]/g, '').slice(0, 4))
                }
                placeholder={tx('VD: 88,5', 'e.g. 88.5')}
                className="mt-1 h-10 w-40 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {tx('Lời giải / Hướng dẫn chấm', 'Explanation / Grading Guide')}
            </label>
            <textarea
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder={tx(
                'Giải thích ngắn gọn để thí sinh xem lại sau khi nộp bài...',
                'Brief explanation for students to review after submitting...',
              )}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {tx('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {tx('Lưu câu hỏi', 'Save question')}
            </button>
          </div>
        </form>
      </div>

      <AddSubjectModal
        open={quickAddSubjectOpen}
        onClose={() => setQuickAddSubjectOpen(false)}
        currentUser={currentUser}
        onSubjectAdded={(created) => {
          setSubject(created.id);
          setQuickAddSubjectOpen(false);
        }}
      />
    </div>
  );
}
