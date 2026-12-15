# Kontextmenü: Rechtsklick, lange drücken oder ⋯

Listen-Einträge im Hub (Projekte, Todos, Ziele, Termine) haben ein Kontextmenü mit den Aktionen, die es für den Eintrag gibt.
Es öffnet sich auf drei Wegen:

| Gerät | So geht's |
|---|---|
| Maus | **Rechtsklick** auf die Zeile/Karte. Das Menü erscheint an der Mausposition. |
| Handy / Tablet | **Lange drücken** (ca. 0,7 s). Kurz tippen klappt wie gewohnt auf/zu, Scrollen über die Liste öffnet nichts. |
| Überall | Der **⋯-Button** rechts an der Zeile (auch per Tastatur: Tab, dann Enter). Auf Desktop öffnet zusätzlich **Shift+F10** bzw. die Menütaste das Menü der fokussierten Zeile. |

Rechtsklick in Eingabefeldern zeigt weiter das normale Browser-Menü (Kopieren/Einfügen).
Löschen fragt immer erst im Menü nach („Wirklich löschen?“) und wird erst beim zweiten Klick ausgeführt.
Auf schmalen Bildschirmen klappen Untermenüs (Status, Priorität, Fällig, Verschieben) inline auf statt seitlich.

## Wo es das Menü gibt

| Seite | Eintrag | Aktionen | ⋯-Button |
|---|---|---|---|
| `/projects` | Projekt-Karte | Bearbeiten, Status ▸, Todo hinzufügen, Assistent fragen, Link öffnen bzw. Pfad kopieren, Auf-/Zuklappen, Löschen | ja (ersetzt den Stift) |
| `/projects` | Todo-Zeile | Erledigt/Wieder öffnen, Bearbeiten (Titel + Beschreibung), Priorität ▸, Status ▸, Fällig ▸ (Heute, Morgen, Nächste Woche Mo, Datum wählen …, Entfernen), Verschieben nach ▸, Assistent fragen, Löschen | ja |
| `/` | Offene Todos | Erledigt/Wieder öffnen, In Projekten öffnen, Assistent fragen | ja |
| `/` und `/calendar` | Termin | Assistent fragen | nein (einzige Aktion, Ask-Button ist sichtbar) |
| `/goals` | Ziel-Karte | Bearbeiten, Fortschritt +10 % / −10 %, Assistent fragen, Löschen | ja (ersetzt den Stift) |
| `/reports` | Report-Zeile | Öffnen, Als gelesen/ungelesen markieren, Assistent fragen | ja |
| `/widget` | Todo | Erledigt/Wieder öffnen | nein (Widget bleibt kompakt) |

Bewusst ohne Menü: `/hub` (Kacheln sind echte Links, dort ist das Browser-Menü mit „In neuem Tab öffnen“/„Link kopieren“ nützlicher;
Start/Neustart hat schon seine Doppeltipp-Sicherung) und `/heard` (die Tage in der Liste haben außer Auswählen keine Aktionen).

## Für Entwickler

Baustein: `src/components/ItemMenu.js` (Radix UI `@radix-ui/react-context-menu` + `@radix-ui/react-dropdown-menu`).
Eine Action-Liste speist beide Varianten:

```jsx
const actions = [
  { key: 'edit', label: 'Bearbeiten', icon: Pencil, onSelect: edit, keepFocus: true },
  { key: 'prio', label: 'Priorität', icon: Flag, items: PRIORITIES.map(p => ({ key: p, label: LABEL[p], checked: cur === p, onSelect: () => set(p) })) },
  { key: 'delete', label: 'Löschen', icon: Trash2, danger: true, confirmLabel: 'Wirklich löschen?', separatorBefore: true, onSelect: remove },
];

<ItemMenu actions={actions} label="Aktionen für …" asChild>
  <div className="pj-row">…<ItemMenuButton actions={actions} label="Aktionen für …" track="bereich-menu" /></div>
</ItemMenu>
```

Action-Felder: `key`, `label`, `icon?`, `onSelect?`, `danger?` (zweistufige Bestätigung im Menü), `confirmLabel?`, `disabled?`,
`separatorBefore?`, `items?` (Untermenü), `checked?` (Häkchen, `menuitemradio`), `keepFocus?` (Aktion fokussiert selbst ein Feld;
wird erst nach dem Schließen ausgeführt, Fokus geht nicht zurück auf die Zeile). Falsy-Einträge werden ignoriert
(`cond && { … }`).

Verhalten im Detail:
- Long-Press: Radix-Timer (700 ms), bis 10 px Fingerzittern erlaubt; Scrollen bricht ab (pointercancel). Der Klick nach dem
  Loslassen wird unterdrückt, damit die Zeile nicht zusätzlich auf-/zuklappt.
- `user-select: none` und `-webkit-touch-callout: none` nur bei `(pointer: coarse)`, Desktop behält Textauswahl.
- Der ⋯-Button öffnet auf Touch erst beim Tap (nicht schon bei pointerdown), damit Drüberscrollen nichts öffnet.
- Styling: Klassen `lx-menu*` in `src/app/globals.css`, `z-index: 200` (über Assistent-Panel und Sheets),
  Einträge 34 px hoch, bei `(pointer: coarse)` 44 px.
