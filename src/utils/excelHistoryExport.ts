import ExcelJS from 'exceljs';
import type {
  Exam,
  ExamSubmission,
  Question,
  UserAccount,
} from '../types/exam';
import { isAdminAccountId } from './classManagement';
import {
  OPTION_LETTERS,
  isShortAnswerCorrect,
  roundScore,
} from './scoring2025';

export interface ExcelHistoryExportInput {
  exam: Exam;
  submissions: ExamSubmission[];
  questions: Question[];
  accounts: UserAccount[];
  sessionLabel?: string;
  customTitle?: string;
  attemptNumber?: number | null;
}

interface CanonicalExamQuestion {
  id: string;
  type: Question['type'];
  correctOptionIndex?: 0 | 1 | 2 | 3;
  statements?: Question['statements'];
  shortAnswer?: string;
  acceptedAnswers?: string[];
  points: number;
  canonicalAnswer: string;
}

interface ResolvedSubmissionMeta {
  sub: ExamSubmission;
  studentName: string;
  roleLabel: 'Học sinh' | 'Khách';
  schoolName: string;
  className: string;
  totalScore: number;
  elapsedText: string;
  submittedText: string;
  screenLeaveCount: number;
}

type QuestionAttemptStatus = 'correct' | 'wrong' | 'unanswered';

interface EvaluatedQuestionAnswer {
  displayValue: string;
  status: QuestionAttemptStatus;
}

const DEFAULT_FONT: Partial<ExcelJS.Font> = {
  name: 'Calibri',
  size: 12,
};

const TITLE_FONT: Partial<ExcelJS.Font> = {
  name: 'Calibri',
  size: 12,
  bold: true,
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  name: 'Calibri',
  size: 12,
  bold: true,
  color: { argb: 'FFFFFFFF' },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E88E5' },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF373A43' } },
  left: { style: 'thin', color: { argb: 'FF373A43' } },
  bottom: { style: 'thin', color: { argb: 'FF373A43' } },
  right: { style: 'thin', color: { argb: 'FF373A43' } },
};

const TITLE_ALIGN: Partial<ExcelJS.Alignment> = {
  horizontal: 'left',
  vertical: 'middle',
};

const CENTER_ALIGN: Partial<ExcelJS.Alignment> = {
  horizontal: 'center',
  vertical: 'middle',
};

const WRAP_CENTER_ALIGN: Partial<ExcelJS.Alignment> = {
  horizontal: 'center',
  vertical: 'middle',
  wrapText: true,
};

export function cleanExcelText(value?: string): string {
  return (value ?? '')
    .replace(/^[\s\t\u00A0]+|[\s\t\u00A0]+$/g, '')
    .replace(/\t+/g, ' ')
    .trim();
}

function cleanText(value?: string): string {
  return cleanExcelText(value);
}

function splitVietnameseName(fullName: string): {
  firstName: string;
  rest: string;
  full: string;
} {
  const normalized = cleanText(fullName).replace(/\s+/g, ' ');
  if (!normalized) return { firstName: '', rest: '', full: '' };
  const parts = normalized.split(' ');
  const firstName = parts[parts.length - 1] ?? '';
  const rest = parts.slice(0, -1).join(' ');
  return { firstName, rest, full: normalized };
}

export function compareVietnameseNames(aName: string, bName: string): number {
  const a = splitVietnameseName(aName);
  const b = splitVietnameseName(bName);
  const byFirst = a.firstName.localeCompare(b.firstName, 'vi', { sensitivity: 'base' });
  if (byFirst !== 0) return byFirst;
  const byRest = a.rest.localeCompare(b.rest, 'vi', { sensitivity: 'base' });
  if (byRest !== 0) return byRest;
  return a.full.localeCompare(b.full, 'vi', { sensitivity: 'base' });
}

export function formatExcelDurationVi(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins} phút ${secs} giây`;
}

export function formatExcelSubmittedAtVi(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.getDate();
  const month = d.getMonth() + 1;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} tháng ${month} lúc ${hh}:${mm}`;
}

