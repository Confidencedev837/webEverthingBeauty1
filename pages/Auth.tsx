import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  Lock,
  Check,
  CheckCircle2,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  ChevronLeft,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getPublicAppOrigin } from '../constants';
import { sendWelcomeEmail } from '../services/emailService';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { supabase } from '../lib/supabase';
import { humanizeError } from '../services/errorFormatter';
import {
  setPostAuthRedirect,
  consumePostAuthRedirect,
  sanitizeInternalRedirect,
  resolveRoleSafePostAuthDestination,
} from '../services/navigationState';
import LoadingState from '../components/LoadingState';
import { validateAdultDob } from '../services/safetyService';
import GuidedSignupOnboarding, { GuidedSignupValues } from '../components/auth/GuidedSignupOnboarding';
import { useSnackbar } from '../components/Snackbar';
import {
  checkAuthRateLimit,
  clearLoginRateLimit,
  formatRetryWait,
} from '../services/rateLimitService';

type AuthView = 'login' | 'signup' | 'forgot' | 'onboarding';

const SIGNUP_DRAFT_KEY = 'eb_guided_signup_draft_v2';

interface SavedSignupDraft {
  userType?: 'customer' | 'agent';
  fullName?: string;
  brandName?: string;
  phone?: string;
  location?: string;
  specificArea?: string;
  specialization?: string;
  yearsExp?: string;
  serviceDelivery?: 'doorstep' | 'in_shop';
}

