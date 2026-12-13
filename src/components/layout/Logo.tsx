'use client';

import { useState } from 'react';
import Image from 'next/image';
import { seoConfig } from '@/lib/seo/config';

interface LogoProps {
  width?: number;
  height?: number;
  className?: string;
  priority?: boolean;
  alt?: string;
  inverted?: boolean;
}

const LOGO_PATH = '/logos/horizontal-logo.png';
const LOGO_INVERTED_PATH = '/logos/horizontal-logo-inverted.png';

export function Logo({
  width = 200,
  height = 40,
  className = 'h-10 w-auto',
  priority = false,
  alt,
  inverted,
}: LogoProps) {
  const [missing, setMissing] = useState<string>();
  const logo = (dark: boolean, visibility = '') => {
    const src = dark ? LOGO_INVERTED_PATH : LOGO_PATH;
    const fallback = dark ? LOGO_PATH : LOGO_INVERTED_PATH;
    return (
      <Image
        src={missing === src ? fallback : src}
        alt={alt || `${seoConfig.siteName} Logo`}
        width={width}
        height={height}
        className={`${className} ${visibility}`}
        loading="lazy"
        fetchPriority={priority ? 'high' : 'auto'}
        onError={() => setMissing(src)}
      />
    );
  };

  // Lazy images hidden by display:none don't request the inactive variant.
  if (inverted !== undefined) return logo(inverted);
  return <>{logo(false, 'dark:hidden')}{logo(true, 'hidden dark:block')}</>;
}
