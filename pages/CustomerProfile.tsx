import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import { MOTION_EASINGS } from '../components/motion/MotionPrimitives';
import { useAuth } from '../context/AuthContext';
import CustomerProfileEditor from '../components/customer/CustomerProfileEditor';
import ConfirmActionModal from '../components/ConfirmActionModal';
import { prepareAuthRedirect } from '../services/navigationState';

const CustomerProfile: React.FC = () => {
  const { user, currentUser, signOut, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const openPinByDefault = searchParams.get('locate') === 'true';

  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate(prepareAuthRedirect(`${location.pathname}${location.search}${location.hash}`), {
        replace: true,
      });
    }
  }, [authLoading, user, navigate, location.pathname, location.search, location.hash]);

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
    setIsSignOutConfirmOpen(false);
    navigate('/auth');
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#F7F3FC] dark:bg-[#0D0C10] pt-24 pb-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
          <div className="h-10 w-44 rounded-xl bg-brand-interactive/10 dark:bg-white/[0.06]" />
          <div className="h-72 w-full rounded-2xl bg-white/80 dark:bg-white/[0.04]" />
        </div>
      </div>
    );
  }

  const firstName = (currentUser?.name || 'friend').trim().split(' ')[0];

  return (
    <div className="min-h-screen bg-[#F7F3FC] dark:bg-[#0D0C10] text-[#191521] dark:text-white pt-20 md:pt-24 pb-28 md:pb-16 relative overflow-x-clip">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-5xl h-64 bg-gradient-to-b from-brand-interactive/[0.08] via-brand-accent/[0.04] to-transparent dark:from-brand-interactive/[0.14] blur-3xl"
      />

      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Link
            to="/dashboard"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white/90 dark:bg-[#171421] border border-[#E3D9F0] dark:border-[#2C253A] text-sm font-semibold text-[#191521] dark:text-white hover:border-brand-interactive hover:text-brand-interactive inline-flex items-center gap-2 transition-all active:scale-95"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
        </div>

        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: MOTION_EASINGS.appleEaseOut }}
          className="pb-8 border-b border-[#E3D9F0] dark:border-[#231F2D] mb-8"
        >
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#191521] dark:text-white">
            Edit your{' '}
            <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
              profile
            </span>
          </h1>
          <p className="text-sm text-[#5E586B] dark:text-[#A8A3B5] mt-1.5 max-w-xl leading-relaxed">
            Hi {firstName}, update your photo, short bio, and Google-pinned doorstep address here so verified beauty agents can prepare well and find you without hassle.
          </p>
        </motion.header>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.06, ease: MOTION_EASINGS.appleEaseOut }}
        >
          <CustomerProfileEditor
            defaultOpenLocationFinder={openPinByDefault}
            onRequestSignOut={() => setIsSignOutConfirmOpen(true)}
          />
        </motion.div>
      </div>

      <ConfirmActionModal
        isOpen={isSignOutConfirmOpen}
        question="Are you sure you want to sign out?"
        description="You can sign back in anytime to check your bookings and saved services."
        cancelLabel="Go Back"
        confirmLabel="Yes, Sign Out"
        tone="danger"
        isLoading={signingOut}
        onClose={() => setIsSignOutConfirmOpen(false)}
        onConfirm={() => void handleConfirmSignOut()}
      />
    </div>
  );
};

export default CustomerProfile;
