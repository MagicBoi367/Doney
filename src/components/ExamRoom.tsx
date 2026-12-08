import {
  BellRing,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  Maximize2,
  Send,
  ShieldAlert,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AlertSeverity,
  CandidateAnswers,
  Exam,
  ExamActionLog,
  ExamActionType,
  ExamSubmission,
  ExamVariant,
  ViolationLog,
} from '../types/exam';
import { isFullscreenSupported, isTouchDevice } from '../utils/deviceDetection';
import { localizeCognitiveLevel, useLanguage } from '../utils/i18n';
import {
  formatDurationMMSS,
  getExamDurationMinutes,
  gradeExamSubmission,
  OPTION_LETTERS,
} from '../utils/scoring2025';
import { pushTeacherAlert } from '../utils/teacherAlerts';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

interface ExamRoomProps {
  exam: Exam;
  variant: ExamVariant;
  candidate: {
    studentName: string;
    studentSbd: string;
    studentClass: string;
  };
  isDark: boolean;
  onToggleTheme: () => void;
  onSubmitComplete: (submission: ExamSubmission) => void;
  onAbortExit: () => void;
}

const DRAFT_STORAGE_PREFIX = 'kythi2025_draft_';
const LOW_TIME_SOUND_STORAGE_KEY = 'kythi2025_low_time_sound_v1';

interface StoredExamDraft {
  answers: CandidateAnswers;
  startedAt: string;
  deadlineAtMs: number;
  pausedRemainingSeconds?: number | null;
  screenLeaveCount?: number;
  violations?: ViolationLog[];
  actionLogs?: ExamActionLog[];
}

interface CircularProgressRingProps {
  completed: number;
  total: number;
  size?: number;
  strokeWidth?: number;
  tone?: 'default' | 'complete' | 'warning';
  showPercent?: boolean;
}

function CircularProgressRing({
  completed,
  total,
  size = 68,
  strokeWidth = 6,
  tone = 'default',
  showPercent = true,
  ariaLabel,
}: CircularProgressRingProps & { ariaLabel?: string }) {
  const safeTotal = Math.max(0, total);
  const clampedCompleted = Math.min(safeTotal, Math.max(0, completed));
  const percent = safeTotal > 0 ? Math.round((clampedCompleted / safeTotal) * 100) : 0;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  const arcToneClass =
    tone === 'complete'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'warning'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-blue-700 dark:text-blue-500';

  return (
    <div
      role="progressbar"
      aria-valuenow={clampedCompleted}
      aria-valuemin={0}
      aria-valuemax={safeTotal}
      aria-label={ariaLabel ?? `${clampedCompleted}/${safeTotal} (${percent}%)`}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className={`${arcToneClass} transition-[stroke-dashoffset,color] duration-300 ease-out motion-reduce:transition-none`}
        />
      </svg>
      {showPercent && (
        <span className="absolute font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-slate-100">
          {percent}%
        </span>
      )}
    </div>
  );
}

