import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useSpring, useReducedMotion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  ArrowDown,
  BadgeCheck,
  Check,
  ChevronDown,
  Clock,
  Lock,
  MapPin,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  Star,
  Volume2,
  VolumeX,
  KeyRound,
  UserCheck,
  Sun,
} from 'lucide-react';
import { ParallaxLayer } from '../components/motion/MotionPrimitives';
import {
  calculateDynamicBookingFee,
  DEFAULT_BOOKING_FEE,
} from '../services/platformSettingsService';

const INITIAL_AUDIO_VOLUME = 0.15;
const DEMO_SERVICE_PRICE_NGN = 28000;
const DEMO_FEE_BREAKDOWN = calculateDynamicBookingFee(DEMO_SERVICE_PRICE_NGN, DEFAULT_BOOKING_FEE);

interface JourneyStep {
  num: string;
  phase: string;
  title: string;
  accentWord: string;
  body: string;
  detail: string;
  screenId: 'browse' | 'schedule' | 'escrow' | 'arrival' | 'glam' | 'code';
}

const JOURNEY_STEPS: readonly JourneyStep[] = [
  {
    num: '01',
    phase: 'Discover',
    title: 'Find a look you love, with',
    accentWord: 'real work and upfront prices.',
    body: 'Browse verified Lagos and Ibadan Beauty Agents by hair, makeup, wigs, nails, or barbing. Every listing shows real photos and videos of their actual work, how long it takes, and the exact Naira price before you tap a button.',
    detail: 'No "DM for price" runaround. What you see is what you book.',
    screenId: 'browse',
  },
  {
    num: '02',
    phase: 'Schedule',
    title: 'Pick your slot and doorstep',
    accentWord: 'in under a minute.',
    body: 'Choose your date, pick a safe daylight slot between 8:00 AM and 6:00 PM, and tag your address type — home, gated estate, or hotel. Everything stays tidy in one place.',
    detail: 'Your exact street address and phone stay private until your Beauty Agent accepts.',
    screenId: 'schedule',
  },
  {
    num: '03',
    phase: 'Escrow',
    title: 'Pay safely — your money stays',
    accentWord: 'held in protected escrow.',
    body: 'When you tap Book and pay via Paystack, your money does not go straight into a stranger’s pocket. It sits safely inside protected escrow so both you and your Beauty Agent are covered from minute one.',
    detail: 'If your Beauty Agent declines or cannot make it, your refund unlocks right away.',
    screenId: 'escrow',
  },
  {
    num: '04',
    phase: 'Confirm & Arrive',
    title: 'Your Beauty Agent accepts and',
    accentWord: 'checks in at your door.',
    body: 'The moment payment clears, your Beauty Agent receives a clear paid-booking alert showing their fee is held for them. Once they confirm, they head over and tap "I Have Arrived" at your doorstep so we know your visit has started.',
    detail: 'No guessing if someone is actually on the way — every milestone is time-stamped.',
    screenId: 'arrival',
  },
  {
    num: '05',
    phase: 'The Session',
    title: 'Sit back and enjoy your visit',
    accentWord: 'with quiet peace of mind.',
    body: 'Enjoy salon-grade beauty right where you feel most comfortable. In-app chat keeps communication clean, and our discreet Safety SOS is one tap away during every active visit for both customers and Beauty Agents.',
    detail: 'Every live visit is monitored until safely closed.',
    screenId: 'glam',
  },
  {
    num: '06',
    phase: 'Complete',
    title: 'Love your look? Share your',
    accentWord: '4-digit completion code.',
    body: 'Only after your hair, makeup, nails, or cut is finished and you are genuinely happy do you give your Beauty Agent your 4-digit code. Entering that code closes the session and starts their payout countdown from escrow.',
    detail: 'Never share your code before your appointment is finished.',
    screenId: 'code',
  },
];

/**
 * Sleek realistic iPhone device frame showcasing authentic Everything Beauty UI snapshots.
 */
