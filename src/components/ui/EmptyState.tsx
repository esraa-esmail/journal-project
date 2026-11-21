import type { ReactNode } from 'react';

type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <section className="empty-state">
      <span className="empty-state__decoration" aria-hidden="true">✦</span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </section>
  );
}
