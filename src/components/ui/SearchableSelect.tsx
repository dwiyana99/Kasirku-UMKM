import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
}

interface SearchableSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  clearLabel?: string;
  allowClear?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  testId?: string;
}

/**
 * Reusable accessible searchable dropdown for optional & catalog fields.
 * Follows Warm Stone + Deep Emerald Product Mode design discipline.
 */
export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = 'Pilih opsi...',
  searchPlaceholder = 'Cari nama atau kode...',
  emptyLabel = 'Tidak ada hasil yang cocok',
  clearLabel = 'Kosongkan pilihan',
  allowClear = true,
  disabled = false,
  className = '',
  ariaLabel,
  testId,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.sublabel ?? ''} ${opt.keywords ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleSelect = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className={`relative ${className}`} data-testid={testId}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => {
          if (!disabled) {
            setOpen((prev) => !prev);
            setQuery('');
          }
        }}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs rounded-lg border bg-white text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 ${
          disabled
            ? 'border-stone-200 bg-stone-50 text-stone-400 cursor-not-allowed'
            : open
            ? 'border-emerald-600 text-stone-900'
            : 'border-stone-300 hover:border-stone-400 text-stone-900'
        }`}
      >
        <span className="truncate min-w-0">
          {selectedOption ? (
            <span className="font-medium text-stone-900">{selectedOption.label}</span>
          ) : (
            <span className="text-stone-400">{placeholder}</span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {allowClear && value && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              title={clearLabel}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                setOpen(false);
              }}
              className="p-0.5 rounded hover:bg-stone-100 text-stone-400 hover:text-stone-700"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`}
            strokeWidth={1.75}
          />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-stone-200 bg-white shadow-lg overflow-hidden min-w-[220px]">
          <div className="p-2 border-b border-stone-100 bg-stone-50/70">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto py-1">
            {allowClear && (
              <button
                type="button"
                onClick={() => handleSelect('')}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-stone-50 ${
                  value === '' ? 'bg-emerald-50/60 text-emerald-800 font-semibold' : 'text-stone-500'
                }`}
              >
                <span className="truncate">{placeholder}</span>
                {value === '' && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />}
              </button>
            )}

            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-stone-400">{emptyLabel}</div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelect(opt.value)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-stone-50 ${
                      isSelected ? 'bg-emerald-50 text-emerald-900 font-semibold' : 'text-stone-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate">{opt.label}</p>
                      {opt.sublabel && (
                        <p className="text-[11px] text-stone-500 truncate">{opt.sublabel}</p>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
