import React, { useEffect, useRef } from 'react';
import {
  motion,
  useScroll,
  useTransform,
  useSpring,
  useReducedMotion
} from 'framer-motion';
import { ParallaxLayer } from '../components/motion/MotionPrimitives';
import {
  ShieldCheck,
  Clock,
  Camera,
  CheckCircle2,
  MessageSquare,
  BadgeCheck
} from 'lucide-react';
import { Link } from 'react-router-dom';

const IOS_SPRING = { stiffness: 240, damping: 26, mass: 0.45 };
const IOS_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface MosaicTileSpec {
  id: string;
  sizeClass: string;
  posClass: string;
  bgPos: string;
  opacityClass: string;
  hoverShift: { x: number; y: number };
}

interface MosaicCornerGroup {
  corner: 'top-left' | 'top-right' | 'bottom-right';
  tiles: MosaicTileSpec[];
}

const HERO_MOSAIC_CORNERS: MosaicCornerGroup[] = [
  {
    corner: 'top-left',
    tiles: [
      { id: 'tl-0', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: 'top-2 left-2 sm:top-2.5 sm:left-2.5', bgPos: '5% 5%', opacityClass: 'opacity-95', hoverShift: { x: -4, y: -4 } },
      { id: 'tl-1', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: '-top-2 left-10 sm:left-12', bgPos: '12% 4%', opacityClass: 'opacity-95', hoverShift: { x: -3, y: -5 } },
      { id: 'tl-2', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: 'top-5 -left-2 sm:top-6 sm:-left-2.5', bgPos: '4% 12%', opacityClass: 'opacity-90', hoverShift: { x: -5, y: -3 } },
      { id: 'tl-3', sizeClass: 'w-4 h-4 sm:w-5 sm:h-5', posClass: '-top-5 left-2.5 sm:-top-6 sm:left-3.5', bgPos: '6% 2%', opacityClass: 'opacity-75', hoverShift: { x: -6, y: -6 } },
      { id: 'tl-4', sizeClass: 'w-3.5 h-3.5 sm:w-4 sm:h-4', posClass: 'top-12 -left-4 sm:top-14 sm:-left-5', bgPos: '2% 20%', opacityClass: 'opacity-60', hoverShift: { x: -7, y: -1 } },
      { id: 'tl-5', sizeClass: 'w-3 h-3', posClass: '-top-7 -left-3 sm:-top-8 sm:-left-4', bgPos: '0% 0%', opacityClass: 'opacity-45', hoverShift: { x: -8, y: -8 } }
    ]
  },
  {
    corner: 'top-right',
    tiles: [
      { id: 'tr-0', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: 'top-2 right-2 sm:top-2.5 sm:right-2.5', bgPos: '95% 5%', opacityClass: 'opacity-95', hoverShift: { x: 4, y: -4 } },
      { id: 'tr-1', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: '-top-2 right-10 sm:right-12', bgPos: '88% 4%', opacityClass: 'opacity-95', hoverShift: { x: 3, y: -5 } },
      { id: 'tr-2', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: 'top-5 -right-2 sm:top-6 sm:-right-2.5', bgPos: '96% 12%', opacityClass: 'opacity-90', hoverShift: { x: 5, y: -3 } },
      { id: 'tr-3', sizeClass: 'w-4 h-4 sm:w-5 sm:h-5', posClass: '-top-5 right-2.5 sm:-top-6 sm:right-3.5', bgPos: '94% 2%', opacityClass: 'opacity-75', hoverShift: { x: 6, y: -6 } },
      { id: 'tr-4', sizeClass: 'w-3.5 h-3.5 sm:w-4 sm:h-4', posClass: 'top-12 -right-4 sm:top-14 sm:-right-5', bgPos: '98% 20%', opacityClass: 'opacity-60', hoverShift: { x: 7, y: -1 } },
      { id: 'tr-5', sizeClass: 'w-3 h-3', posClass: '-top-7 -right-3 sm:-top-8 sm:-right-4', bgPos: '100% 0%', opacityClass: 'opacity-45', hoverShift: { x: 8, y: -8 } }
    ]
  },
  {
    corner: 'bottom-right',
    tiles: [
      { id: 'br-0', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: 'bottom-2 right-2 sm:bottom-2.5 sm:right-2.5', bgPos: '95% 95%', opacityClass: 'opacity-95', hoverShift: { x: 4, y: 4 } },
      { id: 'br-1', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: '-bottom-2 right-10 sm:right-12', bgPos: '88% 96%', opacityClass: 'opacity-95', hoverShift: { x: 3, y: 5 } },
      { id: 'br-2', sizeClass: 'w-5 h-5 sm:w-6 sm:h-6', posClass: 'bottom-5 -right-2 sm:bottom-6 sm:-right-2.5', bgPos: '96% 88%', opacityClass: 'opacity-90', hoverShift: { x: 5, y: 3 } },
      { id: 'br-3', sizeClass: 'w-4 h-4 sm:w-5 sm:h-5', posClass: '-bottom-5 right-2.5 sm:-bottom-6 sm:right-3.5', bgPos: '94% 98%', opacityClass: 'opacity-75', hoverShift: { x: 6, y: 6 } },
      { id: 'br-4', sizeClass: 'w-3.5 h-3.5 sm:w-4 sm:h-4', posClass: 'bottom-12 -right-4 sm:bottom-14 sm:-right-5', bgPos: '98% 80%', opacityClass: 'opacity-60', hoverShift: { x: 7, y: 1 } },
      { id: 'br-5', sizeClass: 'w-3 h-3', posClass: '-bottom-7 -right-3 sm:-bottom-8 sm:-right-4', bgPos: '100% 100%', opacityClass: 'opacity-45', hoverShift: { x: 8, y: 8 } }
    ]
  }
];

