// Shared registry of known Hub UI areas for usage tracking and unused-area detection.

export const KNOWN_AREAS = [
  // Navigation
  { area: 'nav-home', path: '/', label: 'Navigation: Heute', group: 'Navigation' },
  { area: 'nav-projects', path: '/projects', label: 'Navigation: Projekte', group: 'Navigation' },
  { area: 'nav-goals', path: '/goals', label: 'Navigation: Ziele', group: 'Navigation' },
  { area: 'nav-calendar', path: '/calendar', label: 'Navigation: Kalender', group: 'Navigation' },
  { area: 'nav-heard', path: '/heard', label: 'Navigation: Mitschriften', group: 'Navigation' },
  { area: 'nav-reports', path: '/reports', label: 'Navigation: Reports', group: 'Navigation' },
  { area: 'nav-me', path: '/me', label: 'Navigation: Ich', group: 'Navigation' },
  { area: 'nav-assistant', path: '/assistant', label: 'Navigation: Assistent', group: 'Navigation' },
  { area: 'assistant-toggle', path: '/', label: 'Assistent: Panel umschalten', group: 'Assistent' },
  { area: 'assistant-ask', path: '/', label: 'Assistent: Ask-Kontext', group: 'Assistent' },
  { area: 'nav-hub', path: '/hub', label: 'Navigation: Dienste', group: 'Navigation' },
  { area: 'nav-ai', path: '/ai', label: 'Navigation: KI', group: 'Navigation' },
  { area: 'nav-docs', path: '/docs', label: 'Navigation: Docs', group: 'Navigation' },
  { area: 'nav-system', path: '/server', label: 'Navigation: System', group: 'Navigation' },
  { area: 'nav-nuc-hub', path: '/', label: 'Link: Externer Hub', group: 'Navigation' },
  { area: 'nav-mobile-more', path: '/', label: 'Mobil: Mehr-Menü', group: 'Navigation' },

  // System Subnav
  { area: 'subnav-lab', path: '/lab', label: 'System-Tab: Lab', group: 'System' },
  { area: 'subnav-pc', path: '/pc', label: 'System-Tab: PC', group: 'System' },
  { area: 'subnav-usage', path: '/usage', label: 'System-Tab: Nutzung', group: 'System' },
  { area: 'subnav-server', path: '/server', label: 'System-Tab: Server', group: 'System' },
  { area: 'subnav-logs', path: '/logs', label: 'System-Tab: Logs', group: 'System' },
  { area: 'subnav-reminders', path: '/reminders', label: 'System-Tab: Erinnerungen', group: 'System' },

  // Heute (/)
  { area: 'home-search', path: '/', label: 'Heute: Dienst-Suche', group: 'Heute' },
  { area: 'home-refresh', path: '/', label: 'Heute: Aktualisieren', group: 'Heute' },
  { area: 'home-calendar-link', path: '/', label: 'Heute: Kalender-Link', group: 'Heute' },
  { area: 'home-projects-link', path: '/', label: 'Heute: Projekte-Link', group: 'Heute' },
  { area: 'home-todo-toggle', path: '/', label: 'Heute: Todo abhaken', group: 'Heute' },
  { area: 'home-todo-menu', path: '/', label: 'Heute: Todo-Menü (⋯)', group: 'Heute' },
  { area: 'home-quick-ai', path: '/', label: 'Schnellzugriff: KI-Zentrale', group: 'Heute' },
  { area: 'home-docs-link', path: '/', label: 'Heute: Docs-Link', group: 'Heute' },
  { area: 'home-reports-link', path: '/', label: 'Heute: Reports-Hinweis', group: 'Heute' },
  { area: 'home-lab-link', path: '/', label: 'Heute: Lab-Statuszeile', group: 'Heute' },
  { area: 'home-pc-link', path: '/', label: 'Heute: PC-Statuszeile', group: 'Heute' },
  { area: 'home-lyxbar-link', path: '/', label: 'Heute: Öffentliche Dienste', group: 'Heute' },
  { area: 'home-server-link', path: '/', label: 'Heute: Server-Link', group: 'Heute' },

  // Projekte (/projects)
  { area: 'projects-new-project', path: '/projects', label: 'Projekte: Neues Projekt', group: 'Projekte' },
  { area: 'projects-filter-status', path: '/projects', label: 'Projekte: Status-Filter', group: 'Projekte' },
  { area: 'projects-toggle-done', path: '/projects', label: 'Projekte: Erledigte zeigen', group: 'Projekte' },
  { area: 'projects-accordion', path: '/projects', label: 'Projekte: Projekt aufklappen', group: 'Projekte' },
  { area: 'projects-todo-toggle', path: '/projects', label: 'Projekte: Todo abhaken', group: 'Projekte' },
  { area: 'projects-todo-add', path: '/projects', label: 'Projekte: Todo anlegen', group: 'Projekte' },
  { area: 'projects-widget-link', path: '/projects', label: 'Projekte: Widget öffnen', group: 'Projekte' },
  { area: 'projects-menu', path: '/projects', label: 'Projekte: Projekt-Menü (⋯)', group: 'Projekte' },
  { area: 'projects-todo-menu', path: '/projects', label: 'Projekte: Todo-Menü (⋯)', group: 'Projekte' },

  // Ziele (/goals)
  { area: 'goals-menu', path: '/goals', label: 'Ziele: Ziel-Menü (⋯)', group: 'Ziele' },

  // Kalender (/calendar)
  { area: 'calendar-view-agenda', path: '/calendar', label: 'Kalender: Ansicht Agenda', group: 'Kalender' },
  { area: 'calendar-view-week', path: '/calendar', label: 'Kalender: Ansicht Woche', group: 'Kalender' },
  { area: 'calendar-view-month', path: '/calendar', label: 'Kalender: Ansicht Monat', group: 'Kalender' },
  { area: 'calendar-refresh', path: '/calendar', label: 'Kalender: Aktualisieren', group: 'Kalender' },
  { area: 'calendar-filter-cal', path: '/calendar', label: 'Kalender: Kalender-Filter', group: 'Kalender' },

  // Mitschriften (/heard)
  { area: 'heard-refresh', path: '/heard', label: 'Mitschriften: Aktualisieren', group: 'Mitschriften' },
  { area: 'heard-day-select', path: '/heard', label: 'Mitschriften: Tag wählen', group: 'Mitschriften' },
  { area: 'heard-export-md', path: '/heard', label: 'Mitschriften: Markdown-Export', group: 'Mitschriften' },
  { area: 'heard-digest-toggle', path: '/heard', label: 'Mitschriften: Abschnitt aufklappen', group: 'Mitschriften' },

  // Reports (/reports)
  { area: 'reports-refresh', path: '/reports', label: 'Reports: Aktualisieren', group: 'Reports' },
  { area: 'reports-filter-source', path: '/reports', label: 'Reports: Quelle filtern', group: 'Reports' },
  { area: 'reports-filter-unread', path: '/reports', label: 'Reports: Nur ungelesene', group: 'Reports' },
  { area: 'reports-menu', path: '/reports', label: 'Reports: Eintrag-Menü (⋯)', group: 'Reports' },

  // Dienste (/hub)
  { area: 'hub-refresh', path: '/hub', label: 'Dienste: Aktualisieren', group: 'Dienste' },
  { area: 'hub-filter-status', path: '/hub', label: 'Dienste: Status-Filter', group: 'Dienste' },
  { area: 'hub-lyxbar-open', path: '/hub', label: 'Dienste: Öffentlichen Link öffnen', group: 'Dienste' },
  { area: 'hub-service-open', path: '/hub', label: 'Dienste: LAN-Dienst öffnen', group: 'Dienste' },
  { area: 'hub-service-ctl', path: '/hub', label: 'Dienste: Start/Neustart', group: 'Dienste' },

  // Docs (/docs)
  { area: 'docs-open-external', path: '/docs', label: 'Docs: In neuem Tab öffnen', group: 'Docs' },

  // KI-Zentrale (/ai)
  { area: 'ai-web-tool', path: '/ai', label: 'KI: Web-Tool öffnen', group: 'KI' },
  { area: 'ai-pc-starter', path: '/ai', label: 'KI: PC-Starter', group: 'KI' },
  { area: 'ai-gpu2-switch', path: '/ai', label: 'KI: GPU-2-Umschalter', group: 'KI' },

  // Lab (/lab)
  { area: 'lab-refresh', path: '/lab', label: 'Lab: Aktualisieren', group: 'Lab' },
  { area: 'lab-range-select', path: '/lab', label: 'Lab: Zeitraum wählen', group: 'Lab' },
  { area: 'lab-metric-select', path: '/lab', label: 'Lab: Metrik wählen', group: 'Lab' },
  { area: 'lab-device-chart', path: '/lab', label: 'Lab: Geräte-Verlauf öffnen', group: 'Lab' },
  { area: 'lab-pc-link', path: '/lab', label: 'Lab: PC-Telemetrie öffnen', group: 'Lab' },

  // PC (/pc)
  { area: 'pc-refresh', path: '/pc', label: 'PC: Aktualisieren', group: 'PC' },
  { area: 'pc-range-select', path: '/pc', label: 'PC: Zeitraum wählen', group: 'PC' },
  { area: 'pc-cores-toggle', path: '/pc', label: 'PC: CPU-Kerne aufklappen', group: 'PC' },

  // Server (/server)
  { area: 'server-check-all', path: '/server', label: 'Server: Jetzt prüfen', group: 'Server' },
  { area: 'server-toggle-charts', path: '/server', label: 'Server: Charts umschalten', group: 'Server' },
  { area: 'server-cron-link', path: '/server', label: 'Server: Agent-Cron öffnen', group: 'Server' },
  { area: 'kanban-board-open', path: '/server', label: 'Server: Vibe-Kanban-Board öffnen', group: 'Server' },

  // Logs, Erinnerungen, Aion, Nutzung
  { area: 'logs-new', path: '/logs', label: 'Logs: Neuer Log', group: 'Logs' },
  { area: 'logs-filter-source', path: '/logs', label: 'Logs: Quelle filtern', group: 'Logs' },
  { area: 'reminders-new', path: '/reminders', label: 'Erinnerungen: Neue Erinnerung', group: 'Erinnerungen' },
  { area: 'aion-sync', path: '/aion', label: 'Aion: Sync', group: 'Aion' },
  { area: 'aion-toggle-charts', path: '/aion', label: 'Aion: Charts umschalten', group: 'Aion' },
  { area: 'aion-filter-signal', path: '/aion', label: 'Aion: Signal filtern', group: 'Aion' },
  { area: 'usage-range-select', path: '/usage', label: 'Nutzung: Zeitraum wählen', group: 'Nutzung' },
  { area: 'usage-refresh', path: '/usage', label: 'Nutzung: Aktualisieren', group: 'Nutzung' },
];

export const KNOWN_AREA_MAP = new Map(KNOWN_AREAS.map(a => [a.area, a]));
