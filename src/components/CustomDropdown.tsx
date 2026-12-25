import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  sublabel?: string;
  meta?: string;
  icon?: React.ReactNode;
}

interface CustomDropdownProps {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  triggerIcon?: React.ReactNode;
  direction?: 'down' | 'up';
  align?: 'left' | 'right';
  searchable?: boolean;
  triggerClassName?: string;
  panelTitle?: string;
  footerAction?: {
    label: string;
    onClick: () => void;
  };
  ariaLabel?: string;
}

export const CustomDropdown: React.FC<CustomDropdownProps> = ({
  value,
  options,
  onChange,
  placeholder = 'Select...',
  triggerIcon,
  direction = 'down',
  align = 'left',
  searchable,
  triggerClassName = '',
  panelTitle,
  footerAction,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = options.find((o) => o.value === value);
  const showSearch = searchable ?? options.length >= 6;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open && showSearch) {
      setTimeout(() => searchInputRef.current?.focus(), 20);
    } else if (!open) {
      setQuery('');
    }
  }, [open, showSearch]);

  const filtered = options.filter((o) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      o.label.toLowerCase().includes(q) ||
      (o.sublabel && o.sublabel.toLowerCase().includes(q))
    );
  });

  const posClasses =
    direction === 'up'
      ? 'bottom-full mb-2 origin-bottom'
      : 'top-full mt-2 origin-top';
  const alignClasses = align === 'right' ? 'right-0' : 'left-0';

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-slate-50 dark:bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer whitespace-nowrap ${triggerClassName}`}
      >
        {(selectedOption?.icon || triggerIcon) && (
          <span className="shrink-0 text-blue-600 dark:text-blue-400">
            {selectedOption?.icon || triggerIcon}
          </span>
        )}
        <span className="truncate max-w-[130px] sm:max-w-[200px]">
          {selectedOption?.label || placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          className={`absolute ${posClasses} ${alignClasses} z-50 w-72 max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#111622] shadow-xl overflow-hidden`}
        >
          {panelTitle && (
            <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {panelTitle}
            </div>
          )}

          {showSearch && (
            <div className="p-2 border-b border-slate-200 dark:border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
          )}

          <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-xs text-slate-500 text-center">
                No matching items
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {opt.icon && (
                        <span className="mt-0.5 shrink-0">{opt.icon}</span>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {opt.label}
                        </div>
                        {opt.sublabel && (
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {opt.sublabel}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {opt.meta && (
                        <span className="text-[10px] font-mono text-slate-400">
                          {opt.meta}
                        </span>
                      )}
                      {isSelected && <Check className="w-3.5 h-3.5 text-blue-500" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {footerAction && (
            <div className="p-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  footerAction.onClick();
                }}
                className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-600/10 transition-colors cursor-pointer"
              >
                {footerAction.label}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
