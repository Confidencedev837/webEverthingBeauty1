import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Service } from '../types';

interface BookingModalProps {
  service: Service;
  isOpen: boolean;
  onClose: () => void;
}

const BookingModal: React.FC<BookingModalProps> = ({ service, isOpen, onClose }) => {
  const navigate = useNavigate();

  useEffect(() => {
    if (isOpen && service?.id) {
      onClose();
      navigate(`/book/${service.id}`);
    }
  }, [isOpen, service?.id, navigate, onClose]);

  return null;
};

export default BookingModal;
