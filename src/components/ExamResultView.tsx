import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  FileText,
  History,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ExamSubmission } from '../types/exam';
import {
  localizeAcademicRank,
  localizeCognitiveLevel,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import { ActionLogModal } from './ActionLogModal';
import {
  classifyAcademicRankTT22,
  formatDurationMMSS,
  formatScoreVi,
  getSubjectMeta,
  isShortAnswerCorrect,
  OPTION_LETTERS,
  scorePart2Question,
} from '../utils/scoring2025';
import { resolvePart2Explanation } from '../utils/examFileParser';

interface ExamResultViewProps {
  submission: ExamSubmission;
  attemptSubmissions?: ExamSubmission[];
  showSolutions?: boolean;
  onSelectSubmission?: (sub: ExamSubmission) => void;
  onBack: () => void;
}

export function ExamResultView({
  submission,
  attemptSubmissions,
  showSolutions = true,
  onSelectSubmission,
  onBack,
}: ExamResultViewProps) {
  const { language, tx } = useLanguage();
  const rank = classifyAcademicRankTT22(submission.totalScore);
  const subjectMeta = getSubjectMeta(submission.subject);

  const rankBadgeTone: Record<typeof rank.tone, string> = {
    emerald:
      'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-800',
    blue: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/50 dark:border-blue-800',
    amber:
      'text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-800',
    red: 'text-red-700 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/50 dark:border-red-800',
  };

  const resultMap = new Map(
    submission.questionResults.map((r) => [r.questionId, r]),
  );

  const [actionLogOpen, setActionLogOpen] = useState(false);
  const actionLogsCount = submission.actionLogs?.length ?? 0;

  const breakdownCardCount =
    (submission.part1Total > 0 ? 1 : 0) +
    (submission.part2TotalStatements > 0 ? 1 : 0) +
    (submission.part3Total > 0 ? 1 : 0) +
    1;

  const breakdownGridColsClass =
    breakdownCardCount >= 4
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
      : breakdownCardCount === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : breakdownCardCount === 2
          ? 'grid-cols-1 sm:grid-cols-2'
          : 'grid-cols-1';

  const totalReviewedQuestions =
    submission.variantSnapshot.part1.length +
    submission.variantSnapshot.part2.length +
    submission.variantSnapshot.part3.length;

  const sortedAttempts = useMemo(() => {
    const base =
      attemptSubmissions && attemptSubmissions.length > 0
        ? attemptSubmissions
        : [submission];
    const withActive = base.some((item) => item.id === submission.id)
      ? base
      : [submission, ...base];
    return [...withActive].sort(
      (a, b) =>
        new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime(),
    );
  }, [attemptSubmissions, submission]);

  const activeAttemptIndex = Math.max(
    1,
    sortedAttempts.findIndex((item) => item.id === submission.id) + 1,
  );
  const hasMultipleAttempts = sortedAttempts.length > 1;
  const highestAttemptScore = useMemo(
    () =>
      sortedAttempts.length > 0
        ? Math.max(...sortedAttempts.map((item) => item.totalScore))
        : submission.totalScore,
    [sortedAttempts, submission.totalScore],
  );
  const averageAttemptScore = useMemo(
    () =>
      sortedAttempts.length > 0
        ? sortedAttempts.reduce((acc, item) => acc + item.totalScore, 0) /
          sortedAttempts.length
        : submission.totalScore,
    [sortedAttempts, submission.totalScore],
  );

  const formatSubmittedTimestamp = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(language === 'en' ? 'en-GB' : 'vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[border-color,background-color,transform] duration-150 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{tx('Quay lại', 'Back')}</span>
        </button>

        {actionLogsCount > 0 && (
          <button
            type="button"
            onClick={() => setActionLogOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-700 tabular-nums shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[border-color,background-color,color,transform] duration-150 hover:-translate-y-0.5 hover:border-blue-600 hover:text-blue-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:text-blue-300"
          >
            <Activity className="h-3.5 w-3.5" />
            <span>{tx('Xem nhật ký thao tác', 'View action log')} ({actionLogsCount})</span>
          </button>
        )}
      </div>

      {/* Score Certificate Header */}
      <section className="classroom-section-card classroom-stagger-1 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700">
        <div
          aria-hidden="true"
          className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#0057FF]/70 via-[#06B6D4]/50 to-transparent dark:from-[#22D3EE]/65 dark:via-[#0057FF]/35"
        />
        <div className="p-6">
          <div className="flex flex-col justify-between gap-5 border-b border-slate-200/85 pb-5 md:flex-row md:items-center dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50/90 text-[#0057FF] ring-1 ring-blue-100/90 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                <Award className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#0057FF] dark:text-[#22D3EE]">
                  {tx(
                    'Phiếu kết quả chấm tự động chuẩn Bộ GD&ĐT 2025',
                    'Automated Score Report · 2025 Assessment Standard',
                  )}
                </p>
                <h1 className="mt-0.5 font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
                  {submission.examTitle}
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {submission.studentName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {tx('SBD', 'ID')}: {submission.studentSbd}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {tx('Lớp', 'Class')} {submission.studentClass}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {tx('Môn', 'Subject')} {localizeSubjectName(submission.subject, subjectMeta.name, language)}
                  </span>
                  {hasMultipleAttempts && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#0057FF] tabular-nums dark:text-[#22D3EE]">
                        {tx(
                          `Lần ${activeAttemptIndex}/${sortedAttempts.length}`,
                          `Attempt ${activeAttemptIndex}/${sortedAttempts.length}`,
                        )}
                      </span>
                    </>
                  )}
                  {formatSubmittedTimestamp(submission.submittedAt) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatSubmittedTimestamp(submission.submittedAt)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4 shrink-0 self-start md:self-auto">
              <div className="text-left md:text-right">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  {tx('Tổng điểm (Thang 10)', 'Total Score (10.0 Scale)')}
                </span>
                <span className="font-mono text-3xl font-extrabold text-blue-700 tabular-nums sm:text-4xl dark:text-blue-400">
                  {formatScoreVi(submission.totalScore)}
                </span>
              </div>
              <div
                className={`rounded-xl border px-3.5 py-2 text-center ${rankBadgeTone[rank.tone]}`}
              >
                <span className="block text-[11px] font-medium opacity-80">
                  {tx('Xếp loại TT 22', 'Performance Tier')}
                </span>
                <span className="font-display text-sm font-bold">
                  {localizeAcademicRank(rank.label, language)}
                </span>
              </div>
            </div>
          </div>

          {/* Parts Breakdown + Proctoring */}
          <div className={`mt-5 grid gap-4 ${breakdownGridColsClass}`}>
            {submission.part1Total > 0 && (
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tx('Phần I · Nhiều lựa chọn', 'Part I · Multiple Choice')}
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    {formatScoreVi(submission.part1Score)} {tx('đ', 'pts')}
                  </p>
                </div>
                <p className="mt-2.5 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                  {tx('Đúng', 'Correct')} {submission.part1CorrectCount}/{submission.part1Total} {tx('câu', 'qs')}
                </p>
              </div>
            )}

            {submission.part2TotalStatements > 0 && (
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tx('Phần II · Đúng/Sai (Lũy tiến)', 'Part II · True/False (Progressive)')}
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    {formatScoreVi(submission.part2Score)} {tx('đ', 'pts')}
                  </p>
                </div>
                <p className="mt-2.5 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                  {tx('Đúng', 'Correct')} {submission.part2CorrectStatements}/{submission.part2TotalStatements} {tx('ý nhỏ', 'items')}
                </p>
              </div>
            )}

            {submission.part3Total > 0 && (
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tx('Phần III · Trả lời ngắn', 'Part III · Short Answer')}
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    {formatScoreVi(submission.part3Score)} {tx('đ', 'pts')}
                  </p>
                </div>
                <p className="mt-2.5 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                  {tx('Đúng', 'Correct')} {submission.part3CorrectCount}/{submission.part3Total} {tx('câu', 'qs')}
                </p>
              </div>
            )}

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {tx('Thời gian & Giám sát', 'Time & Proctoring')}
                </p>
                <p className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  <Clock className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                  {formatDurationMMSS(submission.elapsedSeconds)}
                </p>
                {submission.submissionReason === 'timeout' && (
                  <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
                    {tx('Tự động nộp khi hết giờ', 'Auto-submitted on timeout')}
                  </p>
                )}
              </div>
              <p className="mt-2.5 flex items-center gap-1 text-xs">
                {submission.violations.length === 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {tx('Hợp lệ (0 vi phạm)', 'Valid (0 violations)')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {submission.violations.length} {tx('cảnh báo chuyển tab', 'tab-switch alerts')}
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* All Attempts Score History (when submitted multiple times) */}
          {hasMultipleAttempts && (
            <div className="mt-6 border-t border-slate-200/85 pt-5 dark:border-slate-800">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50/90 text-[#0057FF] ring-1 ring-blue-100/90 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                    <History className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      {tx(
                        `Điểm tất cả các lần làm bài (${sortedAttempts.length} lần)`,
                        `All Attempt Scores (${sortedAttempts.length} attempts)`,
                      )}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tx(
                        'Chọn từng lần làm bài để xem chi tiết điểm thành phần và đáp án giải thích.',
                        'Select any attempt to inspect its detailed score breakdown and answer review.',
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400">
                    {tx('Cao nhất:', 'Best:')}{' '}
                    <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                      {formatScoreVi(highestAttemptScore)} {tx('đ', 'pts')}
                    </strong>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {tx('Trung bình:', 'Average:')}{' '}
                    <strong className="font-mono text-blue-700 dark:text-blue-400">
                      {formatScoreVi(averageAttemptScore)} {tx('đ', 'pts')}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sortedAttempts.map((attempt, idx) => {
                  const isActive = attempt.id === submission.id;
                  const attemptRank = classifyAcademicRankTT22(attempt.totalScore);
                  const isBest =
                    Math.abs(attempt.totalScore - highestAttemptScore) < 0.001;
                  const partFragments: string[] = [];
                  if (attempt.part1Total > 0) {
                    partFragments.push(`PI: ${formatScoreVi(attempt.part1Score)}`);
                  }
                  if (attempt.part2TotalStatements > 0) {
                    partFragments.push(`PII: ${formatScoreVi(attempt.part2Score)}`);
                  }
                  if (attempt.part3Total > 0) {
                    partFragments.push(`PIII: ${formatScoreVi(attempt.part3Score)}`);
                  }

                  return (
                    <button
                      key={attempt.id}
                      type="button"
                      onClick={() => onSelectSubmission?.(attempt)}
                      aria-pressed={isActive}
                      className={`group flex w-full cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-0.5 ${
                        isActive
                          ? 'border-[#0057FF]/80 bg-blue-50/60 ring-1 ring-[#0057FF]/20 shadow-[0_6px_16px_-10px_rgba(0,87,255,0.28)] dark:border-[#22D3EE]/70 dark:bg-blue-950/35 dark:ring-[#22D3EE]/20'
                          : 'border-slate-200 bg-slate-50/50 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700 dark:hover:bg-slate-900/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-display text-xs font-bold ${
                              isActive
                                ? 'text-[#0057FF] dark:text-[#22D3EE]'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {tx(`Lần ${idx + 1}`, `Attempt ${idx + 1}`)}
                          </span>
                          {isActive ? (
                            <span className="text-[11px] font-semibold text-[#0057FF] dark:text-[#22D3EE]">
                              · {tx('Đang xem', 'Viewing')}
                            </span>
                          ) : isBest ? (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              · {tx('Cao nhất', 'Best')}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {localizeAcademicRank(attemptRank.label, language)}
                        </span>
                      </div>

                      <div className="mt-2 flex items-baseline justify-between gap-2">
                        <span className="font-mono text-xl font-extrabold text-blue-700 tabular-nums dark:text-blue-400">
                          {formatScoreVi(attempt.totalScore)} {tx('đ', 'pts')}
                        </span>
                        {partFragments.length > 0 && (
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {partFragments.join(' · ')}
                          </span>
                        )}
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-[11px] text-slate-500 tabular-nums dark:border-slate-800/80 dark:text-slate-400">
                        <span className="font-mono">
                          {formatSubmittedTimestamp(attempt.submittedAt)}
                        </span>
                        <span className="font-mono">
                          {formatDurationMMSS(attempt.elapsedSeconds)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Proctoring Incident Log if any */}
          {submission.violations.length > 0 && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">
                {tx('Nhật ký giám sát phòng thi', 'Proctoring Incident Log')} ({submission.violations.length} {tx('sự kiện', 'events')})
              </p>
              <ul className="mt-2 space-y-1">
                {submission.violations.map((v, i) => (
                  <li key={i} className="font-mono tabular-nums">
                    [{new Date(v.timestamp).toLocaleTimeString(language === 'en' ? 'en-US' : 'vi-VN')}] {v.detail}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Detailed Question-by-Question Review */}
      {showSolutions && (
        <section className="classroom-section-card classroom-stagger-2 relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:hover:border-slate-700">
          <div
            aria-hidden="true"
            className="h-0.5 w-full shrink-0 bg-gradient-to-r from-[#06B6D4]/80 via-[#0057FF]/45 to-transparent dark:from-[#22D3EE]/70 dark:via-[#0057FF]/35"
          />
          <div className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/85 pb-4 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50/90 text-[#0057FF] ring-1 ring-blue-100/90 dark:bg-blue-500/15 dark:text-[#22D3EE] dark:ring-blue-500/30">
                  <FileText className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {tx('Chi tiết bài làm & Đáp án giải thích', 'Detailed Review & Explanations')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      'Đối chiếu câu trả lời của bạn với đáp án chuẩn và lời giải chi tiết từng phần.',
                      'Compare your answers with the answer key and detailed explanations per section.',
                    )}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                {totalReviewedQuestions} {tx('câu hỏi', 'questions')}
              </span>
            </div>

            <div className="mt-5 space-y-6">

          {/* Part I Review */}
          {submission.variantSnapshot.part1.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {tx('Phần I. Trắc nghiệm nhiều lựa chọn', 'Part I. Multiple Choice')}
              </h3>
              {submission.variantSnapshot.part1.map((q, idx) => {
                const userChoice = submission.answers.part1[q.id];
                const res = resultMap.get(q.id);
                const isCorrect = res?.isFullyCorrect;

                return (
                  <article
                    key={q.id}
                    style={{ animationDelay: `${Math.min(idx, 8) * 28}ms` }}
                    className="exam-question-card rounded-xl border border-slate-200 bg-slate-50/50 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                        {tx('Câu', 'Question')} {idx + 1} · {q.topic} · {localizeCognitiveLevel(q.level, language)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isCorrect
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {isCorrect ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                        {isCorrect
                          ? `${tx('Đúng', 'Correct')} (+${formatScoreVi(res?.earned ?? 0)}${tx('đ', ' pts')})`
                          : tx('Sai (0,00đ)', 'Incorrect (0.00 pts)')}
                      </span>
                    </div>

                    <p className="mt-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {q.prompt}
                    </p>

                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {q.options.map((opt, oIdx) => {
                        const isRightAns = q.correctOptionIndex === oIdx;
                        const isUserAns = userChoice === oIdx;
                        let style =
                          'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300';
                        if (isRightAns) {
                          style =
                            'border-emerald-300 bg-emerald-50 text-emerald-950 font-semibold dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200';
                        } else if (isUserAns && !isRightAns) {
                          style =
                            'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200';
                        }

                        return (
                          <div
                            key={oIdx}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-transform duration-150 hover:-translate-y-0.5 ${style}`}
                          >
                            <span className="flex min-w-0 items-start gap-2 leading-snug">
                              <strong className="shrink-0 font-mono">
                                {OPTION_LETTERS[oIdx]}.
                              </strong>
                              <span className="min-w-0 break-words">{opt}</span>
                            </span>
                            {isRightAns && (
                              <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
                                {tx('Đáp án đúng', 'Correct answer')}
                              </span>
                            )}
                            {isUserAns && !isRightAns && (
                              <span className="shrink-0 font-semibold text-red-600 dark:text-red-400">
                                {tx('Bạn chọn', 'Your pick')}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                      <strong>{tx('Lời giải:', 'Explanation:')}</strong> {q.explanation}
                    </p>
                  </article>
                );
              })}
            </div>
          )}

          {/* Part II Review */}
          {submission.variantSnapshot.part2.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {tx(
                  'Phần II. Trắc nghiệm Đúng/Sai (Chấm lũy tiến 0,10 · 0,25 · 0,50 · 1,00)',
                  'Part II. True/False (Progressive 0.10 · 0.25 · 0.50 · 1.00)',
                )}
              </h3>
              {submission.variantSnapshot.part2.map((q, idx) => {
                const userStmts = submission.answers.part2[q.id] ?? {};
                const res = resultMap.get(q.id);
                const correctCount = res?.correctStatementsCount ?? 0;
                const earned = res?.earned ?? scorePart2Question(correctCount, 1.0);

                return (
                  <article
                    key={q.id}
                    style={{ animationDelay: `${Math.min(idx, 8) * 28}ms` }}
                    className="exam-question-card rounded-xl border border-slate-200 bg-slate-50/50 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                        {tx('Câu', 'Question')} {idx + 1} ({tx('Phần II', 'Part II')}) · {q.topic} · {localizeCognitiveLevel(q.level, language)}
                      </span>
                      <span className="font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                        {tx('Đúng', 'Correct')} {correctCount}/4 {tx('ý', 'items')} (+{formatScoreVi(earned)}{tx('đ', ' pts')})
                      </span>
                    </div>

                    <p className="mt-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {q.prompt}
                    </p>

                    <div className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {(q.statements ?? []).map((stmt) => {
                        const userPick = userStmts[stmt.id];
                        const isMatch = userPick !== undefined && userPick === stmt.isTrue;
                        return (
                          <div
                            key={stmt.id}
                            className="exam-stmt-row flex flex-col justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-slate-50/70 sm:flex-row sm:items-center dark:hover:bg-slate-800/40"
                          >
                            <span className="text-slate-800 dark:text-slate-200">
                              <strong className="mr-1.5 font-mono">{stmt.id})</strong>
                              {stmt.text}
                            </span>
                            <div className="flex items-center gap-3 shrink-0 font-mono">
                              <span className="text-slate-600 dark:text-slate-400">
                                {tx('Bạn chọn:', 'Yours:')}{' '}
                                <strong className="text-slate-800 dark:text-slate-200">
                                  {userPick === undefined
                                    ? tx('Bỏ trống', 'Blank')
                                    : userPick
                                      ? tx('Đúng', 'True')
                                      : tx('Sai', 'False')}
                                </strong>
                              </span>
                              <span className="text-slate-900 dark:text-slate-100">
                                {tx('Đáp án:', 'Key:')}{' '}
                                <strong>
                                  {stmt.isTrue ? tx('Đúng', 'True') : tx('Sai', 'False')}
                                </strong>
                              </span>
                              {isMatch ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <XCircle className="h-4 w-4 text-red-500 dark:text-red-400" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                      <strong>{tx('Giải thích chi tiết:', 'Detailed explanation:')}</strong>{' '}
                      {resolvePart2Explanation(q.statements, q.explanation)}
                    </p>
                  </article>
                );
              })}
            </div>
          )}

          {/* Part III Review */}
          {submission.variantSnapshot.part3.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {tx('Phần III. Trắc nghiệm trả lời ngắn', 'Part III. Short Answer')}
              </h3>
              {submission.variantSnapshot.part3.map((q, idx) => {
                const userAns = submission.answers.part3[q.id] ?? '';
                const res = resultMap.get(q.id);
                const isCorrect =
                  res?.isFullyCorrect ??
                  isShortAnswerCorrect(userAns, q.shortAnswer, q.acceptedAnswers);

                return (
                  <article
                    key={q.id}
                    style={{ animationDelay: `${Math.min(idx, 8) * 28}ms` }}
                    className="exam-question-card rounded-xl border border-slate-200 bg-slate-50/50 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)] hover:-translate-y-0.5 hover:border-blue-200/90 hover:bg-white hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-950/40 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-900/80"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                        {tx('Câu', 'Question')} {idx + 1} ({tx('Phần III', 'Part III')}) · {q.topic} · {localizeCognitiveLevel(q.level, language)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isCorrect
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {isCorrect ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                        {isCorrect
                          ? `${tx('Chính xác', 'Correct')} (+${formatScoreVi(res?.earned ?? 0)}${tx('đ', ' pts')})`
                          : tx('Chưa đúng (0,00đ)', 'Incorrect (0.00 pts)')}
                      </span>
                    </div>

                    <p className="mt-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {q.prompt}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-4 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
                        <span className="text-slate-500 dark:text-slate-400">
                          {tx('Câu trả lời của bạn:', 'Your answer:')}{' '}
                        </span>
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          {userAns || tx('(Bỏ trống)', '(Blank)')}
                        </span>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-800 dark:bg-emerald-950/40">
                        <span className="text-emerald-800 dark:text-emerald-300">
                          {tx('Đáp án chuẩn:', 'Expected answer:')}{' '}
                        </span>
                        <span className="font-mono font-bold text-emerald-900 dark:text-emerald-200">
                          {q.shortAnswer}
                        </span>
                      </div>
                    </div>

                    <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                      <strong>{tx('Lời giải:', 'Explanation:')}</strong> {q.explanation}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
            </div>
          </div>
        </section>
      )}
      {actionLogOpen && (
        <ActionLogModal
          submission={submission}
          onClose={() => setActionLogOpen(false)}
        />
      )}
    </div>
  );
}

