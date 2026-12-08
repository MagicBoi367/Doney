import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  QuestionBankFileKind,
  QuestionBankFileRecord,
  UserAccount,
} from '../../types/exam';
import { localizeGradeText, localizeSubjectName, useLanguage } from '../../utils/i18n';
import {
  canDeleteQuestionBankFile,
  formatFileSizeLabel,
} from '../../utils/questionBankFiles';
import { formatGradeLabel, getSubjectMeta } from '../../utils/scoring2025';
import {
  highlightNormalizedViMatch,
  includesNormalizedVi,
  normalizeVietnameseSearch,
} from '../../utils/textSearch';

export interface UploaderCardGroup {
  account: UserAccount;
  allFiles: QuestionBankFileRecord[];
  questionFiles: QuestionBankFileRecord[];
  answerFiles: QuestionBankFileRecord[];
  matchedByContentOrCode: boolean;
  latestUploadedAt: string;
}

interface QuestionBankUploaderCardsProps {
  groups: UploaderCardGroup[];
  searchQuery: string;
  fileKindFilter: 'all' | QuestionBankFileKind;
  currentUser: UserAccount | null;
  expandedUserIds: Set<string>;
  isLoading?: boolean;
  loadError?: string | null;
  onRetryLoad?: () => void;
  onToggleUserExpand: (userId: string) => void;
  onPreviewFile: (file: QuestionBankFileRecord) => void;
  onDownloadFile: (file: QuestionBankFileRecord) => void;
  onDeleteFile: (file: QuestionBankFileRecord) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onOpenImportModal: () => void;
}

const HONORIFIC_PREFIX_RE = /^(ths|ts|pgs|gs|cn|ks|cô|co|thầy|thay)\.?$/i;

