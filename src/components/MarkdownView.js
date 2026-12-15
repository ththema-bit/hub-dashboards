'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Check, Copy } from 'lucide-react';

export function extractCodeBlocks(text) {
  const src = String(text || '');
  const blocks = [];
  const re = /```[^\n]*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    blocks.push(m[1].replace(/\n$/, ''));
  }
  return blocks;
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  return (
    <div className="my-2 bg-[var(--n1)] border border-[var(--line)] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--n2)] border-b border-[var(--line)]">
        <span className="lx-num text-[11px] uppercase tracking-wider text-[var(--dim)]">
          {lang || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[11px] text-[var(--txt2)] hover:text-[var(--acc)] bg-transparent border-0 cursor-pointer px-1 py-0.5"
          aria-label="Codeblock kopieren"
        >
          {copied ? <Check size={12} strokeWidth={1.8} /> : <Copy size={12} strokeWidth={1.6} />}
          <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
        </button>
      </div>
      <pre className="m-0 p-3 overflow-x-auto text-[12.5px] leading-relaxed text-[var(--txt)] font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text, keyPrefix) {
  const nodes = [];
  let rest = String(text || '');
  let idx = 0;

  // Order matters: inline code, markdown link, autolink <https://...>, bare https://..., bold, strikethrough, italic
  const tokenRe = /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(<(https?:\/\/[^>\s]+)>)|(https?:\/\/[^\s<>()]+)|(\*\*([^*\n]+)\*\*)|(~~([^~\n]+)~~)|(\*([^*\n]+)\*)/;

  while (rest.length > 0) {
    const m = tokenRe.exec(rest);
    if (!m) {
      nodes.push(rest);
      break;
    }
    if (m.index > 0) {
      nodes.push(rest.slice(0, m.index));
    }

    const k = `${keyPrefix}-${idx++}`;
    let consumedLen = m[0].length;
    if (m[1]) {
      nodes.push(
        <code key={k} className="px-1.5 py-0.5 bg-[var(--n1)] text-[var(--acc-text)] text-[0.88em] break-words">
          {m[1].slice(1, -1)}
        </code>
      );
    } else if (m[2]) {
      const label = m[3];
      const href = m[4];
      const isInternal = href.startsWith('/');
      const isSafeExternal = /^https?:\/\//i.test(href);
      if (isInternal) {
        nodes.push(
          <Link key={k} href={href} className="lx-link inline break-words">
            {label}
          </Link>
        );
      } else if (isSafeExternal) {
        nodes.push(
          <a key={k} href={href} target="_blank" rel="noopener noreferrer" className="lx-link inline break-words">
            {label}
          </a>
        );
      } else {
        nodes.push(<span key={k}>{label}</span>);
      }
    } else if (m[5]) {
      const href = m[6];
      nodes.push(
        <a key={k} href={href} target="_blank" rel="noopener noreferrer" className="lx-link inline break-all">
          {href}
        </a>
      );
    } else if (m[7]) {
      const rawUrl = m[7];
      const cleanedUrl = rawUrl.replace(/[.,;:!?]+$/, '');
      consumedLen = cleanedUrl.length;
      nodes.push(
        <a key={k} href={cleanedUrl} target="_blank" rel="noopener noreferrer" className="lx-link inline break-all">
          {cleanedUrl}
        </a>
      );
    } else if (m[8]) {
      nodes.push(<strong key={k} className="font-semibold text-[var(--txt)]">{m[9]}</strong>);
    } else if (m[10]) {
      nodes.push(<del key={k} className="text-[var(--dim)]">{m[11]}</del>);
    } else if (m[12]) {
      nodes.push(<em key={k}>{m[13]}</em>);
    }

    rest = rest.slice(m.index + consumedLen);
  }

  return nodes;
}

export function MarkdownView({ content }) {
  const src = String(content || '');
  if (!src) return null;

  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    const fence = line.match(/^```([a-zA-Z0-9_+-]*)\s*$/);
    if (fence) {
      const lang = fence[1] || '';
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', lang, code: buf.join('\n') });
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Headings
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim() });
      i++;
      continue;
    }

    // Markdown table (header row + separator row)
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const splitRow = (rowLine) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map(c => c.trim());
      const headers = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (line.startsWith('>')) {
      const buf = [];
      while (i < lines.length && lines[i].startsWith('>')) {
        buf.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'quote', lines: buf });
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph
    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith('```') &&
      !lines[i].startsWith('>') &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1]))
    ) {
      pLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'p', text: pLines.join('\n') });
  }

  return (
    <div className="space-y-2.5 text-[14px] leading-relaxed break-words min-w-0 max-w-full">
      {blocks.map((b, bi) => {
        if (b.type === 'code') {
          return <CodeBlock key={bi} lang={b.lang} code={b.code} />;
        }
        if (b.type === 'table') {
          return (
            <div key={bi} className="my-2 overflow-x-auto border border-[var(--line)] bg-[var(--n1)]">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--line2)] bg-[var(--n2)] text-[11px] font-mono uppercase tracking-[0.05em] text-[var(--dim)]">
                    {b.headers.map((h, hi) => (
                      <th key={hi} className="py-2 px-3 font-medium whitespace-nowrap">
                        {renderInline(h, `th-${bi}-${hi}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, ri) => (
                    <tr key={ri} className="border-b border-[var(--line)] last:border-b-0">
                      {b.headers.map((_, ci) => (
                        <td key={ci} className="py-2 px-3 text-[var(--txt2)] align-top">
                          {renderInline(row[ci] ?? '', `td-${bi}-${ri}-${ci}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (b.type === 'hr') {
          return <hr key={bi} className="border-0 border-t border-[var(--line)] my-2" />;
        }
        if (b.type === 'heading') {
          const cls = b.level === 1
            ? 'text-[18px] font-semibold text-[var(--txt)] mt-3'
            : b.level === 2
              ? 'text-[16px] font-semibold text-[var(--txt)] mt-3 pt-1'
              : b.level === 3
                ? 'text-[14.5px] font-semibold text-[var(--acc-text)] mt-2'
                : 'text-[13.5px] font-semibold text-[var(--txt2)] mt-1.5';
          return <div key={bi} className={cls}>{renderInline(b.text, `h-${bi}`)}</div>;
        }
        if (b.type === 'quote') {
          return (
            <blockquote key={bi} className="m-0 pl-3 border-l-2 border-[var(--acc)] text-[var(--txt2)] space-y-1">
              {b.lines.map((ql, qi) => (
                <div key={qi}>{renderInline(ql, `q-${bi}-${qi}`)}</div>
              ))}
            </blockquote>
          );
        }
        if (b.type === 'ul') {
          return (
            <ul key={bi} className="list-disc pl-5 m-0 space-y-1 text-[var(--txt)]">
              {b.items.map((item, ii) => (
                <li key={ii}>{renderInline(item, `ul-${bi}-${ii}`)}</li>
              ))}
            </ul>
          );
        }
        if (b.type === 'ol') {
          return (
            <ol key={bi} className="list-decimal pl-5 m-0 space-y-1 text-[var(--txt)]">
              {b.items.map((item, ii) => (
                <li key={ii}>{renderInline(item, `ol-${bi}-${ii}`)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={bi} className="m-0 whitespace-pre-wrap">
            {renderInline(b.text, `p-${bi}`)}
          </p>
        );
      })}
    </div>
  );
}
