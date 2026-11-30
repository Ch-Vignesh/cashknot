import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useMoney } from './money';
import type { Paise } from '../domain/types';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon } from './icons';
import styles from './controls.module.css';

/* ---------- Chip ---------- */

interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  pressed: boolean;
  /** A colored dot before the label (accounts, tags). */
  dot?: string;
  /** Tags fill with their own color when picked and show a check. */
  fillColor?: string;
  size?: 'md' | 'sm';
  children: ReactNode;
}

/** Toggle chip from the design. Uses aria-pressed, as the spec asks. */
export function Chip({
  pressed,
  dot,
  fillColor,
  size = 'md',
  children,
  className,
  ...rest
}: ChipProps) {
  const filled = pressed && fillColor;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={`${styles.chip} ${size === 'sm' ? styles.chipSm : ''} ${
        pressed ? (filled ? styles.chipFilled : styles.chipOn) : ''
      } ${className ?? ''}`}
      style={filled ? { background: fillColor, borderColor: fillColor } : undefined}
      {...rest}
    >
      {filled ? (
        <CheckIcon size={16} />
      ) : dot ? (
        <span className={styles.dot} style={{ background: dot }} aria-hidden="true" />
      ) : null}
      <span>{children}</span>
    </button>
  );
}

/** The dashed "+ Account" / "+ New tag" chip. */
export function AddChip({
  children,
  size = 'md',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { size?: 'md' | 'sm' }) {
  return (
    <button
      type="button"
      className={`${styles.chip} ${styles.addChip} ${size === 'sm' ? styles.chipSm : ''}`}
      {...rest}
    >
      <PlusIcon size={16} />
      <span>{children}</span>
    </button>
  );
}

/* ---------- Segmented ---------- */

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** Background when picked (with white text); defaults to the theme's chip colors. */
  color?: string;
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
  size?: 'md' | 'sm';
}

/** Spent / Received / Transfer and Never / Monthly / Yearly. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size = 'md',
}: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${styles.segmented} ${size === 'sm' ? styles.segmentedSm : ''}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            className={on ? styles.segmentOn : styles.segment}
            style={
              on
                ? option.color
                  ? { background: option.color, color: 'var(--on-primary)' }
                  : { background: 'var(--chip-on-bg)', color: 'var(--chip-on-fg)' }
                : undefined
            }
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Month switcher ---------- */

interface MonthSwitcherProps {
  title: string;
  onPrevious: () => void;
  onNext: () => void;
  /** "light" on the primary card; "dark" on the page. */
  tone?: 'light' | 'dark';
  level?: 1 | 2;
  size?: 'md' | 'lg';
}

export function MonthSwitcher({
  title,
  onPrevious,
  onNext,
  tone = 'dark',
  level = 1,
  size = 'md',
}: MonthSwitcherProps) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <div className={`${styles.month} ${tone === 'light' ? styles.monthLight : ''}`}>
      <button
        type="button"
        className={styles.monthButton}
        aria-label="Previous month"
        onClick={onPrevious}
      >
        <ChevronLeftIcon size={22} />
      </button>
      <Heading
        className={size === 'lg' ? styles.monthTitleLg : styles.monthTitle}
        aria-live="polite"
      >
        {title}
      </Heading>
      <button type="button" className={styles.monthButton} aria-label="Next month" onClick={onNext}>
        <ChevronRightIcon size={22} />
      </button>
    </div>
  );
}

/* ---------- Amount ---------- */

/** An amount that reads as "340 rupees" to screen readers. */
export function Amount({
  paise,
  prefix = '',
  className,
}: {
  paise: Paise;
  prefix?: string;
  className?: string;
}) {
  const money = useMoney();
  return (
    <span className={`amount ${className ?? ''}`}>
      <span aria-hidden="true">
        {prefix}
        {money(paise)}
      </span>
      <span className="visually-hidden">
        {prefix === '+' && !money.hidden ? 'plus ' : ''}
        {money.spoken(paise)}
      </span>
    </span>
  );
}

/* ---------- Section heading row ---------- */

export function SectionHeader({
  title,
  action,
  id,
}: {
  title: string;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div className={styles.sectionHeader}>
      <h2 id={id} className={styles.sectionTitle}>
        {title}
      </h2>
      {action}
    </div>
  );
}
