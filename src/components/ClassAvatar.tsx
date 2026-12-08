import {
  Check,
  ImagePlus,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { resizeAvatarImageFile } from '../data/studentPortalData';
import { normalizeSafeAvatarUrl } from '../utils/authStore';
import { useLanguage } from '../utils/i18n';

export const CLASS_AVATAR_PRESETS = [
  { id: 'scholar', url: '/avatars/scholar.svg', labelVi: 'Học giả', labelEn: 'Scholar' },
  { id: 'owl', url: '/avatars/owl.svg', labelVi: 'Cú tri thức', labelEn: 'Wise Owl' },
  { id: 'astronaut', url: '/avatars/astronaut.svg', labelVi: 'Phi hành gia', labelEn: 'Astronaut' },
  { id: 'fox', url: '/avatars/fox.svg', labelVi: 'Cáo thông minh', labelEn: 'Clever Fox' },
  { id: 'cat', url: '/avatars/cat.svg', labelVi: 'Mèo chăm chỉ', labelEn: 'Study Cat' },
  { id: 'robot', url: '/avatars/robot.svg', labelVi: 'Trợ lý Bot', labelEn: 'Study Bot' },
] as const;

export const CLASS_AVATAR_GRADIENTS = [
  { id: 'blue', from: '#2563EB', to: '#1D4ED8', labelVi: 'Xanh dương', labelEn: 'Blue' },
  { id: 'indigo', from: '#6366F1', to: '#4338CA', labelVi: 'Tím chàm', labelEn: 'Indigo' },
  { id: 'teal', from: '#14B8A6', to: '#0F766E', labelVi: 'Xanh ngọc', labelEn: 'Teal' },
  { id: 'emerald', from: '#10B981', to: '#047857', labelVi: 'Xanh lá', labelEn: 'Emerald' },
  { id: 'cyan', from: '#06B6D4', to: '#0E7490', labelVi: 'Xanh lam', labelEn: 'Cyan' },
  { id: 'amber', from: '#F59E0B', to: '#D97706', labelVi: 'Hổ phách', labelEn: 'Amber' },
  { id: 'rose', from: '#F43F5E', to: '#BE123C', labelVi: 'Đỏ hồng', labelEn: 'Rose' },
  { id: 'violet', from: '#8B5CF6', to: '#6D28D9', labelVi: 'Tím hoa cà', labelEn: 'Violet' },
] as const;

export function getClassInitials(name: string): string {
  const cleaned = name.replace(/[—–\-:|()[\]]/g, ' ').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'LH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const first = parts[0][0] ?? '';
  const second = parts[1].slice(0, 2).match(/\d/) ? parts[1].slice(0, 2) : (parts[1][0] ?? '');
  const combined = `${first}${second}`.toUpperCase();
  return combined.slice(0, 3) || 'LH';
}

function getDeterministicGradient(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return CLASS_AVATAR_GRADIENTS[hash % CLASS_AVATAR_GRADIENTS.length];
}

function createClassLetterAvatarDataUrl(
  label: string,
  fromColor: string,
  toColor: string,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const grad = ctx.createLinearGradient(0, 0, 160, 160);
  grad.addColorStop(0, fromColor);
  grad.addColorStop(1, toColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 160, 160);
  ctx.fillStyle = '#FFFFFF';
  const cleanLabel = label.trim().slice(0, 3) || 'LH';
  const fontSize = cleanLabel.length >= 3 ? 50 : 62;
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanLabel, 80, 84);
  return canvas.toDataURL('image/png');
}

interface ClassAvatarProps {
  classId: string;
  className: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  editable?: boolean;
  editTitle?: string;
  onEditClick?: () => void;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; text: string }> = {
  sm: {
    box: 'h-10 w-10 rounded-lg',
    text: 'text-xs',
  },
  md: {
    box: 'h-12 w-12 rounded-xl',
    text: 'text-sm',
  },
  lg: {
    box: 'h-16 w-16 rounded-2xl',
    text: 'text-lg',
  },
};

