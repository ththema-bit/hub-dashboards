'use client';
import { createContext, useContext } from 'react';

const SiteConfigContext = createContext(null);

export function SiteConfigProvider({ config, children }) {
  return (
    <SiteConfigContext.Provider value={config}>
      {children}
    </SiteConfigContext.Provider>
  );
}

export function useSiteConfig() {
  const ctx = useContext(SiteConfigContext);
  if (!ctx) {
    return {
      site: { title: 'Homelab Hub', brandName: 'Cockpit', brandBadge: 'Lab', ownerName: '' },
      docsUrl: '',
      assistant: { name: 'Assistant', model: 'assistant', configured: false },
      collect: { allowOsmTiles: false },
      urls: {},
      hub: {},
      kanban: { name: 'Vibe Kanban', url: '', needsInputLabel: 'Wartet auf dich' },
      nav: {},
      home: { quickLinks: [], serviceLabels: {} },
      ops: { logSources: [] },
      ai: { agents: [], webTools: [], pcLauncher: { enabled: false, tools: [] } },
      lab: { thresholds: { gpuTempWarn: 80, cpuTempWarn: 85, diskPctWarn: 90 }, hosts: [] },
      pc: {
        name: 'Desktop-PC',
        thresholds: {
          cpuTempWarn: 85,
          cpuTempCrit: 92,
          gpuHotspotWarn: 90,
          gpuHotspotCrit: 100,
          ssdTempWarn: 65,
          diskFreePctWarn: 10,
        },
      },
    };
  }
  return ctx;
}
