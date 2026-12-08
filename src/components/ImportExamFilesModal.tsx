import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileCheck2,
  FileText,
  Sparkles,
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
  QuestionBankFileRecord,
  SubjectId,
  TeacherPrivateClass,
  UserAccount,
} from '../types/exam';
import {
  buildQuestionBankFileRecords,
  captureUploadFileMeta,
  type CapturedUploadMeta,
} from '../utils/questionBankFiles';
import {
  analyzeAnswerMatchWarnings,
  areExamCodesEquivalent,
  convertDraftToQuestion,
  downloadSampleAnswerExcel,
  downloadSampleQuestionWord,
  downloadTextFile,
  extractTextFromUploadedFile,
  finalizeDraftWarnings,
  formatPart2AnswerString,
  mergeQuestionsAndAnswers,
  parseAnswerWorkbookFromFile,
  parseAnswerWorkbookFromText,
  parseQuestionFileDetailed,
  resolvePart2Explanation,
  SAMPLE_ANSWER_FILE_TXT,
  SAMPLE_QUESTION_FILE_TXT,
  type ImportDefaults,
  type ParsedAnswerWorkbook,
  type ParsedQuestionDraft,
} from '../utils/examFileParser';
import {
  computeAutoPointsToTen,
  formatGradeLabel,
  formatScoreVi,
  getSubjectMeta,
  OPTION_LETTERS,
} from '../utils/scoring2025';
import {
  localizeCognitiveLevel,
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import { useSubjects } from '../utils/subjectStore';
import { AddSubjectModal } from './AddSubjectModal';
import { GradeInputControl } from './GradeInputControl';
import { SubjectSearchSelect } from './SubjectSearchSelect';

interface ImportExamFilesModalProps {
  onClose: () => void;
  onImportQuestions: (questions: Question[]) => void;
  onRecordUploadedFiles?: (files: QuestionBankFileRecord[]) => void;
  onCreateExam?: (exam: Exam) => void;
  defaultCreateExam?: boolean;
  currentUser?: UserAccount | null;
  privateClasses?: TeacherPrivateClass[];
  defaultPrivate?: boolean;
  defaultPrivateClassId?: string;
}

const ACCEPTED_EXTENSIONS = '.txt,.md,.csv,.tsv,.json,.docx,.xlsx,.xls,.ods';

export function ImportExamFilesModal({
  onClose,
  onImportQuestions,
  onRecordUploadedFiles,
  onCreateExam,
  defaultCreateExam = false,
  currentUser = null,
  privateClasses = [],
  defaultPrivate = false,
  defaultPrivateClassId = '',
}: ImportExamFilesModalProps) {
  useSubjects();
  const { language, tx } = useLanguage();
  const [addSubjectModalOpen, setAddSubjectModalOpen] = useState(false);
  const [subject, setSubject] = useState<SubjectId>('');
  const [grade, setGrade] = useState<GradeLevel>(12);
  const [defaultLevel, setDefaultLevel] = useState<CognitiveLevel>('hieu');
  const [defaultTopic, setDefaultTopic] = useState(() => (language === 'en' ? 'General' : 'Tổng hợp'));

  const [questionFileName, setQuestionFileName] = useState<string | null>(null);
  const [questionFileMeta, setQuestionFileMeta] = useState<CapturedUploadMeta | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [questionPasteMode, setQuestionPasteMode] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [questionDragging, setQuestionDragging] = useState(false);

  const [answerFileName, setAnswerFileName] = useState<string | null>(null);
  const [answerFileMeta, setAnswerFileMeta] = useState<CapturedUploadMeta | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [uploadedAnswerWorkbook, setUploadedAnswerWorkbook] =
    useState<ParsedAnswerWorkbook | null>(null);
  const [selectedAnswerColId, setSelectedAnswerColId] = useState<string>('');
  const [importAllExamCodes, setImportAllExamCodes] = useState<boolean>(false);
  const [answerPasteMode, setAnswerPasteMode] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [answerDragging, setAnswerDragging] = useState(false);

  const [manualOverrides, setManualOverrides] = useState<
    Record<string, Partial<ParsedQuestionDraft>>
  >({});
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());

  const [alsoCreateExam, setAlsoCreateExam] = useState(
    Boolean(defaultCreateExam && onCreateExam),
  );
  const [examTitle, setExamTitle] = useState(() =>
    language === 'en' ? 'Imported 2025 Exam' : 'Đề kiểm tra nhập từ file 2025',
  );
  const [roomCode, setRoomCode] = useState(
    () => `DE${String(Math.floor(1000 + Math.random() * 9000))}`,
  );
  const [durationMinutes, setDurationMinutes] = useState(50);
  const [isPrivateExam, setIsPrivateExam] = useState(
    Boolean(currentUser && (defaultPrivate || defaultPrivateClassId || true)),
  );
  const [selectedPrivateClassId, setSelectedPrivateClassId] = useState(
    defaultPrivateClassId,
  );

  const questionInputRef = useRef<HTMLInputElement | null>(null);
  const answerInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const defaults: ImportDefaults = useMemo(
    () => ({
      subject: subject || 'toan',
      grade,
      defaultLevel,
      defaultTopic: defaultTopic.trim() || 'Tổng hợp',
    }),
    [defaultLevel, defaultTopic, grade, subject],
  );

  const answerWorkbook = useMemo<ParsedAnswerWorkbook | null>(() => {
    if (uploadedAnswerWorkbook) return uploadedAnswerWorkbook;
    if (!answerText.trim()) return null;
    return parseAnswerWorkbookFromText(answerText, answerFileName ?? '');
  }, [answerFileName, answerText, uploadedAnswerWorkbook]);

  const wordParsed = useMemo(
    () => parseQuestionFileDetailed(questionText, defaults, questionFileName ?? ''),
    [defaults, questionFileName, questionText],
  );

  const baseQuestions = wordParsed.questions;
  const wordExamCode = wordParsed.examCode;

  const activeAnswerColumn = useMemo(() => {
    if (!answerWorkbook || answerWorkbook.columns.length === 0) return null;
    if (selectedAnswerColId) {
      const byId = answerWorkbook.columns.find((c) => c.id === selectedAnswerColId);
      if (byId) return byId;
    }
    if (wordExamCode) {
      const byWordCode = answerWorkbook.columns.find((c) =>
        areExamCodesEquivalent(c.examCode, wordExamCode),
      );
      if (byWordCode) return byWordCode;
    }
    return answerWorkbook.columns[0];
  }, [answerWorkbook, selectedAnswerColId, wordExamCode]);

  const parsedAnswers = activeAnswerColumn?.entries ?? [];

  const importMatchWarnings = useMemo(() => {
    const warnings: string[] = [];
    if (questionText.trim().length > 0 && baseQuestions.length === 0) {
      warnings.push(
        tx(
          'Không tách được câu hỏi nào từ file đề. Hãy kiểm tra định dạng "Câu 1.", "PHẦN I", "PHẦN II"...',
          'No questions could be parsed from the exam file.',
        ),
      );
    }
    const hasAnswerSource =
      answerText.trim().length > 0 || (answerWorkbook?.columns.some((c) => c.entries.length > 0) ?? false);
    if (hasAnswerSource && parsedAnswers.length === 0) {
      warnings.push(
        tx(
          'Không đọc được dòng đáp án nào từ file trả lời.',
          'No answer rows could be parsed from the answer file.',
        ),
      );
    }
    if (hasAnswerSource) {
      const excelCodes = (answerWorkbook?.columns ?? [])
        .map((c) => c.examCode)
        .filter(Boolean);
      warnings.push(
        ...analyzeAnswerMatchWarnings(baseQuestions, parsedAnswers, {
          wordExamCode,
          excelCodes,
          selectedExcelCode: activeAnswerColumn?.examCode,
        }),
      );
    }
    return warnings;
  }, [
    activeAnswerColumn?.examCode,
    answerText,
    answerWorkbook,
    baseQuestions,
    parsedAnswers,
    questionText,
    tx,
    wordExamCode,
  ]);

  const mergedDrafts = useMemo(() => {
    const matched = mergeQuestionsAndAnswers(baseQuestions, parsedAnswers);
    return matched
      .filter((d) => !removedIds.has(d.tempId))
      .map((d, idx) => {
        const key = `${d.sourcePart ?? 0}_${d.globalNumber ?? idx + 1}_${idx}`;
        const override = manualOverrides[key] ?? manualOverrides[d.tempId];
        if (!override) return d;
        const merged = {
          ...d,
          ...override,
          matchError: undefined,
          answerSource: 'manual' as const,
        };
        if (merged.type === 'true_false' && merged.statements) {
          merged.explanation = resolvePart2Explanation(merged.statements, merged.explanation);
        }
        return finalizeDraftWarnings(merged);
      });
  }, [baseQuestions, manualOverrides, parsedAnswers, removedIds]);

  const stats = useMemo(() => {
    const total = mergedDrafts.length;
    const p1 = mergedDrafts.filter((d) => d.type === 'multiple_choice').length;
    const p2 = mergedDrafts.filter((d) => d.type === 'true_false').length;
    const p3 = mergedDrafts.filter((d) => d.type === 'short_answer').length;
    const readyCount = mergedDrafts.filter((d) => d.warnings.length === 0).length;
    const warningCount = total - readyCount;
    const fromAnswerFile = mergedDrafts.filter(
      (d) => d.answerSource === 'answer_file',
    ).length;
    return { total, p1, p2, p3, readyCount, warningCount, fromAnswerFile };
  }, [mergedDrafts]);

  const autoScaledPoints = useMemo(
    () =>
      computeAutoPointsToTen(
        stats.p1,
        stats.p2,
        stats.p3,
        subject ? getSubjectMeta(subject).defaultPart3Point : 0.5,
      ),
    [stats.p1, stats.p2, stats.p3, subject],
  );

  const handleQuestionFile = async (file: File) => {
    setQuestionError(null);
    try {
      const [content, meta] = await Promise.all([
        extractTextFromUploadedFile(file),
        captureUploadFileMeta(file),
      ]);
      const parsed = parseQuestionFileDetailed(content, defaults, file.name);
      setQuestionFileName(file.name);
      setQuestionFileMeta(meta);
      setQuestionText(content);
      setManualOverrides({});
      setRemovedIds(new Set());
      const baseTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (baseTitle) {
        setExamTitle(baseTitle);
      }
      if (parsed.examCode) {
        setRoomCode(parsed.examCode.toUpperCase());
        if (answerWorkbook) {
          const matchedCol = answerWorkbook.columns.find(
            (c) => c.examCode.toUpperCase() === parsed.examCode!.toUpperCase(),
          );
          if (matchedCol) {
            setSelectedAnswerColId(matchedCol.id);
          }
        }
      }
    } catch (err) {
      setQuestionError(
        err instanceof Error ? err.message : tx('Không thể đọc file câu hỏi.', 'Unable to read question file.'),
      );
    }
  };

  const handleAnswerFile = async (file: File) => {
    setAnswerError(null);
    try {
      const [{ workbook, rawText }, meta] = await Promise.all([
        parseAnswerWorkbookFromFile(file),
        captureUploadFileMeta(file),
      ]);
      setAnswerFileName(file.name);
      setAnswerFileMeta(meta);
      setUploadedAnswerWorkbook(workbook);
      setAnswerText(rawText);
      setManualOverrides({});
      setImportAllExamCodes(false);

      const matchedCol = wordExamCode
        ? workbook.columns.find((c) =>
            areExamCodesEquivalent(c.examCode, wordExamCode),
          )
        : undefined;
      const chosen = matchedCol ?? workbook.columns[0];
      setSelectedAnswerColId(chosen?.id ?? '');
      if (chosen?.examCode && !wordExamCode) {
        setRoomCode(chosen.examCode.toUpperCase());
      }
    } catch (err) {
      setAnswerError(
        err instanceof Error ? err.message : tx('Không thể đọc file câu trả lời.', 'Unable to read answer file.'),
      );
    }
  };

  const loadSamplePair = () => {
    setQuestionError(null);
    setAnswerError(null);
    setQuestionFileName('de_thi_mau_2025.txt');
    setQuestionFileMeta(null);
    setAnswerFileName('dap_an_mau_2025.txt');
    setAnswerFileMeta(null);
    setQuestionText(SAMPLE_QUESTION_FILE_TXT);
    setUploadedAnswerWorkbook(null);
    setSelectedAnswerColId('');
    setImportAllExamCodes(false);
    setAnswerText(SAMPLE_ANSWER_FILE_TXT);
    setManualOverrides({});
    setRemovedIds(new Set());
    setExamTitle(tx('Đề kiểm tra mẫu 3 Dạng thức 2025', 'Sample 2025 3-Format Exam'));
  };

  const updateDraftManual = (
    draftKey: string,
    patch: Partial<ParsedQuestionDraft>,
  ) => {
    setManualOverrides((prev) => ({
      ...prev,
      [draftKey]: { ...(prev[draftKey] ?? {}), ...patch },
    }));
  };

  const handleConfirmImport = () => {
    if (mergedDrafts.length === 0) return;
    if (!subject.trim()) {
      setQuestionError(tx('Vui lòng tìm kiếm và chọn Môn học trước khi nhập câu hỏi.', 'Please search and select a Subject before importing.'));
      return;
    }

    const baseNameTitle = questionFileName
      ? questionFileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
      : '';
    const resolvedExamTitle =
      examTitle.trim() ||
      baseNameTitle ||
      tx(
        `Đề thi ${localizeSubjectName(subject, getSubjectMeta(subject).name, language)} 2025`,
        `${localizeSubjectName(subject, getSubjectMeta(subject).name, language)} 2025 Exam`,
      );

    const safeDuration = Math.max(5, Math.min(240, Math.round(durationMinutes || 50)));
    const usePrivate = Boolean(currentUser && isPrivateExam);
    const matchedPrivateClass = usePrivate
      ? privateClasses.find((c) => c.id === selectedPrivateClassId)
      : undefined;
    const defaultPart3Pt = getSubjectMeta(subject).defaultPart3Point;

    if (
      importAllExamCodes &&
      answerWorkbook &&
      answerWorkbook.columns.length > 1 &&
      alsoCreateExam &&
      onCreateExam
    ) {
      const allConverted: Question[] = [];
      const baseTs = Date.now();

      answerWorkbook.columns.forEach((col, cIdx) => {
        const matched = mergeQuestionsAndAnswers(baseQuestions, col.entries).filter(
          (d) => !removedIds.has(d.tempId),
        );
        const colDrafts = matched.map((d, idx) => {
          if (col.id !== activeAnswerColumn?.id) return d;
          const key = `${d.sourcePart ?? 0}_${d.globalNumber ?? idx + 1}_${idx}`;
          const override = manualOverrides[key] ?? manualOverrides[d.tempId];
          if (!override) return d;
          const patched = {
            ...d,
            ...override,
            matchError: undefined,
            answerSource: 'manual' as const,
          };
          if (patched.type === 'true_false' && patched.statements) {
            patched.explanation = resolvePart2Explanation(patched.statements, patched.explanation);
          }
          return finalizeDraftWarnings(patched);
        });

        const codeTag = col.examCode || String(cIdx + 1);
        const groupExamId = `exam_imp_${baseTs}_${cIdx}`;
        const colTitle = `${resolvedExamTitle} — ${col.examCode ? tx(`Mã đề ${codeTag}`, `Code ${codeTag}`) : col.label}`;

        const convertedCol = colDrafts.map((draft) => {
          const q = convertDraftToQuestion(draft);
          return {
            ...q,
            isPrivate: true,
            ownerTeacherId: currentUser?.id,
            ownerTeacherName: currentUser?.fullName,
            sourceExamId: groupExamId,
            sourceExamTitle: colTitle,
          };
        });
        allConverted.push(...convertedCol);

        const p1Ids = convertedCol.filter((q) => q.type === 'multiple_choice').map((q) => q.id);
        const p2Ids = convertedCol.filter((q) => q.type === 'true_false').map((q) => q.id);
        const p3Ids = convertedCol.filter((q) => q.type === 'short_answer').map((q) => q.id);
        const pts = computeAutoPointsToTen(p1Ids.length, p2Ids.length, p3Ids.length, defaultPart3Pt);

        onCreateExam({
          id: groupExamId,
          roomCode: col.examCode
            ? col.examCode.toUpperCase()
            : `${roomCode.trim().toUpperCase() || 'DE'}_${cIdx + 1}`,
          title: colTitle,
          subject,
          grade: matchedPrivateClass ? matchedPrivateClass.grade : grade,
          isPrivate: usePrivate,
          ownerTeacherId: currentUser?.id,
          ownerTeacherName: currentUser?.fullName,
          privateClassId: usePrivate && matchedPrivateClass ? matchedPrivateClass.id : undefined,
          category: 'thuong_xuyen',
          duration: safeDuration,
          durationMinutes: safeDuration,
          autoSubmitOnTimeout: true,
          warningMinutes: Math.min(5, Math.max(1, Math.floor(safeDuration / 3))),
          status: 'active',
          part1QuestionIds: p1Ids,
          part2QuestionIds: p2Ids,
          part3QuestionIds: p3Ids,
          part1PointPerQ: pts.p1Point,
          part2PointMaxPerQ: pts.p2Point,
          part3PointPerQ: pts.p3Point,
          shuffleQuestions: false,
          shuffleOptions: true,
          strictProctoring: true,
          showSolutionsAfterSubmit: true,
          createdBy: currentUser?.fullName ?? 'Giáo viên bộ môn',
          createdAt: new Date().toISOString(),
        });
      });

      onImportQuestions(allConverted);
      if (onRecordUploadedFiles) {
        const effectiveGrade = matchedPrivateClass ? matchedPrivateClass.grade : grade;
        const examCodesList = answerWorkbook.columns
          .map((c) => c.examCode)
          .filter(Boolean)
          .join(', ');
        const records = buildQuestionBankFileRecords({
          uploader: currentUser,
          subject,
          grade: effectiveGrade,
          examCode: examCodesList || wordExamCode || roomCode.trim().toUpperCase() || undefined,
          examTitle: resolvedExamTitle,
          questionCount: allConverted.length,
          questionIds: allConverted.map((q) => q.id),
          questionMeta: questionFileMeta,
          questionFileNameFallback: questionFileName,
          questionText,
          answerMeta: answerFileMeta,
          answerFileNameFallback: answerFileName,
          answerText,
        });
        if (records.length > 0) {
          onRecordUploadedFiles(records);
        }
      }
      onClose();
      return;
    }

    const groupExamId =
      alsoCreateExam && onCreateExam
        ? `exam_imp_${Date.now()}`
        : `imp_group_${Date.now()}`;

    const converted = mergedDrafts.map((draft) => {
      const q = convertDraftToQuestion(draft);
      return {
        ...q,
        isPrivate: true,
        ownerTeacherId: currentUser?.id,
        ownerTeacherName: currentUser?.fullName,
        sourceExamId: groupExamId,
        sourceExamTitle: resolvedExamTitle,
      };
    });
    onImportQuestions(converted);

    if (alsoCreateExam && onCreateExam) {
      const p1Ids = converted
        .filter((q) => q.type === 'multiple_choice')
        .map((q) => q.id);
      const p2Ids = converted
        .filter((q) => q.type === 'true_false')
        .map((q) => q.id);
      const p3Ids = converted
        .filter((q) => q.type === 'short_answer')
        .map((q) => q.id);

      const pts = computeAutoPointsToTen(
        p1Ids.length,
        p2Ids.length,
        p3Ids.length,
        defaultPart3Pt,
      );

      const newExam: Exam = {
        id: groupExamId,
        roomCode: roomCode.trim().toUpperCase() || `DE${Date.now().toString().slice(-4)}`,
        title: resolvedExamTitle,
        subject,
        grade: matchedPrivateClass ? matchedPrivateClass.grade : grade,
        isPrivate: usePrivate,
        ownerTeacherId: currentUser?.id,
        ownerTeacherName: currentUser?.fullName,
        privateClassId: usePrivate && matchedPrivateClass ? matchedPrivateClass.id : undefined,
        category: 'thuong_xuyen',
        duration: safeDuration,
        durationMinutes: safeDuration,
        autoSubmitOnTimeout: true,
        warningMinutes: Math.min(5, Math.max(1, Math.floor(safeDuration / 3))),
        status: 'active',
        part1QuestionIds: p1Ids,
        part2QuestionIds: p2Ids,
        part3QuestionIds: p3Ids,
        part1PointPerQ: pts.p1Point,
        part2PointMaxPerQ: pts.p2Point,
        part3PointPerQ: pts.p3Point,
        shuffleQuestions: false,
        shuffleOptions: true,
        strictProctoring: true,
        showSolutionsAfterSubmit: true,
        createdBy: currentUser?.fullName ?? 'Giáo viên bộ môn',
        createdAt: new Date().toISOString(),
      };
      onCreateExam(newExam);
    }

    if (onRecordUploadedFiles) {
      const effectiveGrade = matchedPrivateClass ? matchedPrivateClass.grade : grade;
      const effectiveExamCode =
        wordExamCode ||
        activeAnswerColumn?.examCode ||
        (alsoCreateExam && onCreateExam ? roomCode.trim().toUpperCase() : undefined);
      const records = buildQuestionBankFileRecords({
        uploader: currentUser,
        subject,
        grade: effectiveGrade,
        examCode: effectiveExamCode,
        examTitle: resolvedExamTitle,
        questionCount: converted.length,
        questionIds: converted.map((q) => q.id),
        questionMeta: questionFileMeta,
        questionFileNameFallback: questionFileName,
        questionText,
        answerMeta: answerFileMeta,
        answerFileNameFallback: answerFileName,
        answerText,
      });
      if (records.length > 0) {
        onRecordUploadedFiles(records);
      }
    }

    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-files-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-[95vw] sm:w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              {tx('Hỗ trợ .xlsx / .xls (Excel), .docx (Word), .txt, .md, .csv, .json', 'Supports .xlsx / .xls (Excel), .docx (Word), .txt, .md, .csv, .json')}
            </p>
            <h2
              id="import-files-modal-title"
              className="mt-0.5 font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50"
            >
              {tx('Nhập câu hỏi từ File Đề & File Câu trả lời', 'Import Questions from Exam & Answer Key Files')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadSamplePair}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{tx('Nạp thử bộ file mẫu', 'Load sample pair')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tx('Đóng hộp thoại nhập file', 'Close import modal')}
              className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {/* Dual File Drop Zones */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Slot 1: Question File */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tx('1. File câu hỏi (Đề thi)', '1. Question File (Exam Paper)')}
                  </h3>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => void downloadSampleQuestionWord('Mau_De_Thi.docx')}
                    className="inline-flex cursor-pointer items-center gap-1 font-medium text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{tx('Tải mẫu', 'Sample')}</span>
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    |
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuestionPasteMode((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1 font-medium text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-400"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>
                      {questionPasteMode ? tx('Ẩn khung dán', 'Hide paste box') : tx('Dán văn bản', 'Paste text')}
                    </span>
                  </button>
                </div>
              </div>

              <input
                ref={questionInputRef}
                type="file"
                accept={ACCEPTED_EXTENSIONS}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleQuestionFile(file);
                  e.target.value = '';
                }}
              />

              <div
                role="button"
                tabIndex={0}
                onClick={() => questionInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    questionInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setQuestionDragging(true);
                }}
                onDragLeave={() => setQuestionDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setQuestionDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleQuestionFile(file);
                }}
                className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors ${
                  questionDragging
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                    : questionFileName
                      ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-800/70 dark:bg-emerald-950/30'
                      : 'border-slate-300 bg-white hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-500'
                }`}
              >
                {questionFileName ? (
                  <>
                    <FileCheck2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                    <p className="mt-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      {questionFileName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
                      {tx(
                        `Đã tách được ${mergedDrafts.length} câu (${wordParsed.counts.part1} PI · ${wordParsed.counts.part2} PII${wordParsed.counts.part3 > 0 ? ` · ${wordParsed.counts.part3} PIII` : ''})${wordExamCode ? ` · Mã đề: ${wordExamCode}` : ''}`,
                        `Parsed ${mergedDrafts.length} Qs (${wordParsed.counts.part1} PI · ${wordParsed.counts.part2} PII${wordParsed.counts.part3 > 0 ? ` · ${wordParsed.counts.part3} PIII` : ''})${wordExamCode ? ` · Code: ${wordExamCode}` : ''}`,
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <Upload className="h-6 w-6 text-slate-400 dark:text-slate-500" />
                    <p className="mt-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {tx('Kéo thả file câu hỏi vào đây hoặc bấm để chọn tệp', 'Drag & drop question file here or click to browse')}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {tx('Nhận diện tự động Phần I (A-D), Phần II (a-d), Phần III', 'Auto-detects Part I (A-D), Part II (a-d), Part III')}
                    </p>
                  </>
                )}
              </div>

              {(questionFileName || questionText.trim().length > 0) && (
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">
                    {questionText.length.toLocaleString(language === 'en' ? 'en-US' : 'vi-VN')}{' '}
                    {tx('ký tự', 'chars')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionFileName(null);
                      setQuestionFileMeta(null);
                      setQuestionText('');
                      setManualOverrides({});
                      setRemovedIds(new Set());
                    }}
                    className="cursor-pointer font-medium text-red-600 hover:underline dark:text-red-400"
                  >
                    {tx('Xóa nội dung câu hỏi', 'Clear question content')}
                  </button>
                </div>
              )}

              {questionPasteMode && (
                <textarea
                  rows={5}
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder={tx(
                    'Dán trực tiếp nội dung đề thi (Câu 1... A. ... B. ... C. ... D. ...)',
                    'Paste exam text directly (Câu 1... A. ... B. ... C. ... D. ...)',
                  )}
                  className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              )}

              {questionError && (
                <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
                  {questionError}
                </p>
              )}
            </div>

            {/* Slot 2: Answer File */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tx('2. File câu trả lời (Đáp án & Lời giải)', '2. Answer File (Keys & Explanations)')}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => void downloadSampleAnswerExcel('Mau_Dap_An.xlsx')}
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{tx('Mẫu Excel', 'Excel sample')}</span>
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    |
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile('file_cau_tra_loi_mau.txt', SAMPLE_ANSWER_FILE_TXT)
                    }
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-medium text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-400"
                  >
                    <span>{tx('Mẫu .txt', '.txt sample')}</span>
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    |
                  </span>
                  <button
                    type="button"
                    onClick={() => setAnswerPasteMode((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-medium text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-400"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>
                      {answerPasteMode ? tx('Ẩn khung dán', 'Hide paste box') : tx('Dán văn bản', 'Paste text')}
                    </span>
                  </button>
                </div>
              </div>

              <input
                ref={answerInputRef}
                type="file"
                accept={ACCEPTED_EXTENSIONS}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleAnswerFile(file);
                  e.target.value = '';
                }}
              />

              <div
                role="button"
                tabIndex={0}
                onClick={() => answerInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    answerInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setAnswerDragging(true);
                }}
                onDragLeave={() => setAnswerDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setAnswerDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleAnswerFile(file);
                }}
                className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors ${
                  answerDragging
                    ? 'border-emerald-600 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/40'
                    : answerFileName
                      ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-800/70 dark:bg-emerald-950/30'
                      : 'border-slate-300 bg-white hover:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-emerald-500'
                }`}
              >
                {answerFileName ? (
                  <>
                    <FileCheck2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                    <p className="mt-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      {answerFileName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
                      {tx(
                        `Đã phân tích ${parsedAnswers.length} đáp án · Tự động ghép theo thứ tự dòng & phần`,
                        `Parsed ${parsedAnswers.length} keys · Auto-matched by row order & part`,
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <Upload className="h-6 w-6 text-slate-400 dark:text-slate-500" />
                    <p className="mt-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {tx('Kéo thả file đáp án vào đây hoặc bấm để chọn tệp', 'Drag & drop answer key file here or click to browse')}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {tx('Hỗ trợ Excel (.xlsx, .xls), bảng Word, 1.A 2.B, Đ-S-Đ-S, trả lời ngắn & Lời giải', 'Supports Excel (.xlsx, .xls), Word tables, 1.A 2.B, T-F-T-F, short answers & Explanations')}
                    </p>
                  </>
                )}
              </div>

              {(answerFileName || answerText.trim().length > 0) && (
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">
                    {tx(`${parsedAnswers.length} mục đáp án được nhận diện`, `${parsedAnswers.length} answer keys detected`)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAnswerFileName(null);
                      setAnswerFileMeta(null);
                      setAnswerText('');
                      setUploadedAnswerWorkbook(null);
                      setSelectedAnswerColId('');
                      setImportAllExamCodes(false);
                    }}
                    className="cursor-pointer font-medium text-red-600 hover:underline dark:text-red-400"
                  >
                    {tx('Xóa file đáp án', 'Clear answer file')}
                  </button>
                </div>
              )}

              {answerWorkbook && answerWorkbook.hasDetectedExamCodes && (
                <div className="mt-2.5 space-y-2 rounded-lg border border-emerald-200 bg-white p-2.5 text-xs dark:border-emerald-900/60 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="import-excel-code-select"
                      className="text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {tx(
                        `Mã đề trong Excel (${answerWorkbook.columns.length}):`,
                        `Excel Exam Code (${answerWorkbook.columns.length}):`,
                      )}
                    </label>
                    <select
                      id="import-excel-code-select"
                      value={activeAnswerColumn?.id ?? ''}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedAnswerColId(nextId);
                        setManualOverrides({});
                        const found = answerWorkbook.columns.find((c) => c.id === nextId);
                        if (found?.examCode && !wordExamCode) {
                          setRoomCode(found.examCode.toUpperCase());
                        }
                      }}
                      className="h-8 rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {answerWorkbook.columns.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.label} ({col.entries.length} {tx('dòng', 'rows')})
                        </option>
                      ))}
                    </select>
                  </div>

                  {answerWorkbook.columns.length > 1 && alsoCreateExam && onCreateExam && (
                    <label className="flex cursor-pointer items-center gap-2 border-t border-slate-100 pt-2 text-[11px] font-medium text-emerald-800 dark:border-slate-800 dark:text-emerald-300">
                      <input
                        type="checkbox"
                        checked={importAllExamCodes}
                        onChange={(e) => setImportAllExamCodes(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-emerald-400 text-emerald-600"
                      />
                      <span>
                        {tx(
                          `Import đủ tất cả ${answerWorkbook.columns.length} mã đề và tạo đề riêng cho từng mã`,
                          `Import all ${answerWorkbook.columns.length} exam codes and create a separate exam per code`,
                        )}
                      </span>
                    </label>
                  )}
                </div>
              )}

              {answerPasteMode && (
                <textarea
                  rows={5}
                  value={answerText}
                  onChange={(e) => {
                    setUploadedAnswerWorkbook(null);
                    setAnswerText(e.target.value);
                  }}
                  placeholder={tx(
                    'Dán bảng đáp án (VD: Câu 1: B | Lời giải: ... hoặc 1.A 2.C)',
                    'Paste answer key table (e.g. Câu 1: B | Lời giải: ... or 1.A 2.C)',
                  )}
                  className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              )}

              {answerError && (
                <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
                  {answerError}
                </p>
              )}
            </div>
          </div>

          {/* Default Metadata for Imported Questions */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <label
                htmlFor="import-exam-group-title"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
              >
                {tx('Tên đề thi / Mục lưu trong Ngân hàng câu hỏi', 'Exam Name / Folder in Question Bank')}
              </label>
              <input
                id="import-exam-group-title"
                type="text"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                placeholder={tx('VD: Đề kiểm tra Giữa kỳ I — Toán 12', 'e.g. Midterm I Exam — Math 12')}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {tx(
                  'Toàn bộ câu hỏi nhập từ đề này sẽ được gom vào một mục riêng mang tên trên để dễ quản lý.',
                  'All imported questions from this file will be grouped under the folder name above.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="flex items-center justify-between gap-1">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    {tx('Môn học mặc định', 'Default subject')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setAddSubjectModalOpen(true)}
                    className="cursor-pointer whitespace-nowrap text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {tx('+ Thêm môn', '+ Add subject')}
                  </button>
                </div>
                <SubjectSearchSelect
                  compact
                  value={subject}
                  onChange={(val) => {
                    setSubject(val);
                    if (questionError) setQuestionError(null);
                  }}
                  placeholder={tx('Tìm tên môn...', 'Search subject...')}
                  ariaLabel={tx('Tìm kiếm và chọn môn học nhập đề', 'Search and select subject for import')}
                  currentUser={currentUser}
                  onOpenAdvancedAdd={() => setAddSubjectModalOpen(true)}
                  className="mt-1"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  {tx('Khối / Bậc học', 'Grade / Level')}
                </label>
                <GradeInputControl
                  compact
                  value={grade}
                  onChange={setGrade}
                  ariaLabel={tx('Chọn hoặc nhập khối từ 1 đến 12, Đại học hoặc Cao đẳng', 'Select or enter grade 1–12, University, or College')}
                  className="mt-1"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  {tx('Mức độ mặc định', 'Default cognitive level')}
                </label>
                <select
                  value={defaultLevel}
                  onChange={(e) => setDefaultLevel(e.target.value as CognitiveLevel)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="biet">{localizeCognitiveLevel('biet', language)}</option>
                  <option value="hieu">{localizeCognitiveLevel('hieu', language)}</option>
                  <option value="van_dung">{localizeCognitiveLevel('van_dung', language)}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  {tx('Chuyên đề mặc định', 'Default topic')}
                </label>
                <input
                  type="text"
                  value={defaultTopic}
                  onChange={(e) => setDefaultTopic(e.target.value)}
                  placeholder={tx('VD: Ôn tập học kỳ', 'e.g. Semester Review')}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Parsed Questions + Matched Answers Preview */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                {tx(
                  `Xem trước & Đối chiếu câu hỏi – câu trả lời (${stats.total} câu)`,
                  `Preview & Match Questions – Answer Keys (${stats.total} items)`,
                )}
              </h3>
              {stats.total > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                  <span>{tx('Phần I:', 'Part I:')} {stats.p1}</span>
                  <span aria-hidden="true">·</span>
                  <span>{tx('Phần II:', 'Part II:')} {stats.p2}</span>
                  <span aria-hidden="true">·</span>
                  <span>{tx('Phần III:', 'Part III:')} {stats.p3}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{stats.readyCount} {tx('hợp lệ', 'valid')}</span>
                  </span>
                  {stats.warningCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>{stats.warningCount} {tx('cần kiểm tra', 'need review')}</span>
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {importMatchWarnings.length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1">
                    <p className="font-bold">
                      {tx(
                        'Cảnh báo đối chiếu file đề và file đáp án:',
                        'Question & Answer file validation warnings:',
                      )}
                    </p>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {importMatchWarnings.map((warn, wIdx) => (
                        <li key={wIdx}>{warn}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {mergedDrafts.length === 0 ? (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-950/40">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {tx('Chưa có câu hỏi nào được nạp', 'No questions loaded yet')}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {tx('Hãy thả file câu hỏi và file câu trả lời vào 2 ô phía trên, hoặc bấm', 'Drop question and answer files into the two boxes above, or click')}{' '}
                  <strong>{tx('Nạp thử bộ file mẫu', 'Load sample pair')}</strong>{' '}
                  {tx('để xem cấu trúc chuẩn.', 'to preview the expected format.')}
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {mergedDrafts.map((draft, idx) => {
                  const overrideKey = `${draft.sourcePart ?? 0}_${draft.globalNumber ?? idx + 1}_${idx}`;
                  const partText =
                    draft.type === 'multiple_choice'
                      ? tx('Phần I', 'Part I')
                      : draft.type === 'true_false'
                        ? tx('Phần II', 'Part II')
                        : tx('Phần III', 'Part III');
                  const displayGlobal = draft.globalNumber ?? idx + 1;
                  const displayPartNum = draft.partNumber ?? draft.sourceNumber;
                  const quickAnswerLabel =
                    draft.type === 'multiple_choice'
                      ? draft.correctOptionIndex !== undefined
                        ? OPTION_LETTERS[draft.correctOptionIndex]
                        : null
                      : draft.type === 'true_false'
                        ? draft.statements
                          ? formatPart2AnswerString(draft.statements)
                          : null
                        : draft.shortAnswer?.trim() || null;

                  return (
                    <div
                      key={draft.tempId}
                      className={`rounded-xl border p-4 text-xs ${
                        draft.warnings.length > 0
                          ? 'border-amber-300 bg-amber-50/40 dark:border-amber-800/70 dark:bg-amber-950/20'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                              {tx('Câu', 'Q.')} {displayGlobal}
                            </span>
                            <span className="font-semibold text-blue-700 dark:text-blue-400">
                              ({partText} · {tx('Câu gốc', 'Orig.')} {draft.sourceNumber !== displayPartNum ? `${draft.sourceNumber} / P.${displayPartNum}` : displayPartNum})
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{localizeCognitiveLevel(draft.level, language)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{draft.topic}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                              {tx('Đáp án đúng:', 'Key:')}{' '}
                              <span
                                className={
                                  quickAnswerLabel && !draft.matchError
                                    ? 'rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'rounded bg-rose-100 px-1.5 py-0.5 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                }
                              >
                                {quickAnswerLabel && !draft.matchError
                                  ? quickAnswerLabel
                                  : tx('Lỗi / Chưa có', 'Missing / Invalid')}
                              </span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold ${
                                draft.answerSource === 'answer_file'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : draft.answerSource === 'embedded'
                                    ? 'text-blue-700 dark:text-blue-400'
                                    : draft.answerSource === 'manual'
                                      ? 'text-slate-700 dark:text-slate-300'
                                      : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {draft.answerSource === 'answer_file'
                                ? tx('Đã ghép từ file trả lời', 'Matched from answer file')
                                : draft.answerSource === 'embedded'
                                  ? tx('Đáp án sẵn trong file đề', 'Embedded in question file')
                                  : draft.answerSource === 'manual'
                                    ? tx('Đã chỉnh thủ công', 'Edited manually')
                                    : tx('Chưa có đáp án', 'Missing answer key')}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {draft.prompt}
                          </p>
                        </div>

                        <button
                          type="button"
                          aria-label={tx(`Loại bỏ câu ${draft.sourceNumber}`, `Remove question ${draft.sourceNumber}`)}
                          onClick={() =>
                            setRemovedIds((prev) => new Set(prev).add(draft.tempId))
                          }
                          className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Interactive Answer Preview / Quick Fix */}
                      {draft.type === 'multiple_choice' && draft.options && (
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {draft.options.map((opt, optIdx) => {
                            const isSelected = draft.correctOptionIndex === optIdx;
                            return (
                              <button
                                key={optIdx}
                                type="button"
                                onClick={() =>
                                  updateDraftManual(overrideKey, {
                                    correctOptionIndex: optIdx as 0 | 1 | 2 | 3,
                                  })
                                }
                                className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors ${
                                  isSelected
                                    ? 'border-emerald-600 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                                }`}
                              >
                                <span className="shrink-0 font-mono font-bold">
                                  {OPTION_LETTERS[optIdx]}.
                                </span>
                                <span className="min-w-0 flex-1 leading-snug break-words">
                                  {opt || tx('(Trống)', '(Empty)')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {draft.type === 'true_false' && draft.statements && (
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {draft.statements.map((st, sIdx) => (
                            <div
                              key={st.id}
                              className="flex items-start justify-between gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-2 text-slate-700 dark:text-slate-200">
                                <strong className="shrink-0 font-mono">{st.id})</strong>
                                <span className="min-w-0 flex-1 leading-snug break-words">
                                  {st.text || tx('(Thiếu nội dung ý)', '(Missing statement)')}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!draft.statements) return;
                                  const next = [...draft.statements] as typeof draft.statements;
                                  next[sIdx] = { ...next[sIdx], isTrue: !next[sIdx].isTrue };
                                  updateDraftManual(overrideKey, {
                                    statements: next,
                                    explanation: resolvePart2Explanation(next, draft.explanation) || formatPart2AnswerString(next),
                                  });
                                }}
                                className={`shrink-0 cursor-pointer rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                                  st.isTrue
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-rose-600 text-white'
                                }`}
                              >
                                {st.isTrue ? tx('Đúng', 'True') : tx('Sai', 'False')}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {draft.type === 'short_answer' && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <span className="text-slate-500 dark:text-slate-400">
                            {tx('Đáp án chuẩn:', 'Standard answer:')}
                          </span>
                          <input
                            type="text"
                            maxLength={4}
                            value={draft.shortAnswer ?? ''}
                            onChange={(e) =>
                              updateDraftManual(overrideKey, {
                                shortAnswer: e.target.value
                                  .replace(/[^0-9.,-]/g, '')
                                  .slice(0, 4),
                              })
                            }
                            placeholder={tx('Nhập ≤ 4 ký tự', 'Max 4 chars')}
                            className="h-8 w-28 rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}

                      {(() => {
                        const displayExp =
                          draft.type === 'true_false'
                            ? resolvePart2Explanation(draft.statements, draft.explanation)
                            : draft.explanation;
                        if (!displayExp) return null;
                        return (
                          <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-400">
                            <strong>{tx('Lời giải:', 'Explanation:')}</strong> {displayExp}
                          </p>
                        );
                      })()}

                      {draft.warnings.length > 0 && (
                        <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {draft.warnings.join(' · ')} ({tx('có thể bấm chọn nhanh ở trên', 'click to select above')})
                          </span>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Direct Exam Creation */}
          {onCreateExam && mergedDrafts.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <input
                  type="checkbox"
                  checked={alsoCreateExam}
                  onChange={(e) => setAlsoCreateExam(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>
                  {tx('Đồng thời tạo thành Đề thi & Phòng thi mới từ bộ câu hỏi vừa nhập', 'Also create a new Exam & Room from these imported questions')}
                </span>
              </label>

              {alsoCreateExam && (
                <div className="mt-3 space-y-3">
                  <div className="rounded-lg border border-blue-200/70 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-900 tabular-nums dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
                    <strong>{tx('Thang điểm tự động (Tổng = 10,00đ):', 'Auto-scaled points (Total = 10.00 pts):')}</strong>{' '}
                    {stats.p1 > 0 && (
                      <span>
                        {tx('Phần I', 'Part I')}: {stats.p1} × {formatScoreVi(autoScaledPoints.p1Point)}đ
                      </span>
                    )}
                    {stats.p1 > 0 && (stats.p2 > 0 || stats.p3 > 0) && ' · '}
                    {stats.p2 > 0 && (
                      <span>
                        {tx('Phần II', 'Part II')}: {stats.p2} × {formatScoreVi(autoScaledPoints.p2Point)}đ
                      </span>
                    )}
                    {stats.p2 > 0 && stats.p3 > 0 && ' · '}
                    {stats.p3 > 0 && (
                      <span>
                        {tx('Phần III', 'Part III')}: {stats.p3} × {formatScoreVi(autoScaledPoints.p3Point)}đ
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {tx('Tên kỳ thi / Đề thi', 'Exam / Test Title')}
                      </label>
                      <input
                        type="text"
                        value={examTitle}
                        onChange={(e) => setExamTitle(e.target.value)}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {tx('Mã phòng thi', 'Room Code')}
                      </label>
                      <input
                        type="text"
                        value={roomCode}
                        onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs font-bold uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {tx('Thời lượng (phút)', 'Duration (min)')}
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={240}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Number(e.target.value))}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {currentUser && (
                    <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2 dark:border-slate-800">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          {tx('Quyền riêng tư đề thi', 'Exam Visibility')}
                        </label>
                        <select
                          value={isPrivateExam ? 'private' : 'public'}
                          onChange={(e) => setIsPrivateExam(e.target.value === 'private')}
                          className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          <option value="public">{tx('Công khai theo khối / lớp', 'Public by grade / class')}</option>
                          <option value="private">
                            {tx(`Riêng tư (Chỉ tài khoản ${currentUser.fullName} thấy)`, `Private (Only ${currentUser.fullName})`)}
                          </option>
                        </select>
                      </div>

                      {isPrivateExam && (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            {tx('Gán vào Lớp thi riêng', 'Assign to Private Class')}
                          </label>
                          <select
                            value={selectedPrivateClassId}
                            onChange={(e) => setSelectedPrivateClassId(e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          >
                            <option value="">{tx('Đề riêng cá nhân (Chưa gắn lớp riêng)', 'Personal private exam (No class)')}</option>
                            {privateClasses.map((pc) => (
                              <option key={pc.id} value={pc.id}>
                                {pc.name} ({localizeGradeText(formatGradeLabel(pc.grade), language)})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="space-y-0.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {stats.total > 0
                ? tx(
                    `Sẵn sàng nhập ${stats.total} câu hỏi (${stats.fromAnswerFile} câu đối chiếu từ file trả lời).`,
                    `Ready to import ${stats.total} questions (${stats.fromAnswerFile} matched from answer file).`,
                  )
                : tx(
                    'Chấp nhận các định dạng .xlsx, .xls, .docx, .txt, .md, .csv, .json.',
                    'Accepts .xlsx, .xls, .docx, .txt, .md, .csv, .json files.',
                  )}
            </p>
            {!currentUser && onRecordUploadedFiles && (
              <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {tx(
                  'Chế độ xem thử: cần đăng nhập Giáo viên/Admin để lưu file vào thẻ người tải lên.',
                  'Guest mode: sign in as Teacher/Admin to save uploaded file metadata under your card.',
                )}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {tx('Hủy', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={mergedDrafts.length === 0}
              onClick={handleConfirmImport}
              className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 dark:bg-blue-600 dark:hover:bg-blue-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {alsoCreateExam && onCreateExam
                  ? tx(`Nhập ${mergedDrafts.length} câu & Tạo đề thi`, `Import ${mergedDrafts.length} & Create Exam`)
                  : tx(`Nhập ${mergedDrafts.length} câu hỏi vào ngân hàng`, `Import ${mergedDrafts.length} questions`)}
              </span>
            </button>
          </div>
        </div>
      </div>

      <AddSubjectModal
        open={addSubjectModalOpen}
        onClose={() => setAddSubjectModalOpen(false)}
        currentUser={currentUser}
        onSubjectAdded={(created) => {
          setSubject(created.id);
          setAddSubjectModalOpen(false);
        }}
      />
    </div>
  );
}
