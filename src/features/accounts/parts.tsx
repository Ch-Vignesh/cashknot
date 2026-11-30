import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { PICKABLE_COLORS } from '../../db/defaults';
import { ChevronLeftIcon } from '../../ui/icons';
import styles from './settings.module.css';

/** Title row with a back link, as on the Accounts artboard. */
export function SettingsHeader({
  title,
  back = '/',
  backLabel = 'Back to Home',
  children,
}: {
  title: string;
  back?: string;
  backLabel?: string;
  children?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <title>{`${title} · CashKnot`}</title>
      <div className={styles.titleRow}>
        <Link to={back} className={styles.back} aria-label={backLabel}>
          <ChevronLeftIcon size={22} />
        </Link>
        <h1 className={styles.title}>{title}</h1>
      </div>
      {children ? <p className={styles.intro}>{children}</p> : null}
    </header>
  );
}

/** Color swatches as a radio group, so keyboard and screen readers work. */
export function ColorPicker({
  value,
  onChange,
  label = 'Color',
}: {
  value: string;
  onChange: (color: string) => void;
  label?: string;
}) {
  const name = useId();
  const colors = PICKABLE_COLORS.includes(value) ? PICKABLE_COLORS : [value, ...PICKABLE_COLORS];
  return (
    <fieldset className={styles.swatches}>
      <legend className={`${styles.label} visually-hidden`}>{label}</legend>
      {colors.map((color, i) => (
        <label key={color} className={styles.swatch} title={`Color ${i + 1}`}>
          <input
            type="radio"
            name={name}
            value={color}
            checked={value.toUpperCase() === color.toUpperCase()}
            onChange={() => onChange(color)}
            aria-label={`Color ${i + 1} of ${colors.length}`}
          />
          <span style={{ background: color }} />
        </label>
      ))}
    </fieldset>
  );
}
