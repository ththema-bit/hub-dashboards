'use client';
// Kontextmenü für Listen-Einträge: Rechtsklick, lange drücken (Touch) oder ⋯-Button.
// Beide Varianten rendern dieselbe Action-Liste über Radix UI (Context Menu + Dropdown Menu).
//
// Action-Format:
//   { key, label, icon?, onSelect?, danger?, confirmLabel?, disabled?, separatorBefore?,
//     items?: [...] (Untermenü), checked? (Häkchen für Radio-artige Auswahl), keepFocus? }
// - danger: erster Klick fragt im Menü nach ("Wirklich löschen?"), erst der zweite führt aus.
// - keepFocus: nach dem Schließen den Fokus NICHT auf den Auslöser zurücksetzen
//   (für Aktionen, die selbst ein Eingabefeld fokussieren).
import { useCallback, useEffect, useRef, useState } from 'react';
import * as CM from '@radix-ui/react-context-menu';
import * as DM from '@radix-ui/react-dropdown-menu';
import { Check, ChevronRight, ChevronDown, MoreVertical, MoreHorizontal } from 'lucide-react';

const NARROW_QUERY = '(max-width: 639px)';
const MOVE_TOLERANCE = 10; // px Fingerzittern, bevor Long-Press abbricht
const EDITABLE = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

const visible = (actions) => (actions || []).filter(Boolean);

/* ---------- Gemeinsame Menü-Inhalte (P = Radix-Namespace CM oder DM) ---------- */
function ItemIcon({ icon: Icon, checked }) {
  if (checked !== undefined) {
    return (
      <span className="lx-menu-ico" aria-hidden="true">
        {checked ? <Check size={15} strokeWidth={2} /> : null}
      </span>
    );
  }
  return <span className="lx-menu-ico" aria-hidden="true">{Icon ? <Icon size={15} strokeWidth={1.6} /> : null}</span>;
}

function MenuEntries({ P, actions, narrow, state }) {
  const { expanded, setExpanded } = state;
  const out = [];
  visible(actions).forEach((a, i) => {
    if (a.separatorBefore && i > 0) out.push(<P.Separator key={`${a.key}-sep`} className="lx-menu-sep" />);
    const sub = visible(a.items);

    if (a.items) {
      if (narrow) {
        // Schmale Screens: Untermenü klappt inline auf statt seitlich aus dem Bildschirm zu laufen
        const isOpen = expanded === a.key;
        out.push(
          <P.Item
            key={a.key}
            className="lx-menu-item"
            disabled={a.disabled || sub.length === 0}
            aria-expanded={isOpen}
            data-key={a.key}
            onSelect={(e) => { e.preventDefault(); setExpanded(isOpen ? null : a.key); }}
          >
            <ItemIcon icon={a.icon} />
            <span className="lx-menu-txt">{a.label}</span>
            <span className="lx-menu-end" aria-hidden="true">
              {isOpen ? <ChevronDown size={15} strokeWidth={1.6} /> : <ChevronRight size={15} strokeWidth={1.6} />}
            </span>
          </P.Item>,
        );
        if (isOpen) {
          out.push(
            <P.Group key={`${a.key}-inline`} className="lx-menu-inline" aria-label={a.label}>
              {sub.map(s => <LeafItem key={s.key} P={P} a={s} state={state} />)}
            </P.Group>,
          );
        }
        return;
      }
      out.push(
        <P.Sub key={a.key}>
          <P.SubTrigger className="lx-menu-item" disabled={a.disabled || sub.length === 0} data-key={a.key}>
            <ItemIcon icon={a.icon} />
            <span className="lx-menu-txt">{a.label}</span>
            <span className="lx-menu-end" aria-hidden="true"><ChevronRight size={15} strokeWidth={1.6} /></span>
          </P.SubTrigger>
          <P.Portal>
            <P.SubContent className="lx-menu" sideOffset={2} alignOffset={-5} collisionPadding={8} aria-label={a.label}>
              {sub.map(s => <LeafItem key={s.key} P={P} a={s} state={state} />)}
            </P.SubContent>
          </P.Portal>
        </P.Sub>,
      );
      return;
    }
    out.push(<LeafItem key={a.key} P={P} a={a} state={state} />);
  });
  return out;
}

