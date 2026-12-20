import React, { useEffect, useRef, useState } from 'react';
import { Calendar, CheckCircle2, AlertCircle } from 'lucide-react';
import { validateAdultDob } from '../services/safetyService';

const MONTHS = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Feb' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Apr' },
  { value: '05', label: 'May' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Aug' },
  { value: '09', label: 'Sep' },
  { value: '10', label: 'Oct' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dec' },
];

interface DobInputProps {
  /** ISO date string YYYY-MM-DD (or empty string while incomplete). */
  value: string;
  onChange: (isoDate: string) => void;
  label?: string;
  helperText?: string;
  compact?: boolean;
  required?: boolean;
}

const DobInput: React.FC<DobInputProps> = ({
  value,
  onChange,
  label = 'Date of birth',
  helperText = 'Used only to confirm you are 18 or older. Never shown on your profile.',
  compact = false,
  required = true,
}) => {
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const monthRef = useRef<HTMLSelectElement | null>(null);
  const yearRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value || '').trim());
    if (match) {
      setYear(match[1]);
      setMonth(match[2]);
      setDay(String(Number(match[3])));
    }
  }, [value]);

  const emitIfComplete = (d: string, m: string, y: string) => {
    const cleanDay = d.replace(/\D/g, '');
    const cleanYear = y.replace(/\D/g, '');
    if (cleanDay.length >= 1 && m.length === 2 && cleanYear.length === 4) {
      const paddedDay = cleanDay.padStart(2, '0');
      onChange(`${cleanYear}-${m}-${paddedDay}`);
    } else if (value) {
      onChange('');
    }
  };

  const handleDayChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    setDay(digits);
    emitIfComplete(digits, month, year);
    if (digits.length === 2) {
      monthRef.current?.focus();
    }
  };

  const handleMonthChange = (nextMonth: string) => {
    setMonth(nextMonth);
    emitIfComplete(day, nextMonth, year);
    if (nextMonth) {
      yearRef.current?.focus();
    }
  };

  const handleYearChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    setYear(digits);
    emitIfComplete(day, month, digits);
  };

  const isComplete = day.length >= 1 && month.length === 2 && year.length === 4;
  const check = isComplete ? validateAdultDob(`${year}-${month}-${day.padStart(2, '0')}`) : null;

  const fieldClass = compact
    ? 'w-full px-3 py-2.5 bg-brand-surface dark:bg-[#1A1A1A] border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive rounded-xl outline-none transition-colors font-semibold text-sm text-[#1A1A1A] dark:text-white placeholder:text-[#888]'
    : 'w-full px-3.5 py-3.5 bg-brand-surface dark:bg-[#1A1A1A] border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive rounded-2xl outline-none transition-colors font-semibold text-sm text-[#1A1A1A] dark:text-white placeholder:text-[#888]';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-[#5E566B] dark:text-[#A9A2B8] flex items-center gap-2">
          <Calendar className="w-4 h-4 text-brand-interactive shrink-0" />
          <span>
            {label}
            {required && <span className="text-rose-500 ml-0.5">*</span>}
          </span>
        </label>
        {check?.valid && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>18+ confirmed</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="bday-day"
          aria-label="Birth day"
          placeholder="Day (DD)"
          maxLength={2}
          value={day}
          onChange={(e) => handleDayChange(e.target.value)}
          className={fieldClass}
        />

        <select
          ref={monthRef}
          autoComplete="bday-month"
          aria-label="Birth month"
          value={month}
          onChange={(e) => handleMonthChange(e.target.value)}
          className={`${fieldClass} appearance-none cursor-pointer`}
        >
          <option value="">Month</option>
          {MONTHS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        <input
          ref={yearRef}
          type="text"
          inputMode="numeric"
          autoComplete="bday-year"
          aria-label="Birth year"
          placeholder="Year (YYYY)"
          maxLength={4}
          value={year}
          onChange={(e) => handleYearChange(e.target.value)}
          className={fieldClass}
        />
      </div>

      {check && !check.valid ? (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{check.error}</span>
        </p>
      ) : (
        helperText && (
          <p className="text-xs text-[#6C757D] dark:text-[#9A9A9A] leading-snug">
            {helperText}
          </p>
        )
      )}
    </div>
  );
};

export default DobInput;
