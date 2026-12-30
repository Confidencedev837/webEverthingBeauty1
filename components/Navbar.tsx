import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from 'framer-motion';
import { IOS_MORPH_SNAPPY } from './motion/iosMorph';
import {
  Home,
  LayoutGrid,
  Users,
  Info,
  MessageSquare,
  User as UserIcon,
  LogOut,
  ChevronDown
} from 'lucide-react';
import ThemeToggle, { getThemeDisplay } from './ThemeToggle';
import ConfirmActionModal from './ConfirmActionModal';
import { ThemeMode, UserRole } from '../types';
import { useAuth } from '../context/AuthContext';
import { useNavigationState } from '../services/navigationState';
import { getOriginFromElement, ThemeTransitionOrigin } from '../services/themeTransition';

interface NavbarProps {
  themeMode: ThemeMode;
  toggleTheme: (origin?: ThemeTransitionOrigin) => void;
}

const Navbar: React.FC<NavbarProps> = ({ themeMode, toggleTheme }) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { user, profile, currentUser, role, signOut } = useAuth();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const roleLabel =
    role === UserRole.ADMIN ? 'Admin' : role === UserRole.AGENT ? 'Beauty Agent' : null;

  // Close dropdown on route change
  useEffect(() => {
    setIsProfileMenuOpen(false);
  }, [location.pathname]);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const getInitialsSvg = (name: string): string => {
    const initials = name
      ? name.trim().split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase()
      : 'U';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" dominant-baseline="central">${initials}</text></svg>`;
    return `data:image/svg+xml;base64,${btoa(svg)}`;
  };

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setIsScrolled(window.scrollY > 20);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const getDashboardPath = (): string => {
    if (role === UserRole.ADMIN) return '/admin/dashboard';
    if (role === UserRole.AGENT) return '/agent/dashboard';
    return '/dashboard';
  };

  const handleHomeClick = () => {
    if (window.location.hash === '#/' || window.location.hash === '' || window.location.pathname === '/') {
      if ((window as any).lenis) {
        (window as any).lenis.scrollTo(0, { duration: 1.2 });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const { lastAgentId, lastServiceId, activeBookingServiceId } = useNavigationState();
  const mobileThemeMeta = getThemeDisplay(themeMode, 'w-4 h-4');

  const servicesPath = !user
    ? '/services'
    : activeBookingServiceId
      ? `/book/${activeBookingServiceId}`
      : lastServiceId
        ? `/services/${lastServiceId}`
        : '/services';
  const agentsPath = lastAgentId ? `/${lastAgentId}` : '/agents';

  const navLinks = [
    {
      name: 'Home',
      path: '/',
      icon: <Home className="w-5 h-5" />,
      checkActive: () => location.pathname === '/'
    },
    {
      name: 'Services',
      path: servicesPath,
      icon: <LayoutGrid className="w-5 h-5" />,
      checkActive: () => location.pathname.startsWith('/services') || location.pathname.startsWith('/book')
    },
    {
      name: 'Agents',
      path: agentsPath,
      icon: <Users className="w-5 h-5" />,
      checkActive: () => location.pathname.startsWith('/agent') || location.pathname.startsWith('/agents')
    },
    {
      name: 'FAQ',
      path: '/faq',
      icon: <MessageSquare className="w-5 h-5" />,
      checkActive: () => location.pathname === '/faq'
    },
    {
      name: 'Why EB?',
      path: '/about',
      icon: <Info className="w-5 h-5" />,
      checkActive: () => location.pathname === '/about'
    },
    {
      name: 'Contact',
      path: '/contact',
      icon: <MessageSquare className="w-5 h-5" />,
      checkActive: () => location.pathname === '/contact'
    },
  ];

  const handleSignOut = async () => {
    setIsSigningOut(true);
    await signOut();
    setIsSigningOut(false);
    setIsSignOutConfirmOpen(false);
    navigate('/');
  };

  return (
    <LayoutGroup id="eb-navbar-morph">
      {/* --- TOP HEADER (Desktop & Mobile) --- */}
      <nav
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${isScrolled
          ? 'bg-white/90 dark:bg-[#0D0D0D]/90 backdrop-blur-md shadow-sm border-b border-black/5 dark:border-white/5'
          : 'bg-transparent'
          }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16 md:h-20">
            {/* Brand Wordmark & Mantra */}
            <Link to="/" onClick={handleHomeClick} className="flex items-center group min-w-0">
              <div className="flex flex-col min-w-0">
                <span className="text-lg sm:text-xl md:text-2xl font-serif font-bold tracking-tighter text-brand-primary dark:text-white leading-none truncate">
                  Everything<span className="text-brand-interactive ml-1">Beauty</span>
                </span>
                <span className="text-[10px] sm:text-xs font-sans font-semibold text-[#4A4A5A] dark:text-[#C8B3E6] tracking-wide leading-tight mt-0.5 select-none whitespace-nowrap">
                  Where beauty comes to you
                </span>
              </div>
            </Link>

            {/* Desktop Navigation Links with Gliding Spring Indicator */}
            <div className="hidden md:flex items-center space-x-8">
              {navLinks.map((link) => {
                const isActive = link.checkActive();
                return (
                  <NavLink
                    key={link.name}
                    to={link.path}
                    onClick={link.path === '/' ? handleHomeClick : undefined}
                    className={`relative py-1 text-sm font-bold transition-colors duration-200 hover:text-brand-interactive ${isActive ? 'text-brand-interactive font-extrabold' : 'text-[#6C757D] dark:text-[#B0B0B0]'
                      }`}
                  >
                    <span>{link.name}</span>
                    {isActive && (
                      <motion.span
                        layoutId={prefersReducedMotion ? undefined : 'navbar-desktop-active'}
                        transition={IOS_MORPH_SNAPPY}
                        className="absolute inset-x-0 -bottom-1 h-[2px] rounded-full bg-brand-interactive"
                      />
                    )}
                  </NavLink>
                );
              })}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center space-x-2 sm:space-x-3 md:space-x-4 shrink-0">
              {/* On phones, signed-in users switch theme inside the profile menu to keep the header clean */}
              <div className={user ? 'hidden md:block' : 'block'}>
                <ThemeToggle mode={themeMode} onToggle={toggleTheme} />
              </div>

              {user ? (
                /* Shared-Element Morphing Profile Control -> Floating Menu */
                <div className="relative" ref={dropdownRef}>
                  {/* Invisible footprint spacer while expanded so header never shifts */}
                  {isProfileMenuOpen && (
                    <div
                      aria-hidden="true"
                      className="flex items-center space-x-1.5 sm:space-x-2.5 p-1 sm:px-3 sm:py-1.5 opacity-0 pointer-events-none select-none"
                    >
                      <div className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
                      <div className="hidden sm:flex flex-col pr-1 min-w-0">
                        <span className="text-xs font-bold leading-tight max-w-[90px] md:max-w-[120px] truncate">
                          {currentUser?.name || 'Account'}
                        </span>
                        {roleLabel && (
                          <span className="text-[10px] font-semibold">{roleLabel}</span>
                        )}
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 hidden sm:block" />
                    </div>
                  )}

                  {!isProfileMenuOpen && (
                    <motion.button
                      type="button"
                      layoutId={prefersReducedMotion ? undefined : 'navbar-profile-morph'}
                      transition={IOS_MORPH_SNAPPY}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                      onClick={() => setIsProfileMenuOpen(true)}
                      style={{ borderRadius: 20 }}
                      className="flex items-center space-x-1.5 sm:space-x-2.5 p-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-2xl bg-brand-surface/80 dark:bg-[#1A1A1A] hover:bg-brand-interactive/10 dark:hover:bg-brand-interactive/20 border border-brand-interactive/20 dark:border-white/10 transition-colors duration-200 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                      aria-label="User account menu"
                      aria-expanded={false}
                    >
                      {/* Pristine Round Avatar with Instagram-style Brand Ring */}
                      <motion.div
                        layoutId={prefersReducedMotion ? undefined : 'navbar-profile-avatar'}
                        transition={IOS_MORPH_SNAPPY}
                        className="relative shrink-0 aspect-square"
                      >
                        <div className="w-8 h-8 sm:w-9 sm:h-9 aspect-square rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-sm group-hover:shadow-[0_0_10px_rgba(108,53,166,0.4)] transition-shadow duration-300 shrink-0">
                          <div className="w-full h-full p-0.5 bg-white dark:bg-[#161616] rounded-full aspect-square">
                            <div className="w-full h-full rounded-full overflow-hidden aspect-square bg-brand-surface dark:bg-[#202020]">
                              <img
                                src={
                                  currentUser?.avatar && currentUser.avatar.trim() !== ''
                                    ? currentUser.avatar
                                    : getInitialsSvg(currentUser?.name || '')
                                }
                                alt={currentUser?.name || 'User Avatar'}
                                className="w-full h-full rounded-full object-cover object-center block shrink-0"
                                onError={(e) => {
                                  e.currentTarget.src = getInitialsSvg(currentUser?.name || '');
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </motion.div>

                      {/* Desktop Text: Name + Role + Chevron */}
                      <div className="hidden sm:flex flex-col text-left pr-1 min-w-0">
                        <motion.span
                          layoutId={prefersReducedMotion ? undefined : 'navbar-profile-name'}
                          transition={IOS_MORPH_SNAPPY}
                          className="text-xs font-bold leading-tight max-w-[90px] md:max-w-[120px] truncate text-[#1A1A1A] dark:text-white"
                        >
                          {currentUser?.name || 'Account'}
                        </motion.span>
                        {roleLabel && (
                          <span className="text-[10px] font-semibold text-brand-interactive dark:text-brand-accent">
                            {roleLabel}
                          </span>
                        )}
                      </div>

                      <ChevronDown className="w-3.5 h-3.5 text-[#6C757D] dark:text-[#A0A0A0] hidden sm:block" />
                    </motion.button>
                  )}

                  {/* Expanded Menu Morphed Directly From The Profile Button */}
                  <AnimatePresence>
                    {isProfileMenuOpen && (
                      <motion.div
                        key="navbar-profile-menu-panel"
                        layoutId={prefersReducedMotion ? undefined : 'navbar-profile-morph'}
                        transition={IOS_MORPH_SNAPPY}
                        style={{ borderRadius: 20 }}
                        className="absolute right-0 top-0 w-64 sm:w-68 rounded-[20px] bg-white/95 dark:bg-[#141414]/95 backdrop-blur-2xl border border-black/10 dark:border-white/12 shadow-[0_20px_56px_rgba(18,8,32,0.22)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.75)] p-2 z-50 overflow-hidden"
                      >
                        {/* Header snippet inside dropdown (click header to collapse smoothly back into avatar button) */}
                        <button
                          type="button"
                          onClick={() => setIsProfileMenuOpen(false)}
                          className="w-full text-left px-3 py-2.5 rounded-xl bg-brand-surface/65 dark:bg-white/[0.06] mb-1.5 flex items-center space-x-3 cursor-pointer"
                          aria-label="Close account menu"
                        >
                          <motion.div
                            layoutId={prefersReducedMotion ? undefined : 'navbar-profile-avatar'}
                            transition={IOS_MORPH_SNAPPY}
                            className="w-10 h-10 aspect-square rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shrink-0"
                          >
                            <div className="w-full h-full p-0.5 bg-white dark:bg-[#161616] rounded-full aspect-square">
                              <img
                                src={
                                  currentUser?.avatar && currentUser.avatar.trim() !== ''
                                    ? currentUser.avatar
                                    : getInitialsSvg(currentUser?.name || '')
                                }
                                alt={currentUser?.name || 'User'}
                                className="w-full h-full rounded-full object-cover object-center block"
                                onError={(e) => {
                                  e.currentTarget.src = getInitialsSvg(currentUser?.name || '');
                                }}
                              />
                            </div>
                          </motion.div>
                          <div className="min-w-0 flex-1">
                            <motion.p
                              layoutId={prefersReducedMotion ? undefined : 'navbar-profile-name'}
                              transition={IOS_MORPH_SNAPPY}
                              className="text-xs font-bold text-[#1A1A1A] dark:text-white truncate"
                            >
                              {currentUser?.name || 'Account'}
                            </motion.p>
                            <p className="text-[11px] text-[#6C757D] dark:text-[#A0A0A0] truncate">
                              {currentUser?.email || (roleLabel ? `${roleLabel} account` : 'My account')}
                            </p>
                          </div>
                          <ChevronDown className="w-3.5 h-3.5 text-brand-interactive rotate-180 shrink-0" />
                        </button>

                        {/* Navigation Options staggered gently as the container opens */}
                        <motion.div
                          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16 }}
                        >
                          <div className="space-y-0.5">
                            <Link
                              to={getDashboardPath()}
                              onClick={() => setIsProfileMenuOpen(false)}
                              className="group flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-[#1A1A1A] dark:text-white hover:bg-brand-interactive/10 hover:text-brand-interactive transition-all duration-150"
                            >
                              <LayoutGrid className="w-4 h-4 text-brand-interactive group-hover:scale-110 transition-transform duration-150" />
                              <span className="group-hover:translate-x-0.5 transition-transform duration-150">
                                My Dashboard
                              </span>
                            </Link>

                            {role === UserRole.CUSTOMER && (
                              <Link
                                to="/customer/profile"
                                onClick={() => setIsProfileMenuOpen(false)}
                                className="group flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-[#1A1A1A] dark:text-white hover:bg-brand-interactive/10 hover:text-brand-interactive transition-all duration-150"
                              >
                                <UserIcon className="w-4 h-4 text-brand-interactive group-hover:scale-110 transition-transform duration-150" />
                                <span className="group-hover:translate-x-0.5 transition-transform duration-150">
                                  Edit Profile
                                </span>
                              </Link>
                            )}

                            {role === UserRole.AGENT && currentUser?.id && (
                              <Link
                                to={`/${profile?.slug || currentUser.id}`}
                                onClick={() => setIsProfileMenuOpen(false)}
                                className="group flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-[#1A1A1A] dark:text-white hover:bg-brand-interactive/10 hover:text-brand-interactive transition-all duration-150"
                              >
                                <UserIcon className="w-4 h-4 text-brand-interactive group-hover:scale-110 transition-transform duration-150" />
                                <span className="group-hover:translate-x-0.5 transition-transform duration-150">
                                  View Public Profile
                                </span>
                              </Link>
                            )}

                            {/* Phone-only theme switcher row inside profile menu */}
                            <button
                              type="button"
                              onClick={(event) => toggleTheme(getOriginFromElement(event.currentTarget))}
                              aria-label={`Switch theme (current: ${mobileThemeMeta.label})`}
                              className="md:hidden w-full group flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold text-[#1A1A1A] dark:text-white hover:bg-brand-interactive/10 hover:text-brand-interactive transition-all duration-150 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                            >
                              <span className="flex items-center space-x-2.5">
                                <span className="text-brand-interactive group-hover:rotate-12 transition-transform duration-300">
                                  {mobileThemeMeta.icon}
                                </span>
                                <span className="group-hover:translate-x-0.5 transition-transform duration-150">
                                  Theme
                                </span>
                              </span>
                              <span className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-brand-surface dark:bg-white/10 text-brand-primary dark:text-[#C8B3E6] border border-brand-interactive/15 dark:border-white/10">
                                {mobileThemeMeta.shortLabel}
                              </span>
                            </button>
                          </div>

                          <div className="my-1.5 border-t border-black/5 dark:border-white/5" />

                          {/* Sign Out Action inside Dropdown */}
                          <button
                            onClick={() => {
                              setIsProfileMenuOpen(false);
                              setIsSignOutConfirmOpen(true);
                            }}
                            className="w-full group flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all duration-150 cursor-pointer text-left active:scale-[0.98]"
                          >
                            <LogOut className="w-4 h-4 text-rose-500 group-hover:scale-110 transition-transform duration-150" />
                            <span className="group-hover:translate-x-0.5 transition-transform duration-150">
                              Sign Out
                            </span>
                          </button>
                        </motion.div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <>
                  <Link
                    to="/auth?mode=login"
                    className="hidden md:block text-sm font-bold text-[#1A1A1A] dark:text-white hover:text-brand-interactive transition-colors"
                  >
                    Log In
                  </Link>
                  <Link
                    to="/auth?mode=signup"
                    className="p-2 md:px-5 md:py-2.5 bg-brand-interactive text-white rounded-full font-bold text-sm shadow-lg shadow-brand-interactive/20 hover:scale-105 active:scale-95 transition-all flex items-center space-x-1.5"
                  >
                    <span className="md:hidden text-xs font-black">Register</span>
                    <span className="hidden md:inline">Register Now</span>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* --- BOTTOM NAVIGATION (Mobile Only) with Micro-interactions --- */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-[#0D0D0D]/95 backdrop-blur-xl border-t border-[#E9ECEF] dark:border-[#2D2D2D] pb-safe shadow-lg">
        <div className="flex justify-around items-center h-16 px-3">
          {(() => {
            const mobileTabs = [
              {
                key: 'home',
                to: '/',
                label: 'Home',
                icon: Home,
                active: location.pathname === '/',
                onClick: handleHomeClick,
              },
              {
                key: 'services',
                to: servicesPath,
                label: 'Services',
                icon: LayoutGrid,
                active: location.pathname.startsWith('/services') || location.pathname.startsWith('/book'),
                onClick: undefined,
              },
              {
                key: 'agents',
                to: agentsPath,
                label: 'Agents',
                icon: Users,
                active: location.pathname.startsWith('/agent') || location.pathname.startsWith('/agents'),
                onClick: undefined,
              },
              user
                ? {
                  key: 'dashboard',
                  to: getDashboardPath(),
                  label: 'Dashboard',
                  icon: UserIcon,
                  active:
                    location.pathname.startsWith('/dashboard') ||
                    location.pathname.startsWith('/customer') ||
                    location.pathname.startsWith('/admin'),
                  onClick: undefined,
                }
                : {
                  key: 'auth',
                  to: '/auth',
                  label: 'Log In',
                  icon: UserIcon,
                  active: location.pathname === '/auth',
                  onClick: undefined,
                },
            ];

            return mobileTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.key}
                  to={tab.to}
                  onClick={tab.onClick}
                  className={`relative flex flex-col items-center justify-center w-full h-full space-y-1 transition-colors duration-200 active:scale-90 ${tab.active
                      ? 'text-brand-interactive font-bold'
                      : 'text-[#6C757D] dark:text-[#A0A0A0]'
                    }`}
                >
                  {tab.active && (
                    <motion.span
                      layoutId={prefersReducedMotion ? undefined : 'navbar-mobile-active'}
                      transition={IOS_MORPH_SNAPPY}
                      className="absolute top-0 w-9 h-[2.5px] rounded-full bg-brand-interactive"
                    />
                  )}
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] tracking-tight">{tab.label}</span>
                </NavLink>
              );
            });
          })()}
        </div>
      </div>
      <ConfirmActionModal
        isOpen={isSignOutConfirmOpen}
        question="Are you sure you want to sign out?"
        description="You can sign right back in anytime to access your bookings and saved services."
        cancelLabel="Go Back"
        confirmLabel="Yes, Sign Out"
        tone="danger"
        isLoading={isSigningOut}
        onClose={() => setIsSignOutConfirmOpen(false)}
        onConfirm={() => void handleSignOut()}
      />
    </LayoutGroup>
  );
};

export default Navbar;