export function ExamRoom({
  exam,
  variant,
  candidate,
  isDark: _isDark,
  onToggleTheme: _onToggleTheme,
  onSubmitComplete,
  onAbortExit: _onAbortExit,
}: ExamRoomProps) {
  const { language, tx } = useLanguage();
  const draftKey = `${DRAFT_STORAGE_PREFIX}${exam.id}_${candidate.studentSbd}_${variant.variantCode}`;
  const durationMinutes = getExamDurationMinutes(exam);
  const totalDurationSeconds = durationMinutes * 60;
  const autoSubmitEnabled = exam.autoSubmitOnTimeout !== false;
  const warningThresholdSeconds = Math.max(30, (exam.warningMinutes ?? 5) * 60);

  const [initialSession] = useState<StoredExamDraft>(() => {
    const nowMs = Date.now();
    const startedIso = new Date(nowMs).toISOString();
    const defaultDraft: StoredExamDraft = {
      answers: { part1: {}, part2: {}, part3: {}, flagged: {} },
      startedAt: startedIso,
      deadlineAtMs: nowMs + totalDurationSeconds * 1000,
      violations: [],
      actionLogs: [
        {
          id: `act_start_${nowMs}`,
          timestamp: startedIso,
          elapsedSeconds: 0,
          type: 'started_exam',
          detail: tx(
            `Bắt đầu làm bài thi (Mã đề ${variant.variantCode}, thời lượng ${durationMinutes} phút)`,
            `Started exam (Paper ${variant.variantCode}, duration ${durationMinutes} min)`,
          ),
          metadata: { severity: 'info' },
        },
      ],
    };

    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<StoredExamDraft> & Partial<CandidateAnswers>;
        if (parsed && parsed.answers && typeof parsed.deadlineAtMs === 'number') {
          return {
            answers: {
              part1: parsed.answers.part1 ?? {},
              part2: parsed.answers.part2 ?? {},
              part3: parsed.answers.part3 ?? {},
              flagged: parsed.answers.flagged ?? {},
            },
            startedAt: parsed.startedAt ?? defaultDraft.startedAt,
            deadlineAtMs: parsed.deadlineAtMs,
            pausedRemainingSeconds: null,
            screenLeaveCount:
              typeof parsed.screenLeaveCount === 'number' &&
              Number.isFinite(parsed.screenLeaveCount)
                ? Math.max(0, Math.round(parsed.screenLeaveCount))
                : 0,
            violations: Array.isArray(parsed.violations) ? parsed.violations : [],
            actionLogs: Array.isArray(parsed.actionLogs)
              ? parsed.actionLogs
              : defaultDraft.actionLogs,
          };
        }
        if (parsed && parsed.part1) {
          return {
            ...defaultDraft,
            answers: {
              part1: parsed.part1 ?? {},
              part2: parsed.part2 ?? {},
              part3: parsed.part3 ?? {},
              flagged: parsed.flagged ?? {},
            },
          };
        }
      }
    } catch {
      // Ignore draft parse error
    }
    return defaultDraft;
  });

  const [answers, setAnswers] = useState<CandidateAnswers>(initialSession.answers);
  const [startedAt] = useState(initialSession.startedAt);
  const [deadlineAtMs] = useState(initialSession.deadlineAtMs);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.ceil((initialSession.deadlineAtMs - Date.now()) / 1000)),
  );
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [screenLeaveCount, setScreenLeaveCount] = useState<number>(
    initialSession.screenLeaveCount ?? 0,
  );
  const [violations, setViolations] = useState<ViolationLog[]>(
    initialSession.violations ?? [],
  );
  const [actionLogs, setActionLogs] = useState<ExamActionLog[]>(
    initialSession.actionLogs ?? [],
  );
  const [proctoringBanner, setProctoringBanner] = useState<string | null>(null);
  const [isTouchClient, setIsTouchClient] = useState<boolean>(() => isTouchDevice());
  const [fullscreenSupported] = useState<boolean>(() => isFullscreenSupported());
  const requiresFullscreen = !isTouchClient && fullscreenSupported;
  const [isFullscreen, setIsFullscreen] = useState(() => {
    if (typeof document === 'undefined') return false;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
  });
  const [fullscreenRestricted, setFullscreenRestricted] = useState(false);
  const [fullscreenNotice, setFullscreenNotice] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [lastSavedTime, setLastSavedTime] = useState<string>(() =>
    new Date().toLocaleTimeString(language === 'en' ? 'en-US' : 'vi-VN'),
  );
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [activeBookmarkId, setActiveBookmarkId] = useState<string | null>(null);
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<string | null>(null);
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(
    () => variant.part1[0]?.id ?? variant.part2[0]?.id ?? variant.part3[0]?.id ?? null,
  );
  const [lowTimeSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(LOW_TIME_SOUND_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [lowTimeBannerDismissed, setLowTimeBannerDismissed] = useState(false);
  const [lowTimeSoundBlocked, setLowTimeSoundBlocked] = useState(false);

  const submittedRef = useRef(false);
  const highlightTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lowTimeSoundTriggeredRef = useRef(false);
  const pendingLowTimeRetryRef = useRef(false);
  const lastFsStateRef = useRef<boolean | null>(null);
  const hasEnteredFullscreenRef = useRef<boolean>(isFullscreen);
  const latestAnswersRef = useRef(answers);
  const latestScreenLeaveCountRef = useRef(screenLeaveCount);
  const lastScreenLeaveAtRef = useRef(0);
  const latestViolationsRef = useRef(violations);
  const latestActionLogsRef = useRef(actionLogs);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    latestAnswersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    latestScreenLeaveCountRef.current = screenLeaveCount;
  }, [screenLeaveCount]);

  useEffect(() => {
    latestViolationsRef.current = violations;
  }, [violations]);

  useEffect(() => {
    latestActionLogsRef.current = actionLogs;
  }, [actionLogs]);

  const questionLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    variant.part1.forEach((q, idx) =>
      map.set(q.id, language === 'en' ? `Part I · Q${idx + 1}` : `Phần I · Câu ${idx + 1}`),
    );
    variant.part2.forEach((q, idx) =>
      map.set(q.id, language === 'en' ? `Part II · Q${idx + 1}` : `Phần II · Câu ${idx + 1}`),
    );
    variant.part3.forEach((q, idx) =>
      map.set(q.id, language === 'en' ? `Part III · Q${idx + 1}` : `Phần III · Câu ${idx + 1}`),
    );
    return map;
  }, [language, variant.part1, variant.part2, variant.part3]);

  const computeElapsedSeconds = useCallback(() => {
    const rem = Math.max(0, Math.ceil((deadlineAtMs - Date.now()) / 1000));
    return Math.max(0, totalDurationSeconds - rem);
  }, [deadlineAtMs, totalDurationSeconds]);

  const logAction = useCallback(
    (
      type: ExamActionType,
      detail: string,
      metadata?: ExamActionLog['metadata'],
      overrideElapsedSeconds?: number,
    ): ExamActionLog[] => {
      const entry: ExamActionLog = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        elapsedSeconds: overrideElapsedSeconds ?? computeElapsedSeconds(),
        type,
        detail,
        metadata,
      };
      const next = [...latestActionLogsRef.current, entry];
      latestActionLogsRef.current = next;
      setActionLogs(next);
      return next;
    },
    [computeElapsedSeconds],
  );

  // Persist draft (answers + deadline + audit trail) automatically
  useEffect(() => {
    try {
      const payload: StoredExamDraft = {
        answers,
        startedAt,
        deadlineAtMs,
        pausedRemainingSeconds: null,
        screenLeaveCount,
        violations,
        actionLogs,
      };
      localStorage.setItem(draftKey, JSON.stringify(payload));
      setLastSavedTime(new Date().toLocaleTimeString(language === 'en' ? 'en-US' : 'vi-VN'));
    } catch {
      // Ignore quota
    }
  }, [actionLogs, answers, deadlineAtMs, draftKey, language, screenLeaveCount, startedAt, violations]);

  const finalizeAndSubmit = useCallback(
    (reason: 'manual' | 'timeout' = 'manual') => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
      try {
        const navWithKeyboard = navigator as Navigator & {
          keyboard?: { unlock?: () => void };
        };
        navWithKeyboard.keyboard?.unlock?.();
      } catch {
        // Ignore
      }
      try {
        void wakeLockRef.current?.release?.().catch(() => {});
        wakeLockRef.current = null;
      } catch {
        // Ignore wake lock release errors
      }
      try {
        const doc = document as Document & {
          webkitFullscreenElement?: Element | null;
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
          void doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore fullscreen exit errors
      }

      const remaining = Math.max(0, Math.ceil((deadlineAtMs - Date.now()) / 1000));
      const elapsed =
        reason === 'timeout'
          ? totalDurationSeconds
          : Math.max(1, totalDurationSeconds - remaining);

      const finalActionLogs = logAction(
        'submitted_exam',
        reason === 'timeout'
          ? tx(
              'Hệ thống tự động khóa và nộp bài khi hết giờ',
              'System auto-locked and submitted on timeout',
            )
          : tx('Thí sinh xác nhận nộp bài thi', 'Candidate confirmed exam submission'),
        { severity: reason === 'timeout' ? 'warning' : 'info' },
        elapsed,
      );

      const submission = gradeExamSubmission(exam, variant, latestAnswersRef.current, {
        studentName: candidate.studentName,
        studentSbd: candidate.studentSbd,
        studentClass: candidate.studentClass,
        startedAt,
        submittedAt: new Date().toISOString(),
        elapsedSeconds: elapsed,
        submissionReason: reason,
        screenLeaveCount: latestScreenLeaveCountRef.current,
        violations: latestViolationsRef.current,
        actionLogs: finalActionLogs,
      });
      onSubmitComplete(submission);
    },
    [
      candidate.studentClass,
      candidate.studentName,
      candidate.studentSbd,
      deadlineAtMs,
      draftKey,
      exam,
      logAction,
      onSubmitComplete,
      startedAt,
      totalDurationSeconds,
      tx,
      variant,
    ],
  );

  const notifyTeacher = useCallback(
    (
      actionType: ExamActionType,
      title: string,
      detail: string,
      severity: AlertSeverity,
    ) => {
      pushTeacherAlert({
        studentName: candidate.studentName,
        studentSbd: candidate.studentSbd,
        studentClass: candidate.studentClass,
        examId: exam.id,
        examTitle: exam.title,
        roomCode: exam.roomCode,
        variantCode: variant.variantCode,
        actionType,
        title,
        detail,
        severity,
      });
    },
    [
      candidate.studentClass,
      candidate.studentName,
      candidate.studentSbd,
      exam.id,
      exam.roomCode,
      exam.title,
      variant.variantCode,
    ],
  );

  // Wall-clock deadline timer (resilient against background tab throttling)
  useEffect(() => {
    const syncRemaining = () => {
      const remaining = Math.max(0, Math.ceil((deadlineAtMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };

    syncRemaining();
    const timer = window.setInterval(syncRemaining, 500);
    document.addEventListener('visibilitychange', syncRemaining);
    window.addEventListener('focus', syncRemaining);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncRemaining);
      window.removeEventListener('focus', syncRemaining);
    };
  }, [deadlineAtMs]);

  // Keep touch-device detection synchronized if pointer media query changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const syncDevice = () => setIsTouchClient(isTouchDevice());
    syncDevice();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncDevice);
      return () => mq.removeEventListener('change', syncDevice);
    }
    return undefined;
  }, []);

  // Keep screen awake during exam using Screen Wake Lock API when supported
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const navWithWakeLock = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<WakeLockSentinelLike>;
      };
    };
    if (!navWithWakeLock.wakeLock || typeof navWithWakeLock.wakeLock.request !== 'function') {
      return;
    }

    let cancelled = false;

    const acquireWakeLock = async () => {
      if (cancelled || submittedRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const sentinel = await navWithWakeLock.wakeLock?.request('screen');
        if (!sentinel) return;
        if (cancelled || submittedRef.current) {
          await sentinel.release().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // Wake Lock may fail if battery saver is active or permission is denied; fail silently
      }
    };

    const handleVisibilityWakeLock = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };

    void acquireWakeLock();
    document.addEventListener('visibilitychange', handleVisibilityWakeLock);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityWakeLock);
      try {
        void wakeLockRef.current?.release().catch(() => {});
      } catch {
        // Ignore release error
      }
      wakeLockRef.current = null;
    };
  }, []);

  // Persist optional low-time sound preference
  useEffect(() => {
    try {
      localStorage.setItem(LOW_TIME_SOUND_STORAGE_KEY, String(lowTimeSoundEnabled));
    } catch {
      // Ignore storage failure
    }
  }, [lowTimeSoundEnabled]);

  const getOrCreateAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      try {
        audioCtxRef.current = new AudioCtx();
      } catch {
        return null;
      }
    }
    return audioCtxRef.current;
  }, []);

  const playLowTimeChime = useCallback(async (): Promise<boolean> => {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    if (ctx.state !== 'running') return false;

    try {
      const now = ctx.currentTime;
      // Gentle, clear 3-note exam alert chime (A5 -> C6 -> A5)
      const notes = [
        { freq: 880, offset: 0, duration: 0.18 },
        { freq: 1046.5, offset: 0.2, duration: 0.2 },
        { freq: 880, offset: 0.44, duration: 0.34 },
      ];

      notes.forEach(({ freq, offset, duration }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);

        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.14, now + offset + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + offset);
        osc.stop(now + offset + duration + 0.02);
      });

      setLowTimeSoundBlocked(false);
      pendingLowTimeRetryRef.current = false;
      return true;
    } catch {
      return false;
    }
  }, [getOrCreateAudioContext]);

  // Clean up AudioContext on unmount
  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Unlock AudioContext on first user gesture so scheduled < 5 min chime isn't blocked by browser autoplay policy
  useEffect(() => {
    if (!lowTimeSoundEnabled) return;

    const handleUserGesture = () => {
      const ctx = getOrCreateAudioContext();
      if (!ctx) return;

      if (ctx.state === 'suspended') {
        ctx
          .resume()
          .then(() => {
            if (pendingLowTimeRetryRef.current && lowTimeSoundEnabled) {
              void playLowTimeChime();
            }
          })
          .catch(() => {});
      } else if (pendingLowTimeRetryRef.current && ctx.state === 'running') {
        void playLowTimeChime();
      }
    };

    window.addEventListener('pointerdown', handleUserGesture, { passive: true });
    window.addEventListener('keydown', handleUserGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUserGesture);
      window.removeEventListener('keydown', handleUserGesture);
    };
  }, [getOrCreateAudioContext, lowTimeSoundEnabled, playLowTimeChime]);

  const lowTimeSoundThresholdSeconds = Math.min(300, warningThresholdSeconds);

  // Trigger optional Low Time Warning sound notification once when remaining time < 5 minutes
  useEffect(() => {
    if (submittedRef.current || secondsLeft <= 0) return;
    if (secondsLeft >= lowTimeSoundThresholdSeconds) return;
    if (lowTimeSoundTriggeredRef.current) return;

    lowTimeSoundTriggeredRef.current = true;
    logAction(
      'low_time_warning',
      tx(
        `Kích hoạt cảnh báo sắp hết giờ (còn ${formatDurationMMSS(secondsLeft)})`,
        `Triggered low-time warning (${formatDurationMMSS(secondsLeft)} left)`,
      ),
      { severity: 'warning' },
    );

    if (!lowTimeSoundEnabled) return;

    void playLowTimeChime().then((played) => {
      if (!played) {
        pendingLowTimeRetryRef.current = true;
        setLowTimeSoundBlocked(true);
      }
    });
  }, [
    logAction,
    lowTimeSoundEnabled,
    lowTimeSoundThresholdSeconds,
    playLowTimeChime,
    secondsLeft,
    tx,
  ]);

  // Automatic lock & submit when timer expires
  useEffect(() => {
    if (secondsLeft > 0 || submittedRef.current) return;

    setIsTimedOut(true);
    setConfirmSubmitOpen(false);

    if (!autoSubmitEnabled) return;

    const submitDelay = window.setTimeout(() => {
      finalizeAndSubmit('timeout');
    }, 1200);

    return () => window.clearTimeout(submitDelay);
  }, [secondsLeft, autoSubmitEnabled, finalizeAndSubmit]);

  const persistDraftSnapshot = useCallback(
    (
      nextScreenLeaveCount: number,
      nextViolations: ViolationLog[],
      nextActionLogs: ExamActionLog[],
    ) => {
      try {
        const payload: StoredExamDraft = {
          answers: latestAnswersRef.current,
          startedAt,
          deadlineAtMs,
          pausedRemainingSeconds: null,
          screenLeaveCount: nextScreenLeaveCount,
          violations: nextViolations,
          actionLogs: nextActionLogs,
        };
        localStorage.setItem(draftKey, JSON.stringify(payload));
      } catch {
        // Ignore storage errors
      }
    },
    [deadlineAtMs, draftKey, startedAt],
  );

  const recordSecurityViolation = useCallback(
    (
      type: ViolationLog['type'],
      alertTitle: string,
      detail: string,
      severity: AlertSeverity = 'critical',
    ) => {
      if (submittedRef.current) return;
      const entry: ViolationLog = {
        timestamp: new Date().toISOString(),
        type,
        detail,
      };
      const nextViolations = [...latestViolationsRef.current, entry];
      latestViolationsRef.current = nextViolations;
      setViolations(nextViolations);
      setProctoringBanner(detail);
      const nextActionLogs = logAction('violation', detail, { severity: 'warning' });
      persistDraftSnapshot(
        latestScreenLeaveCountRef.current,
        nextViolations,
        nextActionLogs,
      );
      notifyTeacher('violation', alertTitle, detail, severity);
    },
    [logAction, notifyTeacher, persistDraftSnapshot],
  );

  // Strict Anti-Cheat: lock right-click / long-press menu, copy/cut/paste, drag/select, print, and tab/app switching
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!isTouchClient) {
        recordSecurityViolation(
          'copy_attempt',
          tx('Chuột phải đã bị khóa', 'Right-click blocked'),
          tx(
            'Phát hiện thao tác chuột phải — đã bị hệ thống khóa trong phòng thi',
            'Right-click context menu attempt blocked by exam lock',
          ),
          'warning',
        );
      }
    };

    const handleClipboardBlock = (e: ClipboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      recordSecurityViolation(
        'copy_attempt',
        tx('Chống sao chép / dán', 'Copy/Paste blocked'),
        tx(
          'Thao tác sao chép, cắt hoặc dán nội dung đã bị khóa trong phòng thi',
          'Copy, cut, or paste attempt blocked during exam',
        ),
        'critical',
      );
    };

    const handleSelectOrDragStart = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (
        e.type === 'selectstart' &&
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      e.preventDefault();
    };

    const handleBeforePrint = (e: Event) => {
      e.preventDefault();
      recordSecurityViolation(
        'copy_attempt',
        tx('Chặn in đề thi', 'Print attempt blocked'),
        tx(
          'Phát hiện yêu cầu in đề thi — đã bị hệ thống ngăn chặn',
          'Print attempt blocked during exam',
        ),
        'critical',
      );
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (submittedRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };

    const recordFocusLeave = (
      violationType: 'tab_switch' | 'window_blur',
      alertTitle: string,
      detail: string,
      severity: AlertSeverity,
    ) => {
      if (submittedRef.current) return;
      const now = Date.now();
      if (now - lastScreenLeaveAtRef.current < 800) return;
      lastScreenLeaveAtRef.current = now;
      latestScreenLeaveCountRef.current += 1;
      setScreenLeaveCount(latestScreenLeaveCountRef.current);
      if (!exam.strictProctoring) {
        persistDraftSnapshot(
          latestScreenLeaveCountRef.current,
          latestViolationsRef.current,
          latestActionLogsRef.current,
        );
        return;
      }
      recordSecurityViolation(violationType, alertTitle, detail, severity);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        recordFocusLeave(
          'tab_switch',
          tx('Chuyển tab / rời ứng dụng', 'Tab or app switched'),
          tx(
            'Phát hiện thí sinh chuyển tab hoặc thoát khỏi ứng dụng phòng thi (visibilitychange)',
            'Detected switching browser tab or leaving exam app (visibilitychange)',
          ),
          'critical',
        );
      }
    };

    const handleBlur = () => {
      if (typeof document.hasFocus === 'function' && document.hasFocus()) {
        return;
      }
      recordFocusLeave(
        'window_blur',
        tx('Rời cửa sổ phòng thi', 'Exam window lost focus'),
        tx(
          'Cửa sổ phòng thi mất tiêu điểm thao tác (window blur)',
          'Exam window lost focus (window blur)',
        ),
        'warning',
      );
    };

    const handlePageHide = () => {
      recordFocusLeave(
        'tab_switch',
        tx('Thoát trang / chuyển ứng dụng', 'Left exam page or switched app'),
        tx(
          'Phát hiện thí sinh rời trang hoặc chuyển sang ứng dụng khác (pagehide)',
          'Detected leaving exam page or switching apps (pagehide)',
        ),
        'critical',
      );
    };

    document.addEventListener('contextmenu', handleContextMenu, { capture: true });
    document.addEventListener('copy', handleClipboardBlock, { capture: true });
    document.addEventListener('cut', handleClipboardBlock, { capture: true });
    document.addEventListener('paste', handleClipboardBlock, { capture: true });
    document.addEventListener('selectstart', handleSelectOrDragStart, { capture: true });
    document.addEventListener('dragstart', handleSelectOrDragStart, { capture: true });
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, { capture: true });
      document.removeEventListener('copy', handleClipboardBlock, { capture: true });
      document.removeEventListener('cut', handleClipboardBlock, { capture: true });
      document.removeEventListener('paste', handleClipboardBlock, { capture: true });
      document.removeEventListener('selectstart', handleSelectOrDragStart, { capture: true });
      document.removeEventListener('dragstart', handleSelectOrDragStart, { capture: true });
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [exam.strictProctoring, isTouchClient, persistDraftSnapshot, recordSecurityViolation, tx]);

  // Network connectivity loss / recovery monitoring
  useEffect(() => {
    const handleOffline = () => {
      setIsOffline(true);
      if (submittedRef.current) return;
      const detail = tx(
        'Thí sinh bị mất kết nối mạng trong khi làm bài',
        'Candidate lost internet connection during the exam',
      );
      setViolations((prev) => [
        ...prev,
        {
          timestamp: new Date().toISOString(),
          type: 'network_offline',
          detail,
        },
      ]);
      logAction('network_offline', detail, { severity: 'warning' });
      notifyTeacher(
        'network_offline',
        tx('Mất kết nối mạng', 'Network offline'),
        detail,
        'critical',
      );
    };

    const handleOnline = () => {
      setIsOffline(false);
      if (submittedRef.current) return;
      logAction(
        'network_online',
        tx(
          'Kết nối mạng của thí sinh đã được khôi phục',
          'Candidate network connection restored',
        ),
        {
          severity: 'info',
        },
      );
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [logAction, notifyTeacher, tx]);

  const enterFullscreen = useCallback(
    async (fromUserGesture = false) => {
      if (!requiresFullscreen) {
        setFullscreenNotice(null);
        return;
      }

      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      const rootEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      const currentlyFullscreen = Boolean(
        document.fullscreenElement || doc.webkitFullscreenElement,
      );
      if (currentlyFullscreen) {
        hasEnteredFullscreenRef.current = true;
        setIsFullscreen(true);
        setFullscreenRestricted(false);
        setFullscreenNotice(null);
        return;
      }

      try {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen();
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
        } else {
          // Browser does not support Fullscreen API: skip requirement instead of blocking exam
          setFullscreenRestricted(true);
          setFullscreenNotice(null);
          return;
        }
        hasEnteredFullscreenRef.current = true;
        setFullscreenRestricted(false);
        setFullscreenNotice(null);
        const navWithKeyboard = navigator as Navigator & {
          keyboard?: { lock?: (keys: string[]) => Promise<void> };
        };
        void navWithKeyboard.keyboard?.lock?.(['Escape', 'F11', 'F12']).catch(() => {});
      } catch {
        if (fromUserGesture && !hasEnteredFullscreenRef.current) {
          setFullscreenRestricted(true);
          setFullscreenNotice(
            tx(
              'Môi trường trình duyệt / khung nhúng hiện tại không cho phép bật toàn màn hình tự động.',
              'Current browser or iframe environment restricts fullscreen mode.',
            ),
          );
        }
      }
    },
    [requiresFullscreen, tx],
  );

  // Desktop-only fullscreen enforcement; skipped completely on touch devices and unsupported browsers
  useEffect(() => {
    if (!requiresFullscreen) {
      setFullscreenNotice(null);
      return;
    }

    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
    };
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      setIsFullscreen(active);
      if (active) {
        hasEnteredFullscreenRef.current = true;
        setFullscreenRestricted(false);
        setFullscreenNotice(null);
        const navWithKeyboard = navigator as Navigator & {
          keyboard?: { lock?: (keys: string[]) => Promise<void> };
        };
        void navWithKeyboard.keyboard?.lock?.(['Escape', 'F11', 'F12']).catch(() => {});
      }
      if (lastFsStateRef.current === null) {
        lastFsStateRef.current = active;
        return;
      }
      if (active !== lastFsStateRef.current) {
        lastFsStateRef.current = active;
        if (!submittedRef.current) {
          const detail = active
            ? tx('Bật chế độ toàn màn hình tập trung', 'Entered focus fullscreen mode')
            : tx(
                'Thí sinh đã thoát chế độ toàn màn hình (bắt buộc bật lại để tiếp tục)',
                'Candidate exited fullscreen mode (must re-enter to continue)',
              );
          logAction(
            active ? 'fullscreen_entered' : 'fullscreen_exited',
            detail,
            { severity: active ? 'info' : 'warning' },
          );
          if (!active) {
            recordSecurityViolation(
              'fullscreen_exit',
              tx('Thoát chế độ toàn màn hình', 'Exited fullscreen'),
              detail,
              'critical',
            );
            void enterFullscreen(false);
          }
        }
      }
    };

    onFsChange();
    void enterFullscreen(false);

    const retryOnFirstGesture = () => {
      const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      if (!active && !submittedRef.current) {
        void enterFullscreen(true);
      }
    };

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('pointerdown', retryOnFirstGesture, { capture: true, passive: true });
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      window.removeEventListener('pointerdown', retryOnFirstGesture, { capture: true });
    };
  }, [enterFullscreen, logAction, recordSecurityViolation, requiresFullscreen, tx]);

  // Answer update handlers (locked when auto-submitting on timeout)
  const selectPart1Option = useCallback(
    (qId: string, optionIndex: number) => {
      if (isTimedOut && autoSubmitEnabled) return;
      setFocusedQuestionId(qId);
      setAnswers((prev) => ({
        ...prev,
        part1: { ...prev.part1, [qId]: optionIndex },
      }));
    },
    [autoSubmitEnabled, isTimedOut],
  );

  const selectPart2Statement = useCallback(
    (qId: string, stmtId: 'a' | 'b' | 'c' | 'd', value: boolean) => {
      if (isTimedOut && autoSubmitEnabled) return;
      setFocusedQuestionId(qId);
      setAnswers((prev) => ({
        ...prev,
        part2: {
          ...prev.part2,
          [qId]: { ...(prev.part2[qId] ?? {}), [stmtId]: value },
        },
      }));
    },
    [autoSubmitEnabled, isTimedOut],
  );

  const togglePart2Statement = useCallback(
    (qId: string, stmtId: 'a' | 'b' | 'c' | 'd') => {
      if (isTimedOut && autoSubmitEnabled) return;
      setFocusedQuestionId(qId);
      setAnswers((prev) => {
        const current = prev.part2[qId]?.[stmtId];
        const nextVal = current === undefined ? true : !current;
        return {
          ...prev,
          part2: {
            ...prev.part2,
            [qId]: { ...(prev.part2[qId] ?? {}), [stmtId]: nextVal },
          },
        };
      });
    },
    [autoSubmitEnabled, isTimedOut],
  );

  const setPart3Input = (qId: string, rawValue: string) => {
    if (isTimedOut && autoSubmitEnabled) return;
    setFocusedQuestionId(qId);
    // Allow max 4 chars matching MOET 2025 4-column short-answer OMR grid
    const sanitized = rawValue.replace(/[^0-9.,-]/g, '').slice(0, 4);
    setAnswers((prev) => ({
      ...prev,
      part3: { ...prev.part3, [qId]: sanitized },
    }));
  };

  const toggleFlag = useCallback(
    (qId: string) => {
      if (isTimedOut && autoSubmitEnabled) return;
      const nextFlagged = !answers.flagged?.[qId];
      const qLabel = questionLabelMap.get(qId) ?? qId;
      setAnswers((prev) => ({
        ...prev,
        flagged: { ...(prev.flagged ?? {}), [qId]: nextFlagged },
      }));
      logAction(
        nextFlagged ? 'flagged_question' : 'unflagged_question',
        nextFlagged
          ? tx(`Đánh dấu câu hỏi cần xem lại (${qLabel})`, `Flagged question for review (${qLabel})`)
          : tx(`Bỏ đánh dấu xem lại (${qLabel})`, `Removed review flag (${qLabel})`),
        { questionLabel: qLabel, severity: 'info' },
      );
      if (nextFlagged) {
        setActiveBookmarkId(qId);
      } else if (activeBookmarkId === qId) {
        setActiveBookmarkId(null);
      }
    },
    [
      activeBookmarkId,
      answers.flagged,
      autoSubmitEnabled,
      isTimedOut,
      logAction,
      questionLabelMap,
      tx,
    ],
  );

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const scrollToQuestion = useCallback((qId: string) => {
    const el = document.getElementById(`question-card-${qId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const jumpToQuestion = useCallback(
    (qId: string, _part?: 'p1' | 'p2' | 'p3') => {
      setMobileSheetOpen(false);
      const isCurrentlyFlagged = Boolean(answers.flagged?.[qId]);
      if (isCurrentlyFlagged) {
        setActiveBookmarkId(qId);
      }
      setFocusedQuestionId(qId);
      setHighlightedQuestionId(qId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedQuestionId(null);
      }, 1800);

      window.setTimeout(() => scrollToQuestion(qId), 40);
    },
    [answers.flagged, scrollToQuestion],
  );

  const flaggedItems = useMemo(() => {
    const items: Array<{
      id: string;
      part: 'p1' | 'p2' | 'p3';
      partLabel: string;
      numberInPart: number;
      prompt: string;
      isAnswered: boolean;
      answerSummary: string;
    }> = [];

    const isEn = language === 'en';

    variant.part1.forEach((q, idx) => {
      if (!answers.flagged?.[q.id]) return;
      const selected = answers.part1[q.id];
      const isAnswered = selected !== undefined;
      items.push({
        id: q.id,
        part: 'p1',
        partLabel: isEn ? 'Part I' : 'Phần I',
        numberInPart: idx + 1,
        prompt: q.prompt,
        isAnswered,
        answerSummary: isAnswered
          ? isEn
            ? `Selected ${OPTION_LETTERS[selected]}`
            : `Đã chọn ${OPTION_LETTERS[selected]}`
          : isEn
            ? 'Unanswered'
            : 'Chưa trả lời',
      });
    });

    variant.part2.forEach((q, idx) => {
      if (!answers.flagged?.[q.id]) return;
      const st = answers.part2[q.id] ?? {};
      const count = ['a', 'b', 'c', 'd'].filter(
        (k) => st[k as 'a' | 'b' | 'c' | 'd'] !== undefined,
      ).length;
      items.push({
        id: q.id,
        part: 'p2',
        partLabel: isEn ? 'Part II' : 'Phần II',
        numberInPart: idx + 1,
        prompt: q.prompt,
        isAnswered: count === 4,
        answerSummary:
          count === 0
            ? isEn
              ? 'Unanswered'
              : 'Chưa trả lời'
            : isEn
              ? `${count}/4 items`
              : `${count}/4 ý`,
      });
    });

    variant.part3.forEach((q, idx) => {
      if (!answers.flagged?.[q.id]) return;
      const val = (answers.part3[q.id] ?? '').trim();
      items.push({
        id: q.id,
        part: 'p3',
        partLabel: isEn ? 'Part III' : 'Phần III',
        numberInPart: idx + 1,
        prompt: q.prompt,
        isAnswered: val.length > 0,
        answerSummary:
          val.length > 0
            ? isEn
              ? `Answer: ${val}`
              : `Đáp án: ${val}`
            : isEn
              ? 'Unanswered'
              : 'Chưa trả lời',
      });
    });

    return items;
  }, [answers.flagged, answers.part1, answers.part2, answers.part3, language, variant]);

  const activeBookmarkIndex = useMemo(() => {
    if (!activeBookmarkId) return -1;
    return flaggedItems.findIndex((item) => item.id === activeBookmarkId);
  }, [activeBookmarkId, flaggedItems]);

  const stepBookmark = useCallback(
    (direction: -1 | 1) => {
      if (flaggedItems.length === 0) return;
      const currentIdx = activeBookmarkIndex;
      let nextIdx: number;
      if (currentIdx === -1) {
        nextIdx = direction === 1 ? 0 : flaggedItems.length - 1;
      } else {
        nextIdx = (currentIdx + direction + flaggedItems.length) % flaggedItems.length;
      }
      const target = flaggedItems[nextIdx];
      setActiveBookmarkId(target.id);
      jumpToQuestion(target.id, target.part);
    },
    [activeBookmarkIndex, flaggedItems, jumpToQuestion],
  );

  const stats = useMemo(() => {
    const p1Answered = variant.part1.filter(
      (q) => answers.part1[q.id] !== undefined,
    ).length;

    const p2Answered = variant.part2.filter((q) => {
      const st = answers.part2[q.id];
      return st && ['a', 'b', 'c', 'd'].every((k) => st[k as 'a' | 'b' | 'c' | 'd'] !== undefined);
    }).length;

    const p2Partial = variant.part2.filter((q) => {
      const st = answers.part2[q.id];
      if (!st) return false;
      const count = ['a', 'b', 'c', 'd'].filter(
        (k) => st[k as 'a' | 'b' | 'c' | 'd'] !== undefined,
      ).length;
      return count > 0 && count < 4;
    }).length;

    const p3Answered = variant.part3.filter(
      (q) => (answers.part3[q.id] ?? '').trim().length > 0,
    ).length;

    const totalQuestions =
      variant.part1.length + variant.part2.length + variant.part3.length;
    const totalCompleted = p1Answered + p2Answered + p3Answered;
    const flaggedCount = flaggedItems.length;

    return {
      p1Answered,
      p2Answered,
      p2Partial,
      p3Answered,
      totalQuestions,
      totalCompleted,
      flaggedCount,
    };
  }, [answers.part1, answers.part2, answers.part3, flaggedItems.length, variant]);

  const isLowTime = secondsLeft <= warningThresholdSeconds;
  const remainingQuestions = Math.max(0, stats.totalQuestions - stats.totalCompleted);
  const completionPercent =
    stats.totalQuestions > 0
      ? Math.round((stats.totalCompleted / stats.totalQuestions) * 100)
      : 0;
  const progressTone: 'default' | 'complete' | 'warning' =
    stats.totalQuestions > 0 && remainingQuestions === 0
      ? 'complete'
      : isLowTime && remainingQuestions > 0
        ? 'warning'
        : 'default';

  const pacingText = useMemo(() => {
    const isEn = language === 'en';
    if (stats.totalQuestions === 0) return isEn ? 'No questions' : 'Chưa có câu hỏi';
    if (remainingQuestions === 0)
      return isEn ? 'All questions completed' : 'Đã hoàn thành tất cả câu hỏi';
    if (secondsLeft <= 0)
      return isEn ? `${remainingQuestions} left` : `Còn ${remainingQuestions} câu chưa hoàn tất`;
    const avgSec = Math.round(secondsLeft / remainingQuestions);
    const mins = Math.floor(avgSec / 60);
    const secs = avgSec % 60;
    const minUnit = isEn ? 'm' : 'p';
    const formattedPace =
      mins > 0 ? `${mins}${minUnit}${secs > 0 ? ` ${secs}s` : ''}` : `${secs}s`;
    return isEn
      ? `${remainingQuestions} left · ~${formattedPace}/Q`
      : `Còn ${remainingQuestions} câu · ~${formattedPace}/câu`;
  }, [language, remainingQuestions, secondsLeft, stats.totalQuestions]);

  const visibleQuestions = useMemo(() => {
    const list: Array<{ id: string; part: 'p1' | 'p2' | 'p3' }> = [];
    variant.part1.forEach((q) => list.push({ id: q.id, part: 'p1' }));
    variant.part2.forEach((q) => list.push({ id: q.id, part: 'p2' }));
    variant.part3.forEach((q) => list.push({ id: q.id, part: 'p3' }));
    return list;
  }, [variant]);

  const focusedQuestionIndex = useMemo(() => {
    if (visibleQuestions.length === 0) return -1;
    const idx = visibleQuestions.findIndex((item) => item.id === focusedQuestionId);
    return idx >= 0 ? idx : 0;
  }, [focusedQuestionId, visibleQuestions]);

  const stepQuestion = useCallback(
    (delta: -1 | 1) => {
      if (visibleQuestions.length === 0) return;
      const baseIdx = focusedQuestionIndex >= 0 ? focusedQuestionIndex : 0;
      const nextIdx = Math.min(visibleQuestions.length - 1, Math.max(0, baseIdx + delta));
      const target = visibleQuestions[nextIdx];
      if (target) {
        jumpToQuestion(target.id, target.part);
      }
    },
    [focusedQuestionIndex, jumpToQuestion, visibleQuestions],
  );

  useEffect(() => {
    if (visibleQuestions.length === 0) return;
    if (!focusedQuestionId || !visibleQuestions.some((item) => item.id === focusedQuestionId)) {
      setFocusedQuestionId(visibleQuestions[0].id);
    }
  }, [focusedQuestionId, visibleQuestions]);

  // Global ExamRoom capture-phase anti-cheat keyboard blocker + safe answering navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const upperKey = e.key.toUpperCase();
      const isFunctionKey = /^F([1-9]|1[0-2])$/.test(e.key);
      const isPrintScreen = e.key === 'PrintScreen' || e.code === 'PrintScreen';
      const isSystemKey =
        e.key === 'Meta' || e.key === 'OS' || e.key === 'ContextMenu';

      // Block F1–F12 (DevTools F12, Reload F5, Fullscreen exit F11, Find F3, Help F1...)
      if (isFunctionKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'F12' || e.key === 'F11' || e.key === 'F5' || e.key === 'F3') {
          recordSecurityViolation(
            'copy_attempt',
            tx(`Chặn phím chức năng ${e.key}`, `Blocked ${e.key} key`),
            tx(
              `Phát hiện nhấn phím ${e.key} — đã bị khóa trong phòng thi`,
              `Detected restricted key ${e.key} (blocked by exam lock)`,
            ),
            'critical',
          );
        }
        return;
      }

      // Block PrintScreen screenshot key
      if (isPrintScreen) {
        e.preventDefault();
        e.stopPropagation();
        try {
          void navigator.clipboard?.writeText?.('');
        } catch {
          // Ignore clipboard write restrictions
        }
        recordSecurityViolation(
          'copy_attempt',
          tx('Chặn chụp màn hình (PrintScreen)', 'Screenshot key blocked'),
          tx(
            'Phát hiện nhấn phím chụp màn hình PrintScreen — đã ghi nhận vi phạm',
            'PrintScreen key detected and logged as violation',
          ),
          'critical',
        );
        return;
      }

      // Block Windows/Command/ContextMenu keys
      if (isSystemKey) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Block Escape so it cannot cancel fullscreen or close lock overlays
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Allow Ctrl/Cmd + Enter solely for opening Submit confirmation; block ALL other Ctrl/Cmd/Alt shortcuts
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === 'Enter') {
          if (!isTimedOut) {
            e.preventDefault();
            e.stopPropagation();
            setConfirmSubmitOpen(true);
          }
          return;
        }
        e.preventDefault();
        e.stopPropagation();

        const isDevToolsCombo =
          (e.ctrlKey || e.metaKey) &&
          e.shiftKey &&
          ['I', 'J', 'C', 'K', 'E'].includes(upperKey);
        const isCheatCombo =
          (e.ctrlKey || e.metaKey) &&
          ['C', 'X', 'V', 'A', 'U', 'S', 'P', 'F', 'G', 'H', 'R', 'T', 'N', 'W', 'L'].includes(
            upperKey,
          );
        if (isDevToolsCombo || isCheatCombo) {
          recordSecurityViolation(
            'copy_attempt',
            tx('Chặn tổ hợp phím gian lận', 'Blocked restricted shortcut'),
            tx(
              `Phát hiện tổ hợp phím bị cấm (${e.ctrlKey ? 'Ctrl+' : ''}${e.metaKey ? 'Cmd+' : ''}${e.shiftKey ? 'Shift+' : ''}${upperKey})`,
              `Restricted keyboard shortcut blocked (${upperKey})`,
            ),
            'critical',
          );
        }
        return;
      }

      if (isEditable) return;
      if (confirmSubmitOpen || (isTimedOut && autoSubmitEnabled)) return;

      const lowerKey = e.key.toLowerCase();

      if (e.key === 'ArrowDown' || lowerKey === 'j') {
        if (visibleQuestions.length === 0) return;
        e.preventDefault();
        const currIdx = visibleQuestions.findIndex((q) => q.id === focusedQuestionId);
        const nextIdx = currIdx === -1 ? 0 : (currIdx + 1) % visibleQuestions.length;
        jumpToQuestion(visibleQuestions[nextIdx].id, visibleQuestions[nextIdx].part);
        return;
      }

      if (e.key === 'ArrowUp' || lowerKey === 'k') {
        if (visibleQuestions.length === 0) return;
        e.preventDefault();
        const currIdx = visibleQuestions.findIndex((q) => q.id === focusedQuestionId);
        const prevIdx =
          currIdx <= 0 ? visibleQuestions.length - 1 : (currIdx - 1) % visibleQuestions.length;
        jumpToQuestion(visibleQuestions[prevIdx].id, visibleQuestions[prevIdx].part);
        return;
      }

      if (e.key === '[') {
        if (flaggedItems.length > 0) {
          e.preventDefault();
          stepBookmark(-1);
        }
        return;
      }

      if (e.key === ']') {
        if (flaggedItems.length > 0) {
          e.preventDefault();
          stepBookmark(1);
        }
        return;
      }

      if (lowerKey === 'g') {
        const targetId = focusedQuestionId ?? visibleQuestions[0]?.id;
        if (targetId) {
          e.preventDefault();
          toggleFlag(targetId);
        }
        return;
      }

      // Quick answer shortcuts for the currently focused question
      const activeItem =
        visibleQuestions.find((q) => q.id === focusedQuestionId) ?? visibleQuestions[0];
      if (!activeItem) return;

      if (activeItem.part === 'p1') {
        const digitMap: Record<string, number> = {
          '1': 0,
          '2': 1,
          '3': 2,
          '4': 3,
          a: 0,
          b: 1,
          c: 2,
          d: 3,
        };
        if (digitMap[lowerKey] !== undefined) {
          e.preventDefault();
          selectPart1Option(activeItem.id, digitMap[lowerKey]);
        }
      } else if (activeItem.part === 'p2') {
        const stmtMap: Record<string, 'a' | 'b' | 'c' | 'd'> = {
          '1': 'a',
          '2': 'b',
          '3': 'c',
          '4': 'd',
        };
        if (stmtMap[e.key]) {
          e.preventDefault();
          togglePart2Statement(activeItem.id, stmtMap[e.key]);
        }
      } else if (activeItem.part === 'p3' && e.key === 'Enter') {
        const inputEl = document.getElementById(`short-${activeItem.id}`) as HTMLInputElement | null;
        if (inputEl) {
          e.preventDefault();
          inputEl.focus();
          inputEl.select();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [
    autoSubmitEnabled,
    confirmSubmitOpen,
    flaggedItems.length,
    focusedQuestionId,
    isTimedOut,
    jumpToQuestion,
    recordSecurityViolation,
    selectPart1Option,
    stepBookmark,
    toggleFlag,
    togglePart2Statement,
    tx,
    visibleQuestions,
  ]);

  const showFullscreenGate =
    requiresFullscreen &&
    !isFullscreen &&
    !fullscreenRestricted &&
    !(isTimedOut && autoSubmitEnabled);

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="exam-no-select min-h-dvh max-w-full overflow-x-clip select-none bg-slate-50 text-slate-900 transition-colors duration-150 dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Sticky Top Examination Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-2 px-3 py-1.5 sm:gap-4 sm:px-6 lg:px-8">
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-bold text-slate-900 sm:text-base dark:text-slate-50">
              {exam.title}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              <span>{candidate.studentName}</span>
              <span aria-hidden="true" className="mx-1.5 hidden sm:inline">·</span>
              <span className="hidden font-mono tabular-nums sm:inline">
                {tx('SBD', 'ID')} {candidate.studentSbd}
              </span>
              <span aria-hidden="true" className="mx-1.5 hidden md:inline">·</span>
              <span className="hidden tabular-nums md:inline">
                {durationMinutes} {tx('phút', 'min')}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div
              title={tx(
                `Tiến độ: ${stats.totalCompleted}/${stats.totalQuestions} câu (${completionPercent}%)`,
                `Progress: ${stats.totalCompleted}/${stats.totalQuestions} questions (${completionPercent}%)`,
              )}
              className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 sm:inline-flex dark:border-slate-700 dark:bg-slate-800"
            >
              <CircularProgressRing
                completed={stats.totalCompleted}
                total={stats.totalQuestions}
                size={26}
                strokeWidth={3.2}
                tone={progressTone}
                showPercent={false}
                ariaLabel={tx(
                  `Tiến độ hoàn thành ${stats.totalCompleted} trên ${stats.totalQuestions} câu (${completionPercent}%)`,
                  `Completion progress ${stats.totalCompleted} of ${stats.totalQuestions} questions (${completionPercent}%)`,
                )}
              />
              <div className="leading-tight">
                <span className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {stats.totalCompleted}/{stats.totalQuestions}
                </span>
                <span className="ml-1 hidden text-[11px] text-slate-500 lg:inline dark:text-slate-400">
                  {tx('câu', 'Q')} ({completionPercent}%)
                </span>
              </div>
            </div>

            <div
              className={`inline-flex min-h-[44px] lg:min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs sm:text-sm font-bold tabular-nums ${
                isLowTime
                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
                  : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              <Clock className="h-4 w-4 shrink-0" />
              <span>{formatDurationMMSS(secondsLeft)}</span>
              {isTimedOut ? (
                <span className="hidden text-xs font-semibold sm:inline">
                  {tx('Hết giờ', 'Time up')}
                </span>
              ) : (
                isLowTime && (
                  <span className="hidden text-xs font-semibold sm:inline">
                    {tx('Sắp hết giờ', 'Low time')}
                  </span>
                )
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileSheetOpen(true)}
              aria-label={tx('Mở bảng số câu', 'Open question sheet')}
              className="inline-flex h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <LayoutGrid className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              <span className="font-mono tabular-nums">
                {stats.totalCompleted}/{stats.totalQuestions}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="hidden lg:inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Send className="h-4 w-4" />
              <span>{tx('Nộp bài', 'Submit')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Network Offline Banner */}
      {isOffline && (
        <div
          role="alert"
          className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-200"
        >
          <div className="mx-auto flex max-w-7xl items-center gap-2 font-medium sm:px-6 lg:px-8">
            <WifiOff className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
            <span>
              {tx(
                'Cảnh báo: Mất kết nối mạng Internet. Sự kiện đã được ghi nhận vào nhật ký giám sát — bài làm vẫn được tự động lưu tạm trên thiết bị này.',
                'Warning: Internet connection lost. This event has been recorded in the proctoring log — your answers remain auto-saved locally on this device.',
              )}
            </span>
          </div>
        </div>
      )}

      {/* Overtime Banner when auto-submit is disabled */}
      {isTimedOut && !autoSubmitEnabled && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-200">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 font-medium">
              <Clock className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
              <span>
                {tx(
                  `Đã hết thời gian làm bài quy định (${durationMinutes} phút). Vui lòng kiểm tra nhanh và nhấn Nộp bài để hoàn tất.`,
                  `Allocated exam time (${durationMinutes} min) has ended. Please do a quick check and click Submit to finish.`,
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="cursor-pointer whitespace-nowrap font-semibold text-red-800 hover:underline dark:text-red-300"
            >
              {tx('Nộp bài ngay', 'Submit now')}
            </button>
          </div>
        </div>
      )}

      {/* Low Time Warning Banner (< 5 minutes remaining) */}
      {secondsLeft > 0 && secondsLeft < lowTimeSoundThresholdSeconds && !lowTimeBannerDismissed && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-200"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 font-medium">
              <BellRing className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>
                {tx('Lưu ý thời gian: Chỉ còn ', 'Time reminder: Only ')}
                <strong className="font-mono font-bold tabular-nums">
                  {formatDurationMMSS(secondsLeft)}
                </strong>
                {tx(' nữa là hết giờ làm bài', ' remaining until time expires')}
                {remainingQuestions > 0
                  ? tx(
                      ` (còn ${remainingQuestions} câu chưa hoàn tất).`,
                      ` (${remainingQuestions} questions still incomplete).`,
                    )
                  : tx(
                      ' — hãy kiểm tra lại các câu đã đánh dấu.',
                      ' — review your flagged questions.',
                    )}
              </span>
            </div>
            <div className="flex items-center gap-3">
              {lowTimeSoundBlocked ? (
                <button
                  type="button"
                  onClick={() => void playLowTimeChime()}
                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>{tx('Phát âm báo', 'Play chime')}</span>
                </button>
              ) : (
                lowTimeSoundEnabled && (
                  <button
                    type="button"
                    onClick={() => void playLowTimeChime()}
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-semibold text-amber-800 hover:underline dark:text-amber-300"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>{tx('Nghe lại chuông', 'Replay chime')}</span>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => setLowTimeBannerDismissed(true)}
                className="cursor-pointer whitespace-nowrap font-semibold text-amber-800 hover:underline dark:text-amber-300"
              >
                {tx('Đã hiểu', 'Got it')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Proctoring Warning Banner */}
      {proctoringBanner && (
        <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:px-4 sm:py-2.5 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-200">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-2 font-medium">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span className="min-w-0 break-words">
                {tx(
                  `Cảnh báo giám sát (${violations.length} lần): ${proctoringBanner}`,
                  `Proctoring alert (${violations.length}): ${proctoringBanner}`,
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setProctoringBanner(null)}
              className="min-h-[36px] shrink-0 cursor-pointer whitespace-nowrap font-semibold text-amber-800 hover:underline dark:text-amber-300"
            >
              {tx('Đã hiểu', 'Dismiss')}
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen Notice Banner (desktop only, if blocked or restricted) */}
      {requiresFullscreen && fullscreenNotice && (
        <div className="border-b border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 sm:px-4 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-200">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-2 font-medium">
              <Maximize2 className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400" />
              <span className="min-w-0 break-words">{fullscreenNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenNotice(null)}
              className="min-h-[36px] shrink-0 cursor-pointer whitespace-nowrap font-semibold text-blue-800 hover:underline dark:text-blue-300"
            >
              {tx('Đóng', 'Close')}
            </button>
          </div>
        </div>
      )}

      {/* Main Split Exam Workspace */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-3 py-4 pb-28 sm:px-6 sm:py-6 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:pb-8">
        {/* Left/Center Question Stage */}
        <main
          onContextMenu={(e) => e.preventDefault()}
          className="exam-no-select min-w-0 space-y-6 select-none sm:space-y-8 lg:col-span-8"
        >
          {/* PHẦN I: MULTIPLE CHOICE */}
          {variant.part1.length > 0 && (
              <section className="space-y-4">
                <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50">
                    {tx(
                      'Phần I. Câu trắc nghiệm nhiều phương án lựa chọn',
                      'Part I. Multiple-Choice Questions',
                    )}
                  </h2>
                </div>

                {variant.part1.map((q, idx) => {
                  const selectedIdx = answers.part1[q.id];
                  const isFlagged = Boolean(answers.flagged?.[q.id]);
                  const isHighlighted = highlightedQuestionId === q.id;
                  const isFocused = focusedQuestionId === q.id;

                  return (
                    <article
                      key={q.id}
                      id={`question-card-${q.id}`}
                      onClick={() => setFocusedQuestionId(q.id)}
                      style={{ animationDelay: `${Math.min(idx, 8) * 28}ms` }}
                      className={`exam-question-card rounded-xl border bg-white p-4 sm:p-6 dark:bg-slate-900 ${
                        isHighlighted
                          ? 'exam-question-spotlight border-blue-600 ring-2 ring-blue-600/30 dark:border-blue-400 dark:ring-blue-400/30'
                          : isFocused
                            ? 'border-blue-400 dark:border-blue-600'
                            : isFlagged
                              ? 'border-amber-300 dark:border-amber-700/70'
                              : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
                        <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                            {tx(`Câu ${idx + 1}`, `Question ${idx + 1}`)}
                          </span>
                          <span aria-hidden="true" className="mx-1.5 sm:mx-2">·</span>
                          <span>{q.topic}</span>
                          <span aria-hidden="true" className="mx-1.5 sm:mx-2">·</span>
                          <span>{localizeCognitiveLevel(q.level, language)}</span>
                        </div>
                        <button
                          type="button"
                          aria-pressed={isFlagged}
                          title={
                            isFlagged
                              ? tx('Bỏ đánh dấu xem lại', 'Remove review flag')
                              : tx(
                                  'Đánh dấu câu hỏi này để xem lại trước khi nộp bài',
                                  'Flag this question for review before submitting',
                                )
                          }
                          onClick={() => toggleFlag(q.id)}
                          className={`inline-flex min-h-[44px] sm:min-h-[32px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                            isFlagged
                              ? 'exam-answer-pop bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60'
                              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          <Bookmark className={`h-3.5 w-3.5 ${isFlagged ? 'fill-current' : ''}`} />
                          <span>{isFlagged ? tx('Đã đánh dấu', 'Flagged') : tx('Đánh dấu', 'Flag')}</span>
                        </button>
                      </div>

                      <p className="mt-3 break-words text-[15px] leading-relaxed font-medium text-slate-900 dark:text-slate-100">
                        {q.prompt}
                      </p>

                      <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        {q.options.map((optText, oIdx) => {
                          const isSelected = selectedIdx === oIdx;
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              onClick={() => selectPart1Option(q.id, oIdx)}
                              className={`exam-option-btn relative flex min-h-[48px] w-full cursor-pointer items-center gap-3 overflow-hidden rounded-lg border px-3.5 py-3 text-left text-sm ${
                                isSelected
                                  ? 'border-blue-700 bg-blue-50/80 font-semibold text-blue-950 shadow-xs dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-100'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800'
                              }`}
                            >
                              {isSelected && (
                                <span
                                  aria-hidden="true"
                                  className="exam-option-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-blue-400/20 to-transparent dark:via-blue-300/15"
                                />
                              )}
                              <span
                                className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold transition-colors ${
                                  isSelected
                                    ? 'exam-answer-pop bg-blue-700 text-white dark:bg-blue-600'
                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {OPTION_LETTERS[oIdx]}
                              </span>
                              <span className="relative z-10 min-w-0 flex-1 break-words leading-snug">{optText}</span>
                            </button>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}

          {/* PHẦN II: TRUE / FALSE (4 STATEMENTS) */}
          {variant.part2.length > 0 && (
              <section className="space-y-4">
                <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    {tx('Phần II. Câu trắc nghiệm đúng sai', 'Part II. True / False Questions')}
                  </h2>
                </div>

                {variant.part2.map((q, idx) => {
                  const userMap = answers.part2[q.id] ?? {};
                  const isFlagged = Boolean(answers.flagged?.[q.id]);
                  const isHighlighted = highlightedQuestionId === q.id;
                  const isFocused = focusedQuestionId === q.id;

                  return (
                    <article
                      key={q.id}
                      id={`question-card-${q.id}`}
                      onClick={() => setFocusedQuestionId(q.id)}
                      style={{
                        animationDelay: `${Math.min(variant.part1.length + idx, 8) * 28}ms`,
                      }}
                      className={`exam-question-card rounded-xl border bg-white p-4 sm:p-6 dark:bg-slate-900 ${
                        isHighlighted
                          ? 'exam-question-spotlight border-blue-600 ring-2 ring-blue-600/30 dark:border-blue-400 dark:ring-blue-400/30'
                          : isFocused
                            ? 'border-blue-400 dark:border-blue-600'
                            : isFlagged
                              ? 'border-amber-300 dark:border-amber-700/70'
                              : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
                        <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                            {tx(`Câu ${idx + 1} (Phần II)`, `Question ${idx + 1} (Part II)`)}
                          </span>
                          <span aria-hidden="true" className="mx-1.5 sm:mx-2">·</span>
                          <span>{q.topic}</span>
                          <span aria-hidden="true" className="mx-1.5 sm:mx-2">·</span>
                          <span>{localizeCognitiveLevel(q.level, language)}</span>
                        </div>
                        <button
                          type="button"
                          aria-pressed={isFlagged}
                          title={
                            isFlagged
                              ? tx('Bỏ đánh dấu xem lại', 'Remove review flag')
                              : tx(
                                  'Đánh dấu câu hỏi này để xem lại trước khi nộp bài',
                                  'Flag this question for review before submitting',
                                )
                          }
                          onClick={() => toggleFlag(q.id)}
                          className={`inline-flex min-h-[44px] sm:min-h-[32px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                            isFlagged
                              ? 'exam-answer-pop bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60'
                              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          <Bookmark className={`h-3.5 w-3.5 ${isFlagged ? 'fill-current' : ''}`} />
                          <span>{isFlagged ? tx('Đã đánh dấu', 'Flagged') : tx('Đánh dấu', 'Flag')}</span>
                        </button>
                      </div>

                      <p className="mt-3 break-words text-[15px] leading-relaxed font-medium text-slate-900 dark:text-slate-100">
                        {q.prompt}
                      </p>

                      <div className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                        {(q.statements ?? []).map((stmt) => {
                          const currentVal = userMap[stmt.id];
                          return (
                            <div
                              key={stmt.id}
                              className={`exam-stmt-row flex flex-col justify-between gap-3 px-3.5 py-3 sm:flex-row sm:items-center sm:px-4 ${
                                currentVal === true
                                  ? 'bg-emerald-50/35 dark:bg-emerald-950/20'
                                  : currentVal === false
                                    ? 'bg-slate-50/90 dark:bg-slate-900/80'
                                    : 'bg-white hover:bg-slate-50/70 dark:bg-slate-950/50 dark:hover:bg-slate-900/60'
                              }`}
                            >
                              <div className="flex min-w-0 items-start gap-2.5 text-sm text-slate-800 dark:text-slate-200">
                                <span
                                  className={`font-mono font-bold transition-colors ${
                                    currentVal === true
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : currentVal === false
                                        ? 'text-blue-700 dark:text-blue-400'
                                        : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {stmt.id})
                                </span>
                                <span className="min-w-0 break-words leading-relaxed">{stmt.text}</span>
                              </div>

                              <div
                                role="group"
                                aria-label={tx(
                                  `Ý ${stmt.id} câu ${idx + 1}`,
                                  `Statement ${stmt.id} of question ${idx + 1}`,
                                )}
                                className="grid w-full shrink-0 grid-cols-2 items-center gap-2 sm:flex sm:w-auto"
                              >
                                <button
                                  type="button"
                                  onClick={() => selectPart2Statement(q.id, stmt.id, true)}
                                  className={`exam-tf-btn min-h-[44px] min-w-[78px] cursor-pointer rounded-md border px-3 text-xs font-semibold ${
                                    currentVal === true
                                      ? 'exam-answer-pop border-emerald-700 bg-emerald-600 text-white shadow-xs'
                                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-emerald-700 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {tx('Đúng', 'True')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => selectPart2Statement(q.id, stmt.id, false)}
                                  className={`exam-tf-btn min-h-[44px] min-w-[78px] cursor-pointer rounded-md border px-3 text-xs font-semibold ${
                                    currentVal === false
                                      ? 'exam-answer-pop border-slate-900 bg-slate-800 text-white shadow-xs dark:border-slate-400 dark:bg-slate-700'
                                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {tx('Sai', 'False')}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}

          {/* PHẦN III: SHORT ANSWER (MAX 4 CHARS) */}
          {variant.part3.length > 0 && (
              <section className="space-y-4">
                <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    {tx('Phần III. Câu trắc nghiệm trả lời ngắn', 'Part III. Short-Answer Questions')}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {tx(
                      `Thí sinh nhập kết quả dạng số tối đa 4 ký tự (gồm chữ số, dấu trừ "-" hoặc dấu phẩy ","). Mỗi câu đúng đạt ${exam.part3PointPerQ.toString().replace('.', ',')} điểm.`,
                      `Enter a numeric answer up to 4 characters (digits, minus "-", or decimal ","/"."). Each correct answer earns ${exam.part3PointPerQ} pt.`,
                    )}
                  </p>
                </div>

                {variant.part3.map((q, idx) => {
                  const val = answers.part3[q.id] ?? '';
                  const isFlagged = Boolean(answers.flagged?.[q.id]);
                  const isHighlighted = highlightedQuestionId === q.id;
                  const isFocused = focusedQuestionId === q.id;
                  const chars = [val[0] ?? '', val[1] ?? '', val[2] ?? '', val[3] ?? ''];

                  return (
                    <article
                      key={q.id}
                      id={`question-card-${q.id}`}
                      onClick={() => setFocusedQuestionId(q.id)}
                      style={{
                        animationDelay: `${Math.min(variant.part1.length + variant.part2.length + idx, 8) * 28}ms`,
                      }}
                      className={`exam-question-card rounded-xl border bg-white p-4 sm:p-6 dark:bg-slate-900 ${
                        isHighlighted
                          ? 'exam-question-spotlight border-blue-600 ring-2 ring-blue-600/30 dark:border-blue-400 dark:ring-blue-400/30'
                          : isFocused
                            ? 'border-blue-400 dark:border-blue-600'
                            : isFlagged
                              ? 'border-amber-300 dark:border-amber-700/70'
                              : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
                        <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                            {tx(`Câu ${idx + 1} (Phần III)`, `Question ${idx + 1} (Part III)`)}
                          </span>
                          <span aria-hidden="true" className="mx-1.5 sm:mx-2">·</span>
                          <span>{q.topic}</span>
                          <span aria-hidden="true" className="mx-1.5 sm:mx-2">·</span>
                          <span>{localizeCognitiveLevel(q.level, language)}</span>
                        </div>
                        <button
                          type="button"
                          aria-pressed={isFlagged}
                          title={
                            isFlagged
                              ? tx('Bỏ đánh dấu xem lại', 'Remove review flag')
                              : tx(
                                  'Đánh dấu câu hỏi này để xem lại trước khi nộp bài',
                                  'Flag this question for review before submitting',
                                )
                          }
                          onClick={() => toggleFlag(q.id)}
                          className={`inline-flex min-h-[44px] sm:min-h-[32px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                            isFlagged
                              ? 'exam-answer-pop bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60'
                              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          <Bookmark className={`h-3.5 w-3.5 ${isFlagged ? 'fill-current' : ''}`} />
                          <span>{isFlagged ? tx('Đã đánh dấu', 'Flagged') : tx('Đánh dấu', 'Flag')}</span>
                        </button>
                      </div>

                      <p className="mt-3 break-words text-[15px] leading-relaxed font-medium text-slate-900 dark:text-slate-100">
                        {q.prompt}
                      </p>

                      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-3">
                          <label
                            htmlFor={`short-${q.id}`}
                            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                          >
                            {tx('Đáp án của bạn:', 'Your answer:')}
                          </label>
                          <input
                            id={`short-${q.id}`}
                            type="text"
                            inputMode="decimal"
                            maxLength={4}
                            disabled={isTimedOut && autoSubmitEnabled}
                            value={val}
                            onChange={(e) => setPart3Input(q.id, e.target.value)}
                            placeholder={tx('VD: 12,3', 'e.g. 12.3')}
                            className="h-11 w-32 select-text rounded-lg border border-slate-300 bg-white px-3 text-center font-mono text-base font-bold text-slate-900 tabular-nums transition-all duration-150 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500 dark:disabled:bg-slate-800"
                          />
                        </div>

                        {/* 4-column OMR Sheet Preview */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-xs text-slate-500 dark:text-slate-400">
                            {tx('Ô phiếu tô 4 ký tự:', '4-char OMR grid:')}
                          </span>
                          {chars.map((ch, cIdx) => (
                            <span
                              key={ch ? `filled-${cIdx}-${ch}` : `empty-${cIdx}`}
                              className={`flex h-9 w-8 items-center justify-center rounded-md border font-mono text-sm font-bold tabular-nums transition-colors duration-150 ${
                                ch
                                  ? 'exam-omr-char-pop border-blue-700 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                                  : 'border-slate-200 bg-slate-50 text-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-600'
                              }`}
                            >
                              {ch || '·'}
                            </span>
                          ))}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
        </main>

        {/* Right Sidebar: OMR Answer Sheet Grid & Proctoring (Desktop) */}
        <aside className="hidden lg:block lg:col-span-4">
          <div className="sticky top-22 space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                  {tx('Phiếu trả lời điện tử', 'Digital Answer Sheet')}
                </h3>
                <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                  {stats.totalCompleted}/{stats.totalQuestions} {tx('câu', 'Q')}
                </span>
              </div>

              {/* Circular Progress & Time Pacing Summary */}
              <div className="mt-4 flex items-center gap-4 rounded-lg border border-slate-100 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                <CircularProgressRing
                  completed={stats.totalCompleted}
                  total={stats.totalQuestions}
                  size={64}
                  strokeWidth={6}
                  tone={progressTone}
                  showPercent
                  ariaLabel={tx(
                    `Tiến độ hoàn thành ${stats.totalCompleted} trên ${stats.totalQuestions} câu (${completionPercent}%)`,
                    `Completion progress ${stats.totalCompleted} of ${stats.totalQuestions} questions (${completionPercent}%)`,
                  )}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tx('Tiến độ làm bài', 'Exam Progress')}
                  </p>
                  <p className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums dark:text-slate-50">
                    {stats.totalCompleted} / {stats.totalQuestions}{' '}
                    <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
                      {tx('câu đã hoàn tất', 'completed')}
                    </span>
                  </p>
                  <p
                    className={`mt-1 text-xs font-medium tabular-nums ${
                      remainingQuestions === 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : isLowTime
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {pacingText}
                    {stats.p2Partial > 0
                      ? tx(
                          ` · ${stats.p2Partial} câu P.II dở`,
                          ` · ${stats.p2Partial} P.II partial`,
                        )
                      : ''}
                  </p>
                </div>
              </div>

              {/* Part I Grid */}
              {variant.part1.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {tx('Phần I · Nhiều lựa chọn', 'Part I · Multiple Choice')} ({stats.p1Answered}/
                    {variant.part1.length})
                  </p>
                  <div className="mt-2 grid grid-cols-6 gap-1.5">
                    {variant.part1.map((q, idx) => {
                      const done = answers.part1[q.id] !== undefined;
                      const flagged = Boolean(answers.flagged?.[q.id]);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => jumpToQuestion(q.id, 'p1')}
                          className={`exam-omr-nav-btn relative flex h-9 cursor-pointer items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums ${
                            done
                              ? 'exam-answer-pop border-blue-700 bg-blue-700 text-white dark:border-blue-600 dark:bg-blue-600'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {idx + 1}
                          {flagged && (
                            <span
                              aria-label={tx('Đã đánh dấu', 'Flagged')}
                              className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-white bg-amber-500 dark:border-slate-900"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Part II Grid */}
              {variant.part2.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {tx('Phần II · Đúng/Sai', 'Part II · True/False')} ({stats.p2Answered}/
                    {variant.part2.length})
                  </p>
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {variant.part2.map((q, idx) => {
                      const st = answers.part2[q.id] ?? {};
                      const count = ['a', 'b', 'c', 'd'].filter(
                        (k) => st[k as 'a' | 'b' | 'c' | 'd'] !== undefined,
                      ).length;
                      const flagged = Boolean(answers.flagged?.[q.id]);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => jumpToQuestion(q.id, 'p2')}
                          className={`exam-omr-nav-btn relative flex h-9 cursor-pointer items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums ${
                            count === 4
                              ? 'exam-answer-pop border-blue-700 bg-blue-700 text-white dark:border-blue-600 dark:bg-blue-600'
                              : count > 0
                                ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {tx('C', 'Q')}
                          {idx + 1} ({count}/4)
                          {flagged && (
                            <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-white bg-amber-500 dark:border-slate-900" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Part III Grid */}
              {variant.part3.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {tx('Phần III · Trả lời ngắn', 'Part III · Short Answer')} ({stats.p3Answered}/
                    {variant.part3.length})
                  </p>
                  <div className="mt-2 grid grid-cols-6 gap-1.5">
                    {variant.part3.map((q, idx) => {
                      const done = (answers.part3[q.id] ?? '').trim().length > 0;
                      const flagged = Boolean(answers.flagged?.[q.id]);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => jumpToQuestion(q.id, 'p3')}
                          className={`exam-omr-nav-btn relative flex h-9 cursor-pointer items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums ${
                            done
                              ? 'exam-answer-pop border-blue-700 bg-blue-700 text-white dark:border-blue-600 dark:bg-blue-600'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {idx + 1}
                          {flagged && (
                            <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-white bg-amber-500 dark:border-slate-900" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Legend & Auto-save Info */}
              <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    {tx('Đã lưu nháp tự động', 'Auto-saved locally')}
                  </span>
                  <span className="font-mono tabular-nums">{lastSavedTime}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>{tx('Câu đánh dấu xem lại', 'Flagged for review')}</span>
                  <span className="font-mono font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                    {stats.flaggedCount}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                className="mt-5 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-700 text-sm font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Send className="h-4 w-4" />
                <span>{tx('Nộp bài thi ngay', 'Submit Exam Now')}</span>
              </button>
            </div>

            {/* Review Bookmarks Panel */}
            <section
              aria-label={tx('Xem lại câu đã đánh dấu', 'Review Flagged Questions')}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                  <Bookmark
                    className={`h-4 w-4 ${
                      flaggedItems.length > 0
                        ? 'fill-current text-amber-600 dark:text-amber-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span>{tx('Xem lại câu đã đánh dấu', 'Review Flagged Questions')}</span>
                </h3>
                <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                  {flaggedItems.length} {tx('câu', 'Q')}
                </span>
              </div>

              {flaggedItems.length === 0 ? (
                <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {tx('Chưa có câu nào được đánh dấu. Nhấn nút ', 'No questions flagged yet. Click ')}
                  <strong className="font-semibold text-slate-700 dark:text-slate-200">
                    {tx('Đánh dấu', 'Flag')}
                  </strong>
                  {tx(
                    ' trên từng câu hỏi để gom vào đây và rà soát nhanh trước khi nộp bài.',
                    ' on any question to collect it here for quick review before submitting.',
                  )}
                </p>
              ) : (
                <>
                  {/* Quick Prev / Next Cycle Bar */}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => stepBookmark(-1)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>{tx('Trước', 'Prev')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => stepBookmark(1)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <span>{tx('Tiếp', 'Next')}</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <span className="ml-1 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {activeBookmarkIndex >= 0 ? `${activeBookmarkIndex + 1}/${flaggedItems.length}` : `0/${flaggedItems.length}`}
                      </span>
                    </div>
                  </div>

                  {/* Bookmarked Items List */}
                  <ul className="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {flaggedItems.map((item) => {
                      const isActiveItem = activeBookmarkId === item.id;
                      return (
                        <li
                          key={item.id}
                          className={`flex items-start justify-between gap-2 transition-colors ${
                            isActiveItem
                              ? 'bg-blue-50/70 dark:bg-blue-950/40'
                              : 'bg-white hover:bg-slate-50 dark:bg-slate-950/40 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => jumpToQuestion(item.id, item.part)}
                            className="min-w-0 flex-1 cursor-pointer px-3 py-2.5 text-left"
                          >
                            <div className="flex items-center gap-1.5 text-xs">
                              <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                                {item.partLabel} · {tx(`Câu ${item.numberInPart}`, `Q${item.numberInPart}`)}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                ·
                              </span>
                              <span
                                className={`font-medium ${
                                  item.isAnswered
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {item.answerSummary}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              {item.prompt}
                            </p>
                          </button>

                          <button
                            type="button"
                            aria-label={tx(
                              `Bỏ đánh dấu ${item.partLabel} câu ${item.numberInPart}`,
                              `Unflag ${item.partLabel} Q${item.numberInPart}`,
                            )}
                            title={tx('Bỏ đánh dấu', 'Unflag')}
                            onClick={() => toggleFlag(item.id)}
                            className="mt-2 mr-2 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>
          </div>
        </aside>
      </div>

      {/* Fixed Mobile/Tablet Bottom Navigation & Submit Bar */}
      <nav
        aria-label={tx('Điều hướng làm bài trên di động', 'Mobile exam navigation')}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-2.5 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,23,42,0.08)] lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1.5">
          <button
            type="button"
            disabled={focusedQuestionIndex <= 0}
            onClick={() => stepQuestion(-1)}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ChevronLeft className="h-4 w-4 shrink-0" />
            <span className="truncate">{tx('Câu trước', 'Prev')}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50/80 px-2 font-mono text-xs font-bold text-blue-800 tabular-nums hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
            <span>
              {visibleQuestions.length > 0
                ? `${Math.max(1, focusedQuestionIndex + 1)}/${visibleQuestions.length}`
                : '0/0'}
            </span>
          </button>

          <button
            type="button"
            disabled={focusedQuestionIndex >= visibleQuestions.length - 1}
            onClick={() => stepQuestion(1)}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <span className="truncate">{tx('Câu sau', 'Next')}</span>
            <ChevronRight className="h-4 w-4 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setConfirmSubmitOpen(true)}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-lg bg-blue-700 px-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Send className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{tx('Nộp bài', 'Submit')}</span>
          </button>
        </div>
      </nav>

      {/* Mobile/Tablet Question Sheet Drawer */}
      {mobileSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tx('Bảng số câu & đánh dấu', 'Question Sheet & Bookmarks')}
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/60 lg:hidden dark:bg-slate-950/80"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-dvh w-[min(92vw,24rem)] flex-col bg-white shadow-2xl dark:bg-slate-900"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                  {tx('Bảng số câu trả lời', 'Answer Sheet Grid')}
                </h3>
                <p className="font-mono text-xs text-blue-700 tabular-nums dark:text-blue-400">
                  {stats.totalCompleted}/{stats.totalQuestions} {tx('câu đã làm', 'completed')}
                </p>
              </div>
              <button
                type="button"
                aria-label={tx('Đóng bảng số câu', 'Close sheet')}
                onClick={() => setMobileSheetOpen(false)}
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
              <div className="flex items-center gap-3.5 rounded-lg border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                <CircularProgressRing
                  completed={stats.totalCompleted}
                  total={stats.totalQuestions}
                  size={56}
                  strokeWidth={5.5}
                  tone={progressTone}
                  showPercent
                />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{pacingText}</p>
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                    {tx('Đánh dấu:', 'Flagged:')} <strong className="text-amber-700 dark:text-amber-400">{stats.flaggedCount}</strong>
                  </p>
                </div>
              </div>

              {variant.part1.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {tx('Phần I · Nhiều lựa chọn', 'Part I · Multiple Choice')} ({stats.p1Answered}/{variant.part1.length})
                  </p>
                  <div className="mt-2 grid grid-cols-5 gap-2">
                    {variant.part1.map((q, idx) => {
                      const done = answers.part1[q.id] !== undefined;
                      const flagged = Boolean(answers.flagged?.[q.id]);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => jumpToQuestion(q.id, 'p1')}
                          className={`relative flex h-11 cursor-pointer items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums ${
                            done
                              ? 'border-blue-700 bg-blue-700 text-white dark:border-blue-600 dark:bg-blue-600'
                              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {idx + 1}
                          {flagged && (
                            <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-white bg-amber-500 dark:border-slate-900" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {variant.part2.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {tx('Phần II · Đúng/Sai', 'Part II · True/False')} ({stats.p2Answered}/{variant.part2.length})
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {variant.part2.map((q, idx) => {
                      const st = answers.part2[q.id] ?? {};
                      const count = ['a', 'b', 'c', 'd'].filter(
                        (k) => st[k as 'a' | 'b' | 'c' | 'd'] !== undefined,
                      ).length;
                      const flagged = Boolean(answers.flagged?.[q.id]);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => jumpToQuestion(q.id, 'p2')}
                          className={`relative flex h-11 cursor-pointer items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums ${
                            count === 4
                              ? 'border-blue-700 bg-blue-700 text-white dark:border-blue-600 dark:bg-blue-600'
                              : count > 0
                                ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {tx('C', 'Q')}{idx + 1} ({count}/4)
                          {flagged && (
                            <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-white bg-amber-500 dark:border-slate-900" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {variant.part3.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {tx('Phần III · Trả lời ngắn', 'Part III · Short Answer')} ({stats.p3Answered}/{variant.part3.length})
                  </p>
                  <div className="mt-2 grid grid-cols-5 gap-2">
                    {variant.part3.map((q, idx) => {
                      const done = (answers.part3[q.id] ?? '').trim().length > 0;
                      const flagged = Boolean(answers.flagged?.[q.id]);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => jumpToQuestion(q.id, 'p3')}
                          className={`relative flex h-11 cursor-pointer items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums ${
                            done
                              ? 'border-blue-700 bg-blue-700 text-white dark:border-blue-600 dark:bg-blue-600'
                              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {idx + 1}
                          {flagged && (
                            <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-white bg-amber-500 dark:border-slate-900" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {flaggedItems.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    {tx('Câu đã đánh dấu', 'Flagged questions')} ({flaggedItems.length})
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {flaggedItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => jumpToQuestion(item.id, item.part)}
                        className="inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-amber-300 bg-amber-50 px-3 font-mono text-xs font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                      >
                        {item.partLabel} · {tx('C', 'Q')}{item.numberInPart}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="shrink-0 border-t border-slate-200 p-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMobileSheetOpen(false);
                  setConfirmSubmitOpen(true);
                }}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-700 text-sm font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Send className="h-4 w-4" />
                <span>{tx('Nộp bài thi ngay', 'Submit Exam Now')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {confirmSubmitOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/80"
        >
          <div className="w-[95vw] sm:w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3
              id="confirm-submit-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-slate-50"
            >
              {tx('Xác nhận nộp bài thi?', 'Confirm exam submission?')}
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {tx(
                'Sau khi nộp bài, hệ thống sẽ chấm điểm tự động theo quy chuẩn Bộ GD&ĐT 2025 và không thể chỉnh sửa đáp án.',
                'Once submitted, the system will auto-grade per 2025 MOET standards and answers can no longer be edited.',
              )}
            </p>

            <div className="mt-4 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              {variant.part1.length > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">
                    {tx('Phần I (Nhiều lựa chọn):', 'Part I (Multiple Choice):')}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {stats.p1Answered}/{variant.part1.length} {tx('câu đã chọn', 'answered')}
                  </span>
                </div>
              )}
              {variant.part2.length > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">
                    {tx('Phần II (Đúng/Sai):', 'Part II (True/False):')}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {stats.p2Answered}/{variant.part2.length} {tx('câu đủ 4 ý', 'complete')}
                    {stats.p2Partial > 0
                      ? tx(
                          ` (${stats.p2Partial} câu dở dang)`,
                          ` (${stats.p2Partial} partial)`,
                        )
                      : ''}
                  </span>
                </div>
              )}
              {variant.part3.length > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">
                    {tx('Phần III (Trả lời ngắn):', 'Part III (Short Answer):')}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {stats.p3Answered}/{variant.part3.length} {tx('câu đã điền', 'filled')}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {tx('Câu đánh dấu xem lại:', 'Flagged questions:')}
                </span>
                <span className="font-mono font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                  {stats.flaggedCount} {tx('câu', 'Q')}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">
                  {tx('Thời gian còn lại:', 'Time remaining:')}
                </span>
                <span className="font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                  {formatDurationMMSS(secondsLeft)}
                </span>
              </div>
            </div>

            {flaggedItems.length > 0 && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs dark:border-amber-900/70 dark:bg-amber-950/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                    <Bookmark className="h-3.5 w-3.5 fill-current text-amber-600 dark:text-amber-400" />
                    {tx(
                      `Bạn còn ${flaggedItems.length} câu đang đánh dấu`,
                      `You have ${flaggedItems.length} flagged questions`,
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmSubmitOpen(false);
                      jumpToQuestion(flaggedItems[0].id, flaggedItems[0].part);
                    }}
                    className="cursor-pointer whitespace-nowrap font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {tx('Xem lại ngay', 'Review now')}
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {flaggedItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setConfirmSubmitOpen(false);
                        jumpToQuestion(item.id, item.part);
                      }}
                      className="cursor-pointer rounded-md border border-amber-300 bg-white px-2 py-1 font-mono text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-900/60"
                    >
                      {item.partLabel} · {tx('C', 'Q')}
                      {item.numberInPart}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="min-h-[44px] cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {tx('Quay lại làm tiếp', 'Back to exam')}
              </button>
              <button
                type="button"
                onClick={() => finalizeAndSubmit('manual')}
                className="min-h-[44px] cursor-pointer rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {tx('Xác nhận nộp bài', 'Confirm Submit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Submit on Timeout Modal */}
      {isTimedOut && autoSubmitEnabled && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="timeout-submit-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/80"
        >
          <div className="w-[95vw] sm:w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 sm:p-6 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
              <Clock className="h-6 w-6" />
            </div>
            <h3
              id="timeout-submit-title"
              className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-slate-50"
            >
              {tx('Đã hết thời gian làm bài!', 'Exam time has expired!')}
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {tx(
                'Hệ thống đã tự động khóa đề và đang thu bài, chấm điểm tự động theo quy chế Bộ GD&ĐT 2025...',
                'The exam has been locked automatically and is being submitted and graded per 2025 MOET rules...',
              )}
            </p>
            <button
              type="button"
              onClick={() => finalizeAndSubmit('timeout')}
              className="mt-5 inline-flex min-h-[44px] w-full sm:w-auto cursor-pointer items-center justify-center rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {tx('Xem kết quả ngay', 'View Results Now')}
            </button>
          </div>
        </div>
      )}

      {/* Mandatory Fullscreen Enforcement Overlay (cannot be dismissed without re-entering fullscreen) */}
      {showFullscreenGate && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="fullscreen-lock-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-2.5 sm:p-4 backdrop-blur-md"
        >
          <div className="w-[95vw] sm:w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 sm:p-6 text-center text-slate-100 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-950 text-blue-400">
              <Maximize2 className="h-6 w-6" />
            </div>
            <h3 id="fullscreen-lock-title" className="mt-4 font-display text-lg font-bold text-white">
              {tx(
                'Bắt buộc bật chế độ toàn màn hình',
                'Fullscreen Mode Required',
              )}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {hasEnteredFullscreenRef.current
                ? tx(
                    'Bạn đã thoát khỏi chế độ toàn màn hình. Phòng thi không cho phép tắt toàn màn hình — hãy bật lại ngay để tiếp tục làm bài.',
                    'You exited fullscreen mode. Fullscreen cannot be turned off during the exam — re-enter now to continue.',
                  )
                : tx(
                    'Phòng thi yêu cầu chế độ toàn màn hình bắt buộc, khóa chuột phải và phím chức năng để đảm bảo công bằng.',
                    'The exam room enforces fullscreen mode, disabled right-click, and locked shortcut keys.',
                  )}
            </p>
            <button
              type="button"
              onClick={() => void enterFullscreen(true)}
              className="mt-5 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
            >
              <Maximize2 className="h-4 w-4" />
              <span>
                {tx('Bật toàn màn hình để tiếp tục làm bài', 'Enter Fullscreen to Continue')}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
