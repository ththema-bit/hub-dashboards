'use client';
import { Search } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { PhIcon } from '@/components/PhosphorIcons';

export function SearchBar({ value, onChange, placeholder = 'Suchen …', onSearch, debounceMs = 250, ariaLabel }) {
  const [local, setLocal] = useState(value);
  const timer = useRef(null);

  useEffect(() => { setLocal(value); }, [value]);

  const handleChange = (e) => {
    const v = e.target.value;
    setLocal(v);
    if (timer.current) clearTimeout(timer.current);
    if (!v) {
      onChange('');
      return;
    }
    timer.current = setTimeout(() => onChange(v), debounceMs);
  };

  const handleClear = () => {
    if (timer.current) clearTimeout(timer.current);
    setLocal('');
    onChange('');
    if (onSearch) onSearch('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      if (timer.current) clearTimeout(timer.current);
      onChange(local);
      if (onSearch) onSearch(local);
    } else if (e.key === 'Escape') {
      handleClear();
      e.currentTarget.blur();
    }
  };

  return (
    <div className="flex gap-2 items-stretch">
      <div className="lx-search flex-1 min-w-0">
        <Search size={16} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
        <input
          type="search"
          value={local}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel || placeholder}
          autoComplete="off"
        />
        {local && (
          <button
            type="button"
            onClick={handleClear}
            className="pj-icon !w-9 !h-9 -mr-1.5"
            aria-label="Suche leeren"
          >
            <PhIcon name="x" size={16} />
          </button>
        )}
      </div>
      {onSearch && (
        <button
          type="button"
          onClick={() => { onChange(local); onSearch(local); }}
          className="lx-btn shrink-0"
        >
          Suchen
        </button>
      )}
    </div>
  );
}