export function resolveSubmissionRoleLabel(
  sub: ExamSubmission,
  accountMap: ReadonlyMap<string, UserAccount>,
): 'Học sinh' | 'Khách' {
  if (sub.submittedByRole === 'guest') return 'Khách';
  if (sub.submittedByRole === 'student') return 'Học sinh';
  if (sub.submittedByUserId) {
    const acc = accountMap.get(sub.submittedByUserId);
    if (acc?.role === 'student') return 'Học sinh';
    if (acc?.role === 'teacher' || acc?.role === 'admin') return 'Khách';
    if (sub.submittedByUserId.startsWith('HV')) return 'Học sinh';
    return 'Khách';
  }
  if (sub.id.startsWith('seed_sub_')) return 'Học sinh';
  return 'Khách';
}

export function resolveSubmissionSchoolName(
  sub: ExamSubmission,
  accountMap: ReadonlyMap<string, UserAccount>,
): string {
  if (sub.submittedByUserId) {
    const acc = accountMap.get(sub.submittedByUserId);
    if (acc) {
      return cleanText(acc.schoolName);
    }
    return '';
  }
  return cleanText(sub.schoolName);
}

export function resolveSubmissionClassName(
  sub: ExamSubmission,
  accountMap: ReadonlyMap<string, UserAccount>,
): string {
  if (sub.submittedByUserId) {
    const acc = accountMap.get(sub.submittedByUserId);
    if (acc) {
      return cleanText(acc.studentClass);
    }
    return '';
  }
  const roleLabel = resolveSubmissionRoleLabel(sub, accountMap);
  if (roleLabel === 'Khách') {
    return cleanText(sub.studentClass);
  }
  if (sub.id.startsWith('seed_sub_')) {
    return cleanText(sub.studentClass);
  }
  return '';
}

export function getSubmissionStudentIdentityKey(
  sub: ExamSubmission,
  accountMap: ReadonlyMap<string, UserAccount>,
): string {
  if (sub.submittedByUserId) {
    return `uid:${sub.submittedByUserId}`;
  }
  const sbd = cleanText(sub.studentSbd).toUpperCase();
  const name = cleanText(sub.studentName).toLowerCase();
  if (sbd) {
    return `sbd:${sbd}::${name}`;
  }
  const cls = resolveSubmissionClassName(sub, accountMap).toUpperCase();
  return `name:${name}::${cls}`;
}

export function numberExamAttemptsAndFilter(
  examSubmissions: ExamSubmission[],
  accountMap: ReadonlyMap<string, UserAccount>,
  attemptNumber?: number | null,
): Array<{ submission: ExamSubmission; attemptNumber: number }> {
  const byStudent = new Map<string, ExamSubmission[]>();
  for (const sub of examSubmissions) {
    const key = getSubmissionStudentIdentityKey(sub, accountMap);
    const list = byStudent.get(key);
    if (list) {
      list.push(sub);
    } else {
      byStudent.set(key, [sub]);
    }
  }

  const numbered: Array<{ submission: ExamSubmission; attemptNumber: number }> = [];
  for (const list of byStudent.values()) {
    const sorted = [...list].sort((a, b) => {
      const ta = new Date(a.submittedAt).getTime();
      const tb = new Date(b.submittedAt).getTime();
      if (ta !== tb) return ta - tb;
      return a.id.localeCompare(b.id);
    });
    sorted.forEach((sub, idx) => {
      const num = idx + 1;
      if (attemptNumber === undefined || attemptNumber === null || num === attemptNumber) {
        numbered.push({ submission: sub, attemptNumber: num });
      }
    });
  }
  return numbered;
}

export function resolveSubmissionScreenLeaveCount(sub: ExamSubmission): number {
  if (typeof sub.screenLeaveCount === 'number' && Number.isFinite(sub.screenLeaveCount)) {
    return Math.max(0, Math.round(sub.screenLeaveCount));
  }
  return (sub.violations ?? []).filter(
    (v) => v.type === 'tab_switch' || v.type === 'window_blur',
  ).length;
}

