import { GraduationCap, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../utils/i18n';

const FOOTER_SPARK_STORAGE_KEY = 'kythi2025_footer_spark_idx_v1';
const BANNER_INTERVAL_MS = 5000;

const FOOTER_STUDY_SPARKS: Array<{ vi: string; en: string }> = [
  {
    vi: 'Bình tĩnh, tự tin — câu dễ ăn chắc, câu khó để sau!',
    en: 'Stay calm and confident — lock in easy points first!',
  },
  {
    vi: 'Mỗi đề luyện tập hôm nay là một bước gần hơn tới điểm 10!',
    en: 'Every practice test today brings you closer to top marks!',
  },
  {
    vi: 'Đọc kỹ đề bài hai lần trước khi chốt đáp án nhé!',
    en: 'Read each question twice before locking your final answer!',
  },
  {
    vi: 'Hít sâu một hơi, bạn làm tốt hơn mình nghĩ đấy!',
    en: 'Take a deep breath — your preparation is ready to shine!',
  },
  {
    vi: 'Chúc bạn làm bài thật mượt, đúng ý và bứt phá điểm số!',
    en: 'Wishing you a smooth session and a personal-best score!',
  },
  {
    vi: 'Phân bổ thời gian hợp lý: đừng dừng quá lâu ở một câu hỏi!',
    en: 'Pace yourself wisely — never get stuck too long on one item!',
  },
  {
    vi: 'Kiểm tra lại các câu đánh dấu cờ trước khi bấm nộp bài!',
    en: 'Review your flagged questions once more before submitting!',
  },
  {
    vi: 'Kiên trì từng ngày nhỏ sẽ tạo nên kết quả lớn trong phòng thi!',
    en: 'Consistent daily practice builds big results on exam day!',
  },
];

function pickDifferentSparkIndex(lastIndex: number | null): number {
  const total = FOOTER_STUDY_SPARKS.length;
  if (total <= 1) return 0;
  if (lastIndex === null || !Number.isInteger(lastIndex) || lastIndex < 0 || lastIndex >= total) {
    return Math.floor(Math.random() * total);
  }
  const step = 1 + Math.floor(Math.random() * (total - 1));
  return (lastIndex + step) % total;
}

interface BannerQuoteSlideProps {
  text: string;
  isPaused: boolean;
}

function BannerQuoteSlide({ text, isPaused }: BannerQuoteSlideProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useEffect(() => {
    const measure = () => {
      const viewport = viewportRef.current;
      const textEl = textRef.current;
      if (!viewport || !textEl) return;
      const diff = Math.ceil(textEl.scrollWidth - viewport.clientWidth);
      setOverflowPx(diff > 4 ? diff : 0);
    };

    measure();
    const rafId = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measure);
    };
  }, [text]);

  const scrollDuration = Math.min(3.2, Math.max(1.4, overflowPx / 48));

  return (
    <motion.div
      ref={viewportRef}
      initial={{ opacity: 0, x: 44 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -44 }}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      className="w-full overflow-hidden whitespace-nowrap"
    >
      <motion.span
        ref={textRef}
        animate={
          overflowPx > 0 && !isPaused
            ? { x: [0, -overflowPx] }
            : { x: 0 }
        }
        transition={
          overflowPx > 0 && !isPaused
            ? {
                delay: 0.9,
                duration: scrollDuration,
                ease: 'linear',
              }
            : { duration: 0.25 }
        }
        className="inline-block text-xs font-medium text-slate-700 dark:text-slate-200"
      >
        {text}
      </motion.span>
    </motion.div>
  );
}

interface AppFooterProps {
  className?: string;
}

