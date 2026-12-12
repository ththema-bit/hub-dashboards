import WidgetView from './WidgetView';

export const dynamic = 'force-dynamic';

// /widget            Projekte mit Fortschritt + je max. 3 naechste offene Todos
// /widget?compact=1  nur die Projektzeilen, ohne Todos
export default function WidgetPage({ searchParams }) {
  const compact = ['1', 'true'].includes(String(searchParams?.compact ?? ''));
  return <WidgetView compact={compact} />;
}
