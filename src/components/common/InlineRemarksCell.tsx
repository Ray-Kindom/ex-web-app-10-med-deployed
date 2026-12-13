import React, { useState, useEffect, useRef } from 'react';
import { Check, Edit3, X } from 'lucide-react';

interface InlineRemarksCellProps {
  value?: string | null;
  onSave: (nextValue: string) => void | Promise<void>;
  isLight?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  align?: 'left' | 'center';
  minWidthClass?: string;
}

export const InlineRemarksCell: React.FC<InlineRemarksCellProps> = ({
  value,
  onSave,
  isLight = false,
  readOnly = false,
  placeholder = 'মন্তব্য লিখুন...',
  align = 'left',
  minWidthClass = 'min-w-[130px]',
}) => {
  const initialVal = (value || '').trim();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(value || '');
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraft(value || '');
    }
  }, [value, isEditing]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      const len = inputRef.current.value.length;
      inputRef.current.setSelectionRange(len, len);
    }
  }, [isEditing]);

  const commitSave = async () => {
    if (isSaving) return;
    const trimmed = draft.trim();
    setIsEditing(false);
    if (trimmed === initialVal) {
      setDraft(initialVal);
      return;
    }
    setIsSaving(true);
    try {
      await onSave(trimmed);
    } finally {
      setIsSaving(false);
    }
  };

  const cancelEdit = (e?: React.MouseEvent | React.KeyboardEvent) => {
    e?.stopPropagation();
    setDraft(value || '');
    setIsEditing(false);
  };

  if (readOnly) {
    return (
      <span
        className={`text-xs ${align === 'center' ? 'text-center block' : ''} ${
          initialVal
            ? isLight
              ? 'text-slate-700'
              : 'text-slate-300'
            : isLight
            ? 'text-slate-400'
            : 'text-slate-500'
        }`}
      >
        {initialVal || '—'}
      </span>
    );
  }

  if (isEditing) {
    return (
      <div
        className={`flex items-center gap-1 ${minWidthClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitSave}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              commitSave();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancelEdit(e);
            }
          }}
          placeholder={placeholder}
          className={`w-full rounded px-2 py-1 text-xs border focus:outline-none focus:ring-1 focus:ring-amber-400 ${
            isLight
              ? 'bg-white border-amber-500 text-slate-900 placeholder-slate-400'
              : 'bg-slate-950 border-amber-500 text-white placeholder-slate-500'
          }`}
        />
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            commitSave();
          }}
          title="সংরক্ষণ (Enter)"
          className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 cursor-pointer"
        >
          <Check className="w-3 h-3" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            cancelEdit(e);
          }}
          title="বাতিল (Esc)"
          className={`p-1 rounded shrink-0 cursor-pointer ${
            isLight
              ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setDraft(value || '');
        setIsEditing(true);
      }}
      title="ক্লিক করে মন্তব্য / Remarks লিখুন বা এডিট করুন"
      className={`group/rmk w-full ${minWidthClass} flex items-center ${
        align === 'center' ? 'justify-center text-center' : 'justify-between text-left'
      } gap-1.5 px-2 py-1 rounded-md border border-dashed text-xs transition-all cursor-text ${
        initialVal
          ? isLight
            ? 'border-slate-300/80 bg-slate-50/70 hover:bg-amber-50 hover:border-amber-400 text-slate-800'
            : 'border-slate-700/80 bg-slate-900/60 hover:bg-slate-800 hover:border-amber-500/60 text-slate-200'
          : isLight
          ? 'border-slate-200 bg-transparent hover:bg-amber-50/60 hover:border-amber-400 text-slate-400 hover:text-slate-700'
          : 'border-slate-800 bg-transparent hover:bg-slate-900/70 hover:border-amber-500/50 text-slate-500 hover:text-slate-300'
      }`}
    >
      <span className="truncate max-w-[200px]">
        {isSaving ? 'সংরক্ষণ হচ্ছে...' : initialVal || placeholder}
      </span>
      <Edit3 className="w-3 h-3 shrink-0 opacity-40 group-hover/rmk:opacity-100 text-amber-500 transition-opacity" />
    </button>
  );
};
