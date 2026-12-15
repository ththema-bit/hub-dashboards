'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Calendar as CalendarIcon, Check, CircleDot, User } from 'lucide-react';
import { LoadingState, ErrorState } from '@/components/States';
import { MarkdownView } from '@/components/MarkdownView';
import { AskButton } from '@/components/AskButton';
import { useAssistant } from '@/components/AssistantProvider';

function formatDate(dateStr) {
  if (!dateStr) return '–';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

export default function ReportDetailPage() {
  const params = useParams();
  const id = decodeURIComponent(String(params?.id || '')).trim();
  const { assistantName } = useAssistant();

  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [busyRead, setBusyRead] = useState(false);
  const autoMarkedRef = useRef(null);

  const load = useCallback(async () => {
    if (!id) {
      setError('Keine Report-ID angegeben.');
      return;
    }
    setError(null);
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(id)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setReport(data);

      // Beim Öffnen automatisch als gelesen markieren (einmalig pro Report-ID)
      if (!data.read && autoMarkedRef.current !== data.id) {
        autoMarkedRef.current = data.id;
        fetch(`/api/reports/${encodeURIComponent(data.id)}/read`, { method: 'POST' })
          .then(r => (r.ok ? r.json() : null))
          .then(updated => {
            if (updated?.read) {
              setReport(prev => (prev && prev.id === data.id ? { ...prev, read: true, read_at: updated.read_at } : prev));
            }
          })
          .catch(() => {});
      }
    } catch (e) {
      setError(e?.message || 'Report konnte nicht geladen werden');
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleRead = async () => {
    if (!report || busyRead) return;
    const nextRead = !report.read;
    setBusyRead(true);
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(report.id)}/read`, {
        method: nextRead ? 'POST' : 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setReport(prev => (prev ? { ...prev, read: Boolean(data.read), read_at: data.read_at || null } : prev));
    } catch {
      // ignore, keep existing state
    } finally {
      setBusyRead(false);
    }
  };

  if (error && !report) {
    return (
      <div>
        <div className="mb-4">
          <Link href="/reports" className="lx-link">
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            <span>Alle Reports</span>
          </Link>
        </div>
        <ErrorState error={error} onRetry={load} />
      </div>
    );
  }

  if (!report) {
    return <LoadingState title="Report" label="Report wird geladen …" />;
  }

  const askContext = {
    type: 'report',
    id: report.id,
    title: report.title,
    source: report.label,
    author: report.author,
    date: report.date,
    summary: report.summary,
    description: report.summary,
  };

  return (
    <div className="min-w-0">
      <div className="mb-4">
        <Link href="/reports" className="lx-link">
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>Alle Reports</span>
        </Link>
      </div>

      <header className="lx-head">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-2.5">
            <span className="lx-tag">{report.label}</span>
            {!report.read ? (
              <span className="lx-tag acc" data-badge="unread">neu</span>
            ) : (
              <span className="lx-tag acc2" data-badge="read">gelesen</span>
            )}
            {report.author && (
              <span className="inline-flex items-center gap-1 text-[13px] text-[var(--txt2)]">
                <User size={13} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
                <span>{report.author}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 lx-num text-[13px] text-[var(--dim)]">
              <CalendarIcon size={13} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />
              <span>{formatDate(report.date)}</span>
            </span>
          </div>
          <h1 className="!text-[26px] sm:!text-[34px] !leading-[1.15] break-words">
            {report.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleRead}
            disabled={busyRead}
            data-action="toggle-read"
            className="lx-btn"
          >
            {report.read ? (
              <>
                <CircleDot size={14} strokeWidth={1.8} aria-hidden="true" />
                <span>Als ungelesen markieren</span>
              </>
            ) : (
              <>
                <Check size={14} strokeWidth={1.8} aria-hidden="true" />
                <span>Als gelesen markieren</span>
              </>
            )}
          </button>
          <AskButton context={askContext} label={`${assistantName} fragen`} />
        </div>
      </header>

      <article className="lx-panel min-w-0 max-w-full overflow-hidden" aria-label={report.title}>
        <MarkdownView content={report.markdown} />
      </article>
    </div>
  );
}
