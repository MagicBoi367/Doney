import type {
  GradeLevel,
  QuestionBankFileFormat,
  QuestionBankFileRecord,
  SubjectId,
  UserAccount,
  UserRole,
} from '../types/exam';

const MAX_RAW_DATA_URL_BYTES = 1_500_000;
const MAX_TEXT_CONTENT_CHARS = 120_000;

export function detectQuestionBankFileFormat(
  fileName: string,
  mimeType = '',
): QuestionBankFileFormat {
  const lower = fileName.trim().toLowerCase();
  const mime = mimeType.toLowerCase();
  if (lower.endsWith('.json') || mime.includes('json')) return 'JSON';
  if (
    lower.endsWith('.docx') ||
    lower.endsWith('.doc') ||
    mime.includes('wordprocessingml') ||
    mime.includes('msword')
  ) {
    return 'Word';
  }
  if (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.ods') ||
    lower.endsWith('.csv') ||
    mime.includes('spreadsheetml') ||
    mime.includes('ms-excel')
  ) {
    return 'Excel';
  }
  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'PDF';
  if (
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.tsv') ||
    mime.startsWith('text/')
  ) {
    return 'TXT';
  }
  return 'Other';
}

export function formatFileSizeLabel(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

export function readFileAsDataUrlSafe(
  file: File,
  maxBytes = MAX_RAW_DATA_URL_BYTES,
): Promise<string | undefined> {
  if (file.size > maxBytes) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : undefined);
    };
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

export interface CapturedUploadMeta {
  fileName: string;
  fileSize: number;
  mimeType: string;
  rawDataUrl?: string;
}

export async function captureUploadFileMeta(file: File): Promise<CapturedUploadMeta> {
  const rawDataUrl = await readFileAsDataUrlSafe(file);
  return {
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || 'application/octet-stream',
    rawDataUrl,
  };
}

export function estimateUtf8ByteSize(text: string): number {
  if (!text) return 0;
  try {
    return new Blob([text]).size;
  } catch {
    return text.length;
  }
}

export function buildQuestionBankFileRecords(params: {
  uploader: UserAccount | null | undefined;
  subject: SubjectId;
  grade: GradeLevel;
  examCode?: string;
  examTitle?: string;
  questionCount: number;
  questionIds: string[];
  questionMeta?: CapturedUploadMeta | null;
  questionFileNameFallback?: string | null;
  questionText?: string;
  answerMeta?: CapturedUploadMeta | null;
  answerFileNameFallback?: string | null;
  answerText?: string;
  uploadedAt?: string;
}): QuestionBankFileRecord[] {
  const {
    uploader,
    subject,
    grade,
    examCode,
    examTitle,
    questionCount,
    questionIds,
    questionMeta,
    questionFileNameFallback,
    questionText = '',
    answerMeta,
    answerFileNameFallback,
    answerText = '',
    uploadedAt = new Date().toISOString(),
  } = params;

  if (!uploader || !uploader.id || uploader.role === 'student') {
    return [];
  }

  const tsSeed = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const records: QuestionBankFileRecord[] = [];

  const resolvedQName =
    questionMeta?.fileName ||
    questionFileNameFallback?.trim() ||
    (questionText.trim()
      ? `${(examTitle || examCode || 'bo_cau_hoi')
          .replace(/[^\p{L}\p{N}_-]+/gu, '_')
          .slice(0, 36)}.txt`
      : '');

  const resolvedAName =
    answerMeta?.fileName ||
    answerFileNameFallback?.trim() ||
    (answerText.trim()
      ? `${(examTitle || examCode || 'dap_an')
          .replace(/[^\p{L}\p{N}_-]+/gu, '_')
          .slice(0, 36)}_dap_an.txt`
      : '');

  const qId = `qbf_q_${tsSeed}`;
  const aId = `qbf_a_${tsSeed}`;
  const hasAnswer = Boolean(resolvedAName);

  if (resolvedQName) {
    const qSize =
      questionMeta?.fileSize ?? estimateUtf8ByteSize(questionText);
    records.push({
      id: qId,
      kind: 'question',
      fileName: resolvedQName,
      format: detectQuestionBankFileFormat(resolvedQName, questionMeta?.mimeType),
      mimeType: questionMeta?.mimeType || 'text/plain;charset=utf-8',
      fileSize: qSize,
      uploadedAt,
      uploaderId: uploader.id,
      uploaderName: uploader.fullName,
      uploaderRole: uploader.role,
      subject,
      grade,
      examCode: examCode?.trim() || undefined,
      examTitle: examTitle?.trim() || undefined,
      questionCount,
      pairedFileId: hasAnswer ? aId : undefined,
      pairedFileName: hasAnswer ? resolvedAName : undefined,
      questionIds,
      textContent: questionText ? questionText.slice(0, MAX_TEXT_CONTENT_CHARS) : undefined,
      rawDataUrl: questionMeta?.rawDataUrl,
    });
  }

  if (resolvedAName) {
    const aSize =
      answerMeta?.fileSize ?? estimateUtf8ByteSize(answerText);
    records.push({
      id: aId,
      kind: 'answer',
      fileName: resolvedAName,
      format: detectQuestionBankFileFormat(resolvedAName, answerMeta?.mimeType),
      mimeType: answerMeta?.mimeType || 'text/plain;charset=utf-8',
      fileSize: aSize,
      uploadedAt,
      uploaderId: uploader.id,
      uploaderName: uploader.fullName,
      uploaderRole: uploader.role,
      subject,
      grade,
      examCode: examCode?.trim() || undefined,
      examTitle: examTitle?.trim() || undefined,
      questionCount,
      pairedFileId: resolvedQName ? qId : undefined,
      pairedFileName: resolvedQName || undefined,
      questionIds,
      textContent: answerText ? answerText.slice(0, MAX_TEXT_CONTENT_CHARS) : undefined,
      rawDataUrl: answerMeta?.rawDataUrl,
    });
  }

  return records;
}