function LeafItem({ P, a, state }) {
  const { armed, setArmed, keepFocusRef } = state;
  const isArmed = a.danger && armed === a.key;
  const radio = a.checked !== undefined;
  return (
    <P.Item
      className="lx-menu-item"
      data-danger={a.danger ? 'true' : undefined}
      data-armed={isArmed ? 'true' : undefined}
      data-key={a.key}
      disabled={a.disabled}
      {...(radio ? { role: 'menuitemradio', 'aria-checked': !!a.checked } : {})}
      onSelect={(e) => {
        if (a.danger && !isArmed) {
          // Erst nachfragen: Menü bleibt offen, Eintrag wird zur Rückfrage
          e.preventDefault();
          setArmed(a.key);
          return;
        }
        if (a.keepFocus) {
          // Erst nach dem Schließen ausführen: sonst hält die Fokusfalle des Menüs den Fokus fest
          keepFocusRef.current = true;
          setTimeout(() => a.onSelect?.(), 20);
          return;
        }
        a.onSelect?.();
      }}
    >
      <ItemIcon icon={a.icon} checked={radio ? !!a.checked : undefined} />
      <span className="lx-menu-txt">{isArmed ? (a.confirmLabel || 'Wirklich löschen?') : a.label}</span>
    </P.Item>
  );
}

function useMenuState() {
  const [armed, setArmed] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const keepFocusRef = useRef(false);
  const reset = useCallback(() => { setArmed(null); setExpanded(null); }, []);
  const onCloseAutoFocus = useCallback((e) => {
    if (keepFocusRef.current) { e.preventDefault(); keepFocusRef.current = false; }
  }, []);
  return { armed, setArmed, expanded, setExpanded, keepFocusRef, reset, onCloseAutoFocus };
}

/* ---------- Rechtsklick + Long-Press auf der ganzen Zeile ---------- */
export function ItemMenu({ actions, label, children, asChild = false, className = '', disabled = false }) {
  const narrow = useNarrow();
  const state = useMenuState();
  const ref = useRef(null);
  const touch = useRef({ down: false, x: 0, y: 0 });
  const swallow = useRef(null);

  // Nach einem Long-Press schickt der Browser beim Loslassen evtl. noch einen click an die Fingerposition.
  // Der darf weder die Zeile auf-/zuklappen noch einen Menüeintrag auslösen, der dort gerade aufgegangen ist.
  // Deshalb fensterweit (Capture-Phase, vor React) genau diesen einen Klick schlucken.
  const disarm = useCallback(() => {
    const s = swallow.current;
    if (!s) return;
    clearTimeout(s.timer);
    window.removeEventListener('click', s.onClick, true);
    window.removeEventListener('pointerup', s.onUp, true);
    window.removeEventListener('pointercancel', s.onUp, true);
    swallow.current = null;
  }, []);
  const arm = useCallback(() => {
    disarm();
    const s = {
      timer: setTimeout(() => disarm(), 3000),
      onClick: (e) => { e.preventDefault(); e.stopPropagation(); disarm(); },
      onUp: () => { clearTimeout(s.timer); s.timer = setTimeout(() => disarm(), 450); },
    };
    swallow.current = s;
    window.addEventListener('click', s.onClick, true);
    window.addEventListener('pointerup', s.onUp, true);
    window.addEventListener('pointercancel', s.onUp, true);
  }, [disarm]);
  useEffect(() => disarm, [disarm]);

  const onOpenChange = (open) => {
    if (open && touch.current.down) arm();
    if (!open) state.reset();
  };

  const isEditable = (t) => t && typeof t.closest === 'function' && t.closest(EDITABLE);

  const handlers = {
    // Eingabefelder: natives Menü (Kopieren/Einfügen) und native Textauswahl lassen
    onContextMenuCapture: (e) => {
      if (isEditable(e.target)) { e.stopPropagation(); return; }
      // Tastatur (Shift+F10 / Menütaste) liefert keine sinnvolle Position: an der Zeile verankern
      const el = ref.current;
      if (!el || e.nativeEvent.__lxRetarget) return;
      const r = el.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside || (e.clientX === 0 && e.clientY === 0)) {
        e.preventDefault();
        e.stopPropagation();
        const ev = new MouseEvent('contextmenu', {
          bubbles: true, cancelable: true,
          clientX: Math.round(r.left + Math.min(24, r.width / 2)),
          clientY: Math.round(r.top + Math.min(r.height / 2, 24)),
        });
        ev.__lxRetarget = true;
        el.dispatchEvent(ev);
      }
    },
    onPointerDownCapture: (e) => {
      if (isEditable(e.target)) { e.stopPropagation(); return; }
      if (e.pointerType === 'mouse') return;
      touch.current = { down: true, x: e.clientX, y: e.clientY };
    },
    // Kleines Fingerzittern soll den Long-Press nicht abbrechen (Radix bricht bei jeder Bewegung ab).
    // preventDefault() hier überspringt nur Radix' eigenen Abbruch-Handler; Scrollen bleibt unberührt
    // (beim Scrollen kommt pointercancel, das bricht den Timer weiterhin ab).
    onPointerMove: (e) => {
      if (e.pointerType === 'mouse' || !touch.current.down) return;
      const dx = e.clientX - touch.current.x;
      const dy = e.clientY - touch.current.y;
      if (dx * dx + dy * dy < MOVE_TOLERANCE * MOVE_TOLERANCE) e.preventDefault();
    },
    onPointerUpCapture: () => { touch.current.down = false; },
    onPointerCancelCapture: () => { touch.current.down = false; },
  };

  const trigger = asChild
    ? children
    : <div className={`lx-menu-trigger ${className}`}>{children}</div>;

  return (
    <CM.Root onOpenChange={onOpenChange} modal>
      <CM.Trigger asChild disabled={disabled} ref={ref} data-lx-menu-trigger="" {...handlers}>
        {trigger}
      </CM.Trigger>
      <CM.Portal>
        <CM.Content
          className="lx-menu"
          collisionPadding={8}
          aria-label={label}
          onCloseAutoFocus={state.onCloseAutoFocus}
        >
          <MenuEntries P={CM} actions={actions} narrow={narrow} state={state} />
        </CM.Content>
      </CM.Portal>
    </CM.Root>
  );
}