// Stepped pixel-grid polygon: Corners 1 (TL), 2 (TR), and 3 (BR) carved into crisp 22px squares; Corner 4 (BL) left square
const HERO_CHOPPED_CLIP_PATH = [
  '0% 66px',
  '22px 66px',
  '22px 44px',
  '44px 44px',
  '44px 22px',
  '66px 22px',
  '66px 0%',
  'calc(100% - 66px) 0%',
  'calc(100% - 66px) 22px',
  'calc(100% - 44px) 22px',
  'calc(100% - 44px) 44px',
  'calc(100% - 22px) 44px',
  'calc(100% - 22px) 66px',
  '100% 66px',
  '100% calc(100% - 66px)',
  'calc(100% - 22px) calc(100% - 66px)',
  'calc(100% - 22px) calc(100% - 44px)',
  'calc(100% - 44px) calc(100% - 44px)',
  'calc(100% - 44px) calc(100% - 22px)',
  'calc(100% - 66px) calc(100% - 22px)',
  'calc(100% - 66px) 100%',
  '0% 100%'
].join(', ');

interface HeroMosaicShowcaseProps {
  title: string;
  imageSrc: string;
  imageAlt: string;
}

const HeroMosaicShowcase: React.FC<HeroMosaicShowcaseProps> = ({
  title,
  imageSrc,
  imageAlt
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [isHovered, setIsHovered] = React.useState(false);

  return (
    <div
      className="relative w-full py-5 px-3 sm:px-6 select-none"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="relative w-full aspect-[4/3] lg:aspect-[5/4] group">
        {/* Sharp rectangular container with corners 1, 2, 3 chopped into grid squares */}
        <div
          className="relative w-full h-full overflow-hidden bg-[#171122] shadow-[0_28px_64px_rgba(50,16,77,0.3)]"
          style={{ clipPath: `polygon(${HERO_CHOPPED_CLIP_PATH})` }}
        >
          <img
            src={imageSrc}
            alt={imageAlt}
            loading="eager"
            decoding="async"
            className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.025]"
          />
          {/* Smooth architectural grid lines etched cleanly across the carved corners */}
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(242,210,122,0.38) 1px, transparent 1px), linear-gradient(to bottom, rgba(242,210,122,0.38) 1px, transparent 1px)',
              backgroundSize: '22px 22px',
              maskImage:
                'radial-gradient(circle at 0% 0%, black 0%, transparent 30%), radial-gradient(circle at 100% 0%, black 0%, transparent 30%), radial-gradient(circle at 100% 100%, black 0%, transparent 30%)',
              WebkitMaskComposite: 'source-over'
            }}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#12081B]/85 via-[#12081B]/25 to-transparent" />

          {/* Large thin elongated upright (non-italicized) caption clear of Corner 4 calendar and Corner 3 tiles */}
          <div className="absolute bottom-4 sm:bottom-6 left-16 sm:left-28 right-14 sm:right-20 z-20">
            <p className="font-display-tall font-normal not-italic text-[1.45rem] sm:text-[2.1rem] lg:text-[2.35rem] leading-[1.03] tracking-[0.02em] text-[#FAF1D6] drop-shadow-[0_2px_14px_rgba(0,0,0,0.65)]">
              {title}
            </p>
          </div>
        </div>

        {/* Separated pushed-apart square mosaic blocks on Corner 1 (TL), Corner 2 (TR), Corner 3 (BR) */}
        {HERO_MOSAIC_CORNERS.map((group) =>
          group.tiles.map((tile, idx) => (
            <motion.div
              key={tile.id}
              aria-hidden="true"
              animate={
                prefersReducedMotion
                  ? undefined
                  : isHovered
                    ? { x: tile.hoverShift.x, y: tile.hoverShift.y }
                    : { x: 0, y: 0 }
              }
              transition={{
                type: 'spring',
                stiffness: 320,
                damping: 22,
                delay: idx * 0.02
              }}
              style={{
                backgroundImage: `url(${imageSrc})`,
                backgroundSize: '420% 420%',
                backgroundPosition: tile.bgPos
              }}
              className={`pointer-events-none absolute ${tile.posClass} ${tile.sizeClass} ${tile.opacityClass} rounded-none border border-[#C89B2B]/55 dark:border-brand-gold/55 shadow-[0_6px_16px_rgba(50,16,77,0.22)] z-20`}
            />
          ))
        )}

        {/* Corner 4 (Bottom-Left facing left copy): Floating tilted background-free 3D calendar with layered depth parallax */}
        <ParallaxLayer
          distance={16}
          className="pointer-events-none select-none absolute -bottom-5 -left-2 sm:-bottom-8 sm:-left-6 w-20 sm:w-28 lg:w-[7.5rem] z-30"
        >
          <motion.img
            src="/images/about-calendar-icon.png"
            alt=""
            aria-hidden="true"
            initial={prefersReducedMotion ? { rotate: -14 } : { opacity: 0, scale: 0.85, rotate: -20, y: 12 }}
            animate={
              prefersReducedMotion
                ? { opacity: 1, rotate: -14 }
                : {
                  opacity: 1,
                  scale: 1,
                  y: [0, -7, 0],
                  rotate: [-15, -11, -15]
                }
            }
            transition={
              prefersReducedMotion
                ? undefined
                : {
                  opacity: { duration: 0.45, ease: IOS_EASE },
                  scale: { duration: 0.45, ease: IOS_EASE },
                  y: { repeat: Infinity, duration: 4.4, ease: 'easeInOut' },
                  rotate: { repeat: Infinity, duration: 5.2, ease: 'easeInOut' }
                }
            }
            className="w-full h-auto drop-shadow-[0_18px_28px_rgba(32,12,58,0.45)]"
          />
        </ParallaxLayer>
      </div>
    </div>
  );
};