/**
 * Strict data-layer RBAC & account existence filter:
 * - Students / unauthenticated users receive []
 * - Files belonging to deleted or non-teacher/non-admin accounts are excluded
 * - Teachers only see files where `file.uploaderId === currentUser.id`
 * - Admins see all files from existing uploader accounts
 */
export function filterVisibleQuestionBankFiles(
  files: QuestionBankFileRecord[],
  currentUser: UserAccount | null | undefined,
  effectiveRole: UserRole,
  existingAccounts: UserAccount[],
): QuestionBankFileRecord[] {
  if (effectiveRole === 'student' || !currentUser || !currentUser.id) {
    return [];
  }

  const validAccountMap = new Map<string, UserAccount>();
  for (const acc of existingAccounts) {
    if (acc.role === 'admin' || acc.role === 'teacher') {
      validAccountMap.set(acc.id, acc);
    }
  }

  return files.filter((file) => {
    if (!file.uploaderId) return false;
    const uploader = validAccountMap.get(file.uploaderId);
    if (!uploader) return false;
    if (effectiveRole === 'admin') return true;
    return file.uploaderId === currentUser.id;
  });
}

export function canDeleteQuestionBankFile(
  file: QuestionBankFileRecord,
  currentUser: UserAccount | null | undefined,
): boolean {
  if (!currentUser || currentUser.role === 'student') return false;
  if (currentUser.role === 'admin') return true;
  return file.uploaderId === currentUser.id;
}

export function downloadQuestionBankFile(
  file: QuestionBankFileRecord,
): { ok: boolean; error?: string } {
  if (!file.rawDataUrl && !file.textContent) {
    return {
      ok: false,
      error: 'Tệp này chưa có nội dung lưu trữ để tải xuống.',
    };
  }

  let objectUrl: string | null = null;
  try {
    const link = document.createElement('a');
    if (file.rawDataUrl) {
      link.href = file.rawDataUrl;
      link.download = file.fileName;
    } else {
      const isJson =
        file.format === 'JSON' || file.fileName.toLowerCase().endsWith('.json');
      const content = file.textContent ?? '';
      const blob = new Blob([isJson ? content : `\uFEFF${content}`], {
        type: isJson
          ? 'application/json;charset=utf-8'
          : 'text/plain;charset=utf-8',
      });
      objectUrl = URL.createObjectURL(blob);
      link.href = objectUrl;
      const hasExt = /\.[a-z0-9]+$/i.test(file.fileName);
      const fallbackName =
        hasExt && (file.format === 'TXT' || file.format === 'JSON')
          ? file.fileName
          : `${file.fileName.replace(/\.[^.]+$/, '')}.txt`;
      link.download = fallbackName;
    }

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: `Không thể tải xuống tệp "${file.fileName}". Vui lòng thử lại.`,
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
