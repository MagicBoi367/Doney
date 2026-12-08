import { SmilePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FEED_REACTION_OPTIONS } from '../data/studentPortalData';
import type { FeedReactionKey } from '../types/exam';

interface FeedReactionBarProps {
  reactions?: Partial<Record<FeedReactionKey, string[]>>;
  currentUserId?: string;
  language: 'vi' | 'en';
  canReact: boolean;
  onToggleReaction?: (reaction: FeedReactionKey) => void;
}

export function FeedReactionBar({
  reactions,
  currentUserId,
  language,
  canReact,
  onToggleReaction,
}: FeedReactionBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setPickerOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPickerOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  const activeReactions = FEED_REACTION_OPTIONS.map((opt) => {
    const reactorIds = reactions?.[opt.key] ?? [];
    const hasReacted = currentUserId ? reactorIds.includes(currentUserId) : false;
    return {
      ...opt,
      count: reactorIds.length,
      hasReacted,
    };
  }).filter((item) => item.count > 0);

  if (activeReactions.length === 0 && !canReact) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      className="relative mt-4 inline-flex flex-wrap items-center gap-2"
    >
      {canReact && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            aria-expanded={pickerOpen}
            aria-label={language === 'en' ? 'Choose reaction' : 'Chọn cảm xúc'}
            title={language === 'en' ? 'React to post' : 'Thả cảm xúc'}
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              pickerOpen
                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
            {activeReactions.length === 0 && (
              <span>{language === 'en' ? 'React' : 'Cảm xúc'}</span>
            )}
          </button>

          {pickerOpen && (
            <div
              role="menu"
              aria-label={language === 'en' ? 'Reaction options' : 'Danh sách cảm xúc'}
              className="absolute bottom-full left-0 z-20 mb-2 inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              {FEED_REACTION_OPTIONS.map((opt) => {
                const reactorIds = reactions?.[opt.key] ?? [];
                const hasReacted = currentUserId
                  ? reactorIds.includes(currentUserId)
                  : false;
                const label = language === 'en' ? opt.labelEn : opt.labelVi;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={hasReacted}
                    aria-label={label}
                    title={label}
                    onClick={() => {
                      onToggleReaction?.(opt.key);
                      setPickerOpen(false);
                    }}
                    className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-base transition-transform duration-150 hover:scale-110 ${
                      hasReacted
                        ? 'bg-blue-50 ring-1 ring-blue-300 dark:bg-blue-950/70 dark:ring-blue-700'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span aria-hidden="true">{opt.emoji}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeReactions.length > 0 && (
        <div
          role="group"
          aria-label={language === 'en' ? 'Post reactions' : 'Cảm xúc bài đăng'}
          className="inline-flex items-center divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800/70"
        >
          {activeReactions.map((item) => {
            const label = language === 'en' ? item.labelEn : item.labelVi;
            return (
              <button
                key={item.key}
                type="button"
                disabled={!canReact}
                onClick={() => canReact && onToggleReaction?.(item.key)}
                aria-pressed={item.hasReacted}
                title={`${label} (${item.count})`}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-default ${
                  canReact ? 'cursor-pointer' : ''
                } ${
                  item.hasReacted
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <span className="text-sm leading-none" aria-hidden="true">
                  {item.emoji}
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