interface MediaBriefSlotProps {
  slotLabel: string;
  title: string;
  description: string;
  aspectClass?: string;
  scrollDriven?: boolean;
  imageSrc?: string;
  imageAlt?: string;
}

const MediaBriefSlot: React.FC<MediaBriefSlotProps> = ({
  slotLabel,
  title,
  description,
  aspectClass = 'aspect-[4/3]',
  scrollDriven = true,
  imageSrc,
  imageAlt
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start']
  });

  const smoothProgress = useSpring(scrollYProgress, IOS_SPRING);

  const rawScale = useTransform(smoothProgress, [0, 0.36, 0.68, 1], [0.86, 1, 1, 0.94]);
  const rawY = useTransform(smoothProgress, [0, 0.38, 1], [56, 0, -28]);
  const rawRotateX = useTransform(smoothProgress, [0, 0.38, 0.72, 1], [9, 0, 0, -4]);
  const rawOpacity = useTransform(smoothProgress, [0, 0.24, 0.85, 1], [0.35, 1, 1, 0.75]);
  const rawRadius = useTransform(smoothProgress, [0, 0.36, 1], ['4rem', '2.5rem', '3rem']);
  const glowY = useTransform(smoothProgress, [0, 1], [-36, 42]);
  const glowX = useTransform(smoothProgress, [0, 1], [-18, 22]);

  return (
    <div ref={containerRef} className="w-full" style={{ perspective: 1100 }}>
      <motion.div
        style={
          prefersReducedMotion || !scrollDriven
            ? undefined
            : {
              scale: rawScale,
              y: rawY,
              rotateX: rawRotateX,
              opacity: rawOpacity,
              borderRadius: rawRadius,
              willChange: 'transform, opacity, border-radius'
            }
        }
        className={`relative w-full ${aspectClass} rounded-[2.5rem] overflow-hidden bg-gradient-to-br from-[#231036] via-[#171122] to-[#261B12] border border-brand-gold/30 shadow-[0_24px_60px_rgba(50,16,77,0.28)] flex flex-col justify-between ${imageSrc ? '' : 'p-6 sm:p-8'} group`}
      >
        {imageSrc ? (
          <>
            <img
              src={imageSrc}
              alt={imageAlt || title}
              loading={scrollDriven ? 'lazy' : 'eager'}
              decoding="async"
              className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.03]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1A0E24]/75 via-transparent to-transparent" />
            <div className="absolute bottom-5 left-6 right-6 z-10 flex items-center justify-between">
              <p className="font-display-tall font-normal not-italic text-xl sm:text-2xl leading-tight tracking-[0.02em] text-[#FAF1D6] drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)]">
                {title}
              </p>
            </div>
          </>
        ) : (
          <>
            <motion.div
              style={prefersReducedMotion ? undefined : { y: glowY, x: glowX }}
              className="pointer-events-none absolute -top-16 -right-16 w-64 h-64 rounded-full bg-brand-gold/22 blur-3xl"
            />
            <motion.div
              style={prefersReducedMotion ? undefined : { y: glowY }}
              className="pointer-events-none absolute -bottom-16 -left-16 w-64 h-64 rounded-full bg-brand-interactive/32 blur-3xl"
            />

            <div className="relative z-10 flex items-center justify-between">
              <span className="font-editorial text-brand-gold-soft text-sm tracking-normal">
                {slotLabel}
              </span>
              <div className="w-10 h-10 rounded-xl bg-brand-gold/15 border border-brand-gold/30 text-brand-gold-soft flex items-center justify-center">
                <Camera className="w-5 h-5" />
              </div>
            </div>

            <div className="relative z-10 max-w-md space-y-2">
              <p className="font-editorial text-xs text-brand-gold-soft/90">
                image brief (replace with real photo)
              </p>
              <h3 className="text-lg sm:text-xl font-serif font-bold text-white leading-snug">
                {title}
              </h3>
              <p className="text-xs sm:text-sm text-[#D6CFE3] leading-relaxed font-medium">
                {description}
              </p>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
};

