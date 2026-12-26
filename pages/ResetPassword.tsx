import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Lock,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  KeyRound,
  ArrowRight,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { humanizeError } from '../services/errorFormatter';
import { consumeClientRateLimit } from '../services/rateLimitService';
import { useSnackbar } from '../components/Snackbar';
import LoadingState from '../components/LoadingState';
import { MicroParticleBurst } from '../components/motion/MotionPrimitives';

function getPasswordStrength(
  pwLength: number,
  hasLetter: boolean,
  hasNumberOrSymbol: boolean
): { score: 0 | 1 | 2 | 3; label: string; barClass: string } {
  if (pwLength === 0) return { score: 0, label: '', barClass: 'bg-transparent' };
  if (pwLength < 8) return { score: 1, label: 'Use at least 8 characters', barClass: 'bg-amber-500' };
  if (pwLength >= 10 && hasLetter && hasNumberOrSymbol) {
    return { score: 3, label: 'Strong password', barClass: 'bg-emerald-500' };
  }
  return { score: 2, label: 'Good password', barClass: 'bg-brand-interactive' };
}

const ResetPassword: React.FC = () => {
  const navigate = useNavigate();
  const prefersReduced = useReducedMotion() ?? false;
  const { showSnackbar, dismissSnackbar } = useSnackbar();
  const submittingRef = useRef(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [hasValidSession, setHasValidSession] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        setHasValidSession(true);
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return;
      if (session) {
        setHasValidSession(true);
        return;
      }
      const hash = window.location.hash || '';
      const search = window.location.search || '';
      if (
        hash.includes('access_token') ||
        hash.includes('type=recovery') ||
        search.includes('code=') ||
        search.includes('type=recovery')
      ) {
        setHasValidSession(true);
        return;
      }
      fallbackTimer = setTimeout(() => {
        if (active) {
          setHasValidSession((prev) => (prev === null ? false : prev));
        }
      }, 2200);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, []);

  // Strength computed strictly from length & character classes — never logs or stores typed characters
  const pwLength = password.length;
  const pwHasLetter = /[A-Za-z]/.test(password);
  const pwHasNumberOrSymbol = /[^A-Za-z\s]/.test(password);
  const pwStrength = getPasswordStrength(pwLength, pwHasLetter, pwHasNumberOrSymbol);
  const passwordsMatch = pwLength >= 8 && confirmPassword.length > 0 && password === confirmPassword;

  const notifyError = (message: string) => {
    showSnackbar(message, 'error', { key: 'reset-pw-error' });
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    dismissSnackbar('reset-pw-error');

    if (password.length < 8) {
      notifyError('Please choose a password with at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      notifyError('Those passwords do not match. Please check and try again.');
      return;
    }

    const rateCheck = consumeClientRateLimit({
      bucket: 'auth:update_password',
      maxHits: 5,
      windowSeconds: 900,
      actionLabel: 'update your password',
    });
    if (!rateCheck.allowed) {
      notifyError(rateCheck.error || 'Too many attempts. Please wait a bit and try again.');
      return;
    }

    submittingRef.current = true;
    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        notifyError(
          humanizeError(error, 'We could not update your password right now. Please try again.')
        );
        submittingRef.current = false;
        setLoading(false);
        return;
      }

      setIsSuccess(true);
      setLoading(false);
      submittingRef.current = false;
      showSnackbar('Your password has been updated.', 'success', { key: 'reset-pw-success' });

      setTimeout(() => {
        navigate('/auth', { replace: true });
      }, 3200);
    } catch (err: unknown) {
      notifyError(
        humanizeError(err, 'We could not update your password right now. Please try again.')
      );
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-brand-background dark:bg-[#0D0D0D] px-4 py-24">
      <div className="w-full max-w-md">
        <div className="text-center mb-7">
          <Link to="/" className="inline-flex items-center gap-2.5 group">
            <span className="w-10 h-10 rounded-full aspect-square bg-brand-interactive text-white flex items-center justify-center font-serif font-bold text-base shadow-sm group-hover:scale-105 transition-transform">
              EB
            </span>
            <span className="font-serif font-bold text-xl sm:text-2xl tracking-tight text-[#191521] dark:text-white">
              Everything Beauty
            </span>
          </Link>
        </div>

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 340, damping: 30 }}
          className="bg-white dark:bg-[#16151D] rounded-[2rem] p-6 sm:p-8 border border-[#E7DFF3] dark:border-white/[0.08] shadow-[0_14px_38px_-14px_rgba(32,12,56,0.12)] dark:shadow-[0_16px_42px_-12px_rgba(0,0,0,0.55)]"
        >
          {hasValidSession === null ? (
            <div className="py-10">
              <LoadingState message="Checking your reset link..." />
            </div>
          ) : isSuccess ? (
            <div className="text-center py-4 space-y-5">
              <div className="relative w-16 h-16 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <MicroParticleBurst active={!prefersReduced} />
                <Check className="w-8 h-8 stroke-[2.6]" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#191521] dark:text-white">
                  Password{' '}
                  <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
                    updated
                  </span>
                </h1>
                <p className="text-sm text-[#5E586B] dark:text-[#A09BAE] leading-relaxed">
                  Your new password is saved. Taking you to sign in now.
                </p>
              </div>
              <Link
                to="/auth"
                className="w-full min-h-[52px] py-3.5 px-5 bg-brand-interactive hover:bg-[#5B2B8E] text-white rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-[0_10px_24px_-8px_rgba(108,53,166,0.45)]"
              >
                <span>Go to Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : hasValidSession === false ? (
            <div className="text-center py-4 space-y-5">
              <div className="w-14 h-14 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <AlertCircle className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-2xl font-bold tracking-tight text-[#191521] dark:text-white">
                  Reset link expired
                </h1>
                <p className="text-sm text-[#5E586B] dark:text-[#A09BAE] leading-relaxed">
                  This password reset link is no longer valid. Request a fresh link from the sign-in screen.
                </p>
              </div>
              <Link
                to="/auth"
                className="w-full min-h-[52px] py-3.5 px-5 bg-brand-interactive hover:bg-[#5B2B8E] text-white rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-[0_10px_24px_-8px_rgba(108,53,166,0.45)]"
              >
                <span>Request New Link</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <div className="w-11 h-11 rounded-2xl bg-brand-interactive/10 text-brand-interactive dark:text-brand-accent flex items-center justify-center mb-4">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#191521] dark:text-white leading-tight">
                  Create a new{' '}
                  <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
                    password
                  </span>
                </h1>
                <p className="text-sm text-[#5E586B] dark:text-[#A09BAE] mt-1.5 leading-relaxed">
                  Choose a strong password you have not used before.
                </p>
              </div>

              <form onSubmit={handleResetPassword} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="eb-reset-new-pw"
                    className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                    <span>New password</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="eb-reset-new-pw"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        dismissSnackbar('reset-pw-error');
                        setPassword(e.target.value);
                      }}
                      placeholder="At least 8 characters"
                      required
                      className="w-full min-h-[52px] pl-4 pr-12 py-3.5 rounded-2xl bg-brand-background dark:bg-[#1E1C26] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 text-base sm:text-[15px] font-semibold text-[#191521] dark:text-white placeholder:text-[#9A93A8] outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl flex items-center justify-center text-[#7D758C] hover:text-brand-interactive transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Slim Animated Strength Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="h-[3px] w-full rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
                      <motion.div
                        initial={false}
                        animate={{
                          width:
                            pwStrength.score === 0
                              ? '0%'
                              : pwStrength.score === 1
                                ? '36%'
                                : pwStrength.score === 2
                                  ? '72%'
                                  : '100%',
                        }}
                        transition={{ duration: prefersReduced ? 0 : 0.25 }}
                        className={`h-full rounded-full ${pwStrength.barClass}`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          pwLength >= 8
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[#7D758C] dark:text-[#9A95A6]'
                        }`}
                      >
                        <Check className={`w-3.5 h-3.5 ${pwLength >= 8 ? 'opacity-100' : 'opacity-35'}`} />
                        <span>8+ characters</span>
                      </span>
                      {pwStrength.label && (
                        <span className="font-semibold text-[#5E586B] dark:text-[#B4AFBF]">
                          {pwStrength.label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="eb-reset-confirm-pw"
                    className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                    <span>Confirm new password</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="eb-reset-confirm-pw"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        dismissSnackbar('reset-pw-error');
                        setConfirmPassword(e.target.value);
                      }}
                      placeholder="Re-enter your password"
                      required
                      className="w-full min-h-[52px] pl-4 pr-12 py-3.5 rounded-2xl bg-brand-background dark:bg-[#1E1C26] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 text-base sm:text-[15px] font-semibold text-[#191521] dark:text-white placeholder:text-[#9A93A8] outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl flex items-center justify-center text-[#7D758C] hover:text-brand-interactive transition-colors cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between pt-0.5 text-[11.5px]">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        passwordsMatch
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#7D758C] dark:text-[#9A95A6]'
                      }`}
                    >
                      <Check className={`w-3.5 h-3.5 ${passwordsMatch ? 'opacity-100' : 'opacity-35'}`} />
                      <span>Passwords match</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#7D758C] dark:text-[#9A95A6]">
                      <ShieldCheck className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                      <span>Private &amp; encrypted</span>
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <motion.button
                    type="submit"
                    disabled={loading}
                    whileTap={prefersReduced ? undefined : { scale: 0.975 }}
                    className="w-full min-h-[52px] py-3.5 px-5 bg-brand-interactive hover:bg-[#5B2B8E] text-white rounded-2xl font-bold text-sm sm:text-[15px] shadow-[0_12px_28px_-8px_rgba(108,53,166,0.45)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-75 transition-colors"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Updating Password...</span>
                      </>
                    ) : (
                      <>
                        <span>Update Password</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </motion.button>
                </div>
              </form>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
};

export default ResetPassword;
