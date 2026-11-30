import type { ComponentType } from 'react';
import { Link, NavLink, Outlet, useMatch } from 'react-router';
import { useAuth } from '../features/auth/authContext';
import { EditorLink } from '../features/entries/EditorLink';
import { EntryDialog } from '../features/entries/EntryDialog';
import { Avatar } from '../ui/Avatar';
import { FlashNotice } from '../ui/FlashNotice';
import { SyncBadge } from '../features/sync/SyncBadge';
import { PrivacyToggle } from '../ui/PrivacyToggle';
import { useShortcuts } from './useShortcuts';
import { AccountsIcon, CalendarIcon, HomeIcon, InsightsIcon, PlusIcon } from '../ui/icons';
import styles from './AppShell.module.css';

interface NavItem {
  to: string;
  label: string;
  Icon: ComponentType<{ size?: number }>;
  /** Phones reach Accounts through the button on the Home card instead. */
  hiddenOnPhone?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Home', Icon: HomeIcon },
  { to: '/calendar', label: 'Calendar', Icon: CalendarIcon },
  { to: '/insights', label: 'Insights', Icon: InsightsIcon },
  { to: '/accounts', label: 'Accounts', Icon: AccountsIcon, hiddenOnPhone: true },
];

/**
 * The responsive shell. One set of markup, restyled by CSS alone:
 * a bottom bar on phones, a narrow rail on tablets, a sidebar on desktops.
 * It follows live window resizing with no JavaScript.
 */
export function AppShell() {
  const { user, configured } = useAuth();
  const adding = useMatch('/add');
  const editing = useMatch('/entries/:id');
  useShortcuts();

  return (
    <div className={`${styles.shell} ${adding || editing ? styles.editing : ''}`}>
      <a className={styles.skipLink} href="#main">
        Skip to content
      </a>

      <div className={styles.navigation}>
        <Link to="/" className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            ₹
          </span>
          <span className={styles.brandName}>CashKnot</span>
        </Link>

        <EditorLink target={{}} className={styles.addEntry}>
          <span className={styles.addEntryIcon}>
            <PlusIcon size={20} />
          </span>
          <span>Add entry</span>
        </EditorLink>

        <nav aria-label="Main">
          <ul className={styles.navList}>
            {NAV_ITEMS.map(({ to, label, Icon, hiddenOnPhone }) => (
              <li key={to} className={hiddenOnPhone ? styles.hiddenOnPhone : undefined}>
                <NavLink to={to} end={to === '/'} className={styles.navLink}>
                  <Icon size={24} />
                  <span>{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* Tablet and desktop. Phones reach these from the top of Home. */}
        <div className={styles.privacy}>
          <PrivacyToggle tone="nav" />
        </div>
        <div className={styles.account}>
          <NavLink to="/profile" className={styles.profileLink}>
            <Avatar name={user?.name} email={user?.email} size="sm" />
            {/* The rail shows a short label; the sidebar shows who is logged in. */}
            <span className={styles.profileShort}>Profile</span>
            <span className={styles.profileLong}>
              <span className={styles.profileName}>
                {configured ? (user?.name ?? 'Profile and settings') : 'Profile and settings'}
              </span>
              <span className={styles.profileEmail}>
                {configured ? user?.email : 'Saved in this browser'}
              </span>
            </span>
          </NavLink>
        </div>
      </div>

      <main id="main" className={styles.main} tabIndex={-1}>
        <div className={styles.content}>
          <SyncBadge />
          <Outlet />
        </div>
      </main>

      <FlashNotice />
      <EntryDialog />
    </div>
  );
}
