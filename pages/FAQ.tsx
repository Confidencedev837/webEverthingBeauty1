import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ChevronRight, HelpCircle, MessageCircle, ArrowRight, Headphones } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import SupportDeskDrawer from '../components/SupportDeskDrawer';
import { UserRole } from '../types';
import { MOTION_SPRINGS, ParallaxLayer, triggerHaptic } from '../components/motion/MotionPrimitives';

// Diagonal twin-corner stepped ribbon cutouts (Top-Right & Bottom-Left) — distinct from About's 3-corner square mosaic
const FAQ_DIAGONAL_CLIP_PATH = [
  '0% 0%',
  'calc(100% - 84px) 0%',
  'calc(100% - 84px) 18px',
  'calc(100% - 42px) 18px',
  'calc(100% - 42px) 38px',
  '100% 38px',
  '100% 100%',
  '84px 100%',
  '84px calc(100% - 18px)',
  '42px calc(100% - 18px)',
  '42px calc(100% - 38px)',
  '0% calc(100% - 38px)'
].join(', ');

interface FaqRibbonBar {
  id: string;
  sizeClass: string;
  posClass: string;
  bgPos: string;
  shift: { x: number; y: number };
}

const FAQ_CORNER_BARS: FaqRibbonBar[] = [
  { id: 'tr-a', sizeClass: 'w-9 h-3.5 sm:w-10 sm:h-4', posClass: '-top-1 right-10 sm:right-11', bgPos: '86% 4%', shift: { x: 4, y: -4 } },
  { id: 'tr-b', sizeClass: 'w-8 h-3.5 sm:w-9 sm:h-4', posClass: 'top-3.5 -right-1.5', bgPos: '96% 12%', shift: { x: 6, y: -2 } },
  { id: 'tr-c', sizeClass: 'w-5 h-3', posClass: '-top-4 right-2', bgPos: '98% 2%', shift: { x: 7, y: -6 } },
  { id: 'bl-a', sizeClass: 'w-9 h-3.5 sm:w-10 sm:h-4', posClass: '-bottom-1 left-10 sm:left-11', bgPos: '14% 96%', shift: { x: -4, y: 4 } },
  { id: 'bl-b', sizeClass: 'w-8 h-3.5 sm:w-9 sm:h-4', posClass: 'bottom-3.5 -left-1.5', bgPos: '4% 88%', shift: { x: -6, y: 2 } },
  { id: 'bl-c', sizeClass: 'w-5 h-3', posClass: '-bottom-4 left-2', bgPos: '2% 98%', shift: { x: -7, y: 6 } }
];

