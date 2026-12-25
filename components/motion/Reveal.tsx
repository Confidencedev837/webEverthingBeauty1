'use client';

import React, { ElementType } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { RevealProps, MOTION_EASE, DEFAULT_DURATION, DEFAULT_Y_OFFSET } from './types';

export const Reveal: React.FC<RevealProps> = ({
  children,
  delay = 0,
  y = DEFAULT_Y_OFFSET,
  duration = DEFAULT_DURATION,
  as: Component = 'div',
  className = '',
  amount = 0.2,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const MotionComponent = motion(Component as ElementType);

  if (shouldReduceMotion) {
    return <Component className={className}>{children}</Component>;
  }

  return (
    <MotionComponent
      initial={{ opacity: 0, y, scale: 0.985 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount }}
      transition={{
        duration,
        delay,
        ease: MOTION_EASE,
      }}
      className={className}
    >
      {children}
    </MotionComponent>
  );
};

export default Reveal;