export function buildExamExcelFilename(examTitle: string, sessionLabel = '1'): string {
  const cleanSession = cleanText(sessionLabel || '1')
    .replace(/\s+/g, '_')
    .replace(/[\\/:*?"<>|]/g, '') || '1';
  const cleanTitle = cleanText(examTitle)
    .replace(/\s+/g, '_')
    .replace(/[\\/:*?"<>|]/g, '');
  return `BAITHI-CA_${cleanSession}_-_${cleanTitle || 'BAI_THI'}.xlsx`;
}

function resolveCanonicalQuestions(
  exam: Exam,
  questions: Question[],
  submissions: ExamSubmission[],
): CanonicalExamQuestion[] {
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  // Fallback lookup from any submission's variantSnapshot if a question was removed from the bank
  const snapshotMap = new Map<string, Question>();
  for (const sub of submissions) {
    for (const q of sub.variantSnapshot?.part1 ?? []) {
      if (!snapshotMap.has(q.id)) {
        const perm = q.optionPermutation;
        if (perm && perm.length === 4) {
          const origOptions: [string, string, string, string] = ['', '', '', ''];
          for (let dispIdx = 0; dispIdx < 4; dispIdx += 1) {
            const origIdx = perm[dispIdx];
            if (origIdx >= 0 && origIdx < 4) {
              origOptions[origIdx] = q.options[dispIdx] ?? '';
            }
          }
          const origCorrect = (perm[q.correctOptionIndex] ?? q.correctOptionIndex) as 0 | 1 | 2 | 3;
          snapshotMap.set(q.id, {
            ...q,
            options: origOptions,
            correctOptionIndex: origCorrect,
          });
        } else {
          snapshotMap.set(q.id, q);
        }
      }
    }
    for (const q of sub.variantSnapshot?.part2 ?? []) {
      if (!snapshotMap.has(q.id)) snapshotMap.set(q.id, q);
    }
    for (const q of sub.variantSnapshot?.part3 ?? []) {
      if (!snapshotMap.has(q.id)) snapshotMap.set(q.id, q);
    }
  }

  const ordered: CanonicalExamQuestion[] = [];

  for (const id of exam.part1QuestionIds) {
    const q = questionMap.get(id) ?? snapshotMap.get(id);
    const correctIdx = q?.correctOptionIndex ?? 0;
    ordered.push({
      id,
      type: 'multiple_choice',
      correctOptionIndex: correctIdx,
      points: Number(exam.part1PointPerQ ?? 0.25),
      canonicalAnswer: OPTION_LETTERS[correctIdx] ?? 'A',
    });
  }

  for (const id of exam.part2QuestionIds) {
    const q = questionMap.get(id) ?? snapshotMap.get(id);
    const stmts = q?.statements;
    const canonicalAnswer = stmts
      ? stmts.map((s) => (s.isTrue ? 'Đ' : 'S')).join('')
      : '';
    ordered.push({
      id,
      type: 'true_false',
      statements: stmts,
      points: Number(exam.part2PointMaxPerQ ?? 1),
      canonicalAnswer,
    });
  }

  for (const id of exam.part3QuestionIds) {
    const q = questionMap.get(id) ?? snapshotMap.get(id);
    ordered.push({
      id,
      type: 'short_answer',
      shortAnswer: cleanText(q?.shortAnswer),
      acceptedAnswers: q?.acceptedAnswers,
      points: Number(exam.part3PointPerQ ?? 0.5),
      canonicalAnswer: cleanText(q?.shortAnswer),
    });
  }

  return ordered;
}

function evaluateSubmissionQuestion(
  sub: ExamSubmission,
  cq: CanonicalExamQuestion,
): EvaluatedQuestionAnswer {
  if (cq.type === 'multiple_choice') {
    const selectedDisp = sub.answers?.part1?.[cq.id];
    if (selectedDisp === undefined || selectedDisp === null) {
      return { displayValue: '', status: 'unanswered' };
    }
    const snapQ = sub.variantSnapshot?.part1?.find((item) => item.id === cq.id);
    const origIdx =
      snapQ?.optionPermutation && snapQ.optionPermutation[selectedDisp] !== undefined
        ? snapQ.optionPermutation[selectedDisp]
        : selectedDisp;
    const displayValue = OPTION_LETTERS[origIdx] ?? '';
    const isCorrect = snapQ
      ? selectedDisp === snapQ.correctOptionIndex
      : origIdx === (cq.correctOptionIndex ?? 0);
    return {
      displayValue,
      status: isCorrect ? 'correct' : 'wrong',
    };
  }

  if (cq.type === 'true_false') {
    const userMap = sub.answers?.part2?.[cq.id] ?? {};
    const ids: Array<'a' | 'b' | 'c' | 'd'> = ['a', 'b', 'c', 'd'];
    let selectedCount = 0;
    const chars: string[] = [];
    for (const sid of ids) {
      const val = userMap[sid];
      if (val === true) {
        chars.push('Đ');
        selectedCount += 1;
      } else if (val === false) {
        chars.push('S');
        selectedCount += 1;
      } else {
        chars.push('-');
      }
    }
    if (selectedCount === 0) {
      return { displayValue: '', status: 'unanswered' };
    }
    const snapQ = sub.variantSnapshot?.part2?.find((item) => item.id === cq.id);
    const stmts = cq.statements ?? snapQ?.statements ?? [];
    let correctStmts = 0;
    for (const stmt of stmts) {
      const userVal = userMap[stmt.id];
      if (userVal !== undefined && userVal === stmt.isTrue) {
        correctStmts += 1;
      }
    }
    return {
      displayValue: chars.join(''),
      status: stmts.length > 0 && correctStmts === stmts.length ? 'correct' : 'wrong',
    };
  }

  const rawAns = cleanText(sub.answers?.part3?.[cq.id]);
  if (!rawAns) {
    return { displayValue: '', status: 'unanswered' };
  }
  const snapQ = sub.variantSnapshot?.part3?.find((item) => item.id === cq.id);
  const keyAns = cq.shortAnswer ?? snapQ?.shortAnswer;
  const accepted = cq.acceptedAnswers ?? snapQ?.acceptedAnswers;
  const isCorrect = isShortAnswerCorrect(rawAns, keyAns, accepted);
  return {
    displayValue: rawAns,
    status: isCorrect ? 'correct' : 'wrong',
  };
}

function applyTitleB1(sheet: ExcelJS.Worksheet, examTitle: string): void {
  const b1 = sheet.getCell('B1');
  b1.value = cleanText(examTitle);
  b1.font = TITLE_FONT;
  b1.alignment = TITLE_ALIGN;
}

function styleHeaderRow(row: ExcelJS.Row, colCount: number): void {
  row.height = 24;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = HEADER_FONT;
    cell.fill = HEADER_FILL;
    cell.alignment = CENTER_ALIGN;
    cell.border = THIN_BORDER;
  }
}

function styleDataRow(
  row: ExcelJS.Row,
  colCount: number,
  wrapCols?: ReadonlySet<number>,
): void {
  row.height = 20;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = DEFAULT_FONT;
    cell.border = THIN_BORDER;
    cell.alignment = wrapCols?.has(c) ? WRAP_CENTER_ALIGN : CENTER_ALIGN;
  }
}

interface AutoFitSheetOptions {
  colCount: number;
  headerRows: number[];
  autoFilterRow?: number;
  minWidth?: number;
  maxWidth?: number;
}

function extractCellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object' && 'richText' in v && Array.isArray(v.richText)) {
    return v.richText.map((part) => part.text ?? '').join('');
  }
  if (typeof v === 'object' && 'text' in v && typeof v.text === 'string') {
    return v.text;
  }
  if (typeof v === 'object' && 'result' in v && v.result !== undefined) {
    return String(v.result ?? '');
  }
  return String(v);
}

