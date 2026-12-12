'use client';
import { LoadingState } from '@/components/States';

// Lyx 2 verzichtet auf Skeleton-Schimmer; Exporte bleiben für Kompatibilität erhalten.
export function SkeletonCard() { return null; }
export function SkeletonRow() { return null; }
export function SkeletonGrid() { return null; }
export function SkeletonHeader({ label = 'Daten werden geladen …' }) {
  return <LoadingState label={label} />;
}
export function SkeletonSearch() { return null; }
export function SkeletonFilters() { return null; }
