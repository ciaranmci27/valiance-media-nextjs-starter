'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { toast } from '@/components/ui/feedback';
import AdminBanner from '@/components/admin/ui/AdminBanner';
import HealthTab from '@/components/admin/seo/HealthTab';
import RobotsTab from '@/components/admin/seo/RobotsTab';
import SitemapTab from '@/components/admin/seo/SitemapTab';
import SchemaTab from '@/components/admin/seo/SchemaTab';
import LlmsTab from '@/components/admin/seo/LlmsTab';

const SEOConfigEditor = dynamic(() => import('@/components/admin/seo/SEOConfigEditor'), {
  ssr: false,
  loading: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-md)', padding: 'var(--spacing-lg) 0' }}>
      <div className="skeleton" style={{ height: '48px', borderRadius: 'var(--radius-lg)' }} />
      <div className="skeleton" style={{ height: '200px', borderRadius: 'var(--radius-lg)' }} />
      <div className="skeleton" style={{ height: '200px', borderRadius: 'var(--radius-lg)' }} />
    </div>
  )
});

const RedirectsManager = dynamic(() => import('@/components/admin/seo/RedirectsManager'), {
  ssr: false,
  loading: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-md)', padding: 'var(--spacing-lg) 0' }}>
      <div className="skeleton" style={{ height: '48px', borderRadius: 'var(--radius-lg)' }} />
      <div className="skeleton" style={{ height: '300px', borderRadius: 'var(--radius-lg)' }} />
    </div>
  )
});

interface SEOStats {
  totalPages: number;
  pagesWithMeta: number;
  pagesWithOG: number;
  sitemapPages: number;
}

type TabId = 'health' | 'config' | 'redirects' | 'robots' | 'sitemap' | 'schema' | 'llms';

const TABS: { id: TabId; label: string }[] = [
  { id: 'config',    label: 'Configuration' },
  { id: 'redirects', label: 'Redirects' },
  { id: 'robots',    label: 'Robots.txt' },
  { id: 'sitemap',   label: 'Sitemap' },
  { id: 'schema',    label: 'Schema' },
  { id: 'llms',      label: 'AI Search' },
  { id: 'health',    label: 'Health' },
];

const TAB_IDS = TABS.map(t => t.id);

const TAB_REQUESTS: Partial<Record<TabId, string>> = {
  health: '/api/admin/seo?type=stats',
  robots: '/api/admin/seo?type=robots',
  schema: '/api/admin/seo?type=schema',
  sitemap: '/api/admin/seo/sitemap',
};

interface TabData {
  stats?: SEOStats;
  content?: string;
  config: { siteUrl?: string; schema?: any };
  schemas?: Record<string, any>;
  totalUrls?: number;
  sitemaps?: Record<string, { count: number; entries: { url: string }[] }>;
}

