import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, ArrowUpRight } from 'lucide-react';
import { Logo } from './ui/Logo';
import { LanguageSwitcher } from './LanguageSwitcher';
import { useLang } from '../i18n/index.ts';

const navLinks = [
  { key: 'nav.home', to: '/' },
  { key: 'nav.marketplace', to: '/marketplace' },
  { key: 'nav.aiInsights', to: '/ai-insights' },
  { key: 'nav.howItWorks', to: '/how-it-works' },
  { key: 'nav.forFarmers', to: '/farmers' },
  { key: 'nav.forBuyers', to: '/buyers' },
  { key: 'nav.fpo', to: '/fpo' },
];

export const Navbar: React.FC = () => {
  const { t } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [drawerShown, setDrawerShown] = useState(false);
  const { pathname } = useLocation();
  const isDashboard = pathname.includes('/dashboard') ||
    pathCannotShow(pathname);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (open) {
      setDrawerMounted(true);
      const frame = requestAnimationFrame(() => setDrawerShown(true));
      return () => cancelAnimationFrame(frame);
    }
    setDrawerShown(false);
    const timer = setTimeout(() => setDrawerMounted(false), 200);
    return () => clearTimeout(timer);
  }, [open]);

  function pathCannotShow(p: string) {
    return ['/login', '/register', '/forgot-password'].some((x) => p.includes(x));
  }

  if (isDashboard) return null;

  return (
    <header className="fixed top-0 inset-x-0 z-50 px-3 sm:px-5 pt-3">
      <div className="max-w-[1320px] mx-auto">
        <nav
          aria-label={t('nav.home')}
          className={`nav-capsule flex items-center justify-between rounded-full pl-4 pr-2 py-2 transition-all duration-300 ${
            scrolled ? 'shadow-[0_16px_40px_rgba(30,50,30,0.14)] bg-white/85' : 'bg-white/65'
          }`}
        >
          <Link to="/" className="shrink-0">
            <Logo size={34} />
          </Link>

          {/* Center nav (desktop) */}
          <div className="hidden xl:flex items-center gap-1">
            {navLinks.map((l) => {
              const active = l.to === '/' ? pathname === '/' : pathname.startsWith(l.to);
              return (
                <Link
                  key={l.key}
                  to={l.to}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3.5 py-2 rounded-full text-[13px] font-medium transition-colors ${
                    active ? 'text-brand-deep bg-brand-fresh/15' : 'text-foreground-secondary hover:text-foreground hover:bg-black/5'
                  }`}
                >
                  {t(l.key)}
                </Link>
              );
            })}
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:block"><LanguageSwitcher compact /></div>
            <Link
              to="/login"
              className="hidden sm:inline-flex px-4 py-2 text-[13px] font-semibold text-foreground hover:text-brand-deep transition-colors"
            >
              {t('nav.signIn')}
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 bg-brand-deep text-white text-[13px] font-semibold px-4 py-2.5 rounded-full hover:bg-[#1c2e24] transition-all hover:-translate-y-0.5 shadow-[0_8px_22px_rgba(37,56,45,0.28)]"
            >
              {t('nav.getStarted')}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <button
              onClick={() => setOpen((v) => !v)}
              className="xl:hidden p-3 text-foreground-secondary hover:text-foreground"
              aria-label={open ? t('nav.closeMenu') : t('nav.openMenu')}
              aria-expanded={open}
              aria-controls="mobile-nav"
            >
              {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </nav>

        {/* Mobile drawer */}
        {drawerMounted && (
          <div
            id="mobile-nav"
            className="xl:hidden mt-2 bg-white/90 backdrop-blur-xl border border-border rounded-3xl p-4 shadow-glass"
            style={{
              opacity: drawerShown ? 1 : 0,
              transform: drawerShown ? 'translateY(0)' : 'translateY(-10px)',
              transition: 'opacity 200ms ease, transform 200ms ease',
            }}
          >
            <div className="flex flex-col gap-1">
              {navLinks.map((l) => (
                <Link
                  key={l.key}
                  to={l.to}
                  onClick={() => setOpen(false)}
                  className="px-4 py-3 rounded-2xl text-sm font-medium text-foreground hover:bg-brand-subtle"
                >
                  {t(l.key)}
                </Link>
              ))}
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="mt-2 px-4 py-3 rounded-2xl text-sm font-semibold text-brand-deep bg-brand-fresh/15 text-center"
              >
                {t('nav.signIn')}
              </Link>
            </div>
          </div>
        )}
      </div>
    </header>
  );
};