const IPhoneShowcaseFrame: React.FC<{ screenId: JourneyStep['screenId'] }> = ({ screenId }) => {
  const [feeExpanded, setFeeExpanded] = useState(false);

  return (
    <div className="relative mx-auto w-full max-w-[278px] sm:max-w-[304px] select-none">
      {/* Soft ambient depth behind phone — understated, never loud */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[3.25rem] bg-gradient-to-b from-brand-interactive/12 via-amber-500/8 to-transparent dark:from-brand-interactive/20 dark:via-amber-400/10 blur-2xl"
      />

      {/* Titanium / Graphite Outer Frame */}
      <div className="relative rounded-[2.75rem] p-[9px] bg-[#1C1B20] dark:bg-[#232229] shadow-[0_24px_60px_-15px_rgba(24,10,40,0.32)] dark:shadow-[0_28px_70px_-15px_rgba(0,0,0,0.75)] ring-1 ring-black/15 dark:ring-white/15">
        {/* Subtle side hardware buttons */}
        <div aria-hidden="true" className="hidden sm:block absolute -left-[3px] top-24 w-[3px] h-7 rounded-l bg-[#2F2E36]" />
        <div aria-hidden="true" className="hidden sm:block absolute -left-[3px] top-36 w-[3px] h-11 rounded-l bg-[#2F2E36]" />
        <div aria-hidden="true" className="hidden sm:block absolute -right-[3px] top-32 w-[3px] h-14 rounded-r bg-[#2F2E36]" />

        {/* Inner Glass Screen */}
        <div className="relative rounded-[2.2rem] overflow-hidden bg-[#FDFBFF] dark:bg-[#101013] text-[#1A1A1A] dark:text-white">
          {/* Status Bar + Dynamic Island */}
          <div className="relative flex items-center justify-between px-5 pt-3 pb-2 text-[10px] font-semibold tracking-tight text-[#1A1A1A]/80 dark:text-white/80">
            <span className="tabular-nums">9:41</span>
            <div
              aria-hidden="true"
              className="w-[74px] h-[20px] rounded-full bg-[#0B0B0D] flex items-center justify-end pr-2"
            >
              <span className="w-2 h-2 rounded-full bg-[#1C1D24] ring-1 ring-white/10" />
            </div>
            <div className="flex items-center gap-1">
              <span className="w-3 h-1.5 rounded-[2px] border border-current/50 relative inline-flex items-center p-[1px]">
                <span className="w-full h-full bg-current rounded-[1px]" />
              </span>
            </div>
          </div>

          {/* Screen Body */}
          <div className="px-3.5 pb-4 pt-1 min-h-[372px] flex flex-col justify-between">
            {screenId === 'browse' && (
              <div className="space-y-2.5">
                {/* Beauty Agent header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src="/images/about-hero-glam.jpg"
                      alt="Tola Adebayo"
                      className="w-7 h-7 rounded-full aspect-square object-cover shrink-0 ring-1 ring-brand-interactive/30"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] font-bold truncate">Tola Adebayo</span>
                        <BadgeCheck className="w-3.5 h-3.5 shrink-0" fill="#1D9BF0" stroke="#FFFFFF" strokeWidth={2} />
                      </div>
                      <span className="block text-[9px] text-[#6C757D] dark:text-[#9A9A9A] truncate">
                        Lekki Phase 1, Lagos
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 text-[10px] font-bold text-amber-500 shrink-0">
                    <Star className="w-3 h-3 fill-current" />
                    <span>4.9</span>
                  </div>
                </div>

                {/* Tall 3:4 Portrait Service Media Snapshot */}
                <div className="relative rounded-2xl overflow-hidden aspect-[3/4] bg-black/5">
                  <img
                    src="/images/about-knotless-braids.jpg"
                    alt="Waist-length knotless braids"
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Title, price & CTA */}
                <div className="space-y-2 pt-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-bold leading-snug truncate">Medium Knotless Braids</p>
                    <span className="text-[11px] font-bold text-brand-interactive dark:text-brand-accent shrink-0">
                      ₦28,000
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-[#6C757D] dark:text-[#9A9A9A]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-amber-500" />
                      2 hrs 30 mins
                    </span>
                    <span>·</span>
                    <span>Doorstep visit</span>
                  </div>
                  <div className="w-full py-2.5 rounded-full bg-brand-interactive text-white text-[11px] font-bold text-center">
                    Book Now
                  </div>
                </div>
              </div>
            )}

            {screenId === 'schedule' && (
              <div className="space-y-3.5 pt-1">
                <div>
                  <p className="text-[10px] font-semibold text-brand-interactive dark:text-brand-accent">
                    Step 2 of 4
                  </p>
                  <p className="text-sm font-bold leading-snug mt-0.5">Pick your time & doorstep</p>
                </div>

                {/* Date row */}
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  {[
                    { day: 'Fri', num: '21', active: false },
                    { day: 'Sat', num: '22', active: true },
                    { day: 'Sun', num: '23', active: false },
                    { day: 'Mon', num: '24', active: false },
                  ].map((d) => (
                    <div
                      key={d.num}
                      className={`py-2 rounded-xl text-[10px] ${d.active
                        ? 'bg-brand-interactive text-white font-bold'
                        : 'bg-black/[0.04] dark:bg-white/[0.05] text-[#6C757D] dark:text-[#A0A0A0]'
                        }`}
                    >
                      <span className="block opacity-80">{d.day}</span>
                      <span className="text-xs font-bold">{d.num}</span>
                    </div>
                  ))}
                </div>

                {/* Daylight slots */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] text-[#6C757D] dark:text-[#A0A0A0]">
                    <span className="font-semibold text-[#1A1A1A] dark:text-white">Daylight slot</span>
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                      <Sun className="w-3 h-3" /> 8 AM – 6 PM
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[10px] font-semibold text-center">
                    <div className="py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05]">9:00 AM</div>
                    <div className="py-2 rounded-xl bg-brand-interactive text-white">10:30 AM</div>
                    <div className="py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05]">1:00 PM</div>
                  </div>
                </div>

                {/* Address & tag */}
                <div className="space-y-1.5 pt-1 border-t border-black/[0.07] dark:border-white/[0.08]">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#6C757D] dark:text-[#9A9A9A]">Address type</span>
                    <span className="font-semibold text-brand-interactive dark:text-brand-accent">Gated Estate</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-medium">
                    <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                    <span className="truncate">Admiralty Way, Lekki Phase 1</span>
                  </div>
                </div>

                <div className="w-full py-2.5 rounded-full bg-brand-interactive text-white text-[11px] font-bold text-center">
                  Continue to Payment
                </div>
              </div>
            )}

            {screenId === 'escrow' && (
              <div className="space-y-3.5 pt-1">
                <div>
                  <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Protected escrow hold
                  </p>
                  <p className="text-sm font-bold leading-snug mt-0.5">Protected checkout</p>
                </div>

                {/* Dynamic Price Breakdown matching live Booking checkout (tap Service fee to expand) */}
                <div className="divide-y divide-black/[0.07] dark:divide-white/[0.08] text-[11px]">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[#6C757D] dark:text-[#9A9A9A]">Medium Knotless Braids</span>
                    <span className="font-semibold tabular-nums">
                      ₦{DEMO_FEE_BREAKDOWN.servicePriceNgn.toLocaleString()}
                    </span>
                  </div>
                  <div className="py-2">
                    <button
                      type="button"
                      onClick={() => setFeeExpanded((prev) => !prev)}
                      aria-expanded={feeExpanded}
                      className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
                    >
                      <span className="inline-flex items-center gap-1 text-[#6C757D] dark:text-[#9A9A9A] underline decoration-dotted underline-offset-4 group-hover:text-brand-interactive dark:group-hover:text-brand-accent transition-colors">
                        <span>Service fee</span>
                        <ChevronDown
                          className={`w-3 h-3 transition-transform duration-200 ${feeExpanded ? 'rotate-180' : ''}`}
                        />
                      </span>
                      <span className="font-semibold tabular-nums">
                        ₦{DEMO_FEE_BREAKDOWN.totalFeeNgn.toLocaleString()}
                      </span>
                    </button>

                    <AnimatePresence initial={false}>
                      {feeExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="mt-2 pt-2 border-t border-dashed border-black/[0.08] dark:border-white/[0.1] space-y-1 text-[10px] text-[#6C757D] dark:text-[#9A9A9A]">
                            <div className="flex items-center justify-between">
                              <span>Travel &amp; arrival</span>
                              <span className="tabular-nums">₦{DEMO_FEE_BREAKDOWN.travelFeeNgn.toLocaleString()}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Hygiene &amp; kit cover</span>
                              <span className="tabular-nums">₦{DEMO_FEE_BREAKDOWN.sanitationFeeNgn.toLocaleString()}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Platform &amp; escrow cover</span>
                              <span className="tabular-nums">₦{DEMO_FEE_BREAKDOWN.serviceFeeNgn.toLocaleString()}</span>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  <div className="py-2.5 flex items-center justify-between text-xs font-bold">
                    <span>Total protected</span>
                    <span className="text-brand-interactive dark:text-brand-accent tabular-nums">
                      ₦{DEMO_FEE_BREAKDOWN.grandTotalNgn.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Escrow reassurance */}
                <div className="border-l-2 border-emerald-500 pl-2.5 py-0.5 space-y-1">
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    Held safely via Paystack Escrow
                  </p>
                  <p className="text-[10px] text-[#6C757D] dark:text-[#A0A0A0] leading-relaxed">
                    Your Beauty Agent is not paid upfront. Funds release only when you share your 4-digit completion code.
                  </p>
                </div>

                <div className="w-full py-2.5 rounded-full bg-brand-interactive text-white text-[11px] font-bold text-center">
                  Pay ₦{DEMO_FEE_BREAKDOWN.grandTotalNgn.toLocaleString()} Safely
                </div>
              </div>
            )}

            {screenId === 'arrival' && (
              <div className="space-y-3.5 pt-1">
                <div>
                  <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    Live visit update
                  </p>
                  <p className="text-sm font-bold leading-snug mt-0.5">Your beauty agent has arrived</p>
                </div>

                {/* Arrival image */}
                <div className="relative rounded-2xl overflow-hidden aspect-[16/10] bg-black/5">
                  <img
                    src="/images/about-doorstep-arrival.jpg"
                    alt="Beauty Agent arriving at customer doorstep"
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Timeline progress matching CustomerDashboard order */}
                <div className="space-y-2 text-[10px]">
                  {[
                    { label: 'Paid & held in escrow', time: '9:14 AM', done: true },
                    { label: 'Tola confirmed your slot', time: '9:18 AM', done: true },
                    { label: 'Arrived at your doorstep', time: '10:26 AM', done: true, current: true },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${row.current
                            ? 'bg-emerald-500 text-white'
                            : 'bg-brand-interactive/15 text-brand-interactive dark:text-brand-accent'
                            }`}
                        >
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                        <span className={`truncate ${row.current ? 'font-bold' : 'text-[#6C757D] dark:text-[#A0A0A0]'}`}>
                          {row.label}
                        </span>
                      </div>
                      <span className="tabular-nums text-[9px] text-[#6C757D] dark:text-[#8E8E8E] shrink-0">
                        {row.time}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {screenId === 'glam' && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Session underway
                    </p>
                    <p className="text-sm font-bold leading-snug">Getting glammed</p>
                  </div>
                  <span className="text-[10px] font-semibold text-[#6C757D] dark:text-[#A0A0A0] tabular-nums">
                    Est. 1:00 PM
                  </span>
                </div>

                <div className="relative rounded-2xl overflow-hidden aspect-[3/4] bg-black/5">
                  <img
                    src="/images/about-hero-glam.jpg"
                    alt="Soft glam finish"
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Clean 2-action footer (max 2 buttons per row) */}
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <div className="py-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-[10px] font-bold flex items-center justify-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                    <span>In-App Chat</span>
                  </div>
                  <div className="py-2 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 text-[10px] font-bold flex items-center justify-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Safety SOS</span>
                  </div>
                </div>
              </div>
            )}

            {screenId === 'code' && (
              <div className="space-y-3.5 pt-1">
                <div>
                  <p className="text-[10px] font-semibold text-brand-interactive dark:text-brand-accent flex items-center gap-1">
                    <KeyRound className="w-3 h-3" /> Final step
                  </p>
                  <p className="text-sm font-bold leading-snug mt-0.5">Your completion code</p>
                </div>

                <p className="text-[11px] text-[#6C757D] dark:text-[#A0A0A0] leading-relaxed">
                  Only share these 4 digits with Tola once your appointment is completely done and you love the finish.
                </p>

                {/* Crisp 4-digit boxes */}
                <div className="grid grid-cols-4 gap-2 py-1">
                  {['4', '8', '2', '9'].map((digit, i) => (
                    <div
                      key={i}
                      className="h-12 rounded-xl bg-brand-surface dark:bg-[#1B1922] border border-brand-interactive/30 flex items-center justify-center text-lg font-extrabold tabular-nums text-brand-primary dark:text-white"
                    >
                      {digit}
                    </div>
                  ))}
                </div>

                <div className="border-l-2 border-emerald-500 pl-2.5 py-0.5 space-y-0.5">
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 stroke-[3]" /> Session closed smoothly
                  </p>
                  <p className="text-[10px] text-[#6C757D] dark:text-[#A0A0A0]">
                    Escrow payout starts its 2-hour release window to your beauty agent.
                  </p>
                </div>
              </div>
            )}

            {/* Home Indicator */}
            <div aria-hidden="true" className="pt-3 flex justify-center">
              <div className="w-24 h-1 rounded-full bg-black/15 dark:bg-white/20" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const HowItWorks: React.FC = () => {
  const prefersReduced = useReducedMotion() ?? false;
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeRafRef = useRef<number | null>(null);
  const userMutedRef = useRef(false);
  const audioBlockedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);

  // Smooth scroll progress for the vertical timeline spine
  const { scrollYProgress } = useScroll({
    target: timelineRef,
    offset: ['start 70%', 'end 80%'],
  });
  const spineScaleY = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 26,
    restDelta: 0.001,
  });

  // Gentle volume fade helper (0 -> 0.15 so audio never jolts anyone's ears)
  const fadeInAudio = (el: HTMLAudioElement, target = INITIAL_AUDIO_VOLUME): void => {
    if (fadeRafRef.current) cancelAnimationFrame(fadeRafRef.current);
    el.volume = 0;
    const start = performance.now();
    const duration = 650;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      el.volume = Number((t * target).toFixed(3));
      if (t < 1 && !el.paused) {
        fadeRafRef.current = requestAnimationFrame(tick);
      }
    };
    fadeRafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    window.scrollTo(0, 0);
    const el = audioRef.current;
    if (!el) return;

    el.volume = INITIAL_AUDIO_VOLUME;
    let active = true;

    const tryStart = async () => {
      if (!active || userMutedRef.current) return;
      try {
        el.volume = 0;
        await el.play();
        if (!active) {
          el.pause();
          return;
        }
        fadeInAudio(el, INITIAL_AUDIO_VOLUME);
        setIsPlaying(true);
        audioBlockedRef.current = false;
        setAudioBlocked(false);
      } catch {
        // Browser autoplay policy requires first gesture — arm silent one-time listener
        if (active) {
          setIsPlaying(false);
          audioBlockedRef.current = true;
          setAudioBlocked(true);
        }
      }
    };

    void tryStart();

    const unlockOnGesture = () => {
      if (!active || userMutedRef.current) return;
      if (el.paused) {
        void tryStart();
      }
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };

    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true });

    // Respect tab visibility — pause softly when switching tabs
    const handleVisibility = () => {
      if (document.hidden) {
        if (!el.paused) el.pause();
      } else if (!userMutedRef.current && !audioBlockedRef.current) {
        el.play()
          .then(() => {
            el.volume = INITIAL_AUDIO_VOLUME;
            setIsPlaying(true);
          })
          .catch(() => {
            setIsPlaying(false);
          });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      if (fadeRafRef.current) cancelAnimationFrame(fadeRafRef.current);
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      document.removeEventListener('visibilitychange', handleVisibility);
      el.pause();
      el.currentTime = 0;
    };
  }, []);

  const toggleAudio = async (): Promise<void> => {
    const el = audioRef.current;
    if (!el) return;

    if (!el.paused) {
      userMutedRef.current = true;
      el.pause();
      setIsPlaying(false);
      audioBlockedRef.current = false;
      setAudioBlocked(false);
      return;
    }

    userMutedRef.current = false;
    try {
      await el.play();
      fadeInAudio(el, INITIAL_AUDIO_VOLUME);
      setIsPlaying(true);
      audioBlockedRef.current = false;
      setAudioBlocked(false);
    } catch {
      setIsPlaying(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-background dark:bg-[#0D0D0D] text-[#1A1A1A] dark:text-white pt-24 sm:pt-28 pb-24 transition-colors duration-300 overflow-x-clip">
      {/* Ambient Background Audio (15% gentle loop, pauses cleanly on exit) */}
      <audio
        ref={audioRef}
        src="/audio/how-it-works-ambient.mp3"
        loop
        preload="auto"
        playsInline
      />

      {/* Discreet Floating Audio Control (Bottom-Left ABOVE mobile navbar, unified pill) */}
      <div className="fixed bottom-24 left-4 sm:bottom-8 sm:left-6 z-40">
        <motion.button
          type="button"
          onClick={toggleAudio}
          whileTap={prefersReduced ? undefined : { scale: 0.94 }}
          aria-label={isPlaying ? 'Mute ambient audio' : 'Play ambient audio'}
          title={isPlaying ? 'Mute background audio' : 'Play background audio'}
          className="min-h-[44px] px-3.5 rounded-full bg-white/95 dark:bg-[#18171F]/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.14] shadow-[0_8px_24px_rgba(25,18,38,0.14)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.5)] inline-flex items-center gap-2 text-[#191521] dark:text-white hover:border-brand-interactive transition-colors cursor-pointer"
        >
          {isPlaying ? (
            <Volume2 className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" />
          ) : (
            <VolumeX className="w-4 h-4 text-[#6C6578] dark:text-[#9A95A6] shrink-0" />
          )}
          <span className="text-xs font-semibold whitespace-nowrap">
            {isPlaying ? 'Sound On' : audioBlocked ? 'Play Audio' : 'Sound Off'}
          </span>
        </motion.button>
      </div>

      {/* 1. OPENING HERO */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-12 pb-16 sm:pb-24">
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-3xl"
        >
          <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-base sm:text-lg mb-4">
            how every booking stays protected
          </p>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-sans font-extrabold tracking-tight leading-[1.08] text-[#1A1A1A] dark:text-white mb-6">
            Beauty at your doorstep,{' '}
            <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
              without the guesswork.
            </span>
          </h1>

          <p className="text-base sm:text-xl text-[#5E566B] dark:text-[#B0AABF] leading-relaxed max-w-2xl mb-10">
            Whether you are booking bridal glam in Lekki or knotless braids in Bodija, here is the exact path every Everything Beauty appointment follows — from the moment you pick a look until you share your completion code.
          </p>

          <button
            type="button"
            onClick={() => {
              document.getElementById('the-walkthrough')?.scrollIntoView({
                behavior: prefersReduced ? 'auto' : 'smooth',
                block: 'start',
              });
            }}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#1A1A1A] dark:text-white border-b border-brand-interactive pb-1 hover:text-brand-interactive dark:hover:text-brand-accent transition-colors cursor-pointer"
          >
            <span>Follow the 6-step walkthrough</span>
            <ArrowDown className="w-4 h-4" />
          </button>
        </motion.div>
      </section>

      {/* 2. STORY ARC: THE PROBLEM -> THE COMMON ENEMY -> THE SOLUTION */}
      <section className="border-y border-black/[0.08] dark:border-white/[0.08] bg-brand-surface/55 dark:bg-[#121116]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 space-y-14 sm:space-y-16">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 lg:divide-x lg:divide-black/[0.08] dark:lg:divide-white/[0.08]">
            {/* Act 1: The Problem */}
            <motion.div
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.5 }}
              className="space-y-4"
            >
              <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-base">
                01 · the problem
              </p>
              <h2 className="text-2xl sm:text-3xl font-sans font-extrabold tracking-tight leading-snug">
                Booking beauty still feels like taking a chance on a stranger.
              </h2>
              <p className="text-sm sm:text-base text-[#5E566B] dark:text-[#A8A3B5] leading-relaxed">
                You scroll for an hour, send five DMs asking for rates, wait half a day for a reply, then get asked to send a deposit to a personal account — with no guarantee the person looks like their page, shows up on time, or honours the price you agreed on.
              </p>
            </motion.div>

            {/* Act 2: The Common Enemy */}
            <motion.div
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.5, delay: 0.08 }}
              className="space-y-4 lg:pl-14"
            >
              <p className="font-editorial text-rose-600 dark:text-rose-400 text-base">
                02 · what we are leaving behind
              </p>
              <h2 className="text-2xl sm:text-3xl font-sans font-extrabold tracking-tight leading-snug">
                Blind bank transfers and unverified DM bookings.
              </h2>
              <p className="text-sm sm:text-base text-[#5E566B] dark:text-[#A8A3B5] leading-relaxed">
                Informal bookings hurt everyone. Customers lose deposits when stylists cancel, while serious beauty agents waste hours chasing flaky leads or walking into unverified addresses with no safety net.
              </p>
            </motion.div>
          </div>

          {/* Act 3: The Solution */}
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.55 }}
            className="border-l-2 border-amber-500 pl-5 sm:pl-7 py-1 max-w-3xl space-y-3"
          >
            <p className="font-editorial text-brand-interactive dark:text-brand-accent text-base">
              03 · the solution — Everything Beauty
            </p>
            <h2 className="text-2xl sm:text-4xl font-sans font-extrabold tracking-tight leading-tight">
              One calm flow that protects both your money and your peace of mind.
            </h2>
            <p className="text-sm sm:text-base text-[#5E566B] dark:text-[#B0AABF] leading-relaxed">
              Every beauty agent is checked with ID and a guarantor, every Naira is held safely in third-party escrow until the work is done, and every visit is tracked from arrival to your 4-digit sign-off code.
            </p>
          </motion.div>
        </div>
      </section>

      {/* 3. SCROLL-DRIVEN STEP-BY-STEP TIMELINE + LIVE IPHONE MOCKUPS */}
      <section
        id="the-walkthrough"
        className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28"
      >
        <div className="max-w-2xl mb-16 sm:mb-24">
          <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-base sm:text-lg mb-3">
            step by step
          </p>
          <h2 className="text-3xl sm:text-5xl font-sans font-extrabold tracking-tight leading-tight">
            From first scroll to{' '}
            <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
              finished glam.
            </span>
          </h2>
        </div>

        {/* Timeline Wrapper */}
        <div ref={timelineRef} className="relative">
          {/* Desktop Center Track / Mobile Left Rail Track */}
          <div
            aria-hidden="true"
            className="absolute top-2 bottom-2 left-4 lg:left-1/2 lg:-translate-x-1/2 w-[2px] bg-black/[0.08] dark:bg-white/[0.1] rounded-full"
          />

          {/* Scroll-Animated Plum -> Gold -> Emerald Spine Fill */}
          <motion.div
            aria-hidden="true"
            style={{
              scaleY: prefersReduced ? 1 : spineScaleY,
              transformOrigin: 'top',
            }}
            className="absolute top-2 bottom-2 left-4 lg:left-1/2 lg:-translate-x-1/2 w-[2px] rounded-full bg-gradient-to-b from-brand-interactive via-amber-500 to-emerald-500"
          />

          {/* 6 Steps */}
          <div className="space-y-20 sm:space-y-28 lg:space-y-32">
            {JOURNEY_STEPS.map((step, index) => {
              const isReversedOnDesktop = index % 2 === 1;

              return (
                <div
                  key={step.num}
                  className="relative pl-10 sm:pl-12 lg:pl-0 lg:grid lg:grid-cols-2 lg:gap-20 items-center"
                >
                  {/* Milestone Node on the Spine */}
                  <motion.div
                    initial={prefersReduced ? { scale: 1 } : { scale: 0.7, opacity: 0.4 }}
                    whileInView={{ scale: 1, opacity: 1 }}
                    viewport={{ once: true, amount: 0.5 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                    aria-hidden="true"
                    className="absolute left-4 top-2 lg:top-1/2 lg:left-1/2 -translate-x-1/2 lg:-translate-y-1/2 z-10 w-8 h-8 rounded-full bg-brand-background dark:bg-[#0D0D0D] border-2 border-brand-interactive dark:border-brand-accent flex items-center justify-center shadow-sm"
                  >
                    <span className="text-[11px] font-bold tabular-nums text-brand-interactive dark:text-brand-accent">
                      {step.num}
                    </span>
                  </motion.div>

                  {/* Delicate Horizontal Branch Line on Desktop Only */}
                  <div
                    aria-hidden="true"
                    className={`hidden lg:block absolute top-1/2 -translate-y-1/2 h-px w-8 bg-black/[0.12] dark:bg-white/[0.14] ${isReversedOnDesktop ? 'left-[calc(50%+16px)]' : 'right-[calc(50%+16px)]'
                      }`}
                  />

                  {/* Story Column */}
                  <motion.div
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 24 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.3 }}
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className={`space-y-4 mb-10 lg:mb-0 ${isReversedOnDesktop ? 'lg:order-2 lg:pl-6' : 'lg:order-1 lg:pr-6'
                      }`}
                  >
                    <div className="flex items-baseline gap-3">
                      <span className="font-display-tall text-4xl sm:text-5xl font-medium text-brand-interactive/35 dark:text-brand-accent/40 leading-none select-none">
                        {step.num}
                      </span>
                      <span className="text-sm font-semibold text-[#9E7614] dark:text-brand-gold-soft">
                        {step.phase}
                      </span>
                    </div>

                    <h3 className="text-2xl sm:text-3xl font-sans font-extrabold tracking-tight leading-snug text-[#1A1A1A] dark:text-white">
                      {step.title}{' '}
                      <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
                        {step.accentWord}
                      </span>
                    </h3>

                    <p className="text-sm sm:text-base text-[#5E566B] dark:text-[#A8A3B5] leading-relaxed">
                      {step.body}
                    </p>

                    <p className="text-xs sm:text-sm font-medium text-[#1A1A1A]/85 dark:text-white/85 border-l-2 border-amber-400 pl-3.5 py-0.5">
                      {step.detail}
                    </p>
                  </motion.div>

                  {/* iPhone Mockup Column — centered cleanly on 360px phones */}
                  <motion.div
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 28, scale: 0.96 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, amount: 0.25 }}
                    transition={{ type: 'spring', stiffness: 220, damping: 26 }}
                    className={`-ml-10 sm:-ml-12 lg:ml-0 ${isReversedOnDesktop ? 'lg:order-1 lg:pr-6' : 'lg:order-2 lg:pl-6'}`}
                  >
                    <ParallaxLayer distance={14}>
                      <IPhoneShowcaseFrame screenId={step.screenId} />
                    </ParallaxLayer>
                  </motion.div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. QUIET SAFETY GUARANTEES (Unboxed 3-Column Editorial Band) */}
      <section className="border-t border-black/[0.08] dark:border-white/[0.08] bg-brand-surface/40 dark:bg-[#111015]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-base mb-8">
            built-in safeguards on every visit
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-8">
            <div className="space-y-2.5">
              <ShieldCheck className="w-5 h-5 text-brand-interactive dark:text-brand-accent" />
              <h3 className="text-base font-bold">Automatic refund if declined</h3>
              <p className="text-sm text-[#5E566B] dark:text-[#A8A3B5] leading-relaxed">
                If a beauty agent cannot honour your booking, your funds unlock right back to you with our operations team notified immediately.
              </p>
            </div>
            <div className="space-y-2.5">
              <UserCheck className="w-5 h-5 text-amber-500" />
              <h3 className="text-base font-bold">ID & guarantor verified</h3>
              <p className="text-sm text-[#5E566B] dark:text-[#A8A3B5] leading-relaxed">
                Every verified beauty agent in Lagos and Ibadan completes government ID, live selfie, and guarantor review before appearing in the app.
              </p>
            </div>
            <div className="space-y-2.5">
              <Sun className="w-5 h-5 text-emerald-500" />
              <h3 className="text-base font-bold">Daylight hours & live SOS</h3>
              <p className="text-sm text-[#5E566B] dark:text-[#A8A3B5] leading-relaxed">
                Doorstep visits run between 8:00 AM and 6:00 PM with arrival check-ins and one-tap emergency support for both sides.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. CLOSING CTA (Max 2 Buttons) */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 sm:pt-24 text-center">
        <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-base sm:text-lg mb-3">
          ready when you are
        </p>
        <h2 className="text-3xl sm:text-5xl font-sans font-extrabold tracking-tight leading-tight mb-5">
          Book your next look with{' '}
          <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
            complete confidence.
          </span>
        </h2>
        <p className="text-sm sm:text-base text-[#5E566B] dark:text-[#A8A3B5] max-w-xl mx-auto mb-9 leading-relaxed">
          Explore verified Beauty Agents for hair, makeup, nails, wigs, and barbing across Lagos and Ibadan.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
          <Link
            to="/services?all=true"
            className="w-full sm:w-auto min-h-[52px] px-8 py-3.5 rounded-full bg-brand-interactive text-white font-bold text-sm sm:text-base shadow-[0_12px_28px_-8px_rgba(108,53,166,0.45)] hover:bg-[#5B2B8E] active:scale-95 transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <span>Book a Beauty Agent</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            to="/agents"
            className="w-full sm:w-auto min-h-[52px] px-7 py-3.5 rounded-full border border-black/12 dark:border-white/15 text-[#191521] dark:text-white font-bold text-sm sm:text-base hover:border-brand-interactive active:scale-95 transition-all inline-flex items-center justify-center whitespace-nowrap"
          >
            Meet Verified Beauty Agents
          </Link>
        </div>
      </section>
    </div>
  );
};

export default HowItWorks;