/* ---------- Sichtbarer ⋯-Button (auffindbar, auch für Tastatur) ---------- */
export function ItemMenuButton({ actions, label, className = '', track, horizontal = false, align = 'end' }) {
  const narrow = useNarrow();
  const state = useMenuState();
  const [open, setOpen] = useState(false);
  const touchTap = useRef(false);

  const onOpenChange = (next) => {
    setOpen(next);
    if (!next) state.reset();
  };

  return (
    <DM.Root open={open} onOpenChange={onOpenChange} modal>
      <DM.Trigger asChild>
        <button
          type="button"
          className={`lx-menu-btn ${className}`}
          aria-label={label}
          title="Aktionen"
          data-track={track}
          // Radix öffnet bei pointerdown, auf Touch würde schon das Drüberscrollen öffnen.
          // Deshalb auf Touch erst beim Tap (click) öffnen.
          onPointerDown={(e) => {
            touchTap.current = e.pointerType !== 'mouse';
            if (touchTap.current) e.preventDefault();
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (touchTap.current) { touchTap.current = false; onOpenChange(!open); }
          }}
          onContextMenu={(e) => e.stopPropagation()}
        >
          {horizontal
            ? <MoreHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
            : <MoreVertical size={18} strokeWidth={1.8} aria-hidden="true" />}
        </button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content
          className="lx-menu"
          align={align}
          sideOffset={4}
          collisionPadding={8}
          aria-label={label}
          onCloseAutoFocus={state.onCloseAutoFocus}
        >
          <MenuEntries P={DM} actions={actions} narrow={narrow} state={state} />
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

/* ---------- Helfer ---------- */
// Kopieren mit Rückfall für unsichere Kontexte (Hub läuft im LAN oft über http)
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* Rückfall unten */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

// YYYY-MM-DD in lokaler Zeit
export function isoDay(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dueShortcuts(now = new Date()) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = (n) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
  const dow = base.getDay(); // 0 = So
  const toMonday = ((8 - dow) % 7) || 7;
  return { today: isoDay(base), tomorrow: isoDay(add(1)), nextMonday: isoDay(add(toMonday)) };
}
