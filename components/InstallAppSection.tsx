import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Download, Maximize2, Bell, Zap } from 'lucide-react';
import { openInstallAppSheet, usePwaInstall } from '../hooks/usePwaInstall';

const EASE = [0.22, 1, 0.36, 1] as const;

interface HomeIconProps {
  label: string;
  children: React.ReactNode;
}

const HomeIcon: React.FC<HomeIconProps> = ({ label, children }) => (
  <div className="flex flex-col items-center gap-[3px] min-w-0">
    <div className="w-full aspect-square rounded-[22%] overflow-hidden shadow-[0_2px_6px_rgba(12,35,64,0.18)] ring-1 ring-inset ring-black/[0.04] shrink-0">
      {children}
    </div>
    <span className="text-[5.8px] sm:text-[7px] font-medium leading-none tracking-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.42)] whitespace-nowrap">
      {label}
    </span>
  </div>
);

/** Crisp vector icons modeled after the reference daylight iOS home screen layout. Fixed light colors regardless of app theme. */
const VideoCallGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <defs>
      <linearGradient id="eb-vid" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#69EB7A" />
        <stop offset="100%" stopColor="#1FC945" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" fill="url(#eb-vid)" />
    <rect x="8" y="15.5" width="21" height="17" rx="4.5" fill="#FFFFFF" />
    <path d="M31 20.5L39.2 15.8C39.8 15.4 40.5 15.8 40.5 16.5V31.5C40.5 32.2 39.8 32.6 39.2 32.2L31 27.5V20.5Z" fill="#FFFFFF" />
  </svg>
);

const CalendarGlyph: React.FC = () => (
  <div className="w-full h-full bg-[#FFFFFF] flex flex-col items-center justify-center leading-none">
    <span className="text-[6px] sm:text-[7px] font-bold text-[#FF3B30] tracking-tight -mb-[1px]">
      Tue
    </span>
    <span className="text-[16px] sm:text-[19px] font-normal text-[#1C1C1E] tabular-nums leading-none">
      1
    </span>
  </div>
);

const PhotosGlyph: React.FC = () => {
  const petals = [
    { angle: 0, color: '#FF9F0A' },
    { angle: 45, color: '#FFCC00' },
    { angle: 90, color: '#A3D945' },
    { angle: 135, color: '#30D158' },
    { angle: 180, color: '#32ADE6' },
    { angle: 225, color: '#5856D6' },
    { angle: 270, color: '#AF52DE' },
    { angle: 315, color: '#FF375F' },
  ];
  return (
    <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
      <rect width="48" height="48" fill="#FFFFFF" />
      <g className="mix-blend-multiply">
        {petals.map((p) => (
          <ellipse
            key={p.angle}
            cx="24"
            cy="15.5"
            rx="5.4"
            ry="8.8"
            fill={p.color}
            opacity="0.88"
            transform={`rotate(${p.angle} 24 24)`}
          />
        ))}
      </g>
    </svg>
  );
};

const CameraGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <defs>
      <linearGradient id="eb-cam-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#E6E7EA" />
        <stop offset="100%" stopColor="#B8BBC2" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" fill="url(#eb-cam-bg)" />
    <circle cx="24" cy="24" r="14.5" fill="#1C1C1E" />
    <circle cx="24" cy="24" r="12" fill="#2C2C31" />
    <circle cx="24" cy="24" r="9.2" fill="#111622" />
    <circle cx="24" cy="24" r="6" fill="#1A2D4F" />
    <circle cx="24" cy="24" r="3" fill="#0B0E17" />
    <circle cx="21.4" cy="21.2" r="2" fill="#6AA8FF" opacity="0.7" />
    <circle cx="26.5" cy="26.4" r="1.2" fill="#9BD1FF" opacity="0.55" />
    <circle cx="39" cy="9" r="1.8" fill="#4A4A4F" />
  </svg>
);

const MailGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <defs>
      <linearGradient id="eb-mail" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#28A2FF" />
        <stop offset="100%" stopColor="#0A6CF5" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" fill="url(#eb-mail)" />
    <rect x="8.5" y="13.5" width="31" height="21" rx="3.2" fill="#FFFFFF" />
    <path d="M9.5 15L24 26L38.5 15" fill="none" stroke="#1E88FF" strokeWidth="2.1" strokeLinejoin="round" />
  </svg>
);

const NotesGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#FFFFFF" />
    <rect width="48" height="12.5" fill="#FBD13A" />
    <line x1="0" y1="15.5" x2="48" y2="15.5" stroke="#D5D5DA" strokeWidth="1.2" strokeDasharray="2.5 2.5" />
    <line x1="6" y1="23" x2="42" y2="23" stroke="#E5E5EA" strokeWidth="1.4" />
    <line x1="6" y1="30.5" x2="42" y2="30.5" stroke="#E5E5EA" strokeWidth="1.4" />
    <line x1="6" y1="38" x2="42" y2="38" stroke="#E5E5EA" strokeWidth="1.4" />
  </svg>
);

const RemindersGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#FFFFFF" />
    <circle cx="11.5" cy="14" r="3.4" fill="#0A84FF" />
    <rect x="19" y="12.4" width="21" height="3.2" rx="1.6" fill="#D7D7DC" />
    <circle cx="11.5" cy="24" r="3.4" fill="#FF3B30" />
    <rect x="19" y="22.4" width="21" height="3.2" rx="1.6" fill="#D7D7DC" />
    <circle cx="11.5" cy="34" r="3.4" fill="#FF9500" />
    <rect x="19" y="32.4" width="21" height="3.2" rx="1.6" fill="#D7D7DC" />
  </svg>
);

const ClockGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#1C1C1E" />
    <circle cx="24" cy="24" r="19" fill="#FFFFFF" />
    <line x1="24" y1="7.5" x2="24" y2="10.5" stroke="#1C1C1E" strokeWidth="2" strokeLinecap="round" />
    <line x1="24" y1="37.5" x2="24" y2="40.5" stroke="#1C1C1E" strokeWidth="2" strokeLinecap="round" />
    <line x1="7.5" y1="24" x2="10.5" y2="24" stroke="#1C1C1E" strokeWidth="2" strokeLinecap="round" />
    <line x1="37.5" y1="24" x2="40.5" y2="24" stroke="#1C1C1E" strokeWidth="2" strokeLinecap="round" />
    <line x1="24" y1="24" x2="16.5" y2="19.5" stroke="#1C1C1E" strokeWidth="2.4" strokeLinecap="round" />
    <line x1="24" y1="24" x2="32.5" y2="16.5" stroke="#1C1C1E" strokeWidth="2" strokeLinecap="round" />
    <line x1="24" y1="24" x2="27.5" y2="37" stroke="#FF9500" strokeWidth="1.2" strokeLinecap="round" />
    <circle cx="24" cy="24" r="2" fill="#1C1C1E" />
  </svg>
);

const NewsGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#FFFFFF" />
    <path d="M12 11H21L36 37H27L12 11Z" fill="#FF335B" />
    <path d="M12 22.5L20.5 37H12V22.5Z" fill="#FF4B6E" />
    <path d="M27.5 11H36V25.5L27.5 11Z" fill="#FF4B6E" />
  </svg>
);

const MediaGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#141416" />
    <rect x="11" y="13" width="26" height="22" rx="4.5" fill="none" stroke="#FFFFFF" strokeWidth="2.6" />
    <path d="M21 19.5L29.5 24L21 28.5V19.5Z" fill="#FFFFFF" />
  </svg>
);

const PodcastsGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <defs>
      <linearGradient id="eb-pod" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#CC72FF" />
        <stop offset="100%" stopColor="#8526D9" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" fill="url(#eb-pod)" />
    <circle cx="24" cy="21" r="13.5" fill="none" stroke="#FFFFFF" strokeWidth="2.2" opacity="0.7" />
    <circle cx="24" cy="21" r="8.2" fill="none" stroke="#FFFFFF" strokeWidth="2.2" />
    <circle cx="24" cy="21" r="3.4" fill="#FFFFFF" />
    <rect x="21.4" y="26.2" width="5.2" height="12" rx="2.6" fill="#FFFFFF" />
  </svg>
);

const AppsGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <defs>
      <linearGradient id="eb-apps" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#2FB8FF" />
        <stop offset="100%" stopColor="#1467F2" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" fill="url(#eb-apps)" />
    <path d="M24 12L14 35M24 12L34 35M12 29.5H36" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
  </svg>
);

const MapsGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#EBF6E8" />
    <path d="M0 0H26L14 48H0V0Z" fill="#77DC78" />
    <path d="M22 0H48V24H22V0Z" fill="#6AC3FF" opacity="0.4" />
    <path d="M28 0V48" stroke="#FFFFFF" strokeWidth="4.2" />
    <path d="M0 24H48" stroke="#FFFFFF" strokeWidth="4.2" />
    <path d="M18 0V48" stroke="#FFE24D" strokeWidth="3.5" />
    <circle cx="17" cy="27" r="9.5" fill="#1877F2" stroke="#FFFFFF" strokeWidth="2.2" />
    <path d="M17 21.5L21 31.2L17 28.8L13 31.2L17 21.5Z" fill="#FFFFFF" />
  </svg>
);

const HealthGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#FFFFFF" />
    <path
      d="M31.5 23.2C31.5 23.2 24.5 18.8 24.5 13.7C24.5 11.4 26.3 9.7 28.4 9.7C29.8 9.7 30.9 10.4 31.5 11.6C32.1 10.4 33.2 9.7 34.6 9.7C36.7 9.7 38.5 11.4 38.5 13.7C38.5 18.8 31.5 23.2 31.5 23.2Z"
      fill="#FF2D55"
    />
  </svg>
);

const WalletGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#1C1C1E" />
    <rect x="9" y="12.5" width="30" height="23" rx="4.5" fill="#E5DCD3" />
    <rect x="11.5" y="15" width="25" height="6" rx="1.8" fill="#2A9DF4" />
    <rect x="11.5" y="18.2" width="25" height="6" rx="1.8" fill="#FFCC00" />
    <rect x="11.5" y="21.4" width="25" height="6" rx="1.8" fill="#FF5A4E" />
    <path d="M9 24.5H18.5C19.6 27.1 21.6 28.5 24 28.5C26.4 28.5 28.4 27.1 29.5 24.5H39V31C39 33.5 37 35.5 34.5 35.5H13.5C11 35.5 9 33.5 9 31V24.5Z" fill="#D5C8BB" />
  </svg>
);

const PhoneDockGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <defs>
      <linearGradient id="eb-ph" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#65E874" />
        <stop offset="100%" stopColor="#20C544" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" fill="url(#eb-ph)" />
    <path
      d="M17.2 12.2C18.5 11.4 20.1 11.9 20.8 13.3L22.5 16.9C23 18 22.7 19.3 21.7 20.1L19.8 21.7C21.2 24.6 23.4 26.8 26.3 28.2L27.9 26.3C28.7 25.3 30 25 31.1 25.5L34.7 27.2C36.1 27.9 36.6 29.5 35.8 30.8L34.2 33.4C33 35.3 30.6 36.1 28.4 35.3C20.9 32.6 15.4 27.1 12.7 19.6C11.9 17.4 12.7 15 14.6 13.8L17.2 12.2Z"
      fill="#FFFFFF"
    />
  </svg>
);

const BrowserDockGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <rect width="48" height="48" fill="#FFFFFF" />
    <circle cx="24" cy="24" r="17.5" fill="#1C88F8" />
    <circle cx="24" cy="24" r="14.5" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeDasharray="1.5 3.1" opacity="0.85" />
    <polygon points="31.5,16.5 26.5,26.5 21.5,21.5" fill="#FF3B30" />
    <polygon points="16.5,31.5 21.5,21.5 26.5,26.5" fill="#FFFFFF" />
  </svg>
);

const MessagesDockGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <defs>
      <linearGradient id="eb-msg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#65E874" />
        <stop offset="100%" stopColor="#20C544" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" fill="url(#eb-msg)" />
    <path
      d="M24 12C15.7 12 9 17.2 9 23.6C9 27.2 11.1 30.4 14.5 32.5L13 37.5L19.4 34.6C20.9 35 22.4 35.2 24 35.2C32.3 35.2 39 30 39 23.6C39 17.2 32.3 12 24 12Z"
      fill="#FFFFFF"
    />
  </svg>
);

const MusicDockGlyph: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
    <defs>
      <linearGradient id="eb-mus" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FF5F7A" />
        <stop offset="100%" stopColor="#FA233B" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" fill="url(#eb-mus)" />
    <path d="M20 31.5V16.2L34.5 13V28.5" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    <ellipse cx="16.5" cy="31.5" rx="4.2" ry="3.2" fill="#FFFFFF" />
    <ellipse cx="31" cy="28.5" rx="4.2" ry="3.2" fill="#FFFFFF" />
  </svg>
);

/**
 * Daylight natural-titanium phone mockup matching the user's reference layout.
 * Completely locked to fixed colors (never affected by site light/dark mode)
 * with zero looping AI effects, zero glowing spots, zero flashes, and one calm entrance.
 */