export default function SEODashboard() {
  const searchParams = useSearchParams();

  const tabParam = searchParams.get('tab') as TabId | null;
  const activeTab = tabParam && TAB_IDS.includes(tabParam) ? tabParam : 'config';
  const [configInitialSection, setConfigInitialSection] = useState<string | undefined>(
    () => {
      const section = searchParams.get('section');
      return section && ['basic', 'company', 'templates', 'opengraph', 'social', 'schema', 'robots', 'sitemap'].includes(section)
        ? section : undefined;
    }
  );
  const [openedConfig, setOpenedConfig] = useState(activeTab === 'config');
  const [openedRedirects, setOpenedRedirects] = useState(activeTab === 'redirects');
  const [openedLlms, setOpenedLlms] = useState(activeTab === 'llms');
  const [loaded, setLoaded] = useState<Partial<Record<TabId, TabData>>>({});
  const [failed, setFailed] = useState<TabId | null>(null);
  const [robotsDraft, setRobotsTxt] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const current = loaded[activeTab];
  const stats = current?.stats;
  const seoConfig = current?.config;
  const robotsTxt = (activeTab === 'robots' ? robotsDraft : null) ?? current?.content ?? '';
  const schemas = current?.schemas;
  const sitemapData = loaded.sitemap;

  // Tab selection is local. Keep links shareable without requesting a new server tree.
  const navigate = useCallback((tab: TabId) => {
    window.history.replaceState(null, '', `?tab=${tab}`);
  }, []);

  // Mount each editor on first use and keep its draft when switching tabs.
  useEffect(() => {
    if (activeTab === 'config') setOpenedConfig(true);
    if (activeTab === 'redirects') setOpenedRedirects(true);
    if (activeTab === 'llms') setOpenedLlms(true);
  }, [activeTab]);

  useEffect(() => {
    const invalidate = () => {
      setLoaded({});
      setFailed(null);
    };
    window.addEventListener('siteConfigSaved', invalidate);
    return () => window.removeEventListener('siteConfigSaved', invalidate);
  }, []);

  useEffect(() => {
    const url = TAB_REQUESTS[activeTab];
    if (!url || loaded[activeTab] || failed === activeTab) return;
    const controller = new AbortController();
    async function load(endpoint: string) {
      try {
        const res = await fetch(endpoint, { signal: controller.signal });
        if (!res.ok) throw new Error('Could not load this SEO tab');
        const data: TabData = await res.json();
        if (!controller.signal.aborted) setLoaded(prev => ({ ...prev, [activeTab]: data }));
      } catch {
        if (!controller.signal.aborted) setFailed(activeTab);
      }
    }
    void load(url);
    return () => controller.abort();
  }, [activeTab, loaded, failed]);

  const handleRobotsUpdate = async () => {
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/seo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'robots', data: { content: robotsTxt } })
      });
      if (!res.ok) throw new Error('Robots file could not be saved');
      setLoaded(prev => ({ ...prev, health: undefined, robots: prev.robots && { ...prev.robots, content: robotsTxt } }));
      setRobotsTxt(draft => draft === robotsTxt ? null : draft);
      toast.success('Robots.txt saved');
    } catch {
      toast.error('Could not save robots.txt. Your changes are still here.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto flex flex-col gap-6 animate-fade-up">
      {/* Header */}
      <div className="hidden md:block">
        <h1 className="text-h1" style={{ color: 'var(--color-text-primary)', marginBottom: 'var(--spacing-sm)' }}>
          SEO Dashboard
        </h1>
        <p className="text-body-lg" style={{ color: 'var(--color-text-secondary)' }}>
          Manage your site&apos;s search engine optimization
        </p>
      </div>

      {/* Tab bar */}
      <div className="pages-filter-bar">
        {TABS.map(tab => (
          <button
            key={tab.id}
            className={`pages-filter-pill${activeTab === tab.id ? ' active' : ''}`}
            onClick={() => navigate(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {failed === activeTab ? (
        <AdminBanner variant="error">
          Could not load this section.{' '}
          <button className="underline" onClick={() => setFailed(null)}>Try again</button>
        </AdminBanner>
      ) : TAB_REQUESTS[activeTab] && !current && (
        <div role="status" aria-label="Loading SEO data" className="skeleton h-64" />
      )}

      {activeTab === 'health' && stats && (
        <HealthTab stats={stats} seoConfig={seoConfig} robotsTxt={robotsTxt} onNavigate={(tab) => navigate(tab as TabId)} />
      )}

      <div style={{ display: activeTab === 'config' ? 'block' : 'none' }}>
        {(openedConfig || activeTab === 'config') && <SEOConfigEditor initialSection={configInitialSection} />}
      </div>

      <div hidden={activeTab !== 'redirects'}>
        {(openedRedirects || activeTab === 'redirects') && <RedirectsManager />}
      </div>

      {activeTab === 'robots' && current && (
        <RobotsTab
          robotsTxt={robotsTxt}
          onRobotsTxtChange={setRobotsTxt}
          seoConfig={seoConfig}
          isSaving={isSaving}
          onSave={handleRobotsUpdate}
        />
      )}

      {activeTab === 'sitemap' && current && (
        <SitemapTab sitemapData={sitemapData} seoConfig={seoConfig} />
      )}

      {activeTab === 'schema' && current && (
        <SchemaTab
          seoConfig={seoConfig}
          schemas={schemas}
          onNavigate={(tab) => navigate(tab as TabId)}
          onConfigSection={setConfigInitialSection}
        />
      )}

      <div hidden={activeTab !== 'llms'}>
        {(openedLlms || activeTab === 'llms') && <LlmsTab />}
      </div>
    </div>
  );
}
