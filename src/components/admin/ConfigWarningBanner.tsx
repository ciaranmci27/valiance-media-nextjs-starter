'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { requiredSiteSettings, type SiteIdentity } from '@/lib/admin/site-status';

export default function ConfigWarningBanner() {
  const [showBanner, setShowBanner] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let hidden = dismissed;
    let channel: BroadcastChannel | undefined;
    try {
      hidden ||= !!sessionStorage.getItem('configBannerDismissed');
      if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel('siteConfigSaved');
    } catch {
      // Storage can be disabled. Same-tab updates still work.
    }

    const publish = (visible: boolean) => {
      if (hidden) return;
      setShowBanner(visible);
      window.dispatchEvent(new CustomEvent('configBannerUpdate', { detail: { showBanner: visible } }));
    };

    // These values are part of the site's public config. Only a save can
    // change them while the admin shell stays mounted.
    publish(!requiredSiteSettings().complete);
    const saved = (event: Event) => {
      const visible = !requiredSiteSettings((event as CustomEvent<SiteIdentity>).detail).complete;
      publish(visible);
      channel?.postMessage(visible);
    };
    if (channel) channel.onmessage = event => publish(event.data === true);
    window.addEventListener('siteConfigSaved', saved);
    return () => {
      channel?.close();
      window.removeEventListener('siteConfigSaved', saved);
    };
  }, [dismissed]);

  if (!showBanner || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('configBannerDismissed', 'true');
    } catch {
      // Keep dismissal in memory when storage is unavailable.
    }
    // Dispatch event to notify other components
    window.dispatchEvent(new CustomEvent('configBannerUpdate', {
      detail: { showBanner: false }
    }));
  };

  return (
    <>
      {/* Fixed banner at top */}
      <div
        className="fixed top-0 left-0 right-0 z-[60]"
        style={{
          background: 'color-mix(in srgb, var(--color-warning) 8%, transparent)',
          borderBottom: '1px solid color-mix(in srgb, var(--color-warning) 25%, transparent)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 py-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 flex-1">
              <span style={{ color: 'var(--color-warning)' }}>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </span>
              <p className="text-xs sm:text-sm mb-0" style={{ color: 'var(--color-text-primary)' }}>
                <span className="font-medium">Setup Required:</span> Configure your Site Name and Site URL.
              </p>
              <Link
                href="/admin/seo?tab=config&section=basic"
                className="text-xs sm:text-sm font-medium underline"
                style={{ color: 'var(--color-warning)' }}
              >
                Configure Now →
              </Link>
            </div>
            <button
              onClick={handleDismiss}
              className="p-1"
              style={{ color: 'var(--color-warning)' }}
              aria-label="Dismiss"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      </div>
      {/* Spacer to push content down */}
      <div className="h-10" />
    </>
  );
}