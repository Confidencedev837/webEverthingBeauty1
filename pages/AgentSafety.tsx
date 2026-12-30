import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  Copy,
  Headphones,
  Mail,
  MessageCircle,
  Pause,
  PhoneCall,
  Play,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { prepareAuthRedirect } from '../services/navigationState';
import LoadingState from '../components/LoadingState';
import { useSnackbar } from '../components/Snackbar';
import { SafetyLottieIcon, SafetyLottieVariant } from '../components/safety/SafetyLottieIcon';

interface TopicNavLink {
  id: string;
  label: string;
}

const TOPIC_NAV: readonly TopicNavLink[] = [
  { id: 'account', label: 'Account & codes' },
  { id: 'payments', label: 'Safe payments' },
  { id: 'in-app', label: 'Using the app' },
  { id: 'visits', label: 'In-person visits' },
  { id: 'phrases', label: 'Calm phrases' },
  { id: 'signs', label: 'Scam signs' },
  { id: 'help', label: 'Reporting & help' },
];

interface CalmPhraseItem {
  id: string;
  situation: string;
  phrase: string;
}

const CALM_PHRASES: readonly CalmPhraseItem[] = [
  {
    id: 'off-platform-payment',
    situation: 'When someone asks to pay outside the app',
    phrase:
      'Everything Beauty handles all payments inside the app so both of us stay covered. Once it shows Paid there, I will gladly confirm.',
  },
  {
    id: 'rushing-extras',
    situation: 'When someone pushes for extra unbooked work or rushes the 4-digit code',
    phrase:
      'I want you to be completely happy with the finish first. Let us stick to what was booked, or we can arrange extras properly before starting.',
  },
  {
    id: 'rude-tone',
    situation: 'When a conversation turns impatient, rude, or loud',
    phrase:
      'I want to do great work for you, and I need us to keep things respectful. Let us take a short breather for a minute.',
  },
  {
    id: 'need-to-leave',
    situation: 'When behaviour feels pushy or threatening and you decide to stop',
    phrase:
      'I am not comfortable continuing this appointment, so I am packing up and heading out now. Everything Beauty Support will handle the booking from here.',
  },
];

interface SafetySectionProps {
  id: string;
  variant: SafetyLottieVariant;
  title: string;
  subtitle: string;
  paused: boolean;
  children: React.ReactNode;
}

const SafetySection: React.FC<SafetySectionProps> = ({
  id,
  variant,
  title,
  subtitle,
  paused,
  children,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const skipReveal = Boolean(prefersReducedMotion || paused);

  return (
    <motion.section
      id={id}
      initial={skipReveal ? { opacity: 1 } : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={skipReveal ? { duration: 0 } : { duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="scroll-mt-28 py-9 sm:py-11 border-t border-[#EFEAF6] dark:border-white/[0.08]"
    >
      <div className="flex items-start gap-3.5 sm:gap-4 mb-5">
        <SafetyLottieIcon variant={variant} size="sm" paused={paused} />
        <div className="min-w-0 pt-0.5">
          <h2 className="text-xl sm:text-2xl font-sans font-bold tracking-tight text-[#191521] dark:text-white leading-snug">
            {title}
          </h2>
          <p className="text-sm text-[#5E566B] dark:text-[#A49EB4] mt-1 leading-relaxed">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="sm:pl-16 space-y-4 text-sm sm:text-[15px] text-[#3B3547] dark:text-[#CFCAD8] leading-relaxed">
        {children}
      </div>
    </motion.section>
  );
};

/**
 * Private (signed-in members only: Beauty Agents, Customers, and Admins)
 * Beauty Agent Safety Centre.
 *
 * TODOs to confirm with founder before publishing any extra promises:
 * - TODO: Confirm whether official safety contact email should list `hello@everythingbeauty.app`
 *   (from Legal.tsx) alongside or instead of `Ebeautyuniversal@gmail.com` (from Contact.tsx & safety-sos).
 * - TODO: Confirm guaranteed human response time / callback procedure after an SOS or safety report
 *   before promising specific minutes/hours here.
 * - TODO: Confirm official dispute & account-suspension review timeline for reported incidents.
 */
const AgentSafety: React.FC = () => {
  const { user, role, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion();

  const [animationsPaused, setAnimationsPaused] = useState(false);
  const [copiedPhraseId, setCopiedPhraseId] = useState<string | null>(null);

  // Private route guard: signed-in users (Beauty Agents, Customers, Admins) only
  useEffect(() => {
    if (!authLoading && !user) {
      navigate(prepareAuthRedirect(`${location.pathname}${location.search}${location.hash}`), {
        replace: true,
      });
    }
  }, [authLoading, user, navigate, location.pathname, location.search, location.hash]);

  if (authLoading || !user) {
    return (
      <div className="min-h-[75vh] pt-28 flex items-center justify-center bg-brand-background dark:bg-[#0D0D0D]">
        <LoadingState message="Opening Beauty Agent Safety Centre..." />
      </div>
    );
  }

  const backHref =
    role === UserRole.AGENT
      ? '/agent/dashboard'
      : role === UserRole.ADMIN
        ? '/admin/dashboard'
        : '/dashboard';
  const backLabel = role === UserRole.AGENT ? 'Back to Studio' : 'Back to Dashboard';

  const handleCopyPhrase = async (item: CalmPhraseItem) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(item.phrase);
        setCopiedPhraseId(item.id);
        showSnackbar('Phrase copied to your clipboard.', 'success');
        window.setTimeout(() => {
          setCopiedPhraseId((prev) => (prev === item.id ? null : prev));
        }, 2200);
      } else {
        showSnackbar('Copy is unavailable in this browser. You can highlight the text directly.', 'info');
      }
    } catch {
      showSnackbar('Could not copy that phrase right now. You can highlight the text directly.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-brand-background dark:bg-[#0D0D0D] text-[#191521] dark:text-white pt-24 sm:pt-28 pb-20 sm:pb-24 min-w-0 overflow-x-clip">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Utility Row: Contextual Back Link + WCAG 2.2.2 Pause/Play Toggle */}
        <div className="flex items-center justify-between gap-3 mb-8 sm:mb-10">
          <Link
            to={backHref}
            className="min-h-[44px] px-3.5 -ml-3.5 inline-flex items-center gap-2 rounded-full text-sm font-semibold text-[#5E566B] dark:text-[#B0AABF] hover:text-brand-interactive dark:hover:text-brand-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-interactive transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>

          {!prefersReducedMotion && (
            <button
              type="button"
              onClick={() => setAnimationsPaused((prev) => !prev)}
              className="min-h-[44px] px-3.5 inline-flex items-center gap-1.5 rounded-full text-xs font-semibold text-[#5E566B] dark:text-[#A49EB4] hover:text-[#191521] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-interactive cursor-pointer transition-colors"
            >
              {animationsPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Play animations</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Pause animations</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Calm Minimalist Hero */}
        <header className="pb-8 sm:pb-10">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-7">
            <SafetyLottieIcon variant="hero" size="lg" paused={animationsPaused} />
            <div className="min-w-0 space-y-3">
              <p className="font-editorial text-base text-brand-interactive dark:text-brand-accent">
                Beauty Agent Safety Centre
              </p>
              <h1 className="text-3xl sm:text-4xl font-sans font-extrabold tracking-tight leading-[1.14] text-[#191521] dark:text-white">
                Work with calm,{' '}
                <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
                  clear confidence.
                </span>
              </h1>
              <p className="text-sm sm:text-base text-[#5E566B] dark:text-[#B0AABF] leading-relaxed">
                Most bookings are warm, smooth, and respectful. This short guide keeps your everyday
                habits and built-in tools in one place — and reminds you that if anything ever feels
                uncomfortable, you can pause or leave at any time.
              </p>
            </div>
          </div>

          {/* Quick Jump Navigation */}
          <nav
            aria-label="Safety guide sections"
            className="mt-8 pt-5 border-t border-[#EFEAF6] dark:border-white/[0.08]"
          >
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs sm:text-sm font-semibold">
              {TOPIC_NAV.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="inline-flex items-center min-h-[36px] text-[#5E566B] dark:text-[#B0AABF] hover:text-brand-interactive dark:hover:text-brand-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-interactive rounded"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        {/* 1. Account, passwords, PINs & codes */}
        <SafetySection
          id="account"
          variant="account"
          title="Protecting your account, password, and codes"
          subtitle="Simple habits that keep your studio account and payouts strictly yours."
          paused={animationsPaused}
        >
          <ul className="space-y-3 list-disc pl-5 marker:text-brand-interactive/60 dark:marker:text-brand-accent/60">
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Keep your password and sign-in private:
              </strong>{' '}
              Never share your Everything Beauty password, password-reset email link, or Google
              account login with anyone — including anyone claiming to be from support. If you ever
              think someone saw your password, change it right away from{' '}
              <Link
                to="/reset-password"
                className="font-semibold text-brand-interactive dark:text-brand-accent underline underline-offset-4"
              >
                Reset Password
              </Link>
              .
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Wait until the service is done for the 4-digit completion code:
              </strong>{' '}
              When you tap <em>Service Completed — Request Code</em>, the 4-digit code goes only to
              the customer. Enter it once the service is finished so your visit closes cleanly and
              your payout countdown begins.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Built-in payout account protection:
              </strong>{' '}
              New Beauty Agent accounts wait 20 days before adding payout bank details, and bank
              detail changes carry a 14-day cooldown. Those holds are there to stop anyone from
              quietly swapping your payout bank account.
            </li>
          </ul>
        </SafetySection>

        {/* 2. Safe payments */}
        <SafetySection
          id="payments"
          variant="payments"
          title="Safe payments, screenshots, and bank alerts"
          subtitle="Let the app confirm payment for you so you never have to guess."
          paused={animationsPaused}
        >
          <ul className="space-y-3 list-disc pl-5 marker:text-emerald-600/60 dark:marker:text-emerald-400/60">
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Check for “Paid” inside your dashboard:
              </strong>{' '}
              Customers pay upfront through Paystack escrow before you accept a booking. The app
              verifies every payment directly with Paystack — you only need to accept once the
              booking shows as paid inside your dashboard.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Do not rely on transfer screenshots or SMS credit alerts:
              </strong>{' '}
              Screenshots and text-message alerts are easy to fake or delay. If someone sends a
              transfer receipt outside the app while the booking does not show Paid, politely wait
              for the in-app status to update before travelling or starting.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Keep payments on Everything Beauty:
              </strong>{' '}
              Off-platform bank transfers are not covered by escrow. Once you finish a paid booking
              and verify the 4-digit completion code, your earnings show in Your Balance and unlock
              for withdrawal 2 hours after completion.
            </li>
          </ul>
        </SafetySection>

        {/* 3. Staying safe using the app */}
        <SafetySection
          id="in-app"
          variant="in-app"
          title="Staying safe while using the app"
          subtitle="Helpful safeguards that already run quietly in the background."
          paused={animationsPaused}
        >
          <ul className="space-y-3 list-disc pl-5 marker:text-sky-600/60 dark:marker:text-sky-400/60">
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Chat inside Everything Beauty:
              </strong>{' '}
              Keeping pre-booking questions, style details, and arrival notes inside in-app chat
              keeps everything clear and makes it easy for Support to help if a misunderstanding
              comes up.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Review the area and venue before accepting:
              </strong>{' '}
              Every request shows the general neighbourhood and venue type (private home,
              residential estate, hotel or shortlet, or public space) before you decide. Exact
              street address and phone details open only after you accept a paid booking.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Daylight bookings and zero-penalty declines:
              </strong>{' '}
              Your default working window is set to daylight hours (8:00 AM to 6:00 PM). For hotel
              or shortlet bookings — or any request that does not feel right — you can decline
              before accepting with zero penalty, and the customer&apos;s escrow payment unlocks
              straight back to them.
            </li>
          </ul>
        </SafetySection>

        {/* 4. Meeting customers in person */}
        <SafetySection
          id="visits"
          variant="visits"
          title="Meeting customers in person"
          subtitle="A relaxed routine for doorstep visits from arrival to finish."
          paused={animationsPaused}
        >
          <ul className="space-y-3 list-disc pl-5 marker:text-amber-600/65 dark:marker:text-amber-400/65">
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Quick check before you leave:
              </strong>{' '}
              Confirm the booked address, venue type, and timing in your dashboard, and make sure
              your phone has enough battery and data for the trip.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Share your visit with a Trusted Contact:
              </strong>{' '}
              Save one family member or close friend in your Safety settings. Before heading out,
              tap <em>Share Safety Card</em> on the booking to send them the booking reference,
              address, venue type, expected finish time, and map pin on WhatsApp in one tap.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Tap “I Have Arrived &amp; Started”:
              </strong>{' '}
              Checking in when you reach the doorstep logs your arrival time and expected finish so
              your visit timeline stays up to date.
            </li>
          </ul>

          <div className="border-l-2 border-brand-interactive/50 dark:border-brand-accent/60 pl-4 py-1 text-[#191521] dark:text-white">
            <p className="font-semibold">You can always pause or leave.</p>
            <p className="text-sm text-[#5E566B] dark:text-[#B0AABF] mt-1 leading-relaxed">
              If the address does not match what was booked, the setting feels uncomfortable, or
              you simply do not feel safe once you arrive, trust your judgement. You never have to
              stay to finish a session. Step away calmly and tap{' '}
              <strong className="font-semibold text-[#191521] dark:text-white">
                Unsafe Arrival — Leave &amp; Alert Admin
              </strong>{' '}
              on the booking card to cancel with zero penalty and notify our team.
            </p>
          </div>
        </SafetySection>

        {/* 5. Upset, rude, pushy or threatening behaviour */}
        <SafetySection
          id="phrases"
          variant="phrases"
          title="Handling upset, rude, pushy, or threatening behaviour"
          subtitle="Even with great people, stressful moments happen. Keep these calm lines handy."
          paused={animationsPaused}
        >
          <p>
            Stress, tight schedules, or miscommunication can sometimes lead to impatient, rude,
            pushy, or threatening behaviour. Staying calm helps de-escalate most situations — and
            if respectful boundaries are not met, you are always supported to pause or leave.
          </p>

          <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] border-y border-[#EFEAF6] dark:border-white/[0.08]">
            {CALM_PHRASES.map((item) => {
              const copied = copiedPhraseId === item.id;
              return (
                <div
                  key={item.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-[#6E657A] dark:text-[#9892A8]">
                      {item.situation}
                    </p>
                    <p className="text-sm sm:text-[15px] font-medium text-[#191521] dark:text-white leading-relaxed break-words">
                      &ldquo;{item.phrase}&rdquo;
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyPhrase(item)}
                    aria-label={`Copy phrase for ${item.situation.toLowerCase()}`}
                    className="self-start shrink-0 min-h-[40px] px-3.5 rounded-full text-xs font-semibold text-brand-interactive dark:text-brand-accent hover:bg-brand-interactive/10 dark:hover:bg-brand-accent/15 inline-flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-interactive cursor-pointer transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </SafetySection>

        {/* 6. Common scams & warning signs */}
        <SafetySection
          id="signs"
          variant="signs"
          title="Common scams and warning signs to know"
          subtitle="Spotting these patterns early makes them easy to sidestep calmly."
          paused={animationsPaused}
        >
          <ul className="space-y-3 list-disc pl-5 marker:text-brand-interactive/55 dark:marker:text-brand-accent/60">
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Fake transfer screenshots or text alerts:
              </strong>{' '}
              Someone sends a payment screenshot or bank alert SMS while the booking inside your
              dashboard still does not show Paid.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Pressure to move payment off the app:
              </strong>{' '}
              Repeatedly asking for your personal bank account number or offering a discount to
              cancel and pay directly outside Everything Beauty.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Last-minute address changes:
              </strong>{' '}
              Asking you after confirmation to travel to a completely different, unbooked address
              instead of the location listed on the booking.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Rushing your check-in or skipping steps:
              </strong>{' '}
              Pushing you to start without tapping arrival or pressuring you to waive normal
              booking steps.
            </li>
            <li>
              <strong className="font-semibold text-[#191521] dark:text-white">
                Impersonators asking for your password or codes:
              </strong>{' '}
              Anyone messaging or calling as “Everything Beauty support” and asking for your login
              password, reset link, or verification codes. Our team will never ask for those.
            </li>
          </ul>
        </SafetySection>

        {/* 7. Reporting, what happens next & emergencies */}
        <SafetySection
          id="help"
          variant="support"
          title="Reporting a problem, what happens next, and emergencies"
          subtitle="Every way to reach our team — and what happens once you send an alert."
          paused={animationsPaused}
        >
          <div className="space-y-3">
            <h3 className="text-base font-bold text-[#191521] dark:text-white">
              How to report from your dashboard
            </h3>
            <ul className="space-y-2.5 list-disc pl-5 marker:text-emerald-600/60 dark:marker:text-emerald-400/60">
              <li>
                <strong className="font-semibold text-[#191521] dark:text-white">
                  Before accepting a booking:
                </strong>{' '}
                Use <em>Feels Unsafe — Decline (Zero Penalty)</em> to turn down a request safely
                and flag it to our team.
              </li>
              <li>
                <strong className="font-semibold text-[#191521] dark:text-white">
                  If an arrival feels unsafe:
                </strong>{' '}
                Tap <em>Unsafe Arrival — Leave &amp; Alert Admin</em> to leave right away with zero
                penalty. The booking cancels safely and the customer&apos;s escrow refund unlocks
                automatically.
              </li>
              <li>
                <strong className="font-semibold text-[#191521] dark:text-white">
                  During an active visit:
                </strong>{' '}
                Open <em>Safety Shield</em> on the booking card to trigger Emergency SOS (which
                logs your live location and booking details for our safety team) or alert your
                Trusted Contact on WhatsApp.
              </li>
              <li>
                <strong className="font-semibold text-[#191521] dark:text-white">
                  General questions or reporting an account:
                </strong>{' '}
                Tap <em>Support</em> at the top of your Agent Dashboard to message our support
                desk, or reach us on the{' '}
                <Link
                  to="/contact"
                  className="font-semibold text-brand-interactive dark:text-brand-accent underline underline-offset-4"
                >
                  Contact page
                </Link>
                . There is currently no self-service block button in chat — if you need our team to
                review or restrict an account, share the booking reference with Support.
              </li>
            </ul>
          </div>

          <div className="space-y-2 pt-2">
            <h3 className="text-base font-bold text-[#191521] dark:text-white">
              What happens next
            </h3>
            <p>
              When you send an Unsafe Decline, Unsafe Arrival, or Emergency SOS alert, Everything
              Beauty records the booking details and alerts our admin safety team immediately so
              they can review the incident and follow up on the account. For Unsafe Arrival
              reports, your booking is cancelled with zero penalty right away.
            </p>
          </div>

          {/* Direct Support Contacts verified in Contact.tsx */}
          <div className="pt-2 space-y-2.5">
            <h3 className="text-base font-bold text-[#191521] dark:text-white">
              Support contacts
            </h3>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" aria-hidden="true" />
                <a
                  href="mailto:Ebeautyuniversal@gmail.com"
                  className="font-medium hover:text-brand-interactive dark:hover:text-brand-accent underline underline-offset-4 break-all"
                >
                  Ebeautyuniversal@gmail.com
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Headphones className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" aria-hidden="true" />
                <a
                  href="tel:+2349160331836"
                  className="font-medium hover:text-brand-interactive dark:hover:text-brand-accent underline underline-offset-4"
                >
                  +234 916 033 1836
                </a>
                <span className="text-xs text-[#6E657A] dark:text-[#9892A8]">
                  (Mon–Fri, 9:00 AM – 6:00 PM)
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <MessageCircle className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" aria-hidden="true" />
                <a
                  href="https://wa.me/2348116422587?text=Hello%20Everything%20Beauty%20Support%2C%20I%20need%20help%20with%20a%20safety%20question."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium hover:text-brand-interactive dark:hover:text-brand-accent underline underline-offset-4"
                >
                  WhatsApp Support (+234 811 642 2587)
                </a>
              </li>
            </ul>
          </div>

          {/* Immediate Emergency — Calm, clear, zero panic styling, max 2 buttons in a row */}
          <div className="pt-4 border-t border-[#EFEAF6] dark:border-white/[0.08] space-y-3">
            <h3 className="text-base font-bold text-[#191521] dark:text-white">
              If you are in immediate danger
            </h3>
            <p>
              Put your personal safety first. Step into a safe, public place if you can and contact
              local emergency services directly before anything else.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="tel:112"
                className="min-h-[44px] px-5 py-2.5 rounded-full bg-brand-interactive hover:bg-[#5B2A90] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-interactive active:scale-95 transition-all"
              >
                <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Call 112 (Nigeria)</span>
              </a>
              <a
                href="tel:767"
                className="min-h-[44px] px-5 py-2.5 rounded-full bg-brand-surface dark:bg-white/[0.07] hover:bg-brand-interactive/12 dark:hover:bg-white/[0.12] text-[#191521] dark:text-white text-sm font-semibold inline-flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-interactive active:scale-95 transition-all"
              >
                <PhoneCall className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" aria-hidden="true" />
                <span>Call 767 (Lagos)</span>
              </a>
            </div>
          </div>
        </SafetySection>
      </div>
    </div>
  );
};

export default AgentSafety;
