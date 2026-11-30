import type { ReactNode } from 'react';
import styles from './Panel.module.css';

interface PanelProps {
  title?: string;
  tone?: 'surface' | 'soft';
  children: ReactNode;
}

/** A rounded content panel. `soft` uses the primary-soft background. */
export function Panel({ title, tone = 'surface', children }: PanelProps) {
  return (
    <section className={`${styles.panel} ${tone === 'soft' ? styles.soft : ''}`}>
      {title ? <h2 className={styles.title}>{title}</h2> : null}
      {children}
    </section>
  );
}
