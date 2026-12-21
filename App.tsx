
import React, { useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { BrowserRouter as Router, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import { ThemeMode } from './types';
import Navbar from './components/Navbar';
import Home from './pages/Home';
import Auth from './pages/Auth';
import Services from './pages/Services';
import Agents from './pages/Agents';
import ServiceDetail from './pages/ServiceDetail';
import AgentProfile from './pages/AgentProfile';
import About from './pages/About';
import HowItWorks from './pages/HowItWorks';
import Contact from './pages/Contact';
import Legal from './pages/Legal';
import FAQ from './pages/FAQ';
import CustomerDashboard from './pages/CustomerDashboard';
import CustomerProfile from './pages/CustomerProfile';
import AgentDashboard from './pages/AgentDashboard';
import AdminDashboard from './pages/AdminDashboard';
import ResetPassword from './pages/ResetPassword';
import Booking from './pages/Booking';
import CreateService from './pages/CreateService';
import NotFound from './pages/NotFound';
import { AuthProvider } from './context/AuthContext';
import { SnackbarProvider } from './components/Snackbar';
import ErrorBoundary from './components/ErrorBoundary';
import SmoothScroll from './components/SmoothScroll';
import ScrollProgressBar from './components/ScrollProgressBar';
import ScrollToTopButton from './components/ScrollToTopButton';
import InstallAppPrompt from './components/InstallAppPrompt';
import { openInstallAppSheet, detectIsStandalone } from './hooks/usePwaInstall';
import { Download } from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';
import { supabase } from './lib/supabase';
import { runThemeTransition, resolveIsDark, ThemeTransitionOrigin } from './services/themeTransition';

/**
 * Hides the marketing footer on workspace-style screens (specialist profile, dashboards, agent tools)
 * where it only adds clutter. `/agents` (the public directory) keeps the footer.
 */
const FOOTER_HIDDEN_PREFIXES: readonly string[] = ['/agent/', '/agents/', '/customer/', '/admin/', '/dashboard'];
const PUBLIC_MARKETING_ROUTES = new Set([
  '/',
  '/auth',
  '/services',
  '/agents',
  '/about',
  '/how-it-works',
  '/faq',
  '/contact',
  '/terms',
  '/privacy',
  '/partner-agreement',
  '/reset-password',
  '/dashboard',
]);

const FooterGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const isKnownStatic = PUBLIC_MARKETING_ROUTES.has(pathname);
  const isServiceOrBooking = pathname.startsWith('/services/') || pathname.startsWith('/book/') || pathname.startsWith('/booking/');
  const isHiddenPrefix = FOOTER_HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  // Hide footer on root specialist handle pages (e.g. /lashmagicbykim) too
  const isRootHandle = !isKnownStatic && !isServiceOrBooking && !isHiddenPrefix && /^\/[^/]+$/.test(pathname);
  return isHiddenPrefix || isRootHandle ? null : <>{children}</>;
};

/**
 * Dynamically updates the browser tab title (`document.title`) to match the active page & section.
 */
const RouteTitleManager: React.FC = () => {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(search);
    const tab = (params.get('tab') || '').toLowerCase();
    const cleanPath = pathname.replace(/\/+$/, '') || '/';

    let title = 'Everything Beauty — Doorstep Beauty in Lagos & Ibadan';

    if (cleanPath === '/') {
      title = 'Everything Beauty — Doorstep Beauty in Lagos & Ibadan';
    } else if (cleanPath === '/services') {
      title = 'Explore Services — Everything Beauty';
    } else if (cleanPath.startsWith('/services/')) {
      title = 'Service Details — Everything Beauty';
    } else if (cleanPath.startsWith('/book/') || cleanPath.startsWith('/booking/')) {
      title = 'Book an Appointment — Everything Beauty';
    } else if (cleanPath === '/agents') {
      title = 'Verified Specialists — Everything Beauty';
    } else if (cleanPath === '/dashboard' || cleanPath === '/customer/dashboard') {
      const dashMap: Record<string, string> = {
        messages: 'Messages',
        wallet: 'Wallet & Transactions',
        receipts: 'Wallet & Transactions',
        saved: 'Saved & Following',
        favorites: 'Saved & Following',
        liked: 'Liked Looks',
        following: 'Following',
        history: 'Past Visits',
        account: 'Edit Profile',
        profile: 'Edit Profile',
      };
      title = `${dashMap[tab] || 'Your Dashboard'} — Everything Beauty`;
    } else if (cleanPath === '/customer/profile') {
      title = 'Edit Profile — Everything Beauty';
    } else if (cleanPath === '/agent/dashboard') {
      const agentMap: Record<string, string> = {
        bookings: 'Your Bookings',
        insights: 'Studio Insights',
        messages: 'Messages',
        availability: 'Working Hours',
        services: 'Your Services',
        transactions: 'Transactions',
        payouts: 'Payouts & Bank',
        reviews: 'Client Reviews',
        profile: 'Edit Studio Profile',
      };
      title = `${agentMap[tab] || 'Specialist Studio'} — Everything Beauty`;
    } else if (cleanPath === '/agent/create-service' || cleanPath === '/create-service') {
      title = 'Add a Service — Everything Beauty';
    } else if (cleanPath === '/admin/dashboard') {
      const adminMap: Record<string, string> = {
        alerts: 'Alerts · Admin Operations',
        support: 'Support Desk · Admin Operations',
        verification: 'Verification · Admin Operations',
        users: 'Specialists · Admin Operations',
        audit: 'Chat Audit · Admin Operations',
        broadcast: 'Email Broadcast · Admin Operations',
      };
      title = `${adminMap[tab] || 'Admin Operations'} — Everything Beauty`;
    } else if (cleanPath === '/auth' || cleanPath === '/admin/login') {
      title = 'Sign In — Everything Beauty';
    } else if (cleanPath === '/about') {
      title = 'About Us — Everything Beauty';
    } else if (cleanPath === '/how-it-works') {
      title = 'How It Works — Everything Beauty';
    } else if (cleanPath === '/faq') {
      title = 'Help & FAQ — Everything Beauty';
    } else if (cleanPath === '/contact') {
      title = 'Contact Us — Everything Beauty';
    } else if (cleanPath === '/terms') {
      title = 'Terms of Service — Everything Beauty';
    } else if (cleanPath === '/privacy') {
      title = 'Privacy Policy — Everything Beauty';
    } else if (cleanPath === '/partner-agreement') {
      title = 'Specialist Agreement — Everything Beauty';
    } else if (cleanPath === '/reset-password') {
      title = 'Reset Password — Everything Beauty';
    } else if (cleanPath.startsWith('/agent/') || cleanPath.startsWith('/agents/') || /^\/[^/]+$/.test(cleanPath)) {
      title = 'Specialist Profile — Everything Beauty';
    }

    document.title = title;
  }, [pathname, search]);

  return null;
};