function measureLineWeightedLength(line: string, isBold: boolean): number {
  const normalized = line.normalize('NFC');
  let weight = 0;
  for (const ch of normalized) {
    const isUpper = ch !== ch.toLowerCase() && ch === ch.toUpperCase();
    weight += isUpper ? 1.1 : 1;
  }
  return isBold ? weight * 1.1 : weight;
}

function measureCellWeightedLength(text: string, isBold: boolean): {
  maxLineWeighted: number;
  lines: string[];
} {
  const normalized = text.normalize('NFC');
  if (!normalized) return { maxLineWeighted: 0, lines: [] };
  const lines = normalized.split(/\r?\n/);
  let maxLineWeighted = 0;
  for (const line of lines) {
    const lw = measureLineWeightedLength(line, isBold);
    if (lw > maxLineWeighted) maxLineWeighted = lw;
  }
  return { maxLineWeighted, lines };
}

function autoFitSheetColumnsAndRows(
  sheet: ExcelJS.Worksheet,
  options: AutoFitSheetOptions,
): void {
  const {
    colCount,
    headerRows,
    autoFilterRow,
    minWidth = 8,
    maxWidth = 60,
  } = options;

  const colMaxNeeded = new Array<number>(colCount + 1).fill(minWidth);
  const mergedRequirements: Array<{ startCol: number; span: number; needed: number }> = [];
  const totalRows = Math.max(sheet.rowCount, ...headerRows);

  for (let r = 2; r <= totalRows; r += 1) {
    const row = sheet.getRow(r);
    const hasFilterArrow = autoFilterRow === r;
    for (let c = 1; c <= colCount; c += 1) {
      const cell = row.getCell(c);
      if (cell.isMerged && cell.master !== cell) {
        continue;
      }
      let colSpan = 1;
      if (cell.isMerged) {
        while (c + colSpan <= colCount) {
          const nextCell = row.getCell(c + colSpan);
          if (nextCell.isMerged && nextCell.master === cell) {
            colSpan += 1;
          } else {
            break;
          }
        }
      }
      const text = extractCellText(cell);
      if (!text) continue;
      const isBold = Boolean(cell.font?.bold);
      const { maxLineWeighted } = measureCellWeightedLength(text, isBold);
      const neededWidth = maxLineWeighted + 3 + (hasFilterArrow ? 4 : 0);

      if (colSpan === 1) {
        if (neededWidth > colMaxNeeded[c]) {
          colMaxNeeded[c] = neededWidth;
        }
      } else {
        mergedRequirements.push({ startCol: c, span: colSpan, needed: neededWidth });
      }
    }
  }

  const widths = new Array<number>(colCount + 1).fill(minWidth);
  for (let c = 1; c <= colCount; c += 1) {
    widths[c] = Math.min(maxWidth, Math.max(minWidth, Math.ceil(colMaxNeeded[c] * 10) / 10));
  }

  for (const m of mergedRequirements) {
    let currentSum = 0;
    for (let k = 0; k < m.span; k += 1) {
      currentSum += widths[m.startCol + k];
    }
    if (currentSum < m.needed) {
      const extraPerCol = (m.needed - currentSum) / m.span;
      for (let k = 0; k < m.span; k += 1) {
        widths[m.startCol + k] = Math.min(maxWidth, widths[m.startCol + k] + extraPerCol);
      }
    }
  }

  for (let c = 1; c <= colCount; c += 1) {
    sheet.getColumn(c).width = Math.round(widths[c] * 10) / 10;
  }

  const headerRowSet = new Set(headerRows);
  for (let r = 2; r <= totalRows; r += 1) {
    const row = sheet.getRow(r);
    const isHeader = headerRowSet.has(r);
    const hasFilterArrow = autoFilterRow === r;
    let maxEstimatedLines = 1;

    for (let c = 1; c <= colCount; c += 1) {
      const cell = row.getCell(c);
      if (cell.isMerged && cell.master !== cell) {
        continue;
      }
      let colSpan = 1;
      if (cell.isMerged) {
        while (c + colSpan <= colCount) {
          const nextCell = row.getCell(c + colSpan);
          if (nextCell.isMerged && nextCell.master === cell) {
            colSpan += 1;
          } else {
            break;
          }
        }
      }
      const text = extractCellText(cell);
      if (!text) continue;

      let spanWidth = 0;
      for (let k = 0; k < colSpan; k += 1) {
        spanWidth += widths[c + k];
      }
      const usableWidth = Math.max(1, spanWidth - (hasFilterArrow ? 4 : 0) - 2);
      const isBold = Boolean(cell.font?.bold);
      const { maxLineWeighted, lines } = measureCellWeightedLength(text, isBold);

      if (maxLineWeighted > usableWidth || lines.length > 1 || cell.alignment?.wrapText) {
        cell.alignment = {
          ...(cell.alignment ?? {}),
          horizontal: cell.alignment?.horizontal ?? 'center',
          vertical: 'middle',
          wrapText: true,
        };
        let totalWrappedLines = 0;
        for (const line of lines) {
          const lw = measureLineWeightedLength(line, isBold);
          totalWrappedLines += Math.max(1, Math.ceil(lw / usableWidth));
        }
        if (totalWrappedLines > maxEstimatedLines) {
          maxEstimatedLines = totalWrappedLines;
        }
      }
    }

    const baseHeight = isHeader ? 24 : 20;
    row.height = maxEstimatedLines > 1 ? Math.max(baseHeight, maxEstimatedLines * 16 + 4) : baseHeight;
  }
}

