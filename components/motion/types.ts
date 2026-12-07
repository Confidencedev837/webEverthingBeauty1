import { ElementType, ReactNode } from 'react';

export const MOTION_EASE = [0.22, 1, 0.36, 1] as const;

export const DEFAULT_DURATION = 0.6;
export const DEFAULT_Y_OFFSET = 24;
export const DEFAULT_STAGGER = 0.1;
export const DEFAULT_GRID_STAGGER = 0.08;

export interface RevealProps {
  children: ReactNode;
  delay?: number;
  y?: number;
  duration?: number;
  as?: ElementType;
  className?: string;
  amount?: number;
}

export interface RevealGroupProps {
  children: ReactNode;
  stagger?: number;
  delayChildren?: number;
  as?: ElementType;
  className?: string;
  amount?: number;
}

export interface RevealItemProps {
  children: ReactNode;
  y?: number;
  duration?: number;
  as?: ElementType;
  className?: string;
}