const App: React.FC = () => {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('theme-mode');
    return (saved as ThemeMode) || ThemeMode.SYSTEM;
  });

  useEffect(() => {
    const root = window.document.documentElement;
    const updateTheme = () => {
      if (themeMode === ThemeMode.DARK || (themeMode === ThemeMode.SYSTEM && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    };
    updateTheme();
    localStorage.setItem('theme-mode', themeMode);

    if (themeMode === ThemeMode.SYSTEM) {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => updateTheme();
      mediaQuery.addEventListener('change', listener);
      return () => mediaQuery.removeEventListener('change', listener);
    }
  }, [themeMode]);

  // Preserve legacy /#/... links, OAuth tokens, and password recovery tokens on BrowserRouter
  useEffect(() => {
    const rawHash = window.location.hash || '';
    if (!rawHash) return;

    if (rawHash.includes('type=recovery')) {
      const cleanTokens = rawHash.replace(/^#\/?(reset-password\??)?/, '');
      window.history.replaceState(null, '', `/reset-password${cleanTokens ? `?${cleanTokens}` : ''}`);
      return;
    }

    if (rawHash.includes('access_token=') || rawHash.includes('refresh_token=')) {
      const cleanHash = rawHash.replace(/^#\/?/, '').replace(/^#/, '');
      const searchParams = new URLSearchParams(cleanHash);
      const accessToken = searchParams.get('access_token');
      const refreshToken = searchParams.get('refresh_token');

      if (accessToken && refreshToken) {
        supabase.auth
          .setSession({
            access_token: accessToken,
            refresh_token: refreshToken
          })
          .finally(() => {
            window.history.replaceState(null, '', '/auth');
          });
      } else {
        window.history.replaceState(null, '', '/auth');
      }
      return;
    }

    if (rawHash.includes('error_description=') || rawHash.includes('error=')) {
      window.history.replaceState(null, '', '/auth');
      return;
    }

    // Legacy HashRouter link (e.g. /#/services/abc -> /services/abc, /#/agent/xyz -> /agent/xyz)
    if (rawHash.startsWith('#/')) {
      const legacyPath = rawHash.slice(1);
      window.history.replaceState(null, '', legacyPath || '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }, []);

  const getNextThemeMode = (current: ThemeMode): ThemeMode => {
    if (current === ThemeMode.LIGHT) return ThemeMode.DARK;
    if (current === ThemeMode.DARK) return ThemeMode.SYSTEM;
    return ThemeMode.LIGHT;
  };

  const toggleTheme = (origin?: ThemeTransitionOrigin) => {
    const nextMode = getNextThemeMode(themeMode);
    runThemeTransition(() => {
      // Commit state and the root class synchronously so the browser captures the new theme.
      flushSync(() => setThemeMode(nextMode));
      document.documentElement.classList.toggle('dark', resolveIsDark(nextMode));
    }, origin);
  };

  return (
    <Router>
      <RouteTitleManager />
      <SmoothScroll>
        <AuthProvider>
          <SnackbarProvider>
            <ScrollProgressBar />
            <div className="min-h-screen transition-colors duration-300">
              <Navbar themeMode={themeMode} toggleTheme={toggleTheme} />
              <main>
                <ErrorBoundary>
                  <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/auth" element={<Auth />} />
                    <Route path="/onboarding" element={<Navigate to="/auth?preview=onboarding" replace />} />
                    <Route path="/services" element={<Services />} />
                    <Route path="/agents" element={<Agents />} />
                    <Route path="/services/:id" element={<ServiceDetail />} />
                    <Route path="/book/:id" element={<Booking />} />
                    <Route path="/booking/:id" element={<Booking />} />
                    <Route path="/agent/:id" element={<AgentProfile />} />
                    <Route path="/agents/:id" element={<AgentProfile />} />
                    <Route path="/about" element={<About />} />
                    <Route path="/how-it-works" element={<HowItWorks />} />
                    <Route path="/faq" element={<FAQ />} />
                    <Route path="/contact" element={<Contact />} />
                    <Route path="/terms" element={<Legal />} />
                    <Route path="/privacy" element={<Legal />} />
                    <Route path="/partner-agreement" element={<Legal />} />

                    {/* New Dashboard & Service Creation Routes */}
                    <Route path="/dashboard" element={<CustomerDashboard />} />
                    <Route path="/customer/dashboard" element={<Navigate to="/dashboard" replace />} />
                    <Route path="/customer/profile" element={<CustomerProfile />} />
                    <Route path="/agent/dashboard" element={<AgentDashboard />} />
                    <Route path="/agent/create-service" element={<CreateService />} />
                    <Route path="/create-service" element={<CreateService />} />
                    <Route path="/admin/dashboard" element={<AdminDashboard />} />
                    <Route path="/admin/login" element={<Auth />} />
                    <Route path="/reset-password" element={<ResetPassword />} />
                    {/* Direct root specialist handle (e.g. /lashmagicbykim) — NO /artists/ prefix */}
                    <Route path="/:id" element={<AgentProfile />} />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </ErrorBoundary>
              </main>

              <FooterGate>
              <footer className="py-12 sm:py-16 md:py-20 lg:py-24 bg-brand-surface dark:bg-[#111] border-t border-[#E9ECEF] dark:border-[#2D2D2D] relative z-30">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                  {/* Main Footer Flex Container */}
                  <div className="flex flex-wrap gap-8 sm:gap-10 md:gap-12 lg:gap-16 mb-12 sm:mb-16 md:mb-20">

                    {/* Brand Section - Takes full width on mobile, half on tablet, auto on desktop */}
                    <div className="w-full sm:w-[calc(50%-1.25rem)] lg:w-auto lg:flex-[2]">
                      <div className="flex items-center space-x-2 sm:space-x-3 mb-6 sm:mb-8 md:mb-10">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-lg sm:rounded-xl md:rounded-[1.25rem] flex items-center justify-center shadow-xl sm:shadow-2xl overflow-hidden">
                          <img src="/logo.jpg" alt="Everything Beauty Logo" className="w-full h-full object-cover" />
                        </div>
                        <span className="text-2xl sm:text-3xl md:text-4xl font-serif font-black tracking-tighter">Everything Beauty</span>
                      </div>
                      <p className="text-[#6C757D] dark:text-[#B0B0B0] max-w-sm mb-8 sm:mb-10 md:mb-12 leading-relaxed text-sm sm:text-base md:text-lg lg:text-xl font-medium">
                        Defining the future of on-demand beauty services. Verified professionals, premium results, total convenience.
                      </p>
                      <div className="flex space-x-4 sm:space-x-5 md:space-x-6">
                        <a
                          href="https://www.instagram.com/everythingbeauty628/"
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Everything Beauty on Instagram"
                        >
                          <InstagramIcon />
                        </a>
                        <a
                          href="https://www.tiktok.com/@everythingbeauty.app"
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Everything Beauty on TikTok"
                        >
                          <TikTokIcon />
                        </a>
                        <TwitterIcon />
                        <LinkedInIcon />
                        <FacebookIcon />
                      </div>
                      {!detectIsStandalone() && (
                        <div className="mt-6">
                          <button
                            type="button"
                            onClick={openInstallAppSheet}
                            className="min-h-[42px] px-4 py-2 rounded-full bg-brand-interactive/10 dark:bg-white/[0.07] hover:bg-brand-interactive text-brand-primary dark:text-white hover:text-white border border-brand-interactive/20 dark:border-white/10 text-xs sm:text-sm font-bold inline-flex items-center gap-2 active:scale-95 transition-all cursor-pointer"
                          >
                            <Download className="w-4 h-4 shrink-0" />
                            <span>Install App</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Platform Links */}
                    <div className="w-[calc(50%-1rem)] sm:w-[calc(33.333%-1rem)] lg:w-auto lg:flex-1">
                      <h4 className="font-black mb-4 sm:mb-6 md:mb-8 lg:mb-10 tracking-[0.1em] sm:tracking-[0.15em] text-sm sm:text-base text-brand-interactive">Platform</h4>
                      <ul className="space-y-3 sm:space-y-4 md:space-y-5 lg:space-y-6 text-[#6C757D] dark:text-[#B0B0B0] font-bold text-xs sm:text-sm">
                        <li><Link to="/" className="hover:text-brand-interactive transition-all flex items-center">Home</Link></li>
                        <li><Link to="/services" className="hover:text-brand-interactive transition-all flex items-center">Services</Link></li>
                        <li><Link to="/agents" className="hover:text-brand-interactive transition-all flex items-center">Agents</Link></li>
                        <li><Link to="/about" className="hover:text-brand-interactive transition-all flex items-center">Founders</Link></li>
                        <li><Link to="/contact" className="hover:text-brand-interactive transition-all flex items-center">Contact</Link></li>
                      </ul>
                    </div>

                    {/* Support Links */}
                    <div className="w-[calc(50%-1rem)] sm:w-[calc(33.333%-1rem)] lg:w-auto lg:flex-1">
                      <h4 className="font-black mb-4 sm:mb-6 md:mb-8 lg:mb-10 tracking-[0.1em] sm:tracking-[0.15em] text-sm sm:text-base text-brand-interactive">Support</h4>
                      <ul className="space-y-3 sm:space-y-4 md:space-y-5 lg:space-y-6 text-[#6C757D] dark:text-[#B0B0B0] font-bold text-xs sm:text-sm">
                        <li><Link to="/contact" className="hover:text-brand-interactive transition-all">Help Center</Link></li>
                        <li><Link to="/contact" className="hover:text-brand-interactive transition-all">Safety Center</Link></li>
                        <li><Link to="/auth" className="hover:text-brand-interactive transition-all">Agent FAQ</Link></li>
                        <li><Link to="/contact" className="hover:text-brand-interactive transition-all">Accessibility</Link></li>
                      </ul>
                    </div>

                    {/* Legal Links */}
                    <div className="w-[calc(50%-1rem)] sm:w-[calc(33.333%-1rem)] lg:w-auto lg:flex-1">
                      <h4 className="font-black mb-4 sm:mb-6 md:mb-8 lg:mb-10 tracking-[0.1em] sm:tracking-[0.15em] text-sm sm:text-base text-brand-interactive">Legal Hub</h4>
                      <ul className="space-y-3 sm:space-y-4 md:space-y-5 lg:space-y-6 text-[#6C757D] dark:text-[#B0B0B0] font-bold text-xs sm:text-sm">
                        <li><Link to="/terms" className="hover:text-brand-interactive transition-all">Terms of Service</Link></li>
                        <li><Link to="/privacy" className="hover:text-brand-interactive transition-all">Privacy Policy</Link></li>
                        <li><Link to="/partner-agreement" className="hover:text-brand-interactive transition-all">Partner Agreement</Link></li>
                        <li><Link to="/terms" className="hover:text-brand-interactive transition-all">Cookie Policy</Link></li>
                      </ul>
                    </div>
                  </div>

                  {/* Bottom Bar */}
                  <div className="pt-6 sm:pt-8 md:pt-10 lg:pt-12 border-t border-[#E9ECEF] dark:border-[#2D2D2D] flex flex-col md:flex-row justify-between items-center gap-4 sm:gap-6 text-[#6C757D] text-[9px] sm:text-[10px] md:text-[11px] font-black tracking-[0.15em] sm:tracking-[0.2em]">
                    <p className="text-center md:text-left">© {new Date().getFullYear()} Everything Beauty Marketplace. Where Beauty Comes to You.</p>
                  </div>
                </div>
              </footer>
              </FooterGate>
              <ScrollToTopButton />
              <InstallAppPrompt />
              <Analytics />
            </div>
          </SnackbarProvider>
        </AuthProvider>
      </SmoothScroll>
    </Router>
  );
};

const WhatsAppIcon = () => (
  <svg className="w-7 h-7 sm:w-8 sm:h-8" fill="currentColor" viewBox="0 0 24 24">
    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
  </svg>
);

const InstagramIcon = () => (
  <svg className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7 transition-all transform hover:scale-110 cursor-pointer" fill="url(#ig-gradient)" viewBox="0 0 24 24">
    <defs>
      <radialGradient id="ig-gradient" cx="30%" cy="107%" r="150%">
        <stop offset="0%" stopColor="#fdf497" />
        <stop offset="5%" stopColor="#fdf497" />
        <stop offset="45%" stopColor="#fd5949" />
        <stop offset="60%" stopColor="#d6249f" />
        <stop offset="90%" stopColor="#285AEB" />
      </radialGradient>
    </defs>
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
  </svg>
);

const TwitterIcon = () => (
  <svg className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7 text-[#1DA1F2] hover:text-[#1a8cd8] transition-all transform hover:scale-110 cursor-pointer" fill="currentColor" viewBox="0 0 24 24">
    <path d="M24 4.557c-.883.392-1.832.656-2.828.775 1.017-.609 1.798-1.574 2.165-2.724-.951.564-2.005.974-3.127 1.195-.897-.957-2.178-1.555-3.594-1.555-3.179 0-5.515 2.966-4.797 6.045-4.091-.205-7.719-2.165-10.148-5.144-1.29 2.213-.669 5.108 1.523 6.574-.806-.026-1.566-.247-2.229-.616-.054 2.281 1.581 4.415 3.949 4.89-.693.188-1.452.232-2.224.084.626 1.956 2.444 3.379 4.6 3.419-2.07 1.623-4.678 2.348-7.29 2.04 2.179 1.397 4.768 2.212 7.548 2.212 9.142 0 14.307-7.721 13.995-14.646.962-.695 1.797-1.562 2.457-2.549z" />
  </svg>
);

const LinkedInIcon = () => (
  <svg className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7 text-[#0077B5] hover:text-[#005885] transition-all transform hover:scale-110 cursor-pointer" fill="currentColor" viewBox="0 0 24 24">
    <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" />
  </svg>
);

const FacebookIcon = () => (
  <svg className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7 text-[#1877F2] hover:text-[#0d6edc] transition-all transform hover:scale-110 cursor-pointer" fill="currentColor" viewBox="0 0 24 24">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

const TikTokIcon = () => (
  <svg className="w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7 text-[#1A1A1A] dark:text-white hover:text-brand-interactive dark:hover:text-[#A78BCE] transition-all transform hover:scale-110 cursor-pointer" fill="currentColor" viewBox="0 0 24 24">
    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
  </svg>
);

export default App;
