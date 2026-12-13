'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Header } from './Header';
import { Footer } from './Footer';

export function ConditionalLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  useEffect(() => {
    window.history.scrollRestoration = 'manual';
  }, []);

  useEffect(() => {
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  }, [pathname]);

  useEffect(() => {
    const handleHashChange = () => {
      const id = window.location.hash.slice(1);
      if (id && !document.getElementById(id)) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const isAdminPage = pathname?.startsWith('/admin');

  // The admin layout owns its navigation, keeping it out of public bundles.
  if (isAdminPage) return <>{children}</>;

  // Regular pages: with header/footer
  return (
    <div className="min-h-screen flex flex-col transition-colors duration-300">
      {/* Skip to main content link for keyboard accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[100] focus:bg-primary focus:text-text-on-primary focus:px-4 focus:py-2 focus:rounded-md focus:outline-none"
      >
        Skip to main content
      </a>
      <Header />
      {/* flex-col lets page-level children use `flex-1` to fill the visible
          area between header and footer (true visual centering). */}
      <main
        id="main-content"
        className="flex-1 w-full relative z-10 flex flex-col"
        style={{ paddingTop: 'var(--header-height)' }}
      >
        {children}
      </main>
      <Footer />
    </div>
  );
}