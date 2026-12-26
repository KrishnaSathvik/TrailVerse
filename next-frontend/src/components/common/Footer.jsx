"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { reportHref } from '@/lib/reportLinks';
import { Mail, Instagram, Facebook, Map } from '@components/icons';
import { useAuth } from '../../context/AuthContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import PWAInstallInstructionsModal from './PWAInstallInstructionsModal';
import SyncStatus from './SyncStatus';
import { captureNavigation } from '@/utils/analytics';
import { HELLO_EMAIL } from '@/lib/publicEmails';

const linkClass = 'footer-link';

function FooterSection({ title, children }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2.5 text-base font-medium" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h3>
      <ul className="text-[0.9375rem]">{children}</ul>
    </div>
  );
}

function FooterLink({ href, children, external = false }) {
  if (external) {
    return (
      <li>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          {children}
        </a>
      </li>
    );
  }

  return (
    <li>
      <Link href={href} className={linkClass} onClick={() => captureNavigation('footer', href)}>
        {children}
      </Link>
    </li>
  );
}

const Footer = () => {
  const { isAuthenticated } = useAuth();
  const { canInstall, canInstallDesktop, isIOS, install, deferredPrompt } = usePWAInstall();
  const [showInstallLink, setShowInstallLink] = useState(false);
  const [showInstallInstructions, setShowInstallInstructions] = useState(false);

  useEffect(() => {
    setShowInstallLink(canInstall || canInstallDesktop);
  }, [canInstall, canInstallDesktop]);

  const handleInstall = async (e) => {
    e.preventDefault();
    if (deferredPrompt) {
      await install();
      return;
    }
    if (isIOS || canInstall) {
      setShowInstallInstructions(true);
    }
  };

  return (
    <footer
      className="public-footer mt-10 border-t"
      style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)' }}
    >
      <div className="public-shell pb-24 pt-11 lg:pb-28 lg:pt-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-[1.7fr_repeat(4,minmax(0,1fr))] lg:gap-8">
          {/* Brand */}
          <div className="col-span-2 lg:col-span-1">
            <div className="mb-3 flex items-center gap-2.5">
              <img
                src="/brand/trailverse-logo-40.a8f681720be9.webp"
                srcSet="/brand/trailverse-logo-40.a8f681720be9.webp 1x, /brand/trailverse-logo-80.5ba3166e4f83.webp 2x, /brand/trailverse-logo-120.c31aee090dd3.webp 3x"
                width={40}
                height={40}
                alt="TrailVerse Logo"
                className="h-10 w-10 rounded-xl object-contain"
              />
              <span className="text-xl font-semibold tracking-tighter" style={{ color: 'var(--text-primary)' }}>
                TrailVerse
              </span>
            </div>
            <p className="mb-3 max-w-[15rem] text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
              Your Universe of National Parks Exploration
            </p>
            <div className="-ml-3 flex items-center gap-1">
              <a
                href="https://www.instagram.com/trailverseapp/"
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
                aria-label="TrailVerse on Instagram"
              >
                <Instagram className="h-5 w-5" />
              </a>
              <a
                href="https://www.facebook.com/travelswithkrishna/"
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
                aria-label="Facebook"
              >
                <Facebook className="h-5 w-5" />
              </a>
              <a
                href="https://www.tiktok.com/@travelswithkrishna"
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
                aria-label="TikTok"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.71a8.19 8.19 0 0 0 4.76 1.52V6.78a4.83 4.83 0 0 1-1-.09z"/>
                </svg>
              </a>
              <a
                href="https://www.google.com/maps/contrib/118219629305553937668"
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
                aria-label="Google Maps"
              >
                <Map className="h-5 w-5" style={{ color: 'var(--icon-nature)' }} />
              </a>
            </div>
          </div>

          <FooterSection title="Explore">
            <FooterLink href="/plan-ai">Plan with Trailie</FooterLink>
            <FooterLink href="/itineraries">Sample Itineraries</FooterLink>
            <FooterLink href="/explore">Explore Parks</FooterLink>
            <FooterLink href="/features">Features</FooterLink>
          </FooterSection>

          <FooterSection title="Resources">
            <FooterLink href="/blog">Blog</FooterLink>
            <FooterLink href="/guides">Planning Guides</FooterLink>
            <li>
              <a
                href={reportHref('/reports/national-parks-2025.html')}
                className={linkClass}
              >
                2025 Park Report
              </a>
            </li>
            <li>
              <a
                href={reportHref('/reports/when-to-go.html')}
                className={linkClass}
              >
                Crowd Calendar
              </a>
            </li>
            <FooterLink href="/where-next">Where Next?</FooterLink>
          </FooterSection>

          <FooterSection title="Company">
            <FooterLink href="/about">About</FooterLink>
            <FooterLink href="/faq">FAQ</FooterLink>
            <FooterLink href="/testimonials">Traveler Stories</FooterLink>
            <FooterLink href="/privacy">Privacy</FooterLink>
            <FooterLink href="/terms">Terms</FooterLink>
            {!isAuthenticated && (
              <FooterLink href="/signup">Sign up</FooterLink>
            )}
            <li>
              <a
                href={`mailto:${HELLO_EMAIL}`}
                className={`inline-flex items-center gap-2 ${linkClass}`}
              >
                <Mail className="h-4 w-4 shrink-0" style={{ color: 'var(--icon-trailie)' }} />
                Email us
              </a>
            </li>
            {isAuthenticated && (
              <li>
                <SyncStatus />
              </li>
            )}
          </FooterSection>

          <FooterSection title="Apps">
            <FooterLink href="/trailie-demo">Trailie Demo</FooterLink>
            <FooterLink href="/chatgpt">ChatGPT App</FooterLink>
            <FooterLink href="/mcp">Claude Plugin</FooterLink>
            {showInstallLink && (
              <li>
                <a
                  href="#"
                  onClick={handleInstall}
                  className={linkClass}
                >
                  Install App
                </a>
              </li>
            )}
          </FooterSection>
        </div>

        <div
          className="mt-12 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
            &copy; {new Date().getFullYear()} TrailVerse. All rights reserved.
            <span className="hidden sm:inline"> · </span>
            <span className="block sm:inline mt-1 sm:mt-0">Not affiliated with the National Park Service.</span>
          </p>
          <a
            href="https://www.nps.gov"
            target="_blank"
            rel="noopener noreferrer"
            className={`${linkClass} whitespace-nowrap text-sm`}
          >
            NPS Official Site
          </a>
        </div>
      </div>

      {showInstallInstructions && (
        <PWAInstallInstructionsModal
          isIOS={isIOS}
          onClose={() => setShowInstallInstructions(false)}
        />
      )}
    </footer>
  );
};

export default Footer;