export function ClassAvatar({
  classId,
  className,
  avatarUrl,
  size = 'md',
  editable = false,
  editTitle,
  onEditClick,
}: ClassAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const dim = SIZE_CLASSES[size];
  const gradient = getDeterministicGradient(classId || className);
  const initials = getClassInitials(className);
  const hasImage = Boolean(avatarUrl && !imgFailed);

  const visual = (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-slate-200/80 shadow-xs dark:border-slate-700/80 ${dim.box} ${
        hasImage ? 'bg-white dark:bg-slate-800' : ''
      }`}
      style={
        hasImage
          ? undefined
          : { backgroundImage: `linear-gradient(135deg, ${gradient.from}, ${gradient.to})` }
      }
    >
      {hasImage ? (
        <img
          src={avatarUrl}
          alt={className}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className={`font-display font-bold tracking-tight text-white select-none ${dim.text}`}>
          {initials}
        </span>
      )}
    </div>
  );

  if (editable && onEditClick) {
    return (
      <button
        type="button"
        onClick={onEditClick}
        title={editTitle}
        aria-label={editTitle || className}
        className="group relative inline-flex shrink-0 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
      >
        <div className="transition-transform duration-150 group-hover:scale-[1.03]">
          {visual}
        </div>
      </button>
    );
  }

  return visual;
}

interface ClassAvatarPickerModalProps {
  classId: string;
  className: string;
  classCode?: string;
  currentAvatarUrl?: string;
  fallbackAvatarUrl?: string;
  fallbackLabel?: string;
  onSave: (nextAvatarUrl: string | undefined) => void;
  onClose: () => void;
}

export function ClassAvatarPickerModal({
  classId,
  className,
  classCode,
  currentAvatarUrl,
  fallbackAvatarUrl,
  fallbackLabel,
  onSave,
  onClose,
}: ClassAvatarPickerModalProps) {
  const { language, tx } = useLanguage();
  const [draftUrl, setDraftUrl] = useState(currentAvatarUrl ?? '');
  const [customInitials, setCustomInitials] = useState(() => getClassInitials(className));
  const [selectedColorId, setSelectedColorId] = useState<string | null>(null);
  const [pickerTab, setPickerTab] = useState<'letter' | 'presets' | 'custom'>(() => {
    const init = currentAvatarUrl ?? '';
    if (!init) return 'letter';
    if (CLASS_AVATAR_PRESETS.some((p) => p.url === init)) return 'presets';
    if (init.startsWith('data:image/') || init.startsWith('http')) return 'custom';
    return 'letter';
  });
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const resized = await resizeAvatarImageFile(file);
      setDraftUrl(resized);
      setSelectedColorId(null);
      setPickerTab('custom');
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx('Không thể tải ảnh đại diện lớp.', 'Unable to load class avatar.'),
      );
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const check = normalizeSafeAvatarUrl(draftUrl);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    onSave(check.value);
    onClose();
  };

  const previewAvatar = draftUrl.trim() ? draftUrl.trim() : fallbackAvatarUrl;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tx(`Đổi ảnh đại diện lớp ${className}`, `Change avatar for ${className}`)}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-2.5 sm:p-4 backdrop-blur-xs dark:bg-slate-950/75"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-[95vw] sm:w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-3.5">
            <ClassAvatar
              classId={classId}
              className={className}
              avatarUrl={previewAvatar}
              size="lg"
            />
            <div className="min-w-0">
              <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-slate-50">
                {tx('Ảnh đại diện lớp học', 'Class Avatar')}
              </h3>
              <p className="mt-0.5 truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                {className}
                {classCode ? (
                  <span className="ml-1.5 font-mono text-blue-700 dark:text-blue-400">
                    ({classCode})
                  </span>
                ) : null}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {tx(
                  'Chọn màu chữ, mẫu có sẵn, tải ảnh hoặc dán link tùy ý.',
                  'Choose color badge, preset, upload image, or paste URL.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={tx('Đóng hộp thoại đổi ảnh lớp', 'Close avatar picker')}
            onClick={onClose}
            className="inline-flex min-h-[40px] min-w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPickerTab('letter')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  pickerTab === 'letter'
                    ? 'bg-blue-700 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                <span>{tx('Chữ & Màu', 'Monogram')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPickerTab('presets')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  pickerTab === 'presets'
                    ? 'bg-blue-700 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{tx('Mẫu có sẵn', 'Presets')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPickerTab('custom')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  pickerTab === 'custom'
                    ? 'bg-blue-700 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>{tx('Tải ảnh / Link', 'Upload / URL')}</span>
              </button>
            </div>

            {draftUrl && (
              <button
                type="button"
                onClick={() => {
                  setDraftUrl('');
                  setSelectedColorId(null);
                  setError(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{fallbackLabel || tx('Về mặc định', 'Reset default')}</span>
              </button>
            )}
          </div>

          {pickerTab === 'letter' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tx('Ký hiệu trên ảnh (tối đa 3 ký tự):', 'Badge text (max 3 chars):')}
                </label>
                <input
                  type="text"
                  maxLength={3}
                  value={customInitials}
                  onChange={(e) => {
                    const nextVal = e.target.value.toUpperCase();
                    setCustomInitials(nextVal);
                    if (selectedColorId) {
                      const matched = CLASS_AVATAR_GRADIENTS.find((c) => c.id === selectedColorId);
                      if (matched) {
                        setDraftUrl(
                          createClassLetterAvatarDataUrl(nextVal || 'LH', matched.from, matched.to),
                        );
                      }
                    }
                  }}
                  placeholder="LH"
                  className="h-8 w-20 rounded-lg border border-slate-300 bg-white px-2.5 text-center font-display text-xs font-bold uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setDraftUrl('');
                    setSelectedColorId(null);
                    setError(null);
                  }}
                  className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-all ${
                    !draftUrl
                      ? 'border-blue-600 bg-blue-50 text-blue-700 ring-2 ring-blue-600/20 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <span>{fallbackLabel || tx('Mặc định', 'Default')}</span>
                </button>

                {CLASS_AVATAR_GRADIENTS.map((c) => {
                  const isSelected = selectedColorId === c.id && Boolean(draftUrl);
                  const displayChars = customInitials.trim() || getClassInitials(className);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={language === 'en' ? c.labelEn : c.labelVi}
                      onClick={() => {
                        const dataUrl = createClassLetterAvatarDataUrl(
                          displayChars,
                          c.from,
                          c.to,
                        );
                        if (dataUrl) {
                          setDraftUrl(dataUrl);
                          setSelectedColorId(c.id);
                          setError(null);
                        }
                      }}
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${c.from}, ${c.to})`,
                      }}
                      className={`relative inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl font-display text-xs font-bold text-white shadow-xs transition-transform hover:scale-105 ${
                        isSelected
                          ? 'ring-2 ring-blue-600 ring-offset-2 dark:ring-blue-400 dark:ring-offset-slate-900'
                          : ''
                      }`}
                    >
                      {displayChars}
                      {isSelected && (
                        <span className="absolute -right-1 -bottom-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-white ring-2 ring-white dark:ring-slate-900">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {pickerTab === 'presets' && (
            <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              {CLASS_AVATAR_PRESETS.map((preset) => {
                const isSelected = draftUrl === preset.url;
                const label = language === 'en' ? preset.labelEn : preset.labelVi;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setDraftUrl(preset.url);
                      setSelectedColorId(null);
                      setError(null);
                    }}
                    className={`relative flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2.5 transition-all ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-600/20 dark:border-blue-400 dark:bg-blue-950/50'
                        : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="relative">
                      <img
                        src={preset.url}
                        alt={label}
                        loading="lazy"
                        className="h-12 w-12 rounded-xl object-cover"
                      />
                      {isSelected && (
                        <span className="absolute -right-1 -bottom-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-white ring-2 ring-white dark:ring-slate-900">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </div>
                    <span className="max-w-full truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {pickerTab === 'custom' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={
                    draftUrl.startsWith('data:image/')
                      ? tx('(Đã chọn ảnh tải lên từ máy)', '(Uploaded image selected)')
                      : draftUrl
                  }
                  readOnly={draftUrl.startsWith('data:image/')}
                  onChange={(e) => {
                    setDraftUrl(e.target.value);
                    setSelectedColorId(null);
                    setError(null);
                  }}
                  placeholder={tx(
                    'Dán link ảnh https://... hoặc bấm Tải ảnh từ máy',
                    'Paste image URL https://... or Upload from device',
                  )}
                  className="h-9 min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{tx('Tải ảnh', 'Upload')}</span>
                </button>
                {draftUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftUrl('');
                      setSelectedColorId(null);
                      setError(null);
                    }}
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{tx('Xóa', 'Clear')}</span>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tx(
                  'Hỗ trợ ảnh PNG, JPG, WEBP (tối đa 5MB, tự động tối ưu kích thước).',
                  'Supports PNG, JPG, WEBP up to 5MB (auto-resized).',
                )}
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {tx('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{tx('Lưu ảnh đại diện', 'Save Avatar')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
