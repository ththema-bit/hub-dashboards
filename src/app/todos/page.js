import { redirect } from 'next/navigation';

// Der eigene Todos-Reiter ist in /projects aufgegangen (Todos als Unterpunkte der Projekte).
// Alte Links/Lesezeichen landen dort. Die API unter /api/todos* gibt es unveraendert weiter.
export default function TodosPage() {
  redirect('/projects');
}
