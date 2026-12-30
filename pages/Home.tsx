import React, { Suspense, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import GuestHome from './GuestHome';
import LoadingState from '../components/LoadingState';
import { lazyWithRetry } from '../services/lazyWithRetry';
import {
  getPostAuthRedirect,
  consumePostAuthRedirect,
  resolveRoleSafePostAuthDestination,
} from '../services/navigationState';

const CustomerHome = lazyWithRetry(() => import('./CustomerHome'));
const AgentHome = lazyWithRetry(() => import('./AgentHome'));

const Home: React.FC = () => {
  const { user, profile, role, loading } = useAuth();
  const navigate = useNavigate();
  const redirectedRef = useRef(false);

  const pendingDestination =
    !loading && user && profile?.user_type
      ? resolveRoleSafePostAuthDestination(profile.user_type, getPostAuthRedirect())
      : null;

  useEffect(() => {
    if (loading || !user) return;
    if (!profile?.user_type) {
      navigate('/auth');
      return;
    }
    if (redirectedRef.current) return;
    const rawPending = getPostAuthRedirect();
    if (!rawPending) return;
    const consumed = consumePostAuthRedirect();
    const safeDestination = resolveRoleSafePostAuthDestination(profile.user_type, consumed);
    if (safeDestination && safeDestination !== '/') {
      redirectedRef.current = true;
      navigate(safeDestination, { replace: true });
    }
  }, [user, profile, loading, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-surface dark:bg-[#0D0D0D]">
        <LoadingState message="Almost ready..." />
      </div>
    );
  }

  if (!user) {
    return <GuestHome />;
  }

  if (!profile?.user_type) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-surface dark:bg-[#0D0D0D]">
        <LoadingState message="Setting up your account..." />
      </div>
    );
  }

  if (pendingDestination && pendingDestination !== '/') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-surface dark:bg-[#0D0D0D]">
        <LoadingState message="Taking you straight to your studio..." />
      </div>
    );
  }

  const homeFallback = (
    <div className="min-h-screen flex items-center justify-center bg-brand-background dark:bg-[#0D0D0D]">
      <LoadingState message="Loading your workspace..." />
    </div>
  );

  if (role === UserRole.AGENT) {
    return (
      <Suspense fallback={homeFallback}>
        <AgentHome />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={homeFallback}>
      {role === UserRole.ADMIN && (
        <div className="pt-20 md:pt-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
          <div className="py-3.5 px-4 sm:px-5 rounded-3xl bg-[#160A24] text-white border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-brand-accent shrink-0" />
              <p className="text-xs sm:text-sm font-semibold truncate">
                Signed in as Admin — open Company Ops for live analytics, bookings, catalog, and alerts.
              </p>
            </div>
            <Link
              to="/admin/dashboard"
              className="shrink-0 min-h-[40px] px-4 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Open Admin Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
      <CustomerHome />
    </Suspense>
  );
};

export default Home;
