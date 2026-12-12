import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatPreciseTime } from '../../utils/formatters';
import { MAX_GAIN_DB, MIN_GAIN_DB } from '../../utils/constants';

interface ClipTimeInputProps {
  valueSec: number;
  label: string;
  disabled?: boolean;
  /** Raw text on blur or Enter; the caller parses and clamps. */
  onCommit: (raw: string) => void;
}

/** Compact mm:ss.mmm box for editing a clip edge in place. Escape reverts. */
export const ClipTimeInput: React.FC<ClipTimeInputProps> = ({ valueSec, label, disabled, onCommit }) => {
  const formatted = formatPreciseTime(valueSec);
  const [text, setText] = useState(formatted);
  useEffect(() => setText(formatted), [formatted]);

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      aria-label={label}
      title={label}
      disabled={disabled}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text.trim() !== formatted) onCommit(text);
        // Unparseable text snaps back; a valid edit arrives as a new value right after.
        setText(formatted);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setText(formatted);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className="field h-8 w-[7.5rem] px-2 text-[13px] tabular-nums"
    />
  );
};

interface GainStepperProps {
  valueDb: number;
  label: string;
  disabled?: boolean;
  onChange: (db: number) => void;
}

const clampDb = (db: number) => Math.min(MAX_GAIN_DB, Math.max(MIN_GAIN_DB, Math.round(db)));

/** −/+ buttons around a dB number: small enough to sit in a clip row. */
export const GainStepper: React.FC<GainStepperProps> = ({ valueDb, label, disabled, onChange }) => {
  const [text, setText] = useState(String(valueDb));
  useEffect(() => setText(String(valueDb)), [valueDb]);
  const commit = () => {
    const n = Number(text.replace(/db/i, '').trim());
    if (Number.isFinite(n) && clampDb(n) !== valueDb) onChange(clampDb(n));
    else setText(String(valueDb));
  };

  return (
    <span className="inline-flex items-center" role="group" aria-label={label}>
      <button type="button" className="btn btn-quiet btn-icon" disabled={disabled || valueDb <= MIN_GAIN_DB} onClick={() => onChange(clampDb(valueDb - 1))} aria-label={`${label}: 1 dB quieter`}>
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span className="flex items-baseline gap-0.5">
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${label} in dB`}
          disabled={disabled}
          value={valueDb > 0 && text === String(valueDb) ? `+${text}` : text}
          onChange={(e) => setText(e.target.value.replace('+', ''))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              onChange(clampDb(valueDb + (e.key === 'ArrowUp' ? 1 : -1)));
            }
          }}
          className={`field h-8 w-11 px-1 text-center text-[13px] tabular-nums ${valueDb !== 0 ? 'text-accent-text' : ''}`}
        />
        <span className="font-mono text-[11px] text-ink-3" aria-hidden="true">dB</span>
      </span>
      <button type="button" className="btn btn-quiet btn-icon" disabled={disabled || valueDb >= MAX_GAIN_DB} onClick={() => onChange(clampDb(valueDb + 1))} aria-label={`${label}: 1 dB louder`}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </span>
  );
};