const FaqSteppedShowcase: React.FC = () => {
  const prefersReducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  return (
    <div
      className="relative w-full py-4 px-2 sm:px-4 select-none"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="relative w-full aspect-[16/10] group">
        {/* Top-Left & Bottom-Right precision champagne-gold architectural L-brackets */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 -left-2 w-6 h-6 border-t-2 border-l-2 border-[#C89B2B]/75 z-20"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-2 -right-2 w-6 h-6 border-b-2 border-r-2 border-[#C89B2B]/75 z-20"
        />

        {/* Sharp diagonal-stepped frame */}
        <div
          className="relative w-full h-full overflow-hidden bg-[#4B2B99] shadow-[0_24px_56px_rgba(50,16,77,0.28)]"
          style={{ clipPath: `polygon(${FAQ_DIAGONAL_CLIP_PATH})` }}
        >
          <img
            src="/images/faq-hero-visual.png"
            alt="Questions and answers illustration for Everything Beauty support"
            loading="eager"
            decoding="async"
            className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/15" />
        </div>

        {/* Separated horizontal stepped ribbon bars on Top-Right & Bottom-Left */}
        {FAQ_CORNER_BARS.map((bar, idx) => (
          <motion.div
            key={bar.id}
            aria-hidden="true"
            animate={
              prefersReducedMotion
                ? undefined
                : hovered
                  ? { x: bar.shift.x, y: bar.shift.y }
                  : { x: 0, y: 0 }
            }
            transition={{ type: 'spring', stiffness: 320, damping: 22, delay: idx * 0.02 }}
            style={{
              backgroundImage: "url('/images/faq-hero-visual.png')",
              backgroundSize: '360% 360%',
              backgroundPosition: bar.bgPos
            }}
            className={`pointer-events-none absolute ${bar.posClass} ${bar.sizeClass} rounded-none border border-[#C89B2B]/60 shadow-[0_6px_16px_rgba(50,16,77,0.25)] z-20`}
          />
        ))}
      </div>
    </div>
  );
};

const FAQ: React.FC = () => {
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [openFaqKey, setOpenFaqKey] = useState<string | null>('0-0');
  const { user, currentUser, role } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const faqs = [
    {
      category: "For Customers",
      questions: [
        { q: 'How do you verify Beauty Agents?', a: 'Every beauty agent undergoes rigorous identity validation, background credential review, and portfolio auditing prior to approval. We only accept the top 5% of applicants.' },
        { q: 'Is my booking payment secure?', a: 'Yes. Appointments are recorded with full transparency and verified against completed sessions. Payments are held securely in escrow until the service is successfully completed.' },
        { q: 'Can I reschedule an appointment?', a: 'Absolutely. You can seamlessly manage or reschedule appointments directly via your customer dashboard up to 12 hours before the scheduled time.' },
        { q: 'What happens if a professional is late?', a: 'Our agents operate under strict punctuality guidelines. You will receive a partial refund or discount if a verified delay occurs. We value your time above all else.' },
      ]
    },
    {
      category: "For Agents (Professionals)",
      questions: [
        { q: 'How do I get paid?', a: 'Payments are disbursed directly to your registered bank account within 24 hours of a successfully completed appointment. No hidden delays.' },
        { q: 'Can I set my own prices?', a: 'Absolutely. You are your own boss. You have full control over your service menu, custom pricing, and availability schedule.' },
        { q: 'Is there a fee to join?', a: 'Joining Everything Beauty is currently completely free. We only take a small platform commission when you successfully complete a booking.' },
      ]
    }
  ];

  const fadeInUp = {
    initial: { opacity: 0, y: 40 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true },
    transition: { duration: 0.7, ease: [0.25, 0.46, 0.45, 0.94] as [number, number, number, number] }
  };

  return (
    <div className="bg-brand-background dark:bg-[#0D0D0D] min-h-screen relative overflow-hidden">

      {/* Background Decorative Blur */}
      <div className="absolute top-0 left-0 w-full h-[50vh] bg-gradient-to-b from-brand-interactive/10 to-transparent pointer-events-none" />
      <div className="absolute top-[-10%] right-[-5%] w-[40vw] h-[40vw] bg-brand-interactive/20 rounded-[4rem] blur-[100px] pointer-events-none" />

      {/* Hero Section */}
      <section className="pt-32 pb-16 sm:pt-40 sm:pb-24 px-4 sm:px-6 relative z-10 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-8 items-center">
          <motion.div {...fadeInUp}>
            <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-sm sm:text-base font-medium mb-4">
              clarity &amp; transparency
            </p>
            <h1 className="text-5xl sm:text-6xl md:text-7xl font-serif font-bold mb-6 text-[#1A1A1A] dark:text-white leading-tight">
              How can we <br className="hidden lg:block" /><span className="font-editorial font-semibold text-brand-interactive">help?</span>
            </h1>
            <p className="text-lg sm:text-xl text-[#5A5A6B] dark:text-[#B0B0B0] font-medium leading-relaxed max-w-lg">
              Everything you need to know about navigating the Everything Beauty marketplace safely and efficiently.
            </p>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.55, ease: 'easeOut' }}
            className="relative"
          >
            <ParallaxLayer distance={14}>
              <FaqSteppedShowcase />
            </ParallaxLayer>
          </motion.div>
        </div>
      </section>

      {/* FAQ Content */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-32 relative z-10">
        <div className="space-y-20">
          {faqs.map((section, sIdx) => (
            <motion.div
              key={sIdx}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              viewport={{ once: true }}
            >
              <div className="flex items-center space-x-4 mb-10">
                <div className="w-12 h-12 bg-brand-surface dark:bg-[#1A1A1A] rounded-2xl flex items-center justify-center border border-[#E9ECEF] dark:border-[#2D2D2D] shadow-sm">
                  <HelpCircle className="w-6 h-6 text-brand-interactive" />
                </div>
                <h2 className="text-3xl font-serif font-bold text-[#1A1A1A] dark:text-white">
                  {section.category}
                </h2>
              </div>

              <div className="space-y-4 sm:space-y-5">
                {section.questions.map((faq, idx) => {
                  const key = `${sIdx}-${idx}`;
                  const isOpen = openFaqKey === key;
                  return (
                    <motion.div
                      key={key}
                      layout
                      initial={{ opacity: 0, y: 14 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: idx * 0.05 }}
                      viewport={{ once: true }}
                      className={`bg-brand-background dark:bg-[#1A1A1A] rounded-[2rem] border-2 transition-colors shadow-lg overflow-hidden ${isOpen
                        ? 'border-brand-interactive/50 shadow-xl'
                        : 'border-[#E9ECEF] dark:border-[#2D2D2D] hover:border-brand-interactive/30'
                        }`}
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => {
                          triggerHaptic(6);
                          setOpenFaqKey(isOpen ? null : key);
                        }}
                        className="w-full flex justify-between items-center text-left font-bold text-lg sm:text-xl text-[#1A1A1A] dark:text-white p-6 sm:p-8 select-none cursor-pointer"
                      >
                        <span className="pr-6">{faq.q}</span>
                        <motion.span
                          animate={{ rotate: isOpen ? 90 : 0 }}
                          transition={MOTION_SPRINGS.snappy}
                          className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors shadow-sm ${isOpen
                            ? 'bg-brand-interactive text-white'
                            : 'bg-brand-surface dark:bg-[#252525] text-[#1A1A1A] dark:text-white'
                            }`}
                        >
                          <ChevronRight className="w-5 h-5" />
                        </motion.span>
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            key="answer"
                            initial={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            transition={MOTION_SPRINGS.gentle}
                            className="overflow-hidden"
                          >
                            <div className="px-6 sm:px-8 pb-6 sm:pb-8 pt-0">
                              <p className="text-base sm:text-lg text-[#6C757D] dark:text-[#B0B0B0] leading-relaxed border-t border-[#E9ECEF] dark:border-[#2D2D2D] pt-6">
                                {faq.a}
                              </p>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          ))}
        </div>

        {/* Still Have Questions CTA */}
        <motion.div
          {...fadeInUp}
          className="mt-32 p-8 sm:p-12 bg-brand-interactive text-white rounded-[3rem] text-center shadow-2xl shadow-brand-interactive/30 relative overflow-hidden group"
        >
          {/* Background Decorative Rings */}
          <div className="absolute -top-20 -right-20 w-64 h-64 border-[40px] border-white/10 rounded-[3rem] group-hover:scale-110 transition-transform duration-700" />
          <div className="absolute -bottom-20 -left-20 w-48 h-48 border-[30px] border-white/10 rounded-[3rem] group-hover:scale-110 transition-transform duration-700" />

          <div className="relative z-10">
            <div className="w-20 h-20 bg-brand-background text-brand-interactive rounded-3xl flex items-center justify-center mx-auto mb-8 shadow-xl transform group-hover:-translate-y-2 transition-transform duration-500">
              <MessageCircle className="w-10 h-10" />
            </div>
            <h3 className="text-3xl sm:text-4xl font-serif font-black mb-4">Still have questions?</h3>
            <p className="text-white/80 text-lg mb-10 max-w-lg mx-auto">
              Our support team is available 24/7 to help you with any issues, inquiries, or feedback.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setIsSupportOpen(true)}
                className="inline-flex items-center justify-center space-x-2.5 bg-white text-brand-primary hover:bg-white/95 px-7 py-4 rounded-full font-bold text-base transition-all active:scale-95 shadow-xl cursor-pointer"
              >
                <Headphones className="w-5 h-5" />
                <span>Chat with Support</span>
              </button>
              <Link
                to="/contact"
                className="inline-flex items-center justify-center space-x-2.5 bg-[#1A1A1A] hover:bg-black text-white px-7 py-4 rounded-full font-bold text-base transition-all active:scale-95 shadow-xl"
              >
                <span>Contact Us</span>
                <ArrowRight className="w-5 h-5" />
              </Link>
            </div>
          </div>
        </motion.div>
      </section>

      <SupportDeskDrawer
        isOpen={isSupportOpen}
        onClose={() => setIsSupportOpen(false)}
        userId={user?.id || currentUser?.id}
        userName={currentUser?.name || 'Guest'}
        userEmail={currentUser?.email || user?.email || undefined}
        userRole={role === UserRole.AGENT ? 'AGENT' : 'CUSTOMER'}
      />
    </div>
  );
};

export default FAQ;
