'use client';
import { BookMarked, ExternalLink, Search, Wrench } from 'lucide-react';
import { useSiteConfig } from '@/components/SiteConfigProvider';

export default function DocsPage() {
  const site = useSiteConfig();
  const docsUrl = (site.docsUrl || site.urls?.docsUrl || '').trim();
  const docsLabel = site.nav?.docsLabel || 'Docs';
  const docsMeta = site.nav?.docsMeta || 'Lab-Doku & Bibliothek';

  if (!docsUrl) {
    return (
      <div className="lx-wrap overflow-y-auto">
        <header className="lx-head">
          <div>
            <h1>{docsLabel}</h1>
            <span className="lx-sub">{docsMeta}</span>
          </div>
        </header>

        <section className="lx-panel acc" aria-label="Docs konfigurieren">
          <span className="lx-label acc mb-2">Konfiguration fehlt</span>
          <h2 className="mb-2">Keine Dokumentations-URL hinterlegt</h2>
          <p className="text-[14px] text-[var(--txt2)] max-w-2xl mb-4">
            Hinterlege die Adresse deiner MkDocs- oder Markdown-Bibliothek in{' '}
            <code className="text-[var(--txt)]">config/site.json</code> unter dem Schlüssel{' '}
            <code className="text-[var(--txt)]">docsUrl</code>. Danach wird die Dokumentation hier direkt über die volle Höhe eingebettet.
          </p>

          <div className="bg-[var(--n1)] border border-[var(--line)] p-4 mb-4 overflow-x-auto">
            <pre className="lx-num text-[13px] text-[var(--txt2)] m-0 leading-relaxed">{`{
  "docsUrl": "http://docs.example.internal:8070/"
}`}</pre>
          </div>

          <div className="lx-note">
            <Wrench size={16} strokeWidth={1.6} className="text-[var(--dim)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Falls <code className="text-[var(--txt)]">config/site.json</code> noch nicht existiert, kopiere zuerst{' '}
              <code className="text-[var(--txt)]">config/site.example.json</code> nach{' '}
              <code className="text-[var(--txt)]">config/site.json</code> (oder setze die Umgebungsvariable{' '}
              <code className="text-[var(--txt)]">SITE_CONFIG</code>).
            </span>
          </div>
        </section>
      </div>
    );
  }

  const hostLabel = docsUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="bg-[var(--n2)] border-b border-[var(--line)] px-4 sm:px-6 h-12 shrink-0 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BookMarked size={16} strokeWidth={1.6} className="text-[var(--acc)] shrink-0" aria-hidden="true" />
          <h1 className="text-[15px] font-semibold tracking-normal text-[var(--txt)] truncate">
            {docsLabel}
          </h1>
          <span className="hidden md:inline text-[var(--dim)]" aria-hidden="true">·</span>
          <span className="hidden md:inline lx-num text-[12px] text-[var(--dim)] truncate">
            {hostLabel}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] text-[var(--dim)]">
            <Search size={13} strokeWidth={1.6} aria-hidden="true" />
            <span>Suche in der Doku:</span>
            <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--n3)] border border-[var(--line2)] text-[var(--txt2)]">S</kbd>
            <span>oder</span>
            <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--n3)] border border-[var(--line2)] text-[var(--txt2)]">/</kbd>
            <span>im Dokument</span>
          </span>

          <a
            href={docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-track="docs-open-external"
            className="lx-btn !min-h-[32px] !py-1 !px-3 text-[13px]"
          >
            <span>In neuem Tab öffnen</span>
            <ExternalLink size={13} strokeWidth={1.6} aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="flex-1 min-h-0 relative bg-[var(--n1)]">
        <iframe
          src={docsUrl}
          title={docsMeta}
          className="w-full h-full border-0 block"
          loading="eager"
          referrerPolicy="no-referrer"
        />
      </div>
    </div>
  );
}
