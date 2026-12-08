import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { derivePrivateClassCode } from '../data/studentPortalData';
import type {
  ClassJoinRequest,
  Exam,
  ExamSubmission,
  TeacherPrivateClass,
  UserAccount,
} from '../types/exam';
import {
  localizeExamCategory,
  localizeGradeText,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import { isMobileOrTablet } from '../utils/deviceDetection';
import {
  formatExamCountdown,
  formatGradeLabel,
  formatScheduledDateTime,
  getExamDurationMinutes,
  getExamVisibilityScope,
  getSubjectMeta,
  isExamScheduledLocked,
} from '../utils/scoring2025';

interface ExamLobbyModalProps {
  exam: Exam;
  currentUser?: UserAccount | null;
  submissions?: ExamSubmission[];
  guestSubmissionIds?: ReadonlySet<string>;
  privateClasses?: TeacherPrivateClass[];
  classJoinRequests?: ClassJoinRequest[];
  onCancel: () => void;
  onStartExam: (candidate: {
    studentName: string;
    studentSbd: string;
    studentClass: string;
    schoolName?: string;
    variantCode: string;
  }) => void;
}

const VARIANT_CODES = ['0101', '0102', '0103', '0104'];

export function ExamLobbyModal({
  exam,
  currentUser,
  submissions = [],
  guestSubmissionIds,
  privateClasses = [],
  classJoinRequests = [],
  onCancel,
  onStartExam,
}: ExamLobbyModalProps) {
  const { language, tx } = useLanguage();

  const isAccountLocked = Boolean(currentUser);
  const lockedAccountName = currentUser?.fullName?.trim() || '';
  const lockedAccountSbd = useMemo(() => {
    if (!currentUser) return '';
    if (currentUser.role === 'admin') return 'ADMIN-TEST';
    if (currentUser.role === 'teacher') return 'GV-TEST';
    return (currentUser.studentSbd?.trim() || currentUser.id).toUpperCase();
  }, [currentUser]);

  const [guestName, setGuestName] = useState('Nguyễn Minh Anh');
  const [guestSbd, setGuestSbd] = useState('0102588');
  const [guestClass, setGuestClass] = useState('');
  const [guestSchool, setGuestSchool] = useState('');

  // Paper code is hidden from candidates and automatically selected
  const [variantCode] = useState(() =>
    exam.shuffleQuestions || exam.shuffleOptions
      ? VARIANT_CODES[Math.floor(Math.random() * VARIANT_CODES.length)]
      : '0101',
  );

  const [enteredPassword, setEnteredPassword] = useState('');
  const [showEnteredPassword, setShowEnteredPassword] = useState(false);
  const [acceptedRules, setAcceptedRules] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const subjectMeta = getSubjectMeta(exam.subject);
  const isStaffPreview = currentUser?.role === 'teacher' || currentUser?.role === 'admin';
  const isScheduledLocked = !isStaffPreview && isExamScheduledLocked(exam, nowMs);
  const requiresPassword = Boolean(
    exam.examPasswordEnabled && exam.examPassword?.trim() && !isStaffPreview,
  );
  const maxAttempts = exam.maxAttempts
    ? Math.max(1, Math.min(99, exam.maxAttempts))
    : null;

  useEffect(() => {
    if (!isExamScheduledLocked(exam, Date.now())) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [exam]);

  const linkedClass = useMemo(
    () =>
      exam.privateClassId
        ? privateClasses.find((c) => c.id === exam.privateClassId) ?? null
        : null,
    [exam.privateClassId, privateClasses],
  );

  const derivedStudentClass = useMemo(() => {
    if (!isAccountLocked) {
      return guestClass.trim();
    }
    if (currentUser?.role === 'student') {
      return currentUser.studentClass?.trim().toUpperCase() || '';
    }
    return '';
  }, [currentUser?.role, currentUser?.studentClass, guestClass, isAccountLocked]);

  const derivedSchoolName = useMemo(() => {
    if (!isAccountLocked) {
      return guestSchool.trim();
    }
    return currentUser?.schoolName?.trim() || '';
  }, [currentUser?.schoolName, guestSchool, isAccountLocked]);

  const effectiveStudentName = isAccountLocked ? lockedAccountName : guestName;
  const effectiveStudentSbd = isAccountLocked ? lockedAccountSbd : guestSbd;

  const userKey = currentUser?.id ?? 'guest_student';
  const isEnrolledInLinkedClass = useMemo(() => {
    if (!linkedClass) return true;
    return classJoinRequests.some(
      (r) =>
        r.classId === linkedClass.id &&
        r.studentUserId === userKey &&
        r.status === 'approved',
    );
  }, [classJoinRequests, linkedClass, userKey]);

  const willAutoJoinPublicClass = Boolean(
    !isStaffPreview &&
      getExamVisibilityScope(exam) === 'public' &&
      linkedClass &&
      !isEnrolledInLinkedClass,
  );

  const normalizedInputSbd = effectiveStudentSbd.trim().toUpperCase();
  const usedAttempts = useMemo(() => {
    if (isStaffPreview) return 0;
    return submissions.filter((s) => {
      if (s.examId !== exam.id) return false;
      if (currentUser) {
        if (s.submittedByUserId) return s.submittedByUserId === currentUser.id;
        if (s.id.startsWith('seed_sub_')) return false;
        const userSbd = (currentUser.studentSbd ?? '').trim().toUpperCase();
        return Boolean(userSbd) && s.studentSbd.trim().toUpperCase() === userSbd;
      }
      if (guestSubmissionIds?.has(s.id)) return true;
      return (
        Boolean(normalizedInputSbd) &&
        !s.id.startsWith('seed_sub_') &&
        s.studentSbd.trim().toUpperCase() === normalizedInputSbd
      );
    }).length;
  }, [currentUser, exam.id, guestSubmissionIds, isStaffPreview, normalizedInputSbd, submissions]);

  const isAttemptsExhausted =
    maxAttempts !== null && !isStaffPreview && usedAttempts >= maxAttempts;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isScheduledLocked) {
      setError(
        tx(
          `Bài thi chưa tới giờ mở. Sẽ mở tự động vào lúc ${formatScheduledDateTime(exam.scheduledStartAt, language)}.`,
          `This exam is not open yet. It opens automatically at ${formatScheduledDateTime(exam.scheduledStartAt, language)}.`,
        ),
      );
      return;
    }
    if (isAttemptsExhausted) {
      setError(
        tx(
          `Bạn đã sử dụng hết ${usedAttempts}/${maxAttempts} lượt làm bài cho đề thi này.`,
          `You have used all ${usedAttempts}/${maxAttempts} allowed attempts for this exam.`,
        ),
      );
      return;
    }
    if (!effectiveStudentName.trim() || !effectiveStudentSbd.trim()) {
      setError(
        tx(
          'Vui lòng điền đầy đủ Họ tên và Số báo danh.',
          'Please enter your Full Name and Candidate ID.',
        ),
      );
      return;
    }
    if (requiresPassword) {
      if (!enteredPassword.trim()) {
        setError(
          tx(
            'Bài thi có cài mật khẩu. Vui lòng nhập mật khẩu để vào phòng thi.',
            'This exam is password-protected. Please enter the password to proceed.',
          ),
        );
        return;
      }
      if (enteredPassword.trim() !== exam.examPassword?.trim()) {
        setError(
          tx(
            'Mật khẩu bài thi không chính xác. Vui lòng kiểm tra lại.',
            'Incorrect exam password. Please try again.',
          ),
        );
        return;
      }
    }
    if (!acceptedRules) {
      setError(
        tx(
          'Thí sinh cần xác nhận tuân thủ Quy chế thi trực tuyến trước khi làm bài.',
          'Please confirm compliance with the online exam regulations before starting.',
        ),
      );
      return;
    }
    onStartExam({
      studentName: effectiveStudentName.trim(),
      studentSbd: effectiveStudentSbd.trim().toUpperCase(),
      studentClass: derivedStudentClass,
      schoolName: derivedSchoolName || undefined,
      variantCode,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lobby-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/75"
    >
      <div className="lobby-dialog-enter max-h-[92dvh] w-[95vw] sm:w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6 sm:py-5 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                {tx('Mã phòng', 'Room')}: {exam.roomCode}
              </span>
              {linkedClass && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="font-medium text-slate-600 dark:text-slate-400">
                    {linkedClass.name}
                  </span>
                </>
              )}
            </div>
            <h2
              id="lobby-title"
              className="mt-1 break-words font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50"
            >
              {exam.title}
            </h2>
          </div>
          <button
            type="button"
            aria-label={tx('Đóng', 'Close')}
            onClick={onCancel}
            className="inline-flex min-h-[40px] min-w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-4 sm:p-6">
          {/* Unified Exam Overview & Candidate Verification Board */}
          <div className="lobby-board-card group/board relative overflow-hidden rounded-2xl border border-slate-200/90 bg-gradient-to-b from-slate-50/90 via-white to-white shadow-sm hover:border-blue-300/80 dark:border-slate-800 dark:from-slate-900/90 dark:via-slate-900 dark:to-slate-950/85 dark:hover:border-blue-800/70">
            <div
              aria-hidden="true"
              className="h-[3px] w-full bg-gradient-to-r from-blue-600 via-sky-500 to-indigo-600 opacity-85"
            />
            <div
              aria-hidden="true"
              className="lobby-board-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/55 to-transparent dark:via-blue-400/10"
            />

            {/* Section 1: Exam Info Tiles */}
            <div className="relative grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
              <div className="group/spec flex items-center gap-3 rounded-xl border border-slate-200/85 bg-white/95 px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300/90 hover:shadow-sm dark:border-slate-800 dark:bg-slate-950/70 dark:hover:border-blue-800/80">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 transition-transform duration-200 group-hover/spec:scale-105 dark:bg-blue-950/70 dark:text-blue-400">
                  <BookOpen className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {tx('Môn thi', 'Subject')}
                  </span>
                  <p className="mt-0.5 truncate text-[13px] font-bold text-slate-900 dark:text-slate-100">
                    {localizeSubjectName(exam.subject, subjectMeta.name, language)} ·{' '}
                    {localizeGradeText(formatGradeLabel(exam.grade), language)}
                  </p>
                </div>
              </div>

              <div className="group/spec flex items-center gap-3 rounded-xl border border-slate-200/85 bg-white/95 px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-300/90 hover:shadow-sm dark:border-slate-800 dark:bg-slate-950/70 dark:hover:border-indigo-800/80">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 transition-transform duration-200 group-hover/spec:scale-105 dark:bg-indigo-950/70 dark:text-indigo-400">
                  <Layers className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {tx('Hình thức', 'Format')}
                  </span>
                  <p className="mt-0.5 truncate text-[13px] font-bold text-slate-900 dark:text-slate-100">
                    {localizeExamCategory(exam.category, language)}
                  </p>
                </div>
              </div>

              <div className="group/spec flex items-center gap-3 rounded-xl border border-slate-200/85 bg-white/95 px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-300/90 hover:shadow-sm dark:border-slate-800 dark:bg-slate-950/70 dark:hover:border-sky-800/80">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700 transition-transform duration-200 group-hover/spec:scale-105 dark:bg-sky-950/70 dark:text-sky-400">
                  <Clock className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {tx('Thời gian', 'Duration')}
                  </span>
                  <p className="mt-0.5 font-mono text-[13px] font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    {getExamDurationMinutes(exam)} {tx('phút', 'mins')}
                  </p>
                </div>
              </div>
            </div>

            {(maxAttempts !== null || exam.examPasswordEnabled) && (
              <div className="relative flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/80 px-4 py-2.5 text-xs dark:border-slate-800/90 dark:bg-slate-900/70">
                {maxAttempts !== null && (
                  <div className="inline-flex items-center gap-1.5 font-medium text-slate-700 tabular-nums dark:text-slate-300">
                    <RotateCcw className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                    <span>
                      {isStaffPreview
                        ? tx(
                            `Giới hạn học sinh: ${maxAttempts} lần làm bài (Xem thử không giới hạn)`,
                            `Student limit: ${maxAttempts} attempt(s) (Unlimited staff preview)`,
                          )
                        : tx(
                            `Số lượt làm bài: ${usedAttempts} / ${maxAttempts} lần`,
                            `Attempts: ${usedAttempts} / ${maxAttempts}`,
                          )}
                    </span>
                  </div>
                )}
                {exam.examPasswordEnabled && (
                  <div className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
                    <Lock className="h-3.5 w-3.5" />
                    <span>
                      {isStaffPreview
                        ? tx(
                            'Có bật mật khẩu (Bỏ qua khi GV/Admin xem thử)',
                            'Password enabled (Bypassed for staff)',
                          )
                        : tx('Yêu cầu mật khẩu phòng thi', 'Password required')}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Section 2: Candidate Account Verification (Name & SBD locked to account) */}
            <div className="relative border-t border-slate-200/80 bg-white/95 p-4 dark:border-slate-800 dark:bg-slate-900/95">
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-400">
                    <UserCheck className="h-3.5 w-3.5" />
                  </span>
                  <span>{tx('Thông tin thí sinh dự thi', 'Candidate Details')}</span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 transition-colors duration-200 group-hover/board:text-slate-700 dark:text-slate-400 dark:group-hover/board:text-slate-300">
                  <Lock className="h-3.5 w-3.5 text-blue-600 transition-transform duration-200 group-hover/board:scale-110 dark:text-blue-400" />
                  <span>
                    {isAccountLocked
                      ? tx('Lấy theo tài khoản · Không thể thay đổi', 'Locked to your account')
                      : tx('Chế độ khách xem thử', 'Guest preview mode')}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="cand-name"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    {tx('Họ và tên thí sinh', 'Candidate full name')}
                  </label>
                  {isAccountLocked ? (
                    <div
                      id="cand-name"
                      aria-readonly="true"
                      className="mt-1 flex h-10 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-3.5 text-sm font-semibold text-slate-900 transition-colors duration-200 select-none group-hover/board:border-slate-300/80 dark:border-slate-800 dark:bg-slate-950/75 dark:text-slate-100 dark:group-hover/board:border-slate-700/80"
                    >
                      <span className="truncate">{lockedAccountName}</span>
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    </div>
                  ) : (
                    <input
                      id="cand-name"
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
                      placeholder={tx('Ví dụ: Nguyễn Văn An', 'e.g. Nguyen Van An')}
                    />
                  )}
                </div>

                <div className="sm:col-span-5">
                  <label
                    htmlFor="cand-sbd"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    {tx('Số báo danh (SBD)', 'Candidate ID')}
                  </label>
                  {isAccountLocked ? (
                    <div
                      id="cand-sbd"
                      aria-readonly="true"
                      className="mt-1 flex h-10 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-3.5 font-mono text-sm font-bold text-slate-900 tabular-nums transition-colors duration-200 select-none group-hover/board:border-slate-300/80 dark:border-slate-800 dark:bg-slate-950/75 dark:text-slate-100 dark:group-hover/board:border-slate-700/80"
                    >
                      <span className="truncate">{lockedAccountSbd}</span>
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    </div>
                  ) : (
                    <input
                      id="cand-sbd"
                      type="text"
                      value={guestSbd}
                      onChange={(e) => setGuestSbd(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 uppercase transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
                      placeholder="0102588"
                    />
                  )}
                </div>

                {!isAccountLocked && (
                  <>
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="cand-guest-class"
                        className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                      >
                        {tx('Lớp (tùy chọn)', 'Class (optional)')}
                      </label>
                      <input
                        id="cand-guest-class"
                        type="text"
                        value={guestClass}
                        onChange={(e) => setGuestClass(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
                        placeholder={tx('VD: 12A1', 'e.g. 12A1')}
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <label
                        htmlFor="cand-guest-school"
                        className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                      >
                        {tx('Trường (tùy chọn)', 'School (optional)')}
                      </label>
                      <input
                        id="cand-guest-school"
                        type="text"
                        value={guestSchool}
                        onChange={(e) => setGuestSchool(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
                        placeholder={tx('VD: THPT Chu Văn An', 'e.g. Chu Van An High School')}
                      />
                    </div>
                  </>
                )}

                {requiresPassword && (
                  <div className="border-t border-slate-100 pt-3 sm:col-span-12 dark:border-slate-800/80">
                    <label
                      htmlFor="cand-exam-password"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      <span>{tx('Mật khẩu bài thi', 'Exam Password')}</span>
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="cand-exam-password"
                        type={showEnteredPassword ? 'text' : 'password'}
                        value={enteredPassword}
                        onChange={(e) => {
                          setEnteredPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-10 pl-3.5 font-mono text-sm text-slate-900 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
                        placeholder={tx('Nhập mật khẩu do giáo viên cung cấp...', 'Enter exam password...')}
                      />
                      <button
                        type="button"
                        onClick={() => setShowEnteredPassword((v) => !v)}
                        aria-label={
                          showEnteredPassword
                            ? tx('Ẩn mật khẩu', 'Hide password')
                            : tx('Hiện mật khẩu', 'Show password')
                        }
                        className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showEnteredPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {exam.scheduledStartAt && (isScheduledLocked || isStaffPreview) && (
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-xs ${
                isScheduledLocked
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300'
              }`}
            >
              <Calendar className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                <span>
                  {isScheduledLocked
                    ? tx(
                        `Bài thi được đặt lịch mở tự động vào ${formatScheduledDateTime(exam.scheduledStartAt, language)}.`,
                        `Scheduled to open automatically at ${formatScheduledDateTime(exam.scheduledStartAt, language)}.`,
                      )
                    : tx(
                        `Lịch mở đề đã cài đặt: ${formatScheduledDateTime(exam.scheduledStartAt, language)} (GV/Admin có thể xem thử trước).`,
                        `Scheduled open time: ${formatScheduledDateTime(exam.scheduledStartAt, language)} (Staff may preview anytime).`,
                      )}
                </span>
                {isScheduledLocked && (
                  <span className="font-mono font-bold tabular-nums">
                    {tx('Mở sau', 'Opens in')}{' '}
                    {formatExamCountdown(exam.scheduledStartAt, nowMs, language)}
                  </span>
                )}
              </div>
            </div>
          )}

          {willAutoJoinPublicClass && linkedClass && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-200"
            >
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>
                {tx(
                  `Bài thi Công khai thuộc lớp "${linkedClass.name}" (${derivePrivateClassCode(linkedClass)}). Khi vào phòng thi${requiresPassword ? ' và nhập đúng mật khẩu bài thi' : ''}, bạn sẽ tự động được thêm vào lớp học này.`,
                  `This Public exam belongs to class "${linkedClass.name}" (${derivePrivateClassCode(linkedClass)}). Entering the exam${requiresPassword ? ' with the valid password' : ''} will automatically add you to the class.`,
                )}
              </span>
            </div>
          )}

          {isAttemptsExhausted && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {tx(
                  `Bạn đã hoàn thành đủ ${usedAttempts}/${maxAttempts} lần làm bài cho phép ở đề thi này nên không thể làm thêm lượt mới.`,
                  `You have reached the maximum of ${usedAttempts}/${maxAttempts} allowed attempts for this exam.`,
                )}
              </span>
            </div>
          )}

          {/* Online Exam Rules Box */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              <span>{tx('Quy chế phòng thi trực tuyến', 'Online Exam Rules')}</span>
            </div>
            <ul className="mt-2 space-y-1.5 text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {exam.autoSubmitOnTimeout !== false
                    ? tx(
                        `Thời gian làm bài ${getExamDurationMinutes(exam)} phút; hết giờ hệ thống tự động nộp bài.`,
                        `${getExamDurationMinutes(exam)}-minute time limit; answers auto-submit when time expires.`,
                      )
                    : tx(
                        `Thời gian làm bài ${getExamDurationMinutes(exam)} phút; đáp án được tự động lưu liên tục.`,
                        `${getExamDurationMinutes(exam)}-minute duration; answers are auto-saved continuously.`,
                      )}
                </span>
              </li>
              {exam.part3QuestionIds.length > 0 && (
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {tx(
                      'Phần III (Trả lời ngắn): nhập tối đa 4 ký tự (số, dấu "-" hoặc ",").',
                      'Part III (Short Answer): enter up to 4 characters (digits, "-" or ".").',
                    )}
                  </span>
                </li>
              )}
              <li className="flex items-start gap-2">
                {exam.strictProctoring ? (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>
                  {isMobileOrTablet()
                    ? exam.strictProctoring
                      ? tx(
                          'Chống gian lận đang bật: chuyển tab, thoát ứng dụng hoặc sao chép đề thi sẽ bị ghi nhận.',
                          'Anti-cheat lockdown active: switching tabs, leaving the app, or copying will be recorded.',
                        )
                      : tx(
                          'Chống sao chép đề thi đang bật; vui lòng làm bài nghiêm túc, trung thực.',
                          'Anti-copy protection active; please complete the exam independently.',
                        )
                    : exam.strictProctoring
                      ? tx(
                          'Bật toàn màn hình và khóa chuột phải, phím tắt; chuyển tab hoặc thoát màn hình sẽ bị ghi nhận.',
                          'Fullscreen and anti-cheat lockdown active; tab switches or exits are recorded.',
                        )
                      : tx(
                          'Bật toàn màn hình và khóa thao tác gian lận; vui lòng làm bài nghiêm túc, trung thực.',
                          'Fullscreen and anti-cheat protection active; please complete the exam independently.',
                        )}
                </span>
              </li>
            </ul>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={acceptedRules}
              onChange={(e) => setAcceptedRules(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 dark:border-slate-600"
            />
            <span>
              {tx(
                'Tôi xác nhận đúng thông tin cá nhân và cam kết tự giác làm bài nghiêm túc theo quy chế thi hiện hành của Bộ Giáo dục và Đào tạo.',
                'I confirm my candidate information is accurate and agree to abide by the examination conduct policy.',
              )}
            </span>
          </label>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onCancel}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {tx('Hủy bỏ', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={isAttemptsExhausted || isScheduledLocked}
              className="cursor-pointer rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {isScheduledLocked
                ? tx(
                    `Chờ mở đề (${formatExamCountdown(exam.scheduledStartAt, nowMs, language)})`,
                    `Opens in ${formatExamCountdown(exam.scheduledStartAt, nowMs, language)}`,
                  )
                : tx('Bắt đầu thi', 'Start Exam')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

