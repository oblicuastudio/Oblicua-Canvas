import type { ReactNode } from 'react';
import './EmptyState.css';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
}

/** Mensaje para cuando un área todavía no tiene contenido. */
export function EmptyState({ title, description, icon }: EmptyStateProps) {
  return (
    <div className={'ob-empty'}>
      {icon ? (
        <div className={'ob-empty__icon'} aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <p className={'ob-empty__title'}>{title}</p>
      {description ? <p className={'ob-empty__description'}>{description}</p> : null}
    </div>
  );
}
