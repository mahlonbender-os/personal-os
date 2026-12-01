'use client';

import type { KeyboardEvent, ReactNode } from 'react';

export type FormOption = { value: string; label: string };

type InputMode = 'text' | 'decimal' | 'numeric' | 'tel' | 'email' | 'search' | 'none';

const fieldClass =
  'min-w-0 w-full max-w-full bg-transparent text-base text-white text-right outline-none placeholder-[#444]';

function RowShell({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 border-b border-white/10 px-4 py-3 last:border-b-0">
      <span className="w-28 shrink-0 text-sm leading-tight text-[#888]">{label}</span>
      <div className="flex min-w-0 flex-1 items-center justify-end">{children}</div>
    </div>
  );
}

export function FormToggle({
  label,
  on,
  onToggle,
  tone = 'amber',
}: {
  label: string;
  on: boolean;
  onToggle: () => void;
  tone?: 'amber' | 'green';
}) {
  const active = tone === 'green' ? 'bg-[#22c55e]' : 'bg-[#f0a050]';
  return (
    <div className="flex min-w-0 items-center gap-3 border-b border-white/10 px-4 py-3 last:border-b-0">
      <span className="min-w-0 flex-1 text-sm text-[#888]">{label}</span>
      <button
        type="button"
        aria-pressed={on}
        onClick={onToggle}
        className={`relative h-6 w-12 shrink-0 rounded-full transition-colors ${on ? active : 'bg-[#3a3a3c]'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-6' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

type FormRowProps = {
  label: string;
  value?: string | number;
  onChange?: (value: string) => void;
  type?: 'text' | 'number' | 'date' | 'time' | 'select' | 'textarea';
  placeholder?: string;
  inputMode?: InputMode;
  step?: string;
  min?: string | number;
  max?: string | number;
  options?: Array<string | FormOption>;
  rows?: number;
  autoFocus?: boolean;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  children?: ReactNode;
};

export function FormRow({
  label,
  value = '',
  onChange,
  type = 'text',
  placeholder,
  inputMode,
  step,
  min,
  max,
  options = [],
  rows = 3,
  autoFocus,
  onKeyDown,
  children,
}: FormRowProps) {
  if (children) {
    return <RowShell label={label}>{children}</RowShell>;
  }

  if (type === 'textarea') {
    return (
      <div className="min-w-0 border-b border-white/10 px-4 py-3 last:border-b-0">
        <span className="mb-2 block text-sm text-[#888]">{label}</span>
        <textarea
          value={value}
          rows={rows}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(event) => onChange?.(event.target.value)}
          onKeyDown={onKeyDown}
          className="min-w-0 w-full max-w-full resize-none bg-transparent text-base text-white outline-none placeholder-[#444]"
        />
      </div>
    );
  }

  if (type === 'select') {
    const normalized = options.map((option) =>
      typeof option === 'string' ? { value: option, label: option } : option,
    );
    return (
      <RowShell label={label}>
        <select
          value={String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          className={`${fieldClass} appearance-none`}
        >
          {placeholder ? (
            <option value="" className="bg-[#2c2c2e]">
              {placeholder}
            </option>
          ) : null}
          {normalized.map((option) => (
            <option key={option.value} value={option.value} className="bg-[#2c2c2e]">
              {option.label}
            </option>
          ))}
        </select>
      </RowShell>
    );
  }

  const mode = inputMode ?? (type === 'number' ? 'decimal' : undefined);

  return (
    <RowShell label={label}>
      <input
        type={type}
        inputMode={mode}
        value={value}
        placeholder={placeholder}
        step={step}
        min={min}
        max={max}
        autoFocus={autoFocus}
        onChange={(event) => onChange?.(event.target.value)}
        onKeyDown={onKeyDown}
        className={fieldClass}
      />
    </RowShell>
  );
}