function readSignupDraft(): SavedSignupDraft {
  try {
    const raw = sessionStorage.getItem(SIGNUP_DRAFT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedSignupDraft;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function clearSignupDraft(): void {
  try {
    sessionStorage.removeItem(SIGNUP_DRAFT_KEY);
  } catch {
    // Ignore storage access errors
  }
}

const GoogleIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
    />
  </svg>
);

const Auth: React.FC = () => {
  const {
    user,
    profile,
    loading: authLoading,
    bannedNotice,
    clearBannedNotice,
    signIn,
    signInWithGoogle,
    signInWithGoogleIdToken,
    signUp,
    completeProfile,
  } = useAuth();
  const googleBtnOverlayRef = useRef<HTMLDivElement | null>(null);
  const userTypeRef = useRef<'customer' | 'agent'>('customer');
  const acceptedTermsRef = useRef(false);
  const authSubmittingRef = useRef(false);
  const hasNavigatedRef = useRef(false);
  const navigate = useNavigate();
  const { showSnackbar, dismissSnackbar } = useSnackbar();
  const [searchParams] = useSearchParams();
  const queryRedirect = sanitizeInternalRedirect(searchParams.get('redirect'));
  const rawQueryEmail = (searchParams.get('email') || '').trim();
  const queryEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawQueryEmail) ? rawQueryEmail : '';
  const queryHint = (searchParams.get('hint') || '').trim().toLowerCase();
  const isAgentProfileUpgradeLink = Boolean(
    queryRedirect &&
      queryRedirect.includes('/agent/dashboard') &&
      (queryRedirect.includes('complete=1') || queryRedirect.includes('tab=profile'))
  );
  const isOnboardingPreview = searchParams.get('preview') === 'onboarding';
  const initialDraft = useRef<SavedSignupDraft>(readSignupDraft()).current;
  const queryRole = searchParams.get('role');
  const queryMode = searchParams.get('mode');

  const [view, setView] = useState<AuthView>(
    isOnboardingPreview ? 'onboarding' : queryMode === 'signup' ? 'signup' : 'login'
  );
  const [rolePreselected, setRolePreselected] = useState<boolean>(
    queryRole === 'agent' || queryRole === 'customer'
  );
  const [userType, setUserType] = useState<'customer' | 'agent'>(
    queryRole === 'agent'
      ? 'agent'
      : queryRole === 'customer'
        ? 'customer'
        : initialDraft.userType === 'agent'
          ? 'agent'
          : 'customer'
  );

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState(false);
  const [rateLimitCooldown, setRateLimitCooldown] = useState(0);

  // Tick down active auth cooldown every second
  useEffect(() => {
    if (rateLimitCooldown <= 0) return;
    const timer = setInterval(() => {
      setRateLimitCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimitCooldown]);

  const notifyAuthError = (message: string) => {
    setErrorMsg(message);
    showSnackbar(message, 'error', { key: 'auth-error' });
  };

  const clearAuthError = () => {
    setErrorMsg(null);
    dismissSnackbar('auth-error');
  };

  const [email, setEmail] = useState(queryEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [forgotEmail, setForgotEmail] = useState(queryEmail);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsErrorFlash, setTermsErrorFlash] = useState(false);

  const isLogin = view === 'login';
  const [fullName, setFullName] = useState(initialDraft.fullName || '');
  const [brandName, setBrandName] = useState(initialDraft.brandName || '');
  const [phone, setPhone] = useState(initialDraft.phone || '');
  const [location, setLocation] = useState(initialDraft.location || 'Lagos');
  const [specificArea, setSpecificArea] = useState(initialDraft.specificArea || '');
  const [specialization, setSpecialization] = useState(initialDraft.specialization || '');
  const [yearsExp, setYearsExp] = useState(initialDraft.yearsExp || '2');
  const [serviceDelivery, setServiceDelivery] = useState<'doorstep' | 'in_shop'>(
    initialDraft.serviceDelivery || 'doorstep'
  );
  const [bio, setBio] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);

  const [submitProgress, setSubmitProgress] = useState(0);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Persist non-sensitive onboarding draft in sessionStorage (never passwords or tokens)
  useEffect(() => {
    if (view !== 'signup' && view !== 'onboarding') return;
    try {
      const draft: SavedSignupDraft = {
        userType,
        fullName,
        brandName,
        phone,
        location,
        specificArea,
        specialization,
        yearsExp,
        serviceDelivery,
      };
      sessionStorage.setItem(SIGNUP_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Ignore private browsing quota errors
    }
  }, [view, userType, fullName, brandName, phone, location, specificArea, specialization, yearsExp, serviceDelivery]);

  // Sync query params (?mode=signup&role=agent) when navigating within the mounted /auth route
  useEffect(() => {
    if (isOnboardingPreview) return;
    if (queryMode === 'signup') setView('signup');
    else if (queryMode === 'login') setView('login');
    if (queryRole === 'agent' || queryRole === 'customer') {
      setUserType(queryRole);
      setRolePreselected(true);
    } else {
      setRolePreselected(false);
    }
  }, [queryMode, queryRole, isOnboardingPreview]);

  // Sync prefilled email from email deep-links (e.g. ?email=...)
  useEffect(() => {
    if (queryEmail) {
      setEmail((prev) => (prev.trim() ? prev : queryEmail));
      setForgotEmail((prev) => (prev.trim() ? prev : queryEmail));
    }
  }, [queryEmail]);

  // Persist explicit ?redirect= query target so even full-page Google OAuth returns to the intended action
  useEffect(() => {
    if (queryRedirect) {
      setPostAuthRedirect(queryRedirect);
    }
  }, [queryRedirect]);

  const resolvePostAuthDestination = (targetRole?: UserRole | string | null): string => {
    const normalized =
      targetRole === UserRole.ADMIN || targetRole === 'admin'
        ? 'admin'
        : targetRole === UserRole.AGENT || targetRole === 'agent'
          ? 'agent'
          : 'customer';

    const storedRedirect = consumePostAuthRedirect();
    const safeDestination = resolveRoleSafePostAuthDestination(normalized, queryRedirect || storedRedirect);
    if (safeDestination) {
      return safeDestination;
    }

    if (normalized === 'admin') return '/admin/dashboard';
    if (normalized === 'agent') return '/agent/dashboard';
    return '/';
  };

  useEffect(() => {
    if (isOnboardingPreview) {
      setView('onboarding');
      return;
    }
    if (authSubmittingRef.current || hasNavigatedRef.current) return;
    if (!authLoading && user) {
      if (profile?.user_type) {
        hasNavigatedRef.current = true;
        navigate(resolvePostAuthDestination(profile.user_type), { replace: true });
      } else {
        const savedIntent = sessionStorage.getItem('eb_auth_intent_role');
        if (savedIntent === 'agent' || savedIntent === 'customer') {
          setUserType(savedIntent);
          setRolePreselected(true);
        } else if (queryRole === 'agent' || queryRole === 'customer') {
          setUserType(queryRole);
          setRolePreselected(true);
        } else {
          setRolePreselected(false);
        }
        if (user.user_metadata?.full_name && !fullName) {
          setFullName(user.user_metadata.full_name);
        }
        setGoogleLoading(false);
        setView('onboarding');
      }
    }
  }, [user, profile, authLoading, navigate, queryRedirect, isOnboardingPreview]);

  useEffect(() => {
    userTypeRef.current = userType;
  }, [userType]);

  useEffect(() => {
    acceptedTermsRef.current = acceptedTerms;
    if (acceptedTerms) {
      setTermsErrorFlash(false);
    }
  }, [acceptedTerms]);

  const requireTermsAcceptance = (): boolean => {
    if (acceptedTermsRef.current) return true;
    setTermsErrorFlash(true);
    notifyAuthError('Please agree to the Terms of Service and Privacy Policy to continue.');
    return false;
  };

  useEffect(() => {
    const clientId =
      (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) ||
      '227620297415-39hj5pd3k35m05posl97l3c0cgjua945.apps.googleusercontent.com';

    let attempts = 0;
    const initGis = () => {
      const gsi = (window as any).google?.accounts?.id;
      if (!gsi || !googleBtnOverlayRef.current) {
        attempts += 1;
        if (attempts < 25) {
          setTimeout(initGis, 200);
        }
        return;
      }

      gsi.initialize({
        client_id: clientId,
        callback: async (response: { credential?: string }) => {
          if (!response?.credential) return;
          if (!acceptedTermsRef.current) {
            setTermsErrorFlash(true);
            notifyAuthError('Please agree to the Terms of Service and Privacy Policy to continue.');
            return;
          }
          const rl = await checkAuthRateLimit('google_auth');
          if (!rl.allowed) {
            if (rl.retryAfterSeconds > 0) setRateLimitCooldown(rl.retryAfterSeconds);
            notifyAuthError(rl.error || 'Too many sign-in attempts. Please wait a bit and try again.');
            return;
          }
          try {
            localStorage.setItem('eb_pending_terms_consent', '1');
          } catch {
            // Ignore restricted storage environments
          }
          clearAuthError();
          setGoogleLoading(true);
          try {
            const explicitRole =
              queryRole === 'agent' || queryRole === 'customer' ? queryRole : null;
            const res = await signInWithGoogleIdToken(response.credential, explicitRole);
            if (!res.success) {
              notifyAuthError(humanizeError(res.error, 'Failed to authenticate with Google.'));
              setGoogleLoading(false);
            }
          } catch (err: any) {
            notifyAuthError(humanizeError(err, 'An error occurred during Google sign-in.'));
            setGoogleLoading(false);
          }
        },
        ux_mode: 'popup',
      });

      googleBtnOverlayRef.current.innerHTML = '';
      gsi.renderButton(googleBtnOverlayRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        width: googleBtnOverlayRef.current.offsetWidth || 380,
      });
    };

    if (isLogin) {
      initGis();
    }
  }, [isLogin, signInWithGoogleIdToken]);

  const handleGoogleAuth = async () => {
    if (!requireTermsAcceptance()) return;
    const rl = await checkAuthRateLimit('google_auth');
    if (!rl.allowed) {
      if (rl.retryAfterSeconds > 0) setRateLimitCooldown(rl.retryAfterSeconds);
      notifyAuthError(rl.error || 'Too many Google sign-in attempts. Please wait a bit and try again.');
      return;
    }
    try {
      if (queryRedirect) {
        setPostAuthRedirect(queryRedirect);
      }
      localStorage.setItem('eb_pending_terms_consent', '1');
    } catch {
      // Ignore restricted storage environments
    }
    clearAuthError();
    setGoogleLoading(true);
    try {
      const explicitRole =
        queryRole === 'agent' || queryRole === 'customer' ? queryRole : null;
      const res = await signInWithGoogle(explicitRole);
      if (!res.success) {
        notifyAuthError(humanizeError(res.error, 'Failed to authenticate with Google.'));
        setGoogleLoading(false);
      }
    } catch (err: any) {
      notifyAuthError(humanizeError(err, 'An error occurred during Google sign-in.'));
      setGoogleLoading(false);
    }
  };

  /** Direct Google launch from Step 1 of Guided Signup (new Google users agree to Terms on the final onboarding step). */
  const handleGoogleOnboardingLaunch = async () => {
    const rl = await checkAuthRateLimit('google_auth');
    if (!rl.allowed) {
      if (rl.retryAfterSeconds > 0) setRateLimitCooldown(rl.retryAfterSeconds);
      notifyAuthError(rl.error || 'Too many Google sign-in attempts. Please wait a bit and try again.');
      return;
    }
    clearAuthError();
    setGoogleLoading(true);
    try {
      const explicitRole =
        queryRole === 'agent' || queryRole === 'customer' ? queryRole : null;
      const res = await signInWithGoogle(explicitRole);
      if (!res.success) {
        notifyAuthError(humanizeError(res.error, 'Failed to authenticate with Google.'));
        setGoogleLoading(false);
      }
    } catch (err: any) {
      notifyAuthError(humanizeError(err, 'An error occurred during Google sign-in.'));
      setGoogleLoading(false);
    }
  };

  const handleAuth = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (authSubmittingRef.current) return;
    if (rateLimitCooldown > 0) {
      notifyAuthError(`Too many attempts. Please wait ${formatRetryWait(rateLimitCooldown)} and try again.`);
      return;
    }
    clearAuthError();

    if (!isLogin) {
      if (!requireTermsAcceptance()) return;
      try {
        localStorage.setItem('eb_pending_terms_consent', '1');
      } catch {
        // Ignore private browsing storage limits
      }
      if (userType === 'agent' && !specialization.trim()) {
        notifyAuthError('Please select your primary beauty category.');
        return;
      }
      const dobCheck = validateAdultDob(dateOfBirth);
      if (!dobCheck.valid) {
        notifyAuthError(dobCheck.error || 'You must be at least 18 years old to join Everything Beauty.');
        return;
      }
    }

    const rateCheck = await checkAuthRateLimit(isLogin ? 'login' : 'signup', email);
    if (!rateCheck.allowed) {
      if (rateCheck.retryAfterSeconds > 0) {
        setRateLimitCooldown(rateCheck.retryAfterSeconds);
      }
      notifyAuthError(rateCheck.error || 'Too many attempts. Please wait a bit and try again.');
      return;
    }

    authSubmittingRef.current = true;
    setLoading(true);
    setSubmitProgress(14);
    setSubmitSuccess(false);

    const progressInterval = setInterval(() => {
      setSubmitProgress((prev) => {
        if (prev < 48) return prev + Math.floor(Math.random() * 14 + 10);
        if (prev < 75) return prev + Math.floor(Math.random() * 8 + 6);
        if (prev < 90) return prev + Math.floor(Math.random() * 4 + 2);
        if (prev < 97) return prev + 1;
        return prev;
      });
    }, 60);

    try {
      if (isLogin) {
        const res = await signIn(email.trim(), password);
        if (res.success) {
          clearLoginRateLimit();
          clearInterval(progressInterval);
          setSubmitProgress(100);
          setSubmitSuccess(true);
          await new Promise((r) => setTimeout(r, 650));
          hasNavigatedRef.current = true;
          authSubmittingRef.current = false;
          navigate(resolvePostAuthDestination(res.role), { replace: true });
        } else {
          clearInterval(progressInterval);
          setSubmitProgress(0);
          notifyAuthError(humanizeError(res.error, 'Failed to sign in. Please verify your credentials.'));
          authSubmittingRef.current = false;
          setLoading(false);
        }
      } else {
        const trimmedArea = specificArea.trim();
        const formattedLocation = trimmedArea
          ? trimmedArea.toLowerCase().includes(location.toLowerCase())
            ? trimmedArea
            : `${trimmedArea}, ${location}`
          : location;
        const formattedName = brandName.trim()
          ? `${fullName.trim()} (${brandName.trim()})`
          : fullName.trim();

        const res = await signUp(email.trim(), password, {
          fullName: formattedName,
          userType,
          phone: phone.trim(),
          location: formattedLocation,
          specialization: userType === 'agent' ? specialization.trim() : undefined,
          yearsExp: userType === 'agent' ? parseInt(yearsExp) || 0 : undefined,
          serviceType: userType === 'agent' ? serviceDelivery : undefined,
          bio: userType === 'agent' ? bio.trim() : undefined,
          dateOfBirth,
          avatarFile,
          bannerFile,
        });

        if (res.success) {
          clearSignupDraft();
          void sendWelcomeEmail({
            email: email.trim(),
            name: formattedName,
            role: userType
          });
          clearInterval(progressInterval);
          setSubmitProgress(100);
          setSubmitSuccess(true);
          await new Promise((r) => setTimeout(r, 750));
          hasNavigatedRef.current = true;
          authSubmittingRef.current = false;
          navigate(resolvePostAuthDestination(res.role), { replace: true });
        } else {
          clearInterval(progressInterval);
          setSubmitProgress(0);
          notifyAuthError(humanizeError(res.error, 'Failed to register account.'));
          authSubmittingRef.current = false;
          setLoading(false);
        }
      }
    } catch (err: any) {
      clearInterval(progressInterval);
      setSubmitProgress(0);
      notifyAuthError(humanizeError(err, 'An unexpected authentication error occurred.'));
      authSubmittingRef.current = false;
      setLoading(false);
    }
  };

  // Unified change handler for GuidedSignupOnboarding (both email signup and Google onboarding)
  const handleGuidedChange = (patch: Partial<GuidedSignupValues>) => {
    if (patch.userType !== undefined) setUserType(patch.userType);
    if (patch.fullName !== undefined) setFullName(patch.fullName);
    if (patch.brandName !== undefined) setBrandName(patch.brandName);
    if (patch.email !== undefined) setEmail(patch.email);
    if (patch.password !== undefined) setPassword(patch.password);
    if (patch.phone !== undefined) setPhone(patch.phone);
    if (patch.location !== undefined) setLocation(patch.location);
    if (patch.specificArea !== undefined) setSpecificArea(patch.specificArea);
    if (patch.specialization !== undefined) setSpecialization(patch.specialization);
    if (patch.yearsExp !== undefined) setYearsExp(patch.yearsExp);
    if (patch.serviceDelivery !== undefined) setServiceDelivery(patch.serviceDelivery);
    if (patch.bio !== undefined) setBio(patch.bio);
    if (patch.dateOfBirth !== undefined) setDateOfBirth(patch.dateOfBirth);
    if (patch.acceptedTerms !== undefined) setAcceptedTerms(patch.acceptedTerms);
    if (patch.avatarFile !== undefined) setAvatarFile(patch.avatarFile);
    if (patch.bannerFile !== undefined) setBannerFile(patch.bannerFile);
  };

  const handleCompleteOnboarding = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (authSubmittingRef.current) return;
    if (!requireTermsAcceptance()) return;
    try {
      localStorage.setItem('eb_pending_terms_consent', '1');
    } catch {
      // Ignore private browsing storage limits
    }
    if (!fullName.trim()) {
      notifyAuthError('Please enter your full name.');
      return;
    }
    const cleanedPhone = phone.replace(/\s+/g, '');
    if (!/^0\d{10}$/.test(cleanedPhone)) {
      notifyAuthError('Please enter an 11-digit Nigerian phone number starting with 0.');
      return;
    }
    const dobCheck = validateAdultDob(dateOfBirth);
    if (!dobCheck.valid) {
      notifyAuthError(dobCheck.error || 'You must be at least 18 years old to join Everything Beauty.');
      return;
    }
    if (userType === 'agent' && !specialization.trim()) {
      notifyAuthError('Please select or specify your beauty craft specialization.');
      return;
    }

    authSubmittingRef.current = true;
    setLoading(true);
    setErrorMsg(null);
    setSubmitProgress(15);
    setSubmitSuccess(false);

    const progressInterval = setInterval(() => {
      setSubmitProgress((prev) => {
        if (prev < 48) return prev + Math.floor(Math.random() * 14 + 10);
        if (prev < 75) return prev + Math.floor(Math.random() * 8 + 6);
        if (prev < 90) return prev + Math.floor(Math.random() * 4 + 2);
        if (prev < 97) return prev + 1;
        return prev;
      });
    }, 60);

    try {
      const trimmedArea = specificArea.trim();
      const formattedLocation = trimmedArea
        ? trimmedArea.toLowerCase().includes(location.toLowerCase())
          ? trimmedArea
          : `${trimmedArea}, ${location}`
        : location;
      const formattedName = brandName.trim()
        ? `${fullName.trim()} (${brandName.trim()})`
        : fullName.trim();

      const res = await completeProfile({
        fullName: formattedName,
        userType,
        phone: phone.trim(),
        location: formattedLocation,
        specialization: userType === 'agent' ? specialization.trim() : undefined,
        yearsExp: userType === 'agent' ? parseInt(yearsExp) || 0 : undefined,
        serviceType: userType === 'agent' ? serviceDelivery : undefined,
        bio: userType === 'agent' ? bio.trim() : undefined,
        dateOfBirth,
        avatarFile,
        bannerFile,
      });

      if (res.success) {
        clearSignupDraft();
        if (user?.email) {
          void sendWelcomeEmail({
            email: user.email,
            name: formattedName,
            role: userType
          });
        }
        clearInterval(progressInterval);
        setSubmitProgress(100);
        setSubmitSuccess(true);
        sessionStorage.removeItem('eb_auth_intent_role');

        await new Promise((r) => setTimeout(r, 750));
        hasNavigatedRef.current = true;
        authSubmittingRef.current = false;
        navigate(resolvePostAuthDestination(res.role), { replace: true });
      } else {
        clearInterval(progressInterval);
        setSubmitProgress(0);
        notifyAuthError(humanizeError(res.error, 'Failed to complete profile.'));
        authSubmittingRef.current = false;
        setLoading(false);
      }
    } catch (err: any) {
      clearInterval(progressInterval);
      setSubmitProgress(0);
      notifyAuthError(humanizeError(err, 'An unexpected error occurred.'));
      authSubmittingRef.current = false;
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim()) {
      notifyAuthError('Please enter your email address.');
      return;
    }
    const rl = await checkAuthRateLimit('reset_password', forgotEmail);
    if (!rl.allowed) {
      if (rl.retryAfterSeconds > 0) setRateLimitCooldown(rl.retryAfterSeconds);
      notifyAuthError(rl.error || 'Too many password reset requests. Please wait a bit and try again.');
      return;
    }
    setLoading(true);
    clearAuthError();
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail.trim(), {
        redirectTo: `${getPublicAppOrigin()}/reset-password`,
      });
      if (error) {
        notifyAuthError(humanizeError(error, 'Failed to send password reset email.'));
        setLoading(false);
        return;
      }
      setLoading(false);
      setForgotSuccess(true);
    } catch (err: any) {
      notifyAuthError(humanizeError(err, 'Failed to send password reset email.'));
      setLoading(false);
    }
  };

  if (!authSubmittingRef.current && !loading && !authLoading && user && profile?.user_type) {
    return (
      <div className="min-h-screen bg-brand-background dark:bg-[#0D0D0D] flex items-center justify-center px-4 py-20 pt-24">
        <LoadingState message="Taking you back..." />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-brand-background dark:bg-[#0D0D0D] pt-20">
      {/* Brand Showcase Side (Desktop) */}
      <div className="hidden lg:flex w-1/2 bg-brand-interactive relative overflow-hidden items-center justify-center p-20 text-white">
        <div className="absolute inset-0 z-0">
          <img
            src="https://images.unsplash.com/photo-1596462502278-27bfdc403348?q=80&w=1000&auto=format&fit=crop"
            className="w-full h-full object-cover opacity-60 grayscale"
            alt="Everything Beauty Background"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-brand-interactive via-brand-interactive/85 to-[#1a062b]/90" />
        </div>
        <div className="relative z-10 max-w-lg">
          <motion.div initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7 }}>
            <h1 className="text-7xl font-serif font-black mb-8 leading-tight tracking-tight">
              Everything <br />
              <span className="font-editorial font-semibold opacity-90">Beauty.</span>
            </h1>
            <p className="text-xl font-medium leading-relaxed mb-10 opacity-90">
              The premier on-demand beauty marketplace in Nigeria. Connecting verified beauty agents directly with doorstep customers.
            </p>
            <div className="space-y-6">
              {[
                'Vetted, verified Beauty Agents only',
                'Transparent, upfront pricing in Nigerian Naira (₦)',
                'Escrow-secured cashless customer bookings',
                'Real-time WhatsApp appointment updates'
              ].map((benefit, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.6 + i * 0.1 }}
                  className="flex items-center space-x-4"
                >
                  <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center border border-white/30 shrink-0">
                    <Check className="w-5 h-5 stroke-[2.8]" />
                  </div>
                  <span className="text-base font-bold tracking-tight">{benefit}</span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>
      </div>

      {/* Interactive Form Side */}
      <div className="w-full lg:w-1/2 flex items-start sm:items-center justify-center px-4 py-6 sm:p-10 md:p-14 overflow-y-auto">
        <div className="w-full max-w-lg">
          <AnimatePresence mode="wait">
            {/* ── FORGOT PASSWORD VIEW ── */}
            {view === 'forgot' && (
              <motion.div
                key="forgot"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.3 }}
              >
                <button
                  onClick={() => {
                    setView('login');
                    setForgotSuccess(false);
                    setErrorMsg(null);
                  }}
                  className="flex items-center space-x-2 text-sm font-black text-[#6C757D] hover:text-brand-interactive transition-colors mb-8 group cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                  <span>Back to Login</span>
                </button>

                {forgotSuccess ? (
                  <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-8">
                    <div className="w-20 h-20 rounded-3xl bg-green-500/10 border border-green-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-6">
                      <Check className="w-10 h-10 stroke-[2.5]" />
                    </div>
                    <h2 className="text-3xl font-serif font-bold text-[#1A1A1A] dark:text-white mb-3">
                      Check your inbox
                    </h2>
                    <p className="text-base text-[#6C757D] dark:text-[#A0A0A0] font-medium leading-relaxed mb-8">
                      We sent a secure password reset link to<br />
                      <span className="text-brand-interactive font-black">{forgotEmail}</span>
                    </p>
                    <p className="text-sm text-[#6C757D] font-medium">
                      Did not receive it?{' '}
                      <button
                        onClick={() => setForgotSuccess(false)}
                        className="text-brand-interactive font-black hover:underline cursor-pointer"
                      >
                        Resend
                      </button>
                    </p>
                  </motion.div>
                ) : (
                  <>
                    <div className="mb-8">
                      <div className="w-14 h-14 rounded-2xl bg-brand-interactive/10 flex items-center justify-center mb-5 text-brand-interactive">
                        <KeyRound className="w-7 h-7" />
                      </div>
                      <h2 className="text-3xl sm:text-4xl font-serif font-bold text-[#1A1A1A] dark:text-white mb-2">
                        Forgot Password?
                      </h2>
                      <p className="text-sm sm:text-base text-[#6C757D] dark:text-[#A0A0A0] font-medium">
                        Enter your registered email and we will send you a reset link.
                      </p>
                    </div>

                    <form onSubmit={handleForgotPassword} className="space-y-6">
                      <Input
                        icon={<Mail />}
                        label="Email Address"
                        type="email"
                        placeholder="Enter your email"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        required
                      />
                      <button
                        type="submit"
                        disabled={loading}
                        className="tactile-3d w-full py-4 bg-brand-interactive text-white rounded-2xl font-black text-base hover:bg-brand-interactive/90 transition-all shadow-lg shadow-brand-interactive/25 flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-60"
                      >
                        {loading ? (
                          <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <span>Send Reset Link</span>
                            <ArrowRight className="w-5 h-5" />
                          </>
                        )}
                      </button>
                    </form>
                  </>
                )}
              </motion.div>
            )}

            {/* ── UNIFIED STEP-BY-STEP ONBOARDING (BOTH EMAIL SIGNUP & GOOGLE ONBOARDING) ── */}
            {(view === 'signup' || view === 'onboarding') && (
              <motion.div
                key={view}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              >
                <GuidedSignupOnboarding
                  mode={view === 'onboarding' ? 'google' : 'email'}
                  rolePreselected={rolePreselected}
                  values={{
                    userType,
                    fullName,
                    brandName,
                    email,
                    password,
                    phone,
                    location,
                    specificArea,
                    specialization,
                    yearsExp,
                    serviceDelivery,
                    bio,
                    dateOfBirth,
                    acceptedTerms,
                    avatarFile,
                    bannerFile,
                  }}
                  onChange={handleGuidedChange}
                  onSubmit={() => (view === 'onboarding' ? handleCompleteOnboarding() : handleAuth())}
                  onSwitchToLogin={() => {
                    setView('login');
                    setErrorMsg(null);
                  }}
                  onGoogleClick={() => void handleGoogleOnboardingLaunch()}
                  googleLoading={googleLoading}
                  googleEmail={user?.email || undefined}
                  googleAvatarUrl={user?.user_metadata?.avatar_url || undefined}
                  loading={loading}
                  submitProgress={submitProgress}
                  submitSuccess={submitSuccess}
                  errorMsg={null}
                  onClearError={clearAuthError}
                  termsErrorFlash={termsErrorFlash}
                  previewMode={view === 'onboarding' && isOnboardingPreview && (!user || Boolean(profile?.user_type))}
                  onPreviewExit={() => navigate('/auth', { replace: true })}
                />
              </motion.div>
            )}

            {/* ── STRAIGHTFORWARD SIGN-IN VIEW ── */}
            {view === 'login' && (
              <motion.div
                key="login"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.28 }}
              >
                <div className="text-center mb-6">
                  <h2 className="text-3xl sm:text-4xl md:text-5xl font-serif font-black text-[#1A1A1A] dark:text-white mb-2.5 tracking-tight">
                    Welcome back
                  </h2>
                  <p className="text-sm sm:text-base text-[#6C757D] dark:text-[#A0A0A0] font-medium max-w-sm mx-auto leading-relaxed">
                    {isAgentProfileUpgradeLink
                      ? 'Your Beauty Agent account is ready — sign in to finish your studio profile.'
                      : 'Continue to your appointments, favorite Beauty Agents, and saved looks.'}
                  </p>
                </div>

                {isAgentProfileUpgradeLink && (
                  <div className="mb-5 pl-3.5 py-1 border-l-2 border-brand-interactive text-left">
                    <p className="text-xs sm:text-[13px] font-semibold text-[#1A1A1A] dark:text-white leading-snug">
                      {queryHint === 'google'
                        ? 'Your account has been switched to a Beauty Agent account.'
                        : 'Your Beauty Agent account is active.'}
                    </p>
                    <p className="text-xs text-[#5E566B] dark:text-[#A9A2B8] mt-1 leading-relaxed">
                      {queryHint === 'google'
                        ? 'Tick the agreement box below and tap Sign in with Google — we will take you straight to add your remaining profile details.'
                        : 'Sign in with your email and password below — we will take you straight to add your remaining studio details.'}
                    </p>
                  </div>
                )}

                {bannedNotice && (
                  <div
                    role="alert"
                    className="mb-6 p-5 rounded-2xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 space-y-3 text-left"
                  >
                    <div className="flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
                          Your account has been banned
                        </p>
                        <p className="text-xs text-[#4C4252] dark:text-[#D1C9DA] leading-relaxed">
                          {bannedNotice.reason}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 pl-8">
                      <Link
                        to="/contact"
                        onClick={() => clearBannedNotice()}
                        className="min-h-[38px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <span>Contact Customer Service</span>
                      </Link>
                      <a
                        href="mailto:ebeautyuniversal@gmail.com?subject=Everything%20Beauty%20Account%20Appeal"
                        className="text-xs font-semibold text-rose-700 dark:text-rose-300 hover:underline"
                      >
                        Email Support
                      </a>
                    </div>
                  </div>
                )}

                {/* Google Sign In Button + Synced Terms Consent directly below */}
                <div className="relative w-full">
                  <button
                    type="button"
                    onClick={handleGoogleAuth}
                    disabled={googleLoading}
                    className={`tactile-3d w-full py-3.5 sm:py-4 px-5 rounded-2xl bg-white dark:bg-[#1A1A1A] border border-[#E9ECEF] dark:border-[#2D2D2D] hover:border-brand-interactive/50 text-[#1A1A1A] dark:text-white font-bold text-xs sm:text-sm flex items-center justify-center space-x-3 shadow-sm hover:shadow transition-all cursor-pointer disabled:opacity-70 ${!acceptedTerms ? 'opacity-85' : ''
                      }`}
                  >
                    {googleLoading ? (
                      <div className="w-5 h-5 border-2 border-brand-interactive/30 border-t-brand-interactive rounded-full animate-spin" />
                    ) : (
                      <>
                        <GoogleIcon />
                        <span>Sign in with Google</span>
                      </>
                    )}
                  </button>
                  <div
                    ref={googleBtnOverlayRef}
                    aria-hidden="true"
                    className={`absolute inset-0 opacity-0 overflow-hidden flex items-center justify-center ${acceptedTerms ? 'cursor-pointer' : 'pointer-events-none'
                      }`}
                  />
                </div>

                <label
                  className={`mt-2.5 flex items-start gap-2.5 px-3 py-2.5 rounded-2xl cursor-pointer select-none transition-colors border ${termsErrorFlash && !acceptedTerms
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-transparent hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                    }`}
                >
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => {
                      setAcceptedTerms(e.target.checked);
                      if (e.target.checked && errorMsg?.includes('Terms of Service')) {
                        setErrorMsg(null);
                      }
                    }}
                    className="mt-0.5 w-4 h-4 rounded border-[#CFC2E2] dark:border-white/25 text-brand-interactive focus:ring-brand-interactive cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-[#5E566B] dark:text-[#A9A2B8] leading-snug">
                    I agree to the{' '}
                    <a
                      href="/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="font-semibold text-brand-interactive hover:underline"
                    >
                      Terms of Service
                    </a>{' '}
                    and{' '}
                    <a
                      href="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="font-semibold text-brand-interactive hover:underline"
                    >
                      Privacy Policy
                    </a>
                    .
                  </span>
                </label>

                <div className="relative my-5">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[#E9ECEF] dark:border-[#262626]" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-brand-background dark:bg-[#0D0D0D] px-4 text-[#888] font-semibold">
                      Or continue with email
                    </span>
                  </div>
                </div>

                <form onSubmit={handleAuth} className="space-y-4">
                  <Input
                    icon={<Mail className="w-4 h-4" />}
                    label="Email address"
                    type="email"
                    autoComplete="email"
                    placeholder="Enter your email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />

                  <div className="space-y-1">
                    <PasswordInput
                      label="Password"
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      show={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                      required
                    />
                    <div className="text-right pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setView('forgot');
                          setErrorMsg(null);
                        }}
                        className="text-xs text-brand-interactive font-bold hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={loading}
                      className={`tactile-3d relative overflow-hidden w-full min-h-[52px] py-4 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center space-x-2.5 cursor-pointer disabled:opacity-90 transition-all duration-300 ${submitSuccess
                        ? 'bg-emerald-600 text-white shadow-xl shadow-emerald-600/30'
                        : 'bg-brand-interactive text-white shadow-lg shadow-brand-interactive/30 hover:bg-brand-interactive/90'
                        }`}
                    >
                      {loading && !submitSuccess && (
                        <div
                          className="absolute bottom-0 left-0 h-1.5 bg-white/70 transition-all duration-150 ease-out"
                          style={{ width: `${submitProgress}%` }}
                        />
                      )}

                      {submitSuccess ? (
                        <motion.div
                          initial={{ scale: 0.6, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                          className="flex items-center space-x-2 text-white font-bold"
                        >
                          <div className="w-6 h-6 rounded-lg bg-white/20 flex items-center justify-center">
                            <Check className="w-4 h-4 stroke-[3.5] text-white" />
                          </div>
                          <span>Welcome Back</span>
                        </motion.div>
                      ) : loading ? (
                        <div className="flex items-center space-x-2 text-white">
                          <CheckCircle2 className="w-5 h-5 stroke-[2.2] animate-spin" />
                          <span>Signing In... {submitProgress}%</span>
                        </div>
                      ) : (
                        <>
                          <span>Sign In</span>
                          <ArrowRight className="w-5 h-5" />
                        </>
                      )}
                    </button>
                  </div>

                  <div className="text-center pt-3">
                    <p className="text-[#6C757D] font-medium text-sm">
                      New to Everything Beauty?
                      <button
                        type="button"
                        onClick={() => {
                          setRolePreselected(false);
                          setView('signup');
                          setErrorMsg(null);
                        }}
                        className="ml-2 text-brand-interactive font-bold hover:underline cursor-pointer"
                      >
                        Create Account
                      </button>
                    </p>
                  </div>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

const Input: React.FC<{
  icon: React.ReactNode;
  label: string;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  required?: boolean;
}> = ({ icon, label, type = 'text', autoComplete, placeholder, value, onChange, required }) => (
  <div className="space-y-1.5">
    <label className="text-xs sm:text-[13px] font-semibold text-[#5E586B] dark:text-[#A9A2B8] flex items-center space-x-2">
      <span className="text-brand-interactive">{icon}</span>
      <span>{label}</span>
    </label>
    <input
      type={type}
      autoComplete={autoComplete}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      required={required}
      className="w-full min-h-[52px] p-4 bg-brand-surface dark:bg-[#1A1A1A] border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive rounded-2xl outline-none transition-all font-semibold text-base sm:text-sm text-[#1A1A1A] dark:text-white placeholder:text-[#888]"
    />
  </div>
);

const PasswordInput: React.FC<{
  label: string;
  autoComplete?: string;
  placeholder?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  show: boolean;
  onToggle: () => void;
  required?: boolean;
}> = ({ label, autoComplete, placeholder, value, onChange, show, onToggle, required }) => (
  <div className="space-y-1.5">
    <label className="text-xs sm:text-[13px] font-semibold text-[#5E586B] dark:text-[#A9A2B8] flex items-center space-x-2">
      <span className="text-brand-interactive"><Lock className="w-4 h-4" /></span>
      <span>{label}</span>
    </label>
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        required={required}
        className="w-full min-h-[52px] p-4 pr-12 bg-brand-surface dark:bg-[#1A1A1A] border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive rounded-2xl outline-none transition-all font-semibold text-base sm:text-sm text-[#1A1A1A] dark:text-white placeholder:text-[#888]"
      />
      <button
        type="button"
        onClick={onToggle}
        tabIndex={-1}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6C757D] hover:text-brand-interactive transition-colors p-1 cursor-pointer"
      >
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  </div>
);

export default Auth;
