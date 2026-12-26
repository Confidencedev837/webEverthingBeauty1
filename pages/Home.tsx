import React, { Suspense, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import GuestHome from './GuestHome';
import LoadingState from '../components/LoadingState';
import { lazyWithRetry } from '../services/lazyWithRetry';

const CustomerHome = lazyWithRetry(() => import('./CustomerHome'));
const AgentHome = lazyWithRetry(() => import('./AgentHome'));

const Home: React.FC = () => {
  const { user, profile, role, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user && !profile?.user_type) {
      navigate('/auth');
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
      <CustomerHome />
    </Suspense>
  );
};

export default Home;
