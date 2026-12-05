import { type ReactNode, useId } from 'react';
import './Panel.css';

export interface PanelProps {
  title: string;
  children: ReactNode;
  className?: string;
}

/** Panel lateral. Es un landmark `complementary` nombrado por su título. */
export function Panel({ title, children, className }: PanelProps) {
  const titleId = useId();
  return (
    <aside aria-labelledby={titleId} className={className ? `ob-panel ${className}` : 'ob-panel'}>
      <div className="ob-panel__header">
        <h2 id={titleId} className="ob-panel__title">
          {title}
        </h2>
      </div>
      <div className="ob-panel__body">{children}</div>
    </aside>
  );
}
