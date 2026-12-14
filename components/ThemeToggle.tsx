
import React from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { ThemeMode } from '../types';
import { getOriginFromElement, ThemeTransitionOrigin } from '../services/themeTransition';

interface ThemeToggleProps {
  mode: ThemeMode;
  onToggle: (origin?: ThemeTransitionOrigin) => void;
}

export interface ThemeDisplayMeta {
  icon: React.ReactNode;
  label: string;
  shortLabel: string;
}

/** Shared display metadata so desktop button and mobile profile menu row stay in sync. */
export const getThemeDisplay = (mode: ThemeMode, iconClassName = 'w-5 h-5'): ThemeDisplayMeta => {
  switch (mode) {
    case ThemeMode.LIGHT:
      return {
        icon: <Sun className={iconClassName} />,
        label: 'Light Mode',
        shortLabel: 'Light',
      };
    case ThemeMode.DARK:
      return {
        icon: <Moon className={iconClassName} />,
        label: 'Dark Mode',
        shortLabel: 'Dark',
      };
    case ThemeMode.SYSTEM:
      return {
        icon: <Monitor className={iconClassName} />,
        label: 'System Theme',
        shortLabel: 'System',
      };
  }
};

const ThemeToggle: React.FC<ThemeToggleProps> = ({ mode, onToggle }) => {
  const { icon, label } = getThemeDisplay(mode, 'w-5 h-5');

  return (
    <button
      type="button"
      onClick={(event) => onToggle(getOriginFromElement(event.currentTarget))}
      className="group relative flex items-center justify-center w-10 h-10 rounded-2xl bg-brand-surface dark:bg-[#1A1A1A] border border-[#E9ECEF] dark:border-[#2D2D2D] text-[#6C757D] dark:text-[#B0B0B0] hover:text-brand-interactive hover:border-brand-interactive/40 active:scale-95 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
      title={label}
      aria-label={`Switch theme (current: ${label})`}
    >
      <span className="transition-transform duration-300 group-hover:rotate-12">
        {icon}
      </span>
    </button>
  );
};

export default ThemeToggle;
