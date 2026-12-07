
import React, { useState, useEffect, useRef } from 'react';
import { motion, useInView, useSpring, useTransform } from 'framer-motion';

interface StatBlockProps {
  number: number;
  label: string;
  suffix?: string;
  microTexts: string[];
  icon: React.ReactNode;
}

const StatBlock: React.FC<StatBlockProps> = ({ number, label, suffix = '', microTexts, icon }) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, amount: 0.5 });
  
  const springValue = useSpring(0, {
    stiffness: 40,
    damping: 20,
    duration: 2000,
  });

  const displayValue = useTransform(springValue, (latest) => 
    Math.floor(latest).toLocaleString() + suffix
  );

  const [microIndex, setMicroIndex] = useState(0);

  useEffect(() => {
    if (isInView) {
      springValue.set(number);
    }
  }, [isInView, springValue, number]);

  useEffect(() => {
    const interval = setInterval(() => {
      setMicroIndex((prev) => (prev + 1) % microTexts.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [microTexts.length]);

  return (
    <div 
      ref={ref} 
      className="flex flex-col items-center text-center p-8 bg-brand-background dark:bg-[#1A1A1A] rounded-[2.5rem] border border-[#E9ECEF] dark:border-brand-gold/20 transition-all duration-500 hover:scale-105 shadow-xl hover:border-brand-gold/60 hover:shadow-[0_0_40px_rgba(200,155,43,0.25)] group"
    >
      <div className="text-brand-gold mb-6 w-14 h-14 flex items-center justify-center bg-brand-gold/10 dark:bg-brand-gold/10 rounded-2xl group-hover:rotate-12 transition-transform duration-300 shadow-[0_0_15px_rgba(200,155,43,0.2)]">
        {icon}
      </div>
      <motion.h3 className="text-4xl md:text-5xl font-bold bg-gradient-to-r from-[#6C35A6] via-[#9B63D6] to-[#C89B2B] dark:from-[#C8B3E6] dark:via-[#E2C275] dark:to-[#F2D27A] bg-clip-text text-transparent mb-2 tracking-tight">
        <motion.span>{displayValue}</motion.span>
      </motion.h3>
      <p className="text-lg font-bold text-[#1A1A1A] dark:text-white mb-4 text-[10px]">
        {label}
      </p>
      <div className="h-12 overflow-hidden relative w-full border-t border-[#E9ECEF] dark:border-[#2D2D2D] pt-4">
        {microTexts.map((text, idx) => (
          <motion.p
            key={idx}
            initial={{ opacity: 0, y: 10 }}
            animate={{ 
              opacity: microIndex === idx ? 1 : 0, 
              y: microIndex === idx ? 0 : -10 
            }}
            transition={{ duration: 0.5, ease: "easeInOut" }}
            className="text-[11px] font-medium text-[#6C757D] dark:text-[#B0B0B0] absolute inset-0 flex items-center justify-center px-4"
          >
            {text}
          </motion.p>
        ))}
      </div>
    </div>
  );
};

export default StatBlock;
