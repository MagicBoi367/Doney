import {
  BookOpen,
  Check,
  Eye,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  CognitiveLevel,
  Exam,
  GradeLevel,
  Question,
  QuestionType,
  SubjectId,
} from '../../types/exam';
import {
  localizeCognitiveLevel,
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from '../../utils/i18n';
import {
  areGradesEqual,
  collectAvailableGrades,
  formatGradeLabel,
  getSubjectMeta,
  normalizeGradeValue,
  OPTION_LETTERS,
} from '../../utils/scoring2025';
import { useSubjects } from '../../utils/subjectStore';

interface AdminQuestionBankPanelProps {
  questions: Question[];
  exams: Exam[];
  onDeleteQuestion?: (id: string) => void;
  onDeleteAllQuestions?: () => void;
  onOpenFullQuestionBank: () => void;
}

export function AdminQuestionBankPanel({
  questions,
  exams,
  onDeleteQuestion,
  onDeleteAllQuestions,
  onOpenFullQuestionBank,
}: AdminQuestionBankPanelProps) {
  const subjects = useSubjects();
  const { language, tx } = useLanguage();

  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<'all' | SubjectId>('all');
  const [gradeFilter, setGradeFilter] = useState<'all' | GradeLevel>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | CognitiveLevel>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewQuestion, setPreviewQuestion] = useState<Question | null>(null);
  const [pageSize, setPageSize] = useState<30 | 60 | 120>(30);

  const availableGrades = useMemo(
    () => collectAvailableGrades(questions, true),
    [questions],
  );

  const usageMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const ex of exams) {
      const ids = [
        ...ex.part1QuestionIds,
        ...ex.part2QuestionIds,
        ...ex.part3QuestionIds,
      ];
      for (const id of ids) {
        map.set(id, (map.get(id) ?? 0) + 1);
      }
    }
    return map;
  }, [exams]);

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return questions.filter((item) => {
      if (subjectFilter !== 'all' && item.subject !== subjectFilter) return false;
      if (gradeFilter !== 'all' && !areGradesEqual(item.grade, gradeFilter)) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (levelFilter !== 'all' && item.level !== levelFilter) return false;
      if (!q) return true;
      return (
        item.prompt.toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        (item.ownerTeacherName ?? '').toLowerCase().includes(q)
      );
    });
  }, [gradeFilter, levelFilter, questions, search, subjectFilter, typeFilter]);

  const visibleQuestions = useMemo(
    () => filteredQuestions.slice(0, pageSize),
    [filteredQuestions, pageSize],
  );

  const typeCounts = useMemo(() => {
    const p1 = questions.filter((q) => q.type === 'multiple_choice').length;
    const p2 = questions.filter((q) => q.type === 'true_false').length;
    const p3 = questions.filter((q) => q.type === 'short_answer').length;
    return { p1, p2, p3 };
  }, [questions]);

  const getTypeLabel = (type: QuestionType) => {
    if (type === 'multiple_choice') return tx('Phần I · TN 4 chọn 1', 'Part I · MCQ');
    if (type === 'true_false') return tx('Phần II · Đúng/Sai', 'Part II · True/False');
    return tx('Phần III · Trả lời ngắn', 'Part III · Short Answer');
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Header & Summary */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center dark:border-slate-800">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-50">
            <BookOpen className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <span>
              {tx('Quản lý Ngân hàng câu hỏi toàn hệ thống', 'System Question Bank')} (
              {questions.length})
            </span>
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            P1: {typeCounts.p1} · P2: {typeCounts.p2} · P3: {typeCounts.p3} ·{' '}
            {tx('Đang khớp bộ lọc:', 'Matching filter:')} {filteredQuestions.length}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenFullQuestionBank}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{tx('Biên soạn / Nhập câu hỏi', 'Open Question Editor')}</span>
          </button>
          {onDeleteAllQuestions && (
            <button
              type="button"
              disabled={questions.length === 0}
              onClick={onDeleteAllQuestions}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {tx('Xóa hết câu hỏi', 'Delete all')} ({questions.length})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 bg-slate-50/60 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/40">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tx('Tìm nội dung, chủ đề, mã câu...', 'Search stem, topic, ID...')}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-8 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <select
          aria-label={tx('Lọc môn học', 'Filter subject')}
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value as 'all' | SubjectId)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">{tx('Tất cả môn', 'All subjects')}</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {localizeSubjectName(s.id, s.name, language)}
            </option>
          ))}
        </select>

        <select
          aria-label={tx('Lọc khối lớp', 'Filter grade')}
          value={gradeFilter === 'all' ? 'all' : String(gradeFilter)}
          onChange={(e) =>
            setGradeFilter(
              e.target.value === 'all' ? 'all' : normalizeGradeValue(e.target.value),
            )
          }
          className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">{tx('Tất cả khối', 'All grades')}</option>
          {availableGrades.map((g) => (
            <option key={String(g)} value={String(g)}>
              {localizeGradeText(formatGradeLabel(g), language)}
            </option>
          ))}
        </select>

        <select
          aria-label={tx('Lọc dạng câu hỏi', 'Filter format')}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | QuestionType)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">{tx('Mọi dạng thức', 'All formats')}</option>
          <option value="multiple_choice">{tx('Phần I (TN 4 chọn 1)', 'Part I (MCQ)')}</option>
          <option value="true_false">{tx('Phần II (Đúng/Sai)', 'Part II (T/F)')}</option>
          <option value="short_answer">{tx('Phần III (Trả lời ngắn)', 'Part III (Short)')}</option>
        </select>

        <select
          aria-label={tx('Lọc mức độ nhận thức', 'Filter cognitive level')}
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value as 'all' | CognitiveLevel)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">{tx('Mọi mức độ', 'All levels')}</option>
          <option value="biet">{localizeCognitiveLevel('biet', language)}</option>
          <option value="hieu">{localizeCognitiveLevel('hieu', language)}</option>
          <option value="van_dung">{localizeCognitiveLevel('van_dung', language)}</option>
        </select>
      </div>

      {/* Question Rows */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {visibleQuestions.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            {tx('Không tìm thấy câu hỏi phù hợp.', 'No questions match the current filters.')}
          </div>
        ) : (
          visibleQuestions.map((q) => {
            const subjName = localizeSubjectName(
              q.subject,
              getSubjectMeta(q.subject).name,
              language,
            );
            const usedInExams = usageMap.get(q.id) ?? 0;
            const isDel = confirmDeleteId === q.id;

            return (
              <div
                key={q.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                      {q.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-blue-700 dark:text-blue-400">
                      {getTypeLabel(q.type)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{subjName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{localizeGradeText(formatGradeLabel(q.grade), language)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{localizeCognitiveLevel(q.level, language)}</span>
                    {usedInExams > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                          {tx(`Dùng trong ${usedInExams} đề`, `In ${usedInExams} exams`)}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-1 font-medium text-slate-900 dark:text-slate-100">
                    {q.prompt}
                  </p>
                  {q.topic && (
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {tx('Chủ đề:', 'Topic:')} {q.topic}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewQuestion(q)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Eye className="h-3 w-3" />
                    <span>{tx('Xem', 'Inspect')}</span>
                  </button>
                  {onDeleteQuestion &&
                    (isDel ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteQuestion(q.id);
                            setConfirmDeleteId(null);
                          }}
                          className="cursor-pointer rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          {tx('Xác nhận', 'Confirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="cursor-pointer rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          {tx('Hủy', 'Cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={tx(`Xóa câu hỏi ${q.id}`, `Delete question ${q.id}`)}
                        onClick={() => setConfirmDeleteId(q.id)}
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {filteredQuestions.length > visibleQuestions.length && (
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs dark:border-slate-800">
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {tx('Đang hiển thị', 'Showing')} {visibleQuestions.length} / {filteredQuestions.length}
          </span>
          <button
            type="button"
            onClick={() => setPageSize((p) => (p === 30 ? 60 : 120))}
            className="cursor-pointer font-semibold text-blue-700 hover:underline dark:text-blue-400"
          >
            {tx('Xem thêm câu hỏi', 'Show more questions')}
          </button>
        </div>
      )}

      {/* Question Inspector Modal */}
      {previewQuestion && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs"
          onClick={() => setPreviewQuestion(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-[95vw] sm:w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                  {previewQuestion.id} · {getTypeLabel(previewQuestion.type)} ·{' '}
                  {localizeCognitiveLevel(previewQuestion.level, language)}
                </p>
                <h3 className="mt-0.5 break-words font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                  {previewQuestion.topic || tx('Chi tiết câu hỏi', 'Question Details')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewQuestion(null)}
                aria-label={tx('Đóng chi tiết câu hỏi', 'Close question preview')}
                className="inline-flex min-h-[40px] min-w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6 text-xs">
              <p className="whitespace-pre-line text-sm leading-relaxed font-medium text-slate-900 dark:text-slate-100">
                {previewQuestion.prompt}
              </p>

              {previewQuestion.type === 'multiple_choice' && previewQuestion.options && (
                <div className="space-y-1.5">
                  {previewQuestion.options.map((opt, idx) => {
                    const isCorrect = previewQuestion.correctOptionIndex === idx;
                    return (
                      <div
                        key={idx}
                        className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${
                          isCorrect
                            ? 'border-emerald-300 bg-emerald-50/70 font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                            : 'border-slate-200 bg-slate-50/60 text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300'
                        }`}
                      >
                        <span className="font-mono font-bold">{OPTION_LETTERS[idx]}.</span>
                        <span className="flex-1">{opt}</span>
                        {isCorrect && <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                      </div>
                    );
                  })}
                </div>
              )}

              {previewQuestion.type === 'true_false' && previewQuestion.statements && (
                <div className="space-y-1.5">
                  {previewQuestion.statements.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                      <span className="text-slate-800 dark:text-slate-200">
                        <strong className="font-mono uppercase">{st.id})</strong> {st.text}
                      </span>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-bold ${
                          st.isTrue
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {st.isTrue ? tx('Đúng', 'True') : tx('Sai', 'False')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {previewQuestion.type === 'short_answer' && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <span className="text-slate-600 dark:text-slate-300">
                    {tx('Đáp án chuẩn:', 'Correct answer:')}{' '}
                  </span>
                  <strong className="font-mono text-emerald-800 dark:text-emerald-300">
                    {previewQuestion.shortAnswer}
                  </strong>
                  {previewQuestion.acceptedAnswers && previewQuestion.acceptedAnswers.length > 0 && (
                    <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {tx('Chấp nhận thêm:', 'Accepted variants:')}{' '}
                      {previewQuestion.acceptedAnswers.join(', ')}
                    </p>
                  )}
                </div>
              )}

              {previewQuestion.explanation && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    {tx('Hướng dẫn giải:', 'Explanation:')}
                  </p>
                  <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-600 dark:text-slate-300">
                    {previewQuestion.explanation}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
