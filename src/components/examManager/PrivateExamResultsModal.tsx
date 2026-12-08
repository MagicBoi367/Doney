import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FileSpreadsheet,
  Loader2,
  Lock,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  Exam,
  ExamSubmission,
  Question,
  TeacherPrivateClass,
  UserAccount,
} from '../../types/exam';
import { filterNonAdminExamSubmissions } from '../../utils/classManagement';
import {
  cleanExcelText,
  compareVietnameseNames,
  exportExamHistoryToExcel,
  formatExcelDurationVi,
  formatExcelSubmittedAtVi,
  numberExamAttemptsAndFilter,
  resolveSubmissionClassName,
} from '../../utils/excelHistoryExport';
import { localizeSubjectName, useLanguage } from '../../utils/i18n';
import {
  formatScoreVi,
  getSubjectMeta,
  isAdminUser,
  isResourceOwner,
  normalizeClassName,
  roundScore,
} from '../../utils/scoring2025';

type SortColumn =
  | 'name'
  | 'className'
  | 'score'
  | 'correctCount'
  | 'elapsedSeconds'
  | 'attemptNumber'
  | 'submittedAt';

type SortDirection = 'asc' | 'desc';

interface ExamResultRow {
  submission: ExamSubmission;
  attemptNumber: number;
  className: string;
  correctCount: number;
  wrongCount: number;
  totalQuestionsCount: number;
  submittedTimestamp: number;
}

interface PrivateExamResultsModalProps {
  exam: Exam | null;
  targetClass: TeacherPrivateClass | null;
  submissions: ExamSubmission[];
  questions: Question[];
  accounts: UserAccount[];
  currentUser: UserAccount | null;
  onClose: () => void;
}

function resolveQuestionCorrectWrong(sub: ExamSubmission): {
  correctCount: number;
  wrongCount: number;
  totalCount: number;
} {
  if (sub.questionResults && sub.questionResults.length > 0) {
    const correctCount = sub.questionResults.filter((r) => r.isFullyCorrect).length;
    const totalCount = sub.questionResults.length;
    return {
      correctCount,
      wrongCount: Math.max(0, totalCount - correctCount),
      totalCount,
    };
  }
  const part2Questions =
    sub.part2TotalStatements > 0 ? Math.ceil(sub.part2TotalStatements / 4) : 0;
  const part2CorrectFull =
    sub.part2TotalStatements > 0 ? Math.floor(sub.part2CorrectStatements / 4) : 0;
  const totalCount = sub.part1Total + part2Questions + sub.part3Total;
  const correctCount = sub.part1CorrectCount + part2CorrectFull + sub.part3CorrectCount;
  return {
    correctCount,
    wrongCount: Math.max(0, totalCount - correctCount),
    totalCount,
  };
}