export async function generateExamHistoryWorkbookBuffer(
  input: ExcelHistoryExportInput,
): Promise<{ buffer: ArrayBuffer; filename: string }> {
  const {
    exam,
    submissions,
    questions,
    accounts,
    sessionLabel = '1',
    customTitle,
    attemptNumber = null,
  } = input;
  const examTitle = cleanText(customTitle) || cleanText(exam.title);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const studentSubmissions = submissions.filter(
    (sub) =>
      sub.submittedByRole !== 'admin' && !isAdminAccountId(sub.submittedByUserId, accounts),
  );

  const resolvedRows: ResolvedSubmissionMeta[] = [...studentSubmissions]
    .sort((a, b) => {
      const nameCmp = compareVietnameseNames(a.studentName, b.studentName);
      if (nameCmp !== 0) return nameCmp;
      return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
    })
    .map((sub) => ({
      sub,
      studentName: cleanText(sub.studentName),
      roleLabel: resolveSubmissionRoleLabel(sub, accountMap),
      schoolName: resolveSubmissionSchoolName(sub, accountMap),
      className: resolveSubmissionClassName(sub, accountMap),
      totalScore: Number(roundScore(sub.totalScore)),
      elapsedText: formatExcelDurationVi(sub.elapsedSeconds),
      submittedText: formatExcelSubmittedAtVi(sub.submittedAt),
      screenLeaveCount: resolveSubmissionScreenLeaveCount(sub),
    }));

  const canonicalQuestions = resolveCanonicalQuestions(exam, questions, studentSubmissions);

  const WorkbookCtor =
    ExcelJS.Workbook ??
    (ExcelJS as unknown as { default?: { Workbook?: typeof ExcelJS.Workbook } }).default?.Workbook;
  if (!WorkbookCtor) {
    throw new Error('Không thể khởi tạo thư viện ExcelJS Workbook.');
  }
  const workbook = new WorkbookCtor();
  workbook.creator = 'NTPEXION';
  workbook.created = new Date();

  // =========================================================================
  // SHEET 1: "Bảng điểm"
  // =========================================================================
  const wsScores = workbook.addWorksheet('Bảng điểm');
  applyTitleB1(wsScores, examTitle);

  const s1Headers = [
    'Stt',
    'Họ và tên',
    'Vai trò',
    'Trường',
    'Lớp',
    'Điểm',
    'Thời gian',
    'Nộp bài',
    'Số lần rời khỏi màn hình làm bài',
  ];
  const s1HeaderRow = wsScores.getRow(2);
  s1HeaderRow.values = s1Headers;
  styleHeaderRow(s1HeaderRow, s1Headers.length);

  resolvedRows.forEach((item, idx) => {
    const row = wsScores.getRow(3 + idx);
    row.values = [
      idx + 1,
      item.studentName,
      item.roleLabel,
      item.schoolName,
      item.className,
      item.totalScore,
      item.elapsedText,
      item.submittedText,
      item.screenLeaveCount,
    ];
    styleDataRow(row, s1Headers.length);
  });

  wsScores.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: s1Headers.length },
  };
  autoFitSheetColumnsAndRows(wsScores, {
    colCount: s1Headers.length,
    headerRows: [2],
    autoFilterRow: 2,
  });

  // =========================================================================
  // SHEET 2: "Phổ điểm"
  // =========================================================================
  const wsDist = workbook.addWorksheet('Phổ điểm');
  applyTitleB1(wsDist, examTitle);

  const distRow2 = wsDist.getRow(2);
  distRow2.getCell(1).value = 'Số học sinh';
  distRow2.getCell(3).value = 'Đã làm';
  for (let band = 1; band <= 10; band += 1) {
    distRow2.getCell(4 + (band - 1) * 2).value = `<=${band}`;
  }
  styleHeaderRow(distRow2, 23);

  const distRow3 = wsDist.getRow(3);
  const distSubHeaders: string[] = ['Trong lớp', 'Khách', 'SL'];
  for (let band = 1; band <= 10; band += 1) {
    distSubHeaders.push('SL', '%');
  }
  distRow3.values = distSubHeaders;
  styleHeaderRow(distRow3, 23);

  wsDist.mergeCells('A2:B2');
  const mergePairs = [
    'D2:E2',
    'F2:G2',
    'H2:I2',
    'J2:K2',
    'L2:M2',
    'N2:O2',
    'P2:Q2',
    'R2:S2',
    'T2:U2',
    'V2:W2',
  ];
  for (const range of mergePairs) {
    wsDist.mergeCells(range);
  }

  const inClassCount = resolvedRows.filter((r) => r.roleLabel === 'Học sinh').length;
  const guestCount = resolvedRows.filter((r) => r.roleLabel === 'Khách').length;
  const totalCount = resolvedRows.length;

  const bandCounts = new Array<number>(10).fill(0);
  for (const item of resolvedRows) {
    const score = item.totalScore;
    if (score <= 1) {
      bandCounts[0] += 1;
    } else if (score > 10) {
      bandCounts[9] += 1;
    } else {
      const idx = Math.min(9, Math.max(0, Math.ceil(score) - 1));
      bandCounts[idx] += 1;
    }
  }

  const distDataValues: number[] = [inClassCount, guestCount, totalCount];
  for (let bandIdx = 0; bandIdx < 10; bandIdx += 1) {
    const sl = bandCounts[bandIdx];
    const pct = totalCount > 0 ? Math.round((sl / totalCount) * 10000) / 100 : 0;
    distDataValues.push(sl, pct);
  }

  const distRow4 = wsDist.getRow(4);
  distRow4.values = distDataValues;
  styleDataRow(distRow4, 23);

  autoFitSheetColumnsAndRows(wsDist, {
    colCount: 23,
    headerRows: [2, 3],
  });

  // =========================================================================
  // SHEET 3: "Bài làm chi tiết" + precompute stats for Sheet 5
  // =========================================================================
  const wsDetail = workbook.addWorksheet('Bài làm chi tiết');
  applyTitleB1(wsDetail, examTitle);

  const qCount = canonicalQuestions.length;
  const s3Headers = [
    'STT',
    'Họ và tên',
    'Vai trò',
    'Lớp',
    'Điểm tổng',
    'Số câu đúng',
    'Số câu sai',
    'Câu chưa làm',
    ...canonicalQuestions.map((_, i) => `Câu ${i + 1}`),
  ];
  const s3HeaderRow = wsDetail.getRow(2);
  s3HeaderRow.values = s3Headers;
  styleHeaderRow(s3HeaderRow, s3Headers.length);

  const qStats = canonicalQuestions.map(() => ({
    correctCount: 0,
    wrongCount: 0,
    answeredCount: 0,
    wrongStudentNames: [] as string[],
  }));

  resolvedRows.forEach((item, rowIdx) => {
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    const answerCells: string[] = [];

    canonicalQuestions.forEach((cq, qIdx) => {
      const evaluated = evaluateSubmissionQuestion(item.sub, cq);
      answerCells.push(evaluated.displayValue);
      if (evaluated.status === 'correct') {
        correctCount += 1;
        qStats[qIdx].correctCount += 1;
        qStats[qIdx].answeredCount += 1;
      } else if (evaluated.status === 'wrong') {
        wrongCount += 1;
        qStats[qIdx].wrongCount += 1;
        qStats[qIdx].answeredCount += 1;
        qStats[qIdx].wrongStudentNames.push(item.studentName);
      } else {
        unansweredCount += 1;
      }
    });

    const row = wsDetail.getRow(3 + rowIdx);
    row.values = [
      rowIdx + 1,
      item.studentName,
      item.roleLabel,
      item.className,
      item.totalScore,
      correctCount,
      wrongCount,
      unansweredCount,
      ...answerCells,
    ];
    styleDataRow(row, s3Headers.length);
  });

  wsDetail.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: s3Headers.length },
  };
  wsDetail.views = [{ state: 'frozen', xSplit: 2, ySplit: 2 }];
  autoFitSheetColumnsAndRows(wsDetail, {
    colCount: s3Headers.length,
    headerRows: [2],
    autoFilterRow: 2,
  });

  // =========================================================================
  // SHEET 4: "Thông tin câu"
  // =========================================================================
  const wsInfo = workbook.addWorksheet('Thông tin câu');
  applyTitleB1(wsInfo, examTitle);

  const s4Headers = ['Câu', 'Đáp án', 'Số điểm'];
  const s4HeaderRow = wsInfo.getRow(2);
  s4HeaderRow.values = s4Headers;
  styleHeaderRow(s4HeaderRow, s4Headers.length);

  canonicalQuestions.forEach((cq, idx) => {
    const row = wsInfo.getRow(3 + idx);
    row.values = [`Câu ${idx + 1}`, cq.canonicalAnswer, Number(cq.points)];
    styleDataRow(row, s4Headers.length);
  });

  wsInfo.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: s4Headers.length },
  };
  autoFitSheetColumnsAndRows(wsInfo, {
    colCount: s4Headers.length,
    headerRows: [2],
    autoFilterRow: 2,
  });

  // =========================================================================
  // SHEET 5: "Tỉ lệ đúng sai"
  // =========================================================================
  const wsAccuracy = workbook.addWorksheet('Tỉ lệ đúng sai');
  applyTitleB1(wsAccuracy, examTitle);

  const s5Headers = [
    'Câu hỏi',
    'Số học sinh làm đúng',
    'Số học sinh làm sai',
    'Số học sinh đã làm',
    'Tỉ lệ làm đúng',
    'Danh sách học sinh làm sai',
  ];
  const s5HeaderRow = wsAccuracy.getRow(2);
  s5HeaderRow.values = s5Headers;
  styleHeaderRow(s5HeaderRow, s5Headers.length);

  const s5WrapCols = new Set<number>([6]);
  qStats.forEach((stat, idx) => {
    const rateStr =
      stat.answeredCount > 0
        ? `${((stat.correctCount / stat.answeredCount) * 100).toFixed(2)}%`
        : '0.00%';
    const row = wsAccuracy.getRow(3 + idx);
    row.values = [
      `Câu ${idx + 1}`,
      stat.correctCount,
      stat.wrongCount,
      stat.answeredCount,
      rateStr,
      stat.wrongStudentNames.join(', '),
    ];
    styleDataRow(row, s5Headers.length, s5WrapCols);
  });

  wsAccuracy.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: s5Headers.length },
  };
  autoFitSheetColumnsAndRows(wsAccuracy, {
    colCount: s5Headers.length,
    headerRows: [2],
    autoFilterRow: 2,
  });

  // =========================================================================
  // SHEET 6: "Điểm các lần làm bài"
  // =========================================================================
  const wsAttempts = workbook.addWorksheet('Điểm các lần làm bài');
  applyTitleB1(wsAttempts, examTitle);

  interface StudentAttemptGroup {
    key: string;
    studentName: string;
    roleLabel: 'Học sinh' | 'Khách';
    attempts: ExamSubmission[];
  }

  const groupMap = new Map<string, StudentAttemptGroup>();
  for (const item of resolvedRows) {
    const sub = item.sub;
    const identityKey = getSubmissionStudentIdentityKey(sub, accountMap);

    const existing = groupMap.get(identityKey);
    if (existing) {
      existing.attempts.push(sub);
    } else {
      groupMap.set(identityKey, {
        key: identityKey,
        studentName: item.studentName,
        roleLabel: item.roleLabel,
        attempts: [sub],
      });
    }
  }

  const studentGroups = Array.from(groupMap.values())
    .map((group) => ({
      ...group,
      attempts: [...group.attempts].sort(
        (a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime(),
      ),
    }))
    .sort((a, b) => compareVietnameseNames(a.studentName, b.studentName));

  const isSingleAttemptMode = typeof attemptNumber === 'number' && attemptNumber >= 1;
  const maxAttemptsCount = isSingleAttemptMode
    ? 1
    : Math.max(1, ...studentGroups.map((g) => g.attempts.length));

  const s6Headers = [
    'STT',
    'Họ và tên',
    'Vai trò',
    'Điểm chính thức',
    ...(isSingleAttemptMode
      ? [`Điểm lần ${attemptNumber}`]
      : Array.from({ length: maxAttemptsCount }, (_, i) => `Điểm lần ${i + 1}`)),
  ];
  const s6HeaderRow = wsAttempts.getRow(2);
  s6HeaderRow.values = s6Headers;
  styleHeaderRow(s6HeaderRow, s6Headers.length);

  studentGroups.forEach((group, idx) => {
    const scores = group.attempts.map((a) => Number(roundScore(a.totalScore)));
    const officialScore = scores.length > 0 ? Math.max(...scores) : 0;
    const attemptCells: Array<number | null> = Array.from(
      { length: maxAttemptsCount },
      (_, i) => (i < scores.length ? scores[i] : null),
    );
    const row = wsAttempts.getRow(3 + idx);
    row.values = [
      idx + 1,
      group.studentName,
      group.roleLabel,
      officialScore,
      ...attemptCells,
    ];
    styleDataRow(row, s6Headers.length);
  });

  wsAttempts.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: s6Headers.length },
  };
  autoFitSheetColumnsAndRows(wsAttempts, {
    colCount: s6Headers.length,
    headerRows: [2],
    autoFilterRow: 2,
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = buildExamExcelFilename(examTitle, sessionLabel);
  return { buffer, filename };
}

export async function exportExamHistoryToExcel(
  input: ExcelHistoryExportInput,
): Promise<string> {
  const { buffer, filename } = await generateExamHistoryWorkbookBuffer(input);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