const InstallPhoneMockup: React.FC = () => {
  const reduced = useReducedMotion() ?? false;

  return (
    <div
      className="relative mx-auto w-[196px] sm:w-[228px] md:w-[244px] aspect-[9/19.2] select-none"
      aria-hidden="true"
    >
      {/* Physical titanium side buttons */}
      <span className="absolute -left-[2.5px] top-[18%] w-[3px] h-[5%] rounded-l-sm bg-gradient-to-b from-[#D6D3CE] via-[#9E9B95] to-[#C2BEB8]" />
      <span className="absolute -left-[2.5px] top-[26%] w-[3px] h-[8.5%] rounded-l-sm bg-gradient-to-b from-[#D6D3CE] via-[#9E9B95] to-[#C2BEB8]" />
      <span className="absolute -left-[2.5px] top-[36.5%] w-[3px] h-[8.5%] rounded-l-sm bg-gradient-to-b from-[#D6D3CE] via-[#9E9B95] to-[#C2BEB8]" />
      <span className="absolute -right-[2.5px] top-[28%] w-[3px] h-[12%] rounded-r-sm bg-gradient-to-b from-[#D6D3CE] via-[#9E9B95] to-[#C2BEB8]" />

      {/* Natural Titanium Outer Frame (fixed colors, never follows site theme) */}
      <div className="relative w-full h-full rounded-[2.7rem] p-[3px] bg-gradient-to-br from-[#DEDBD6] via-[#8F8B84] to-[#C9C5BE] shadow-[0_24px_48px_-14px_rgba(0,0,0,0.42)]">
        {/* Razor-thin obsidian bezel */}
        <div className="relative w-full h-full rounded-[2.52rem] bg-[#0B0B0D] p-[5px]">
          {/* Fixed Bright Daylight Aqua/Cobalt Glass Wallpaper */}
          <div className="relative w-full h-full rounded-[2.2rem] overflow-hidden bg-[#C7ECF0]">
            {/* Sculpted abstract curved wallpaper echoing reference screenshot */}
            <svg
              viewBox="0 0 240 512"
              preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 w-full h-full block"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="wp-base" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#9BDDE3" />
                  <stop offset="48%" stopColor="#E6F1F5" />
                  <stop offset="100%" stopColor="#46A6DF" />
                </linearGradient>
                <linearGradient id="wp-cobalt" x1="0.2" y1="0" x2="0.8" y2="1">
                  <stop offset="0%" stopColor="#1B56BE" />
                  <stop offset="60%" stopColor="#0C2C85" />
                  <stop offset="100%" stopColor="#0A3A9B" />
                </linearGradient>
                <linearGradient id="wp-aqua" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#B8F0E5" />
                  <stop offset="55%" stopColor="#7FD3D2" />
                  <stop offset="100%" stopColor="#48B7CE" />
                </linearGradient>
                <linearGradient id="wp-bottom" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#73CEE6" />
                  <stop offset="55%" stopColor="#3B82DC" />
                  <stop offset="100%" stopColor="#1345B0" />
                </linearGradient>
              </defs>
              <rect width="240" height="512" fill="url(#wp-base)" />
              <ellipse cx="205" cy="95" rx="125" ry="155" fill="url(#wp-cobalt)" />
              <path d="M-20 185C55 215 128 295 162 435C110 475 28 495 -20 480Z" fill="url(#wp-aqua)" />
              <path d="M88 512C122 392 178 308 260 250V512H88Z" fill="url(#wp-bottom)" />
              <path d="M90 422L218 282" stroke="#D5F4FF" strokeWidth="1.4" opacity="0.65" />
            </svg>

            {/* Status Bar + Dynamic Island */}
            <div className="relative z-20 flex items-center justify-between px-4 pt-2.5">
              <span className="text-[9px] sm:text-[10px] font-semibold text-white tabular-nums tracking-tight [text-shadow:0_1px_2px_rgba(0,0,0,0.2)]">
                9:41
              </span>
              <span className="absolute left-1/2 top-2 -translate-x-1/2 w-[54px] sm:w-[62px] h-[15px] sm:h-[17px] rounded-full bg-[#09090B] flex items-center justify-end pr-2">
                <span className="w-[5px] h-[5px] rounded-full bg-[#1C2C4E] ring-1 ring-white/10" />
              </span>
              <div className="flex items-center gap-1 text-white">
                <svg viewBox="0 0 14 10" className="w-[10px] h-[7.5px]" fill="currentColor">
                  <rect x="0" y="6.5" width="2.2" height="3.5" rx="0.6" />
                  <rect x="3.6" y="4.5" width="2.2" height="5.5" rx="0.6" />
                  <rect x="7.2" y="2.5" width="2.2" height="7.5" rx="0.6" />
                  <rect x="10.8" y="0.5" width="2.2" height="9.5" rx="0.6" />
                </svg>
                <svg viewBox="0 0 20 10" className="w-[14px] h-[7.5px]" fill="none">
                  <rect x="0.6" y="0.8" width="16" height="8.4" rx="2.2" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
                  <rect x="2.2" y="2.3" width="12.2" height="5.4" rx="1.1" fill="currentColor" />
                  <rect x="17.8" y="3.2" width="1.6" height="3.6" rx="0.6" fill="currentColor" opacity="0.8" />
                </svg>
              </div>
            </div>

            {/* 4x4 Authentic Daylight App Icon Grid */}
            <div className="relative z-10 px-3 sm:px-3.5 pt-4 sm:pt-5 grid grid-cols-4 gap-x-2.5 sm:gap-x-3 gap-y-2.5 sm:gap-y-3.5">
              <HomeIcon label="FaceTime"><VideoCallGlyph /></HomeIcon>
              <HomeIcon label="Calendar"><CalendarGlyph /></HomeIcon>
              <HomeIcon label="Photos"><PhotosGlyph /></HomeIcon>
              <HomeIcon label="Camera"><CameraGlyph /></HomeIcon>

              <HomeIcon label="Mail"><MailGlyph /></HomeIcon>
              <HomeIcon label="Notes"><NotesGlyph /></HomeIcon>
              <HomeIcon label="Reminders"><RemindersGlyph /></HomeIcon>
              <HomeIcon label="Clock"><ClockGlyph /></HomeIcon>

              <HomeIcon label="News"><NewsGlyph /></HomeIcon>
              <HomeIcon label="Video"><MediaGlyph /></HomeIcon>
              <HomeIcon label="Podcasts"><PodcastsGlyph /></HomeIcon>
              <HomeIcon label="Apps"><AppsGlyph /></HomeIcon>

              <HomeIcon label="Maps"><MapsGlyph /></HomeIcon>
              <HomeIcon label="Health"><HealthGlyph /></HomeIcon>
              <HomeIcon label="Wallet"><WalletGlyph /></HomeIcon>

              {/* Hero Everything Beauty App Icon — physical looping spring bounce anchored cleanly above its label */}
              <div className="flex flex-col items-center gap-[3px] min-w-0">
                <motion.div
                  animate={
                    reduced
                      ? undefined
                      : {
                          y: [0, 1.2, -8.5, 0.8, -3.5, 0.4, 0],
                          scaleX: [1, 1.06, 0.94, 1.05, 0.97, 1.02, 1],
                          scaleY: [1, 0.93, 1.07, 0.95, 1.04, 0.98, 1],
                          rotate: [0, 0, -2.5, 1.2, -0.8, 0, 0],
                        }
                  }
                  transition={
                    reduced
                      ? undefined
                      : {
                          duration: 1.05,
                          repeat: Infinity,
                          repeatDelay: 1.8,
                          times: [0, 0.14, 0.34, 0.5, 0.68, 0.84, 1],
                          ease: 'easeInOut',
                        }
                  }
                  style={{ transformOrigin: '50% 100%' }}
                  className="relative z-10 w-full aspect-square rounded-[22%] overflow-hidden shadow-[0_4px_12px_rgba(238,47,98,0.42)] ring-1 ring-inset ring-white/30 shrink-0 will-change-transform"
                >
                  <img
                    src="/android-chrome-192x192.png"
                    alt="Everything Beauty app icon"
                    width={192}
                    height={192}
                    className="w-full h-full object-cover block"
                  />
                </motion.div>
                <span className="text-[5.8px] sm:text-[7px] font-semibold leading-none tracking-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.45)] whitespace-nowrap">
                  Everything
                </span>
              </div>
            </div>

            {/* Subtle Page Indicator + Frosted Liquid Glass Dock */}
            <div className="absolute inset-x-0 bottom-0 z-20 px-2.5 sm:px-3 pb-2.5 sm:pb-3 flex flex-col items-center gap-2.5 sm:gap-3">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/25 backdrop-blur-md border border-white/35 shadow-[0_2px_8px_rgba(12,35,64,0.12)]">
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                <span className="w-1.5 h-1.5 rounded-full bg-white/50" />
                <span className="w-1.5 h-1.5 rounded-full bg-white/50" />
              </div>

              <div className="w-full rounded-[1.25rem] sm:rounded-[1.45rem] bg-white/25 backdrop-blur-xl border border-white/40 px-2.5 sm:px-3 py-2 sm:py-2.5 grid grid-cols-4 gap-2 sm:gap-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_20px_-6px_rgba(12,35,64,0.28)]">
                <div className="aspect-square rounded-[22%] overflow-hidden shadow-sm"><PhoneDockGlyph /></div>
                <div className="aspect-square rounded-[22%] overflow-hidden shadow-sm"><BrowserDockGlyph /></div>
                <div className="aspect-square rounded-[22%] overflow-hidden shadow-sm"><MessagesDockGlyph /></div>
                <div className="aspect-square rounded-[22%] overflow-hidden shadow-sm"><MusicDockGlyph /></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const BENEFITS: ReadonlyArray<{ id: string; icon: React.ReactNode; text: string }> = [
  { id: 'b1', icon: <Zap className="w-4 h-4" />, text: 'Opens in one tap from your home screen' },
  { id: 'b2', icon: <Maximize2 className="w-4 h-4" />, text: 'Full screen, no browser bars' },
  { id: 'b3', icon: <Bell className="w-4 h-4" />, text: 'Keeps your bookings and chats close' },
];

/**
 * Quiet "Add to your home screen" band for the guest homepage.
 * Uses fixed natural-titanium daylight phone colors unaffected by light/dark theme toggle,
 * calm scroll-once entrance (no looping AI flashes/spots), and the app's existing install flow.
 */
const InstallAppSection: React.FC = () => {
  const { isInstalled } = usePwaInstall();
  const reduced = useReducedMotion() ?? false;

  if (isInstalled) return null;

  return (
    <section
      aria-labelledby="install-app-heading"
      className="relative overflow-hidden bg-brand-surface dark:bg-[#0D0D0D] py-12 sm:py-16 md:py-20"
    >
      {/* Supplied halftone grain texture blended smoothly into surrounding sections */}
      <div className="absolute inset-0 pointer-events-none z-0">
        <div
          className="w-full h-full bg-cover bg-left-bottom opacity-[0.4] dark:opacity-[0.18] dark:invert mix-blend-multiply dark:mix-blend-screen"
          style={{ backgroundImage: 'url(/images/install-texture.jpg)' }}
        />
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-brand-surface/75 via-brand-surface/20 to-transparent dark:from-[#0D0D0D] dark:via-[#0D0D0D]/55 dark:to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-brand-surface via-brand-surface/65 to-transparent dark:from-[#0D0D0D] dark:via-[#0D0D0D]/60 dark:to-transparent" />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 items-center">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.5, ease: EASE }}
            className="md:col-span-7 min-w-0 text-center md:text-left order-2 md:order-1"
          >
            <h2
              id="install-app-heading"
              className="text-2xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-[#191521] dark:text-white"
            >
              Keep beauty one tap away,{' '}
              <span className="font-editorial font-normal text-brand-primary dark:text-brand-accent">
                right on your home screen.
              </span>
            </h2>
            <p className="mt-3.5 text-sm sm:text-base text-[#4E475C] dark:text-[#B0B0B0] max-w-xl mx-auto md:mx-0 leading-relaxed">
              Add Everything Beauty to your phone in seconds. It opens full screen like a regular app, skips the app store download, and updates automatically.
            </p>

            <ul className="mt-5 space-y-2 inline-block text-left">
              {BENEFITS.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-3 text-sm font-medium text-[#2A2436] dark:text-[#D5D0E2]"
                >
                  <span className="text-brand-interactive dark:text-brand-accent shrink-0">{item.icon}</span>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-col items-center md:items-start gap-2">
              <motion.button
                type="button"
                whileTap={reduced ? undefined : { scale: 0.96 }}
                onClick={openInstallAppSheet}
                className="min-h-[48px] px-7 py-3 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_12px_28px_-8px_rgba(108,53,166,0.5)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0D0D]"
              >
                <Download className="w-4 h-4" />
                <span>Add to Home Screen</span>
              </motion.button>
              <p className="text-xs text-[#6E677D] dark:text-[#9690A6]">
                Works on iPhone Safari and Android Chrome.
              </p>
            </div>
          </motion.div>

          <motion.div
            initial={reduced ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, ease: EASE, delay: 0.06 }}
            className="md:col-span-5 order-1 md:order-2 flex justify-center py-2"
          >
            <InstallPhoneMockup />
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default InstallAppSection;
