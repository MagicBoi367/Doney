import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FileText,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Question, QuestionBankFileRecord } from '../../types/exam';
import { useLanguage } from '../../utils/i18n';
import { formatFileSizeLabel } from '../../utils/questionBankFiles';
import {
  formatGradeLabel,
  getSubjectMeta,
  OPTION_LETTERS,
} from '../../utils/scoring2025';
import { localizeGradeText, localizeSubjectName } from '../../utils/i18n';

interface QuestionBankFilePreviewModalProps {
  file: QuestionBankFileRecord;
  linkedQuestions: Question[];
  canDelete: boolean;
  onClose: () => void;
  onDownload: (file: QuestionBankFileRecord) => void;
  onDelete: (file: QuestionBankFileRecord) => void;
}

export function QuestionBankFilePreviewModal({
  file,
  linkedQuestions,
  canDelete,
  onClose,
  onDownload,
  onDelete,
}: QuestionBankFilePreviewModalProps) {
  const { language, tx } = useLanguage();
  const [activeTab, setActiveTab] = useState<'questions' | 'raw'>(() =>
    linkedQuestions.length > 0 && file.kind === 'question' ? 'questions' : 'raw',
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const subjectMeta = getSubjectMeta(file.subject);
  const subjectName = localizeSubjectName(file.subject, subjectMeta.name, language);
  const gradeLabel = localizeGradeText(formatGradeLabel(file.grade), language);
  const uploadedDate = new Date(file.uploadedAt).toLocaleString(
    language === 'en' ? 'en-GB' : 'vi-VN',
    {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    },
  );

  const handleCopyRaw = async () => {
    if (!file.textContent) return;
    try {
      await navigator.clipboard.writeText(file.textContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qb-file-preview-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/80"
    >
      <div className="flex max-h-[90dvh] w-[95vw] sm:w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Modal Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400">
              {file.kind === 'question' ? (
                <FileText className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>
                {file.kind === 'question'
                  ? tx('File câu hỏi', 'Question File')
                  : tx('File đáp án', 'Answer Key File')}
              </span>
              <span aria-hidden="true">·</span>
              <span>{file.format}</span>
            </div>
            <h2
              id="qb-file-preview-title"
              className="mt-1 truncate font-display text-lg font-bold text-slate-900 dark:text-slate-50"
            >
              {file.fileName}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              <span>{file.uploaderName}</span>
              <span aria-hidden="true">·</span>
              <span>{uploadedDate}</span>
              <span aria-hidden="true">·</span>
              <span>{formatFileSizeLabel(file.fileSize)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {subjectName} · {gradeLabel}
              </span>
              {file.examCode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {tx('Mã đề:', 'Code:')} {file.examCode}
                  </span>
                </>
              )}
              {file.kind === 'question' && typeof file.questionCount === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {file.questionCount} {tx('câu hỏi', 'questions')}
                  </span>
                </>
              )}
              {file.kind === 'answer' && file.pairedFileName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {tx('File đề:', 'Question file:')} {file.pairedFileName}
                  </span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tx('Đóng xem trước tệp', 'Close file preview')}
            className="cursor-pointer rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* View Tabs when linked questions exist */}
        {linkedQuestions.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setActiveTab('questions')}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'questions'
                    ? 'bg-blue-700 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                {tx(
                  `Câu hỏi đã phân tích (${linkedQuestions.length})`,
                  `Parsed questions (${linkedQuestions.length})`,
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('raw')}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'raw'
                    ? 'bg-blue-700 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                {tx('Nội dung văn bản của file', 'Raw extracted text')}
              </button>
            </div>

            {activeTab === 'raw' && file.textContent && (
              <button
                type="button"
                onClick={() => void handleCopyRaw()}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? tx('Đã sao chép', 'Copied') : tx('Sao chép nội dung', 'Copy text')}</span>
              </button>
            )}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'questions' && linkedQuestions.length > 0 ? (
            <div className="space-y-3">
              {linkedQuestions.map((q, idx) => (
                <article
                  key={q.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                      {tx('Câu', 'Question')} {idx + 1}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.topic}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                    {q.prompt}
                  </p>

                  {q.type === 'multiple_choice' && q.options && (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {q.options.map((opt, oIdx) => {
                        const isCorrect = q.correctOptionIndex === oIdx;
                        return (
                          <div
                            key={oIdx}
                            className={`flex items-start gap-2 rounded-md px-3 py-2 ${
                              isCorrect
                                ? 'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
                            }`}
                          >
                            <strong className="shrink-0 font-mono">{OPTION_LETTERS[oIdx]}.</strong>
                            <span className="min-w-0 flex-1 break-words">{opt}</span>
                            {isCorrect && (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'true_false' && q.statements && (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {q.statements.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-start justify-between gap-2 rounded-md bg-white px-3 py-2 dark:bg-slate-900"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2 text-slate-700 dark:text-slate-200">
                            <strong className="shrink-0 font-mono">{st.id})</strong>
                            <span className="min-w-0 flex-1 break-words">{st.text}</span>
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
                    <p className="mt-2.5 text-slate-600 dark:text-slate-300">
                      {tx('Đáp án chuẩn:', 'Standard answer:')}{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {q.shortAnswer}
                      </strong>
                    </p>
                  )}

                  {q.explanation && (
                    <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-400">
                      <strong>{tx('Lời giải:', 'Explanation:')}</strong> {q.explanation}
                    </p>
                  )}
                </article>
              ))}
            </div>
          ) : file.textContent ? (
            <pre className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {file.textContent}
            </pre>
          ) : file.format === 'PDF' &&
            file.rawDataUrl &&
            file.rawDataUrl.startsWith('data:application/pdf') ? (
            <iframe
              title={file.fileName}
              src={file.rawDataUrl}
              className="h-[55dvh] sm:h-[62dvh] w-full rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 sm:p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
              {tx(
                'Tệp nhị phân này không có bản xem trước dạng văn bản. Bạn có thể bấm "Tải xuống" để mở trực tiếp trên máy.',
                'This binary file has no text preview. Click "Download" to open it locally.',
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(file)}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{tx('Xóa file', 'Delete file')}</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onDownload(file)}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{tx('Tải xuống', 'Download')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
            >
              {tx('Đóng', 'Close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