function getInitials(fullName: string): string {
  const withoutParens = fullName.replace(/\([^)]*\)/g, ' ');
  const rawParts = withoutParens
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);

  const cleanedParts = rawParts.filter((p) => !HONORIFIC_PREFIX_RE.test(p));
  const parts = cleanedParts.length > 0 ? cleanedParts : rawParts;

  if (parts.length === 0) return 'GV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function QuestionBankUploaderCards({
  groups,
  searchQuery,
  fileKindFilter,
  currentUser,
  expandedUserIds,
  isLoading = false,
  loadError = null,
  onRetryLoad,
  onToggleUserExpand,
  onPreviewFile,
  onDownloadFile,
  onDeleteFile,
  hasActiveFilters,
  onResetFilters,
  onOpenImportModal,
}: QuestionBankUploaderCardsProps) {
  const { language, tx } = useLanguage();
  const [failedAvatarIds, setFailedAvatarIds] = useState<Set<string>>(() => new Set());
  const normalizedQuery = useMemo(
    () => normalizeVietnameseSearch(searchQuery),
    [searchQuery],
  );

  if (isLoading && groups.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-live="polite">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700 dark:text-blue-400" />
          <span>
            {tx(
              'Đang tải danh sách giáo viên và tệp đã tải lên...',
              'Loading teachers and uploaded files...',
            )}
          </span>
        </div>
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="animate-pulse rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-3.5">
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
        className="rounded-xl border border-red-200 bg-red-50/70 p-8 text-center dark:border-red-900/60 dark:bg-red-950/30"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-300">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          {tx('Không thể tải dữ liệu Ngân hàng câu hỏi', 'Unable to load Question Bank files')}
        </p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-red-700 dark:text-red-300">
          {loadError}
        </p>
        {onRetryLoad && (
          <div className="mt-4">
            <button
              type="button"
              onClick={onRetryLoad}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{tx('Thử tải lại', 'Retry')}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          {hasActiveFilters
            ? tx('Không tìm thấy giáo viên hoặc tệp phù hợp', 'No matching teachers or files found')
            : !currentUser
              ? tx('Chưa đăng nhập tài khoản Giáo viên / Admin', 'Sign in as Teacher or Admin')
              : tx('Chưa có giáo viên nào tải file lên', 'No uploaded files yet')}
        </p>
        <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {hasActiveFilters
            ? tx(
                'Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc môn học và loại tệp.',
                'Try adjusting your search keywords or resetting the subject and file type filters.',
              )
            : !currentUser
              ? tx(
                  'Bạn đang ở chế độ xem thử. Vui lòng đăng nhập bằng tài khoản Giáo viên hoặc Admin để tải lên và quản lý file theo người dùng.',
                  'You are in guest preview. Please sign in with a Teacher or Admin account to upload and view files by user.',
                )
              : tx(
                  'Khi bạn tải lên File câu hỏi hoặc File đáp án từ mục "Nhập file Đề & Đáp án" hoặc khi soạn đề, danh sách người tải lên và toàn bộ file sẽ hiển thị tại đây.',
                  'Uploaded Question and Answer files from "Import Exam & Key" or Exam Builder will appear here grouped by uploader.',
                )}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {tx('Đặt lại bộ lọc', 'Reset filters')}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenImportModal}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{tx('Nhập file Đề & Đáp án', 'Import Exam & Key')}</span>
          </button>
        </div>
      </div>
    );
  }

  const formatUploadDate = (iso: string) => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return '—';
    return parsed.toLocaleString(language === 'en' ? 'en-GB' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const doesFileMatchQuery = (file: QuestionBankFileRecord): boolean => {
    if (!normalizedQuery) return false;
    return (
      includesNormalizedVi(file.fileName, normalizedQuery) ||
      includesNormalizedVi(file.examCode, normalizedQuery) ||
      includesNormalizedVi(file.pairedFileName, normalizedQuery) ||
      includesNormalizedVi(file.examTitle, normalizedQuery)
    );
  };

  const renderFileRow = (file: QuestionBankFileRecord) => {
    const isMatched = doesFileMatchQuery(file);
    const canDelete = canDeleteQuestionBankFile(file, currentUser);
    const subjectMeta = getSubjectMeta(file.subject);
    const subjectLabel = localizeSubjectName(file.subject, subjectMeta.name, language);
    const gradeLabel = localizeGradeText(formatGradeLabel(file.grade), language);
    const showExamTitle =
      Boolean(file.examTitle) &&
      normalizeVietnameseSearch(file.examTitle ?? '') !==
        normalizeVietnameseSearch(file.fileName.replace(/\.[^.]+$/, ''));

    return (
      <div
        key={file.id}
        className={`flex flex-col justify-between gap-3 rounded-lg border px-3.5 py-3 transition-colors sm:flex-row sm:items-center ${
          isMatched
            ? 'border-amber-300 bg-amber-50/70 dark:border-amber-700/70 dark:bg-amber-950/30'
            : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/40'
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start gap-2">
            {file.kind === 'question' ? (
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
            ) : (
              <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            )}
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
                {normalizedQuery
                  ? highlightNormalizedViMatch(file.fileName, searchQuery)
                  : file.fileName}
              </p>
              {showExamTitle && file.examTitle && (
                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {tx('Bộ đề:', 'Exam set:')}{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {normalizedQuery
                      ? highlightNormalizedViMatch(file.examTitle, searchQuery)
                      : file.examTitle}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-6 text-[11px] text-slate-500 tabular-nums sm:text-xs dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {file.format}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatUploadDate(file.uploadedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatFileSizeLabel(file.fileSize)}</span>

            {file.kind === 'question' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {file.questionCount ?? 0} {tx('câu hỏi', 'questions')}
                </span>
              </>
            )}

            {file.kind === 'answer' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="max-w-full truncate">
                  {tx('File đề:', 'Question file:')}{' '}
                  <strong className="font-medium text-slate-700 dark:text-slate-200">
                    {file.pairedFileName
                      ? normalizedQuery
                        ? highlightNormalizedViMatch(file.pairedFileName, searchQuery)
                        : file.pairedFileName
                      : tx('Chưa gắn file đề', 'Unlinked')}
                  </strong>
                </span>
              </>
            )}

            <span aria-hidden="true">·</span>
            <span className="text-blue-700 dark:text-blue-400">
              {subjectLabel} · {gradeLabel}
            </span>

            {file.examCode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {tx('Mã đề:', 'Code:')}{' '}
                  {normalizedQuery
                    ? highlightNormalizedViMatch(file.examCode, searchQuery)
                    : file.examCode}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-0 sm:pl-0">
          <button
            type="button"
            onClick={() => onPreviewFile(file)}
            className="inline-flex min-h-[44px] sm:min-h-0 cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{tx('Xem', 'View')}</span>
          </button>
          <button
            type="button"
            onClick={() => onDownloadFile(file)}
            className="inline-flex min-h-[44px] sm:min-h-0 cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{tx('Tải xuống', 'Download')}</span>
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => onDeleteFile(file)}
              className="inline-flex min-h-[44px] sm:min-h-0 cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{tx('Xóa', 'Delete')}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const { account, questionFiles, answerFiles, allFiles } = group;
        const isExpanded = expandedUserIds.has(account.id);
        const showAvatarImg =
          Boolean(account.avatarUrl) && !failedAvatarIds.has(account.id);
        const roleLabel =
          account.role === 'admin'
            ? tx('Admin', 'Admin')
            : tx('Giáo viên', 'Teacher');

        const showQuestionGroup =
          fileKindFilter === 'all' || fileKindFilter === 'question';
        const showAnswerGroup =
          fileKindFilter === 'all' || fileKindFilter === 'answer';

        return (
          <section
            key={account.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            {/* Card Header */}
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => onToggleUserExpand(account.id)}
              className="flex w-full cursor-pointer items-center justify-between gap-3.5 px-5 py-4 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                {showAvatarImg ? (
                  <img
                    src={account.avatarUrl}
                    alt={account.fullName}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedAvatarIds((prev) => new Set(prev).add(account.id))
                    }
                    className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                  />
                ) : (
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      account.role === 'admin'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'bg-blue-700 text-white dark:bg-blue-600'
                    }`}
                  >
                    {getInitials(account.fullName)}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-slate-50">
                      {normalizedQuery
                        ? highlightNormalizedViMatch(account.fullName, searchQuery)
                        : account.fullName}
                    </h2>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        account.role === 'admin'
                          ? 'text-slate-700 dark:text-slate-300'
                          : 'text-blue-700 dark:text-blue-400'
                      }`}
                    >
                      {roleLabel}
                    </span>
                  </div>

                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span>
                      <strong className="font-semibold text-slate-800 dark:text-slate-200">
                        {questionFiles.length}
                      </strong>{' '}
                      {tx('file câu hỏi', 'question files')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="font-semibold text-slate-800 dark:text-slate-200">
                        {answerFiles.length}
                      </strong>{' '}
                      {tx('file đáp án', 'answer files')}
                    </span>
                    {account.email && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{account.email}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {/* Expanded Scrollable Panel */}
            {isExpanded && (
              <div className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                {allFiles.length === 0 ? (
                  <div className="px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {tx('Chưa tải file nào', 'No files uploaded yet')}
                  </div>
                ) : (
                  <div className="qb-scroll-area max-h-[55dvh] sm:max-h-[400px] touch-pan-y space-y-4 overflow-y-auto px-3.5 py-4 sm:px-5">
                    {showQuestionGroup && (
                      <div>
                        <div className="flex items-center justify-between gap-2 pb-2">
                          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            📄 {tx('File câu hỏi', 'Question Files')}{' '}
                            <span className="font-mono font-normal text-slate-500 tabular-nums dark:text-slate-400">
                              ({questionFiles.length})
                            </span>
                          </h3>
                        </div>
                        {questionFiles.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-slate-200 px-3.5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            {tx('Chưa tải file nào', 'No files uploaded yet')}
                          </p>
                        ) : (
                          <div className="space-y-2">{questionFiles.map(renderFileRow)}</div>
                        )}
                      </div>
                    )}

                    {showAnswerGroup && (
                      <div
                        className={
                          showQuestionGroup
                            ? 'border-t border-slate-100 pt-4 dark:border-slate-800'
                            : ''
                        }
                      >
                        <div className="flex items-center justify-between gap-2 pb-2">
                          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            ✅ {tx('File đáp án', 'Answer Files')}{' '}
                            <span className="font-mono font-normal text-slate-500 tabular-nums dark:text-slate-400">
                              ({answerFiles.length})
                            </span>
                          </h3>
                        </div>
                        {answerFiles.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-slate-200 px-3.5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            {tx('Chưa tải file nào', 'No files uploaded yet')}
                          </p>
                        ) : (
                          <div className="space-y-2">{answerFiles.map(renderFileRow)}</div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
