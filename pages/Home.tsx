import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import GuestHome from './GuestHome';
import CustomerHome from './CustomerHome';
import AgentHome from './AgentHome';
import LoadingState from '../components/LoadingState';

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
        <LoadingState message="Preparing your beauty experience..." />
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

  if (role === UserRole.AGENT) {
    return <AgentHome />;
  }

  return <CustomerHome />;
};

export default Home;
