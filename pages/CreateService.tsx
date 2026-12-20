import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import LoadingState from '../components/LoadingState';
import ServiceCreatorFlow from '../components/agent/ServiceCreatorFlow';
import ServiceShareModal from '../components/agent/ServiceShareModal';
import { Service, UserRole } from '../types';

/**
 * Full-page route (/agent/create-service) hosting the exact same unified
 * ServiceCreatorFlow used inside the Agent Dashboard modal.
 */
const CreateService: React.FC = () => {
  const { user, role, loading } = useAuth();
  const navigate = useNavigate();
  const { showSnackbar } = useSnackbar();

  const [publishedService, setPublishedService] = useState<Partial<Service> | null>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      showSnackbar('Please sign in to post a service.', 'info');
      navigate(`/auth?redirect=${encodeURIComponent('/agent/create-service')}`, { replace: true });
      return;
    }
    if (role && role !== UserRole.AGENT && role !== UserRole.ADMIN) {
      showSnackbar('Only beauty specialists can post services.', 'info');
      navigate('/', { replace: true });
    }
  }, [loading, user, role, navigate, showSnackbar]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-brand-background dark:bg-[#0D0D0D] pt-28 flex items-start justify-center">
        <LoadingState message="Opening your service studio..." />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-background dark:bg-[#0D0D0D] pt-16 sm:pt-20 pb-8">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="w-full"
      >
        <ServiceCreatorFlow
          agentId={user.id}
          mode="page"
          onClose={() => navigate('/agent/dashboard')}
          onSuccess={(created) => {
            setPublishedService(created);
            setIsShareOpen(true);
          }}
        />
      </motion.div>

      <ServiceShareModal
        service={publishedService}
        isOpen={isShareOpen}
        onClose={() => {
          setIsShareOpen(false);
          if (publishedService?.id) {
            navigate(`/services?all=true&highlight=${encodeURIComponent(publishedService.id)}`);
          } else {
            navigate('/services?all=true');
          }
        }}
      />
    </div>
  );
};

export default CreateService;