export function AppFooter({ className = 'mt-8' }: AppFooterProps) {
  const { language, tx } = useLanguage();
  const isEn = language === 'en';

  const [footerSparkIndex, setFooterSparkIndex] = useState<number>(() => {
    try {
      const savedRaw = localStorage.getItem(FOOTER_SPARK_STORAGE_KEY);
      const savedIdx = savedRaw !== null ? Number.parseInt(savedRaw, 10) : null;
      const nextIdx = pickDifferentSparkIndex(
        savedIdx !== null && !Number.isNaN(savedIdx) ? savedIdx : null,
      );
      localStorage.setItem(FOOTER_SPARK_STORAGE_KEY, String(nextIdx));
      return nextIdx;
    } catch {
      return Math.floor(Math.random() * FOOTER_STUDY_SPARKS.length);
    }
  });
  const [isPaused, setIsPaused] = useState(false);

  const advanceSpark = useCallback(() => {
    setFooterSparkIndex((prev) => {
      const next = (prev + 1) % FOOTER_STUDY_SPARKS.length;
      try {
        localStorage.setItem(FOOTER_SPARK_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(advanceSpark, BANNER_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [footerSparkIndex, isPaused, advanceSpark]);

  const activeSparkText = isEn
    ? FOOTER_STUDY_SPARKS[footerSparkIndex].en
    : FOOTER_STUDY_SPARKS[footerSparkIndex].vi;

  return (
    <footer
      className={`relative overflow-hidden border-t border-slate-200 bg-white dark:border-[#102558] dark:bg-[#061844] ${className}`}
    >
      <div
        aria-hidden="true"
        className="h-0.5 w-full bg-gradient-to-r from-transparent via-[#0057FF]/45 to-transparent dark:via-[#22D3EE]/50"
      />
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6 lg:flex-row lg:items-center lg:px-8 dark:text-slate-300">
        <div className="flex items-center gap-3">
          <motion.div
            whileHover={{ rotate: -8, scale: 1.08 }}
            transition={{ type: 'spring', stiffness: 360, damping: 18 }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0057FF] to-[#06B6D4] text-white shadow-sm shadow-[#0057FF]/25"
          >
            <GraduationCap className="h-4 w-4" />
          </motion.div>
          <div>
            <p className="font-semibold text-[#061844] dark:text-white">
              NTPE<span className="text-[#0057FF] dark:text-[#22D3EE]">X</span>ION{' '}
              <span className="font-normal text-slate-400 dark:text-slate-500">·</span>{' '}
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Innovation in Every Exam
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {tx('Hệ thống Thi Trắc nghiệm Trực tuyến', 'Online Assessment Platform')}
            </p>
          </div>
        </div>

        <motion.button
          type="button"
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          whileHover={{
            y: -3,
            scale: 1.01,
            transition: { duration: 0.2, delay: 0, ease: [0.22, 1, 0.36, 1] },
          }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          onClick={advanceSpark}
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onFocus={() => setIsPaused(true)}
          onBlur={() => setIsPaused(false)}
          title={tx(
            'Băng rôn tự động đổi câu · Nhấn để chuyển câu tiếp theo',
            'Auto-rotating banner · Click for next study spark',
          )}
          className="group relative flex w-full cursor-pointer items-center justify-between gap-3 overflow-hidden rounded-xl border border-slate-200/90 bg-slate-50/90 px-3.5 py-2.5 text-left shadow-xs transition-[border-color,background-color,box-shadow] duration-300 hover:border-[#0057FF]/55 hover:bg-blue-50/70 hover:shadow-[0_14px_28px_-14px_rgba(0,87,255,0.3)] lg:w-[430px] xl:w-[470px] dark:border-[#1B3A82] dark:bg-[#040D22]/85 dark:hover:border-[#22D3EE]/60 dark:hover:bg-[#0B225B] dark:hover:shadow-[0_14px_30px_-14px_rgba(34,211,238,0.28)]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-gradient-to-r from-[#0057FF] via-[#06B6D4] to-[#22D3EE] transition-transform duration-300 ease-out group-hover:scale-x-100"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-blue-400/15 to-transparent opacity-0 transition-all duration-700 ease-out group-hover:left-[120%] group-hover:opacity-100 dark:via-cyan-300/15"
          />
          {!isPaused && (
            <motion.span
              key={`progress-${footerSparkIndex}`}
              aria-hidden="true"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: BANNER_INTERVAL_MS / 1000, ease: 'linear' }}
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-gradient-to-r from-[#0057FF]/60 via-[#06B6D4]/70 to-[#22D3EE]/60 dark:from-[#22D3EE]/50 dark:via-[#38BDF8]/70 dark:to-[#0057FF]/50"
            />
          )}
          <div className="relative flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100/90 text-amber-600 transition-all duration-300 group-hover:scale-110 group-hover:rotate-12 group-hover:bg-amber-200/90 group-hover:shadow-xs dark:bg-amber-500/15 dark:text-amber-300 dark:group-hover:bg-amber-500/25">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1 overflow-hidden">
              <p className="text-[10px] font-bold tracking-wide text-[#0057FF] uppercase dark:text-[#22D3EE]">
                {tx('Góc tiếp sức ôn thi', 'Study Boost')}
              </p>
              <AnimatePresence mode="wait" initial={false}>
                <BannerQuoteSlide
                  key={`${footerSparkIndex}-${language}`}
                  text={activeSparkText}
                  isPaused={isPaused}
                />
              </AnimatePresence>
            </div>
          </div>
        </motion.button>
      </div>
    </footer>
  );
}
