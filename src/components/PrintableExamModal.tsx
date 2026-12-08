import { Download, FileText, Loader2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { Exam, Question } from '../types/exam';
import {
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import { exportElementToPdf } from '../utils/pdfExport';
import { exportExamToWord } from '../utils/wordExport';
import {
  formatGradeLabel,
  generateExamVariant,
  getExamDurationMinutes,
  getSubjectMeta,
  OPTION_LETTERS,
} from '../utils/scoring2025';

interface PrintableExamModalProps {
  exam: Exam;
  questionMap: Map<string, Question>;
  onClose: () => void;
}

const VARIANT_CODES = ['0101', '0102', '0103', '0104'];

export function PrintableExamModal({
  exam,
  questionMap,
  onClose,
}: PrintableExamModalProps) {
  const { language, tx } = useLanguage();
  const [variantCode, setVariantCode] = useState('0101');
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const examSheetRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const variant = useMemo(
    () => generateExamVariant(exam, questionMap, variantCode),
    [exam, questionMap, variantCode],
  );

  const subjectMeta = getSubjectMeta(exam.subject);
  const localizedSubjectName = localizeSubjectName(
    exam.subject,
    subjectMeta.name,
    language,
  );
  const localizedGrade = localizeGradeText(formatGradeLabel(exam.grade), language);

  const handleSavePdf = async () => {
    if (!examSheetRef.current || isExportingPdf) return;
    setExportError(null);
    setIsExportingPdf(true);
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      await exportElementToPdf({
        element: examSheetRef.current,
        filename: `de_thi_${exam.title}_ma_${variant.variantCode}_${dateStamp}.pdf`,
      });
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : tx('Không thể lưu file PDF. Vui lòng thử lại.', 'Failed to save PDF file. Please try again.'),
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleSaveWord = async () => {
    if (isExportingWord) return;
    setExportError(null);
    setIsExportingWord(true);
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      await exportExamToWord({
        exam,
        variant,
        includeAnswerKey,
        language,
        filename: `de_thi_${exam.title}_ma_${variant.variantCode}_${dateStamp}.docx`,
      });
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : tx('Không thể lưu file Word. Vui lòng thử lại.', 'Failed to save Word file. Please try again.'),
      );
    } finally {
      setIsExportingWord(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-0 sm:p-6 dark:bg-slate-950/85 print:static print:overflow-visible print:bg-white print:p-0"
    >
      <div className="mx-auto max-w-4xl rounded-none bg-white shadow-2xl sm:rounded-xl print:max-w-none print:rounded-none print:shadow-none">
        {/* Non-print toolbar */}
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6 sm:py-4 sm:rounded-t-xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {tx('Chọn mã đề trộn:', 'Select variant code:')}
            </span>
            {VARIANT_CODES.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setVariantCode(code)}
                className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-xs font-bold ${
                  variantCode === code
                    ? 'border-blue-700 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {code}
              </button>
            ))}

            <label className="ml-2 flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeAnswerKey}
                onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                className="h-3.5 w-3.5 rounded text-blue-700"
              />
              <span>{tx('Kèm bảng đáp án chấm', 'Include answer key')}</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isExportingWord}
              onClick={() => void handleSaveWord()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/50"
            >
              {isExportingWord ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              <span>
                {isExportingWord
                  ? tx('Đang xuất Word...', 'Saving Word...')
                  : tx('Lưu file Word', 'Save Word')}
              </span>
            </button>
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => void handleSavePdf()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {isExportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>
                {isExportingPdf
                  ? tx('Đang xuất PDF...', 'Saving PDF...')
                  : tx('Lưu file PDF', 'Save PDF')}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tx('Đóng bản xem trước', 'Close preview')}
              className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {exportError && (
            <p role="alert" className="w-full text-xs font-medium text-red-600 dark:text-red-400">
              {exportError}
            </p>
          )}
        </div>

        {/* Official MOET 2025 Printable Sheet */}
        <div ref={examSheetRef} className="bg-white p-4 text-slate-900 sm:p-12 print:p-0">
          {/* Official Header Table */}
          <div className="grid grid-cols-12 gap-4 border-b-2 border-slate-900 pb-4 text-center text-xs">
            <div className="col-span-5 space-y-1">
              <p className="font-semibold uppercase">
                {tx('SỞ GIÁO DỤC VÀ ĐÀO TẠO', 'DEPARTMENT OF EDUCATION & TRAINING')}
              </p>
              <p className="font-bold uppercase">
                {tx('ĐỀ THI CHUẨN CẤU TRÚC 2025', '2025 STANDARDIZED EXAM PAPER')}
              </p>
              <p className="italic">
                {tx('(Đề thi có cấu trúc 3 phần trắc nghiệm)', '(3-part objective assessment format)')}
              </p>
            </div>
            <div className="col-span-7 space-y-1">
              <p className="font-bold uppercase">
                {tx(
                  'KỲ THI ĐÁNH GIÁ CHẤT LƯỢNG NĂM HỌC 2024 – 2025',
                  'ACADEMIC QUALITY ASSESSMENT 2024 – 2025',
                )}
              </p>
              <p className="font-bold uppercase">
                {tx('Môn thi', 'Subject')}: {localizedSubjectName.toUpperCase()} —{' '}
                {localizedGrade.toUpperCase()}
              </p>
              <p>
                {tx('Thời gian làm bài:', 'Duration:')}{' '}
                <strong>
                  {getExamDurationMinutes(exam)} {tx('phút', 'minutes')}
                </strong>
                {tx(', không kể thời gian phát đề', ', excluding paper distribution time')}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span>
                {tx('Họ và tên thí sinh:', 'Candidate name:')} ....................................................
              </span>
              <span className="ml-4">
                {tx('Số báo danh:', 'Candidate ID:')} ........................
              </span>
            </div>
            <div className="border-2 border-slate-900 px-3 py-1 font-mono text-sm font-bold">
              {tx('Mã đề:', 'Code:')} {variant.variantCode}
            </div>
          </div>

          {/* Part I */}
          {variant.part1.length > 0 && (
            <section className="mt-6 space-y-4">
              <h3 className="text-sm font-bold uppercase">
                {tx('PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.', 'PART I. Multiple-choice questions.')}{' '}
                <span className="font-normal normal-case">
                  {tx(
                    `Thí sinh trả lời từ câu 1 đến câu ${variant.part1.length}. Mỗi câu hỏi thí sinh chỉ chọn một phương án.`,
                    `Answer questions 1 to ${variant.part1.length}. Choose only one option per question.`,
                  )}
                </span>
              </h3>
              <div className="space-y-3 text-sm">
                {variant.part1.map((q, idx) => (
                  <div key={q.id} className="break-inside-avoid">
                    <p>
                      <strong>{tx('Câu', 'Question')} {idx + 1}:</strong> {q.prompt}
                    </p>
                    <div className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1 pl-4 text-[13px]">
                      {q.options.map((opt, oIdx) => (
                        <div key={oIdx}>
                          <strong>{OPTION_LETTERS[oIdx]}.</strong> {opt}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Part II */}
          {variant.part2.length > 0 && (
            <section className="mt-7 space-y-4">
              <h3 className="text-sm font-bold uppercase">
                {tx('PHẦN II. Câu trắc nghiệm đúng sai.', 'PART II. True/False questions.')}{' '}
                <span className="font-normal normal-case">
                  {tx(
                    `Thí sinh trả lời từ câu 1 đến câu ${variant.part2.length}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.`,
                    `Answer questions 1 to ${variant.part2.length}. For each item a), b), c), d), select True or False.`,
                  )}
                </span>
              </h3>
              <div className="space-y-4 text-sm">
                {variant.part2.map((q, idx) => (
                  <div key={q.id} className="break-inside-avoid">
                    <p>
                      <strong>{tx('Câu', 'Question')} {idx + 1}:</strong> {q.prompt}
                    </p>
                    <div className="mt-2 overflow-x-auto rounded-lg border border-slate-300 bg-white print:overflow-visible">
                      <table className="w-full border-collapse text-[13px]">
                        <thead>
                          <tr className="border-b border-slate-300 bg-slate-50 text-[11px] font-bold tracking-wide text-slate-700 uppercase">
                            <th className="px-3 py-1.5 text-left">
                              {tx('Phát biểu', 'Statement')}
                            </th>
                            <th className="w-16 border-l border-slate-300 px-2 py-1.5 text-center">
                              {tx('Đúng', 'True')}
                            </th>
                            <th className="w-16 border-l border-slate-300 px-2 py-1.5 text-center">
                              {tx('Sai', 'False')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {(q.statements ?? []).map((st) => (
                            <tr key={st.id} className="bg-white">
                              <td className="px-3 py-2 align-middle leading-snug text-slate-900">
                                <strong className="mr-1.5 font-semibold">{st.id})</strong>
                                <span>{st.text}</span>
                              </td>
                              <td className="w-16 border-l border-slate-200 px-2 py-2 text-center align-middle">
                                <span
                                  aria-hidden="true"
                                  className="inline-block h-4 w-4 rounded-[3px] border-[1.5px] border-slate-800 bg-white align-middle"
                                />
                              </td>
                              <td className="w-16 border-l border-slate-200 px-2 py-2 text-center align-middle">
                                <span
                                  aria-hidden="true"
                                  className="inline-block h-4 w-4 rounded-[3px] border-[1.5px] border-slate-800 bg-white align-middle"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Part III */}
          {variant.part3.length > 0 && (
            <section className="mt-7 space-y-4">
              <h3 className="text-sm font-bold uppercase">
                {tx('PHẦN III. Câu trắc nghiệm trả lời ngắn.', 'PART III. Short-answer questions.')}{' '}
                <span className="font-normal normal-case">
                  {tx(
                    `Thí sinh trả lời từ câu 1 đến câu ${variant.part3.length}.`,
                    `Answer questions 1 to ${variant.part3.length}.`,
                  )}
                </span>
              </h3>
              <div className="space-y-3 text-sm">
                {variant.part3.map((q, idx) => (
                  <div key={q.id} className="break-inside-avoid">
                    <p>
                      <strong>{tx('Câu', 'Question')} {idx + 1}:</strong> {q.prompt}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <p className="mt-8 text-center text-xs font-bold uppercase">
            {tx('---------- HẾT ----------', '---------- END OF EXAM ----------')}
          </p>

          {/* Optional Answer Key */}
          {includeAnswerKey && (
            <section className="mt-10 border-t-2 border-dashed border-slate-400 pt-6">
              <h3 className="text-sm font-bold uppercase">
                {tx('ĐÁP ÁN CHÍNH THỨC — MÃ ĐỀ', 'OFFICIAL ANSWER KEY — VARIANT')} {variant.variantCode}
              </h3>

              {variant.part1.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-bold">{tx('Phần I (Nhiều lựa chọn):', 'Part I (Multiple Choice):')}</p>
                  <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-xs">
                    {variant.part1.map((q, idx) => (
                      <span key={q.id} className="rounded border border-slate-300 px-2 py-1">
                        {idx + 1}: <strong>{OPTION_LETTERS[q.correctOptionIndex]}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {variant.part2.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-bold">{tx('Phần II (Đúng/Sai):', 'Part II (True/False):')}</p>
                  <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-xs">
                    {variant.part2.map((q, idx) => (
                      <span key={q.id} className="rounded border border-slate-300 px-2 py-1">
                        {tx('C', 'Q')}{idx + 1}:{' '}
                        <strong>
                          {(q.statements ?? [])
                            .map((s) => `${s.id}-${s.isTrue ? tx('Đ', 'T') : tx('S', 'F')}`)
                            .join(' ')}
                        </strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {variant.part3.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-bold">{tx('Phần III (Trả lời ngắn):', 'Part III (Short Answer):')}</p>
                  <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-xs">
                    {variant.part3.map((q, idx) => (
                      <span key={q.id} className="rounded border border-slate-300 px-2 py-1">
                        {tx('C', 'Q')}{idx + 1}: <strong>{q.shortAnswer}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