export function PrivateExamResultsModal({
  exam,
  targetClass,
  submissions,
  questions,
  accounts,
  currentUser,
  onClose,
}: PrivateExamResultsModalProps) {
  const { language, tx } = useLanguage();
  const [classFilter, setClassFilter] = useState<string>('all');
  const [attemptFilter, setAttemptFilter] = useState<string>('all');
  const [sortColumn, setSortColumn] = useState<SortColumn>('submittedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    setClassFilter('all');
    setAttemptFilter('all');
    setSortColumn('submittedAt');
    setSortDirection('desc');
    setExportError(null);
  }, [exam?.id]);

  useEffect(() => {
    if (!exam) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [exam, onClose]);

  const accountMap = useMemo(
    () => new Map(accounts.map((acc) => [acc.id, acc])),
    [accounts],
  );

  const canViewResults = useMemo(() => {
    if (!exam || !currentUser) return false;
    if (isAdminUser(currentUser)) return true;
    if (isResourceOwner(exam, currentUser)) return true;
    if (targetClass && isResourceOwner(targetClass, currentUser)) return true;
    return false;
  }, [exam, targetClass, currentUser]);

  const numberedRows = useMemo<ExamResultRow[]>(() => {
    if (!exam || !canViewResults) return [];
    const examSubs = filterNonAdminExamSubmissions(
      submissions.filter((s) => s.examId === exam.id),
      accounts,
    );
    const numbered = numberExamAttemptsAndFilter(examSubs, accountMap, null);
    return numbered.map(({ submission, attemptNumber }) => {
      const resolvedClass =
        resolveSubmissionClassName(submission, accountMap) ||
        cleanExcelText(submission.studentClass);
      const { correctCount, wrongCount, totalCount } =
        resolveQuestionCorrectWrong(submission);
      const ts = new Date(submission.submittedAt).getTime();
      return {
        submission,
        attemptNumber,
        className: resolvedClass,
        correctCount,
        wrongCount,
        totalQuestionsCount: totalCount,
        submittedTimestamp: Number.isNaN(ts) ? 0 : ts,
      };
    });
  }, [exam, canViewResults, submissions, accountMap]);

  const classOptions = useMemo(() => {
    const unique = new Map<string, string>();
    for (const row of numberedRows) {
      if (!row.className) continue;
      const norm = normalizeClassName(row.className);
      if (!unique.has(norm)) {
        unique.set(norm, row.className);
      }
    }
    return Array.from(unique.values()).sort((a, b) =>
      a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' }),
    );
  }, [numberedRows]);

  const attemptOptions = useMemo(() => {
    const set = new Set<number>();
    for (const row of numberedRows) {
      set.add(row.attemptNumber);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [numberedRows]);

  const filteredRows = useMemo(() => {
    const normFilterClass =
      classFilter !== 'all' ? normalizeClassName(classFilter) : '';
    const attemptNum =
      attemptFilter !== 'all' ? Number.parseInt(attemptFilter, 10) : null;

    return numberedRows.filter((row) => {
      if (normFilterClass && normalizeClassName(row.className) !== normFilterClass) {
        return false;
      }
      if (attemptNum !== null && row.attemptNumber !== attemptNum) {
        return false;
      }
      return true;
    });
  }, [numberedRows, classFilter, attemptFilter]);

  const sortedRows = useMemo(() => {
    const copy = [...filteredRows];
    const dir = sortDirection === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      switch (sortColumn) {
        case 'name':
          return dir * compareVietnameseNames(a.submission.studentName, b.submission.studentName);
        case 'className':
          return (
            dir *
            a.className.localeCompare(b.className, 'vi', {
              numeric: true,
              sensitivity: 'base',
            })
          );
        case 'score':
          return dir * (a.submission.totalScore - b.submission.totalScore);
        case 'correctCount':
          return dir * (a.correctCount - b.correctCount);
        case 'elapsedSeconds':
          return dir * (a.submission.elapsedSeconds - b.submission.elapsedSeconds);
        case 'attemptNumber':
          return dir * (a.attemptNumber - b.attemptNumber);
        case 'submittedAt':
        default:
          return dir * (a.submittedTimestamp - b.submittedTimestamp);
      }
    });
    return copy;
  }, [filteredRows, sortColumn, sortDirection]);

  const stats = useMemo(() => {
    const total = filteredRows.length;
    if (total === 0) {
      return {
        total: 0,
        avgScore: 0,
        maxScore: 0,
        minScore: 0,
        passCount: 0,
        passRate: 0,
      };
    }
    let sum = 0;
    let maxScore = -Infinity;
    let minScore = Infinity;
    let passCount = 0;
    for (const row of filteredRows) {
      const s = row.submission.totalScore;
      sum += s;
      if (s > maxScore) maxScore = s;
      if (s < minScore) minScore = s;
      if (s >= 5) passCount += 1;
    }
    return {
      total,
      avgScore: roundScore(sum / total),
      maxScore: roundScore(maxScore),
      minScore: roundScore(minScore),
      passCount,
      passRate: Math.round((passCount / total) * 100),
    };
  }, [filteredRows]);

  const handleSort = (col: SortColumn) => {
    if (sortColumn === col) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(col);
      setSortDirection(col === 'name' || col === 'className' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (col: SortColumn) => {
    if (sortColumn !== col) {
      return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-blue-700 dark:text-blue-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-blue-700 dark:text-blue-400" />
    );
  };

  const handleExportExcel = async () => {
    if (!exam || !canViewResults || isExportingExcel || sortedRows.length === 0) {
      return;
    }
    setExportError(null);
    setIsExportingExcel(true);
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const attemptNum =
        attemptFilter !== 'all' ? Number.parseInt(attemptFilter, 10) : null;
      await exportExamHistoryToExcel({
        exam,
        submissions: sortedRows.map((r) => r.submission),
        questions,
        accounts,
        sessionLabel: '1',
        customTitle: exam.title,
        attemptNumber: Number.isFinite(attemptNum) ? attemptNum : null,
      });
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : tx('Không thể xuất file Excel. Vui lòng thử lại.', 'Failed to export Excel file.'),
      );
    } finally {
      setIsExportingExcel(false);
    }
  };

  if (!exam || typeof document === 'undefined') return null;

  const subjMeta = getSubjectMeta(exam.subject);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="private-exam-results-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-2.5 sm:p-6 dark:bg-slate-950/85"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-[95vw] sm:w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
                {tx('Mã đề', 'Code')}: {exam.roomCode}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {localizeSubjectName(exam.subject, subjMeta.name, language)}
              </span>
              {targetClass && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{targetClass.name}</span>
                </>
              )}
            </div>
            <h3
              id="private-exam-results-modal-title"
              className="mt-1 break-words font-display text-base font-bold text-slate-900 sm:text-xl dark:text-slate-50"
            >
              {tx('Kết quả bài thi:', 'Exam Results:')} {exam.title}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tx('Đóng bảng kết quả', 'Close results modal')}
            className="inline-flex min-h-[40px] min-w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!canViewResults ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-6 sm:p-8 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
              <Lock className="h-5 w-5" />
            </div>
            <p className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {tx('Không có quyền xem kết quả đề thi này', 'Access Denied')}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {tx(
                'Chỉ quản trị viên hoặc giáo viên sở hữu đề thi này mới có quyền xem bảng điểm và xuất Excel.',
                'Only administrators or the teacher who owns this exam can view results and export Excel.',
              )}
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
            {/* Quick Summary Stats */}
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {tx('Số bài đã nộp', 'Submissions')}
                </dt>
                <dd className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50">
                  {stats.total}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {tx('Điểm trung bình', 'Average Score')}
                </dt>
                <dd className="mt-1 font-mono text-lg font-bold text-blue-700 tabular-nums dark:text-blue-400">
                  {stats.total > 0 ? formatScoreVi(stats.avgScore) : '—'}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {tx('Điểm cao nhất', 'Highest Score')}
                </dt>
                <dd className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {stats.total > 0 ? formatScoreVi(stats.maxScore) : '—'}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {tx('Điểm thấp nhất', 'Lowest Score')}
                </dt>
                <dd className="mt-1 font-mono text-lg font-bold text-amber-700 tabular-nums dark:text-amber-400">
                  {stats.total > 0 ? formatScoreVi(stats.minScore) : '—'}
                </dd>
              </div>
              <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 sm:col-span-1 dark:border-slate-800 dark:bg-slate-950/50">
                <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {tx('Tỉ lệ đạt (≥ 5,0)', 'Pass Rate (≥ 5.0)')}
                </dt>
                <dd className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50">
                  {stats.total > 0 ? `${stats.passRate}% (${stats.passCount}/${stats.total})` : '—'}
                </dd>
              </div>
            </dl>

            {/* Filter & Export Controls */}
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label={tx('Lọc kết quả theo lớp', 'Filter results by class')}
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="all">{tx('Tất cả các lớp', 'All classes')}</option>
                  {classOptions.map((cls) => (
                    <option key={cls} value={cls}>
                      {tx('Lớp', 'Class')} {cls}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={tx('Lọc theo lần làm bài', 'Filter by attempt')}
                  value={attemptFilter}
                  onChange={(e) => setAttemptFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="all">{tx('Tất cả lần làm bài', 'All attempts')}</option>
                  {attemptOptions.map((num) => (
                    <option key={num} value={String(num)}>
                      {tx(`Lần ${num}`, `Attempt ${num}`)}
                    </option>
                  ))}
                </select>

                {(classFilter !== 'all' || attemptFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setClassFilter('all');
                      setAttemptFilter('all');
                    }}
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>{tx('Xóa lọc', 'Reset')}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={isExportingExcel || sortedRows.length === 0}
                onClick={handleExportExcel}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
              >
                {isExportingExcel ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                )}
                <span>
                  {isExportingExcel
                    ? tx('Đang xuất Excel...', 'Exporting...')
                    : tx('Xuất Excel', 'Export Excel')}
                </span>
              </button>
            </div>

            {exportError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{exportError}</span>
              </div>
            )}

            {/* Results Table */}
            {sortedRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-950/40">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {numberedRows.length === 0
                    ? tx('Chưa có học sinh nào nộp bài cho đề thi này.', 'No submissions recorded for this exam yet.')
                    : tx('Không có bài làm nào khớp với bộ lọc đã chọn.', 'No submissions match the selected filters.')}
                </p>
              </div>
            ) : (
              <>
              {/* Mobile Card View (< 768px) */}
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white md:hidden dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {sortedRows.map((row, idx) => {
                  const sub = row.submission;
                  const scoreColor =
                    sub.totalScore >= 8
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : sub.totalScore >= 5
                        ? 'text-blue-700 dark:text-blue-400'
                        : 'text-red-600 dark:text-red-400';
                  return (
                    <div key={`m-${sub.id}`} className="space-y-2 p-3.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="break-words font-semibold text-slate-900 dark:text-slate-100">
                            <span className="mr-1.5 font-mono text-slate-400 tabular-nums">#{idx + 1}</span>
                            {sub.studentName}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {sub.studentSbd && <span>SBD: {sub.studentSbd}</span>}
                            <span>{tx('Lớp', 'Class')}: {row.className || '—'}</span>
                            <span>·</span>
                            <span>{tx(`Lần ${row.attemptNumber}`, `#${row.attemptNumber}`)}</span>
                          </p>
                        </div>
                        <span className={`shrink-0 font-mono text-base font-bold tabular-nums ${scoreColor}`}>
                          {formatScoreVi(sub.totalScore)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                        <span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {row.correctCount} {tx('đúng', 'right')}
                          </span>
                          <span className="mx-1 text-slate-300 dark:text-slate-700">/</span>
                          <span className="font-semibold text-red-600 dark:text-red-400">
                            {row.wrongCount} {tx('sai', 'wrong')}
                          </span>
                        </span>
                        <span>
                          {formatExcelDurationVi(sub.elapsedSeconds)} · {formatExcelSubmittedAtVi(sub.submittedAt) || '—'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-slate-800">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
                      <th className="px-3.5 py-3 text-center whitespace-nowrap">STT</th>
                      <th
                        aria-sort={sortColumn === 'name' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                        className="px-3.5 py-3 whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('name')}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>{tx('Họ tên', 'Full Name')}</span>
                          {renderSortIcon('name')}
                        </button>
                      </th>
                      <th
                        aria-sort={sortColumn === 'className' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                        className="px-3.5 py-3 whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('className')}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>{tx('Lớp', 'Class')}</span>
                          {renderSortIcon('className')}
                        </button>
                      </th>
                      <th
                        aria-sort={sortColumn === 'score' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                        className="px-3.5 py-3 text-right whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('score')}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>{tx('Điểm', 'Score')}</span>
                          {renderSortIcon('score')}
                        </button>
                      </th>
                      <th
                        aria-sort={sortColumn === 'correctCount' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                        className="px-3.5 py-3 text-center whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('correctCount')}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>{tx('Số câu đúng / sai', 'Correct / Wrong')}</span>
                          {renderSortIcon('correctCount')}
                        </button>
                      </th>
                      <th
                        aria-sort={sortColumn === 'elapsedSeconds' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                        className="px-3.5 py-3 whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('elapsedSeconds')}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>{tx('Thời gian làm', 'Duration')}</span>
                          {renderSortIcon('elapsedSeconds')}
                        </button>
                      </th>
                      <th
                        aria-sort={sortColumn === 'attemptNumber' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                        className="px-3.5 py-3 text-center whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('attemptNumber')}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>{tx('Lần làm bài', 'Attempt')}</span>
                          {renderSortIcon('attemptNumber')}
                        </button>
                      </th>
                      <th
                        aria-sort={sortColumn === 'submittedAt' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                        className="px-3.5 py-3 whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('submittedAt')}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>{tx('Thời điểm nộp', 'Submitted At')}</span>
                          {renderSortIcon('submittedAt')}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                    {sortedRows.map((row, idx) => {
                      const sub = row.submission;
                      const scoreColor =
                        sub.totalScore >= 8
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : sub.totalScore >= 5
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-red-600 dark:text-red-400';

                      return (
                        <tr
                          key={sub.id}
                          className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-3.5 py-2.5 text-center font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {sub.studentName}
                            </p>
                            {sub.studentSbd && (
                              <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                SBD: {sub.studentSbd}
                              </p>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-xs font-medium text-slate-700 dark:text-slate-300">
                            {row.className || '—'}
                          </td>
                          <td className={`px-3.5 py-2.5 text-right font-mono text-sm font-bold tabular-nums whitespace-nowrap ${scoreColor}`}>
                            {formatScoreVi(sub.totalScore)}
                          </td>
                          <td className="px-3.5 py-2.5 text-center font-mono text-xs tabular-nums whitespace-nowrap">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {row.correctCount} {tx('đúng', 'right')}
                            </span>
                            <span className="mx-1 text-slate-300 dark:text-slate-700">/</span>
                            <span className="font-semibold text-red-600 dark:text-red-400">
                              {row.wrongCount} {tx('sai', 'wrong')}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap dark:text-slate-300">
                            {formatExcelDurationVi(sub.elapsedSeconds)}
                          </td>
                          <td className="px-3.5 py-2.5 text-center font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap dark:text-slate-300">
                            {tx(`Lần ${row.attemptNumber}`, `#${row.attemptNumber}`)}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap dark:text-slate-300">
                            {formatExcelSubmittedAtVi(sub.submittedAt) || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