const About: React.FC = () => {
  const prefersReducedMotion = useReducedMotion();
  const scenarioRef = useRef<HTMLDivElement | null>(null);
  const ctaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const { scrollYProgress: scenarioProgress } = useScroll({
    target: scenarioRef,
    offset: ['start end', 'center center']
  });
  const scenarioSpring = useSpring(scenarioProgress, IOS_SPRING);
  const scenarioQuoteScale = useTransform(scenarioSpring, [0, 1], [0.92, 1]);
  const scenarioQuoteY = useTransform(scenarioSpring, [0, 1], [44, 0]);
  const scenarioQuoteOpacity = useTransform(scenarioSpring, [0, 0.65], [0.45, 1]);

  const { scrollYProgress: ctaProgress } = useScroll({
    target: ctaRef,
    offset: ['start end', 'center center']
  });
  const ctaSpring = useSpring(ctaProgress, IOS_SPRING);
  const ctaScale = useTransform(ctaSpring, [0, 1], [0.88, 1]);
  const ctaY = useTransform(ctaSpring, [0, 1], [48, 0]);
  const ctaRadius = useTransform(ctaSpring, [0, 1], ['4rem', '2.75rem']);

  const iosReveal = {
    initial: prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: { duration: 0.42, ease: IOS_EASE }
  };

  return (
    <div className="pt-20 sm:pt-24 bg-brand-background dark:bg-[#0D0D0D] min-h-screen overflow-x-hidden">
      {/* 1. Media-First Opening: Start With the Obvious Problem */}
      <section className="relative py-14 sm:py-20 overflow-hidden border-b border-[#E9ECEF] dark:border-[#1E1929]">
        <div className="pointer-events-none absolute top-0 left-1/3 w-[28rem] h-[28rem] rounded-full bg-brand-interactive/10 dark:bg-brand-interactive/20 blur-[130px]" />
        <div className="pointer-events-none absolute bottom-0 right-1/4 w-[24rem] h-[24rem] rounded-full bg-brand-gold/10 dark:bg-brand-gold/12 blur-[120px]" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <motion.div
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: IOS_EASE }}
              className="lg:col-span-6 space-y-6"
            >
              <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-sm sm:text-base font-medium">
                why everything beauty exists
              </p>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-serif font-bold leading-[1.1] tracking-tight text-[#1A1A1A] dark:text-white">
                no more &ldquo;DM for price&rdquo; or{' '}
                <span className="font-editorial font-semibold text-brand-interactive dark:text-brand-gold-soft">
                  ghosted Saturday mornings.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-[#4A4A5A] dark:text-[#C5BFD1] font-medium leading-[1.75] max-w-xl">
                Booking a reliable makeup artist, braider, nail tech, or barber in Nigeria should not feel like a gamble. We built Everything Beauty so customers get trusted beauty agents at their doorstep, and skilled beauty pros get real bookings without begging in DMs.
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to="/services"
                  className="px-6 py-3.5 rounded-2xl bg-brand-interactive hover:bg-brand-interactive/90 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center shadow-lg shadow-brand-interactive/25 active:scale-95 transition-all"
                >
                  Explore Services
                </Link>
                <Link
                  to="/agents"
                  className="px-6 py-3.5 rounded-2xl bg-[#FFF8E7] text-[#5C4106] border border-[#C89B2B]/70 hover:bg-[#32104D] hover:text-white hover:border-[#32104D] dark:bg-[#1F1710] dark:text-[#F6DC8D] dark:border-[#C89B2B]/60 dark:hover:bg-[#F2D27A] dark:hover:text-[#1A1124] font-bold text-xs sm:text-sm inline-flex items-center justify-center active:scale-95 transition-all"
                >
                  Browse Verified Beauty Agents
                </Link>
              </div>
            </motion.div>

            <motion.div
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: IOS_EASE }}
              className="lg:col-span-6"
            >
              <HeroMosaicShowcase
                title="calm morning living-room glam session"
                imageSrc="/images/about-hero-glam.jpg"
                imageAlt="Makeup artist applying soft glam to a smiling customer in morning living-room light"
              />
            </motion.div>
          </div>
        </div>
      </section>

      {/* 2. The Relatable Everyday Scenario (iOS Scroll Morph) */}
      <section
        ref={scenarioRef}
        className="py-16 sm:py-24 bg-gradient-to-b from-brand-surface/50 via-brand-surface/30 to-brand-background dark:from-[#120D1B] dark:via-[#110D19] dark:to-[#0D0D0D]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
            <div className="lg:col-span-5 order-2 lg:order-1">
              <MediaBriefSlot
                slotLabel="media 02 · craft & care"
                title="precision knotless braids"
                description="Vertical portrait of fresh knotless box braids."
                aspectClass="aspect-[4/5]"
                imageSrc="/images/about-knotless-braids.jpg"
                imageAlt="Cleanly parted knotless braids with curls"
              />
            </div>

            <motion.div
              style={
                prefersReducedMotion
                  ? undefined
                  : {
                    scale: scenarioQuoteScale,
                    y: scenarioQuoteY,
                    opacity: scenarioQuoteOpacity,
                    willChange: 'transform, opacity'
                  }
              }
              className="lg:col-span-7 order-1 lg:order-2 max-w-2xl space-y-6"
            >
              <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-sm sm:text-base font-medium">
                a scenario everyone knows
              </p>

              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-serif font-bold text-[#1A1A1A] dark:text-white leading-tight">
                It&apos;s Saturday, 7:15 am, and{' '}
                <span className="font-editorial font-semibold text-brand-interactive dark:text-brand-gold-soft">
                  your appointment is at 11.
                </span>
              </h2>

              <div className="space-y-5 text-base sm:text-[17px] text-[#4A4A5A] dark:text-[#C5BFD1] font-medium leading-[1.85]">
                {[
                  'Two weeks ago, you found a talented stylist on social media. Her work looked amazing, but there were no prices, no booking link, and no clear way to know when she was available.',
                  'You sent a DM. Hours later, she replied. After a few more messages, you finally got a price, paid a deposit, and secured your 11 am appointment.',
                  'You planned your entire morning around it.',
                  "But now, it's Saturday morning, and you're still not sure whether your appointment is still intact. You don't know if the stylist is running late, if the salon is already crowded, or whether you'll arrive only to find out that someone else has taken your slot.",
                  'You start getting ready anyway.',
                  'Meanwhile, the stylist is already overwhelmed. Her inbox is filled with dozens of messages asking about prices, availability, and services. Some people disappear after hearing the price. Others ask for appointments she can no longer accommodate.',
                  'She spends hours managing conversations instead of focusing on her craft and the customers who are ready to book.'
                ].map((paragraph, pIdx) => (
                  <motion.p
                    key={pIdx}
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.98 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, amount: 0.25 }}
                    transition={{ duration: 0.36, delay: pIdx * 0.03, ease: IOS_EASE }}
                  >
                    {paragraph}
                  </motion.p>
                ))}

                <motion.p
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 20, scale: 0.97 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.4, ease: IOS_EASE }}
                  className="text-[#1A1A1A] dark:text-white font-bold border-l-2 border-brand-gold pl-4"
                >
                  The problem isn&apos;t a lack of talented beauty agents or customers willing to pay for great service. It&apos;s the lack of a reliable way to connect them.
                </motion.p>

                <motion.p
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.36, ease: IOS_EASE }}
                >
                  Customers deserve to know what they&apos;re paying for, when they&apos;re booked, and what to expect when they arrive.
                </motion.p>

                <motion.p
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.36, ease: IOS_EASE }}
                >
                  Beauty Agents deserve a better way to manage bookings, communicate with customers, and spend less time chasing appointments.
                </motion.p>

                <motion.p
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 20, scale: 0.97 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.4, ease: IOS_EASE }}
                  className="text-[#1A1A1A] dark:text-brand-gold-soft font-bold text-lg"
                >
                  That&apos;s the experience Everything Beauty is here to change.
                </motion.p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 3. How We Earn Real Trust (Concrete Proof + Media 03) */}
      <section className="py-16 sm:py-24 bg-brand-background dark:bg-[#0D0D0D]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...iosReveal} className="max-w-2xl mb-12 sm:mb-14">
            <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-sm sm:text-base font-medium mb-2">
              built for confidence
            </p>
            <h2 className="text-3xl sm:text-4xl font-serif font-bold text-[#1A1A1A] dark:text-white leading-tight mb-4">
              four things we refuse to <span className="font-editorial font-semibold">compromise on</span>
            </h2>
            <p className="text-base text-[#5A5A6B] dark:text-[#B0B0B0] font-medium leading-relaxed">
              Trust is not a slogan—it comes from clear rules and transparent details before anyone steps into your home.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-14">
            {[
              {
                icon: <BadgeCheck className="w-5 h-5" />,
                title: 'manual profile and portfolio review',
                desc: 'Every beauty agent applies with their location, experience, and real work gallery. Profiles are reviewed before receiving a verified shield on our directory.'
              },
              {
                icon: <CheckCircle2 className="w-5 h-5" />,
                title: 'upfront naira pricing with zero guessing',
                desc: 'Every listed service shows the exact Naira price, estimated duration, and what is included before you book. No surprise doorstep price changes.'
              },
              {
                icon: <MessageSquare className="w-5 h-5" />,
                title: 'tracked status, email, and WhatsApp alerts',
                desc: 'Both customer and beauty agent receive instant booking references, confirmation alerts, status updates, and direct in-app chat so nobody is left in the dark.'
              },
              {
                icon: <Clock className="w-5 h-5" />,
                title: 'doorstep convenience on Nigerian schedules',
                desc: 'Choose specific Lagos or Ibadan areas, share optional GPS landmark notes for easy arrival, and book open time slots cleanly.'
              }
            ].map((item, idx) => (
              <motion.div
                key={item.title}
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 36, scale: 0.93 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, amount: 0.18 }}
                transition={{ duration: 0.42, delay: idx * 0.05, ease: IOS_EASE }}
                whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                className="p-7 sm:p-8 rounded-[2.5rem] bg-brand-surface/50 dark:bg-[#16121F] border border-[#E6DCF2] dark:border-brand-gold/20 hover:border-brand-gold/50 transition-colors active:scale-[0.985]"
              >
                <div className="w-11 h-11 rounded-2xl bg-brand-gold/15 text-[#9E7614] dark:text-brand-gold-soft flex items-center justify-center mb-5">
                  {item.icon}
                </div>
                <h3 className="text-xl font-serif font-bold text-[#1A1A1A] dark:text-white mb-2.5">
                  {item.title}
                </h3>
                <p className="text-sm sm:text-base text-[#5A5A6B] dark:text-[#C5BFD1] leading-relaxed font-medium">
                  {item.desc}
                </p>
              </motion.div>
            ))}
          </div>

          <MediaBriefSlot
            slotLabel="media 03 · trust & hygiene"
            title="clean tools and a warm doorstep arrival"
            description="Everything Beauty agent arriving at a customer's doorstep with a clean brush kit."
            aspectClass="aspect-[4/3] sm:aspect-[16/10] max-w-4xl mx-auto"
            imageSrc="/images/about-doorstep-arrival.jpg"
            imageAlt="Everything Beauty agent arriving at a customer doorstep with her brush kit"
          />
        </div>
      </section>

      {/* 4. Nationwide Coverage & Dual Conversion CTA (Section Skyline Backdrop + Animated Zoom) */}
      <section
        ref={ctaRef}
        className="relative py-20 sm:py-28 overflow-hidden bg-[#140D20]"
      >
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <motion.img
            src="/images/about-nigeria-skyline.jpg"
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            animate={prefersReducedMotion ? undefined : { scale: [1, 1.12, 1] }}
            transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
            className="w-full h-full object-cover object-center opacity-75 dark:opacity-65 will-change-transform"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-brand-background via-[#1A0E24]/35 to-brand-surface dark:from-[#0D0D0D] dark:via-[#140D20]/45 dark:to-[#111]" />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            style={
              prefersReducedMotion
                ? undefined
                : {
                  scale: ctaScale,
                  y: ctaY,
                  borderRadius: ctaRadius,
                  willChange: 'transform, border-radius'
                }
            }
            className="rounded-[2.5rem] sm:rounded-[3rem] p-8 sm:p-12 md:p-16 bg-gradient-to-br from-[#32104D]/92 via-[#241038]/90 to-[#1A1124]/92 backdrop-blur-md border border-brand-gold/35 shadow-2xl text-center relative overflow-hidden"
          >
            <div className="pointer-events-none absolute -top-20 right-10 w-64 h-64 rounded-full bg-brand-gold/15 blur-3xl" />

            <div className="relative z-10 max-w-2xl mx-auto space-y-6">
              <h2 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold text-white leading-tight">
                serving Lagos and Ibadan,{' '}
                <span className="font-editorial font-semibold text-brand-gold-soft">
                  with more cities coming soon.
                </span>
              </h2>

              <p className="text-sm sm:text-base text-[#D6CFE3] font-medium leading-relaxed">
                Whether you are booking your next look without leaving your home, or you are a skilled beauty agent tired of losing bookings in DMs, your space is waiting here.
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
                <Link
                  to="/services"
                  className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-brand-interactive hover:bg-brand-interactive/90 text-white font-black text-sm inline-flex items-center justify-center shadow-lg shadow-brand-interactive/30 active:scale-95 transition-all"
                >
                  Book a Beauty Service
                </Link>
                <Link
                  to="/auth?mode=signup&role=agent"
                  className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-white/10 border border-brand-gold-soft/70 text-[#FFE8A3] hover:bg-brand-gold-soft hover:text-[#1A1124] hover:border-brand-gold-soft font-bold text-sm inline-flex items-center justify-center space-x-2 active:scale-95 transition-all"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Join as a Beauty Agent</span>
                </Link>
              </div>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
};

export default About;
