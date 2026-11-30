import { Outlet } from 'react-router';
import { CheckIcon } from '../../ui/icons';
import styles from './auth.module.css';

const POINTS = [
  'Actually spent, after cashback and refunds',
  'Card bills and transfers never counted as spending',
  'Budget pace and the change from last month',
];

/**
 * Frame for Log in, Sign up and the password pages. Phones get the primary
 * card on top (like Home's main card) with the form below; desktops get the
 * card and a white form panel side by side.
 */
export function AuthLayout() {
  return (
    <div className={styles.layout}>
      <header className={styles.hero}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            ₹
          </span>
          <span className={styles.brandName}>CashKnot</span>
        </div>

        <div className={styles.pitch}>
          <p className={styles.headline}>Know where every rupee went.</p>
          <p className={styles.lede}>
            Your banks, cards, wallets and UPI apps in one place, so you can see what you actually
            spent this month.
          </p>
        </div>

        <div className={styles.proof}>
          {/* The "Where it went" ribbon from Home, as a brand motif. */}
          <div className={styles.ribbon} aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <ul className={styles.points}>
            {POINTS.map((point) => (
              <li key={point}>
                <span className={styles.pointIcon} aria-hidden="true">
                  <CheckIcon size={16} />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
      </header>

      <main id="main" className={styles.body}>
        <div className={styles.panel}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
