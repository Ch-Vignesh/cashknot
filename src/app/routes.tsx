import type { RouteObject } from 'react-router';
import { UserData } from '../data/UserData';
import { AccountsPage } from '../features/accounts/AccountsPage';
import { BackupPage } from '../features/accounts/BackupPage';
import { BudgetPage } from '../features/accounts/BudgetPage';
import { ImportNotesPage } from '../features/accounts/ImportNotesPage';
import { SubscriptionsPage } from '../features/accounts/SubscriptionsPage';
import { TagsPage } from '../features/accounts/TagsPage';
import { AddEntryPage, EditEntryPage } from '../features/add-entry/AddEntryPage';
import { AuthLayout } from '../features/auth/AuthLayout';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { PublicOnly, RequireAuth } from '../features/auth/guards';
import { LoginPage } from '../features/auth/LoginPage';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage';
import { SignupPage } from '../features/auth/SignupPage';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { HomePage } from '../features/home/HomePage';
import { InsightsPage } from '../features/insights/InsightsPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { WidgetSetupPage } from '../features/profile/WidgetSetupPage';
import { FirstRunGate, WelcomePage } from '../features/welcome/WelcomePage';
import { AppShell } from './AppShell';
import { NotFoundPage, RouteErrorPage } from './ErrorPages';

/** Screens of the app itself, inside the responsive shell. */
export const appRoutes: RouteObject[] = [
  { index: true, element: <HomePage /> },
  { path: 'add', element: <AddEntryPage /> },
  { path: 'entries/:id', element: <EditEntryPage /> },
  { path: 'calendar', element: <CalendarPage /> },
  { path: 'insights', element: <InsightsPage /> },
  { path: 'accounts', element: <AccountsPage /> },
  { path: 'accounts/tags', element: <TagsPage /> },
  { path: 'accounts/budget', element: <BudgetPage /> },
  { path: 'accounts/subscriptions', element: <SubscriptionsPage /> },
  { path: 'accounts/backup', element: <BackupPage /> },
  { path: 'accounts/import-notes', element: <ImportNotesPage /> },
  { path: 'profile', element: <ProfilePage /> },
  { path: 'profile/widget', element: <WidgetSetupPage /> },
  { path: '*', element: <NotFoundPage /> },
];

export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          {
            // Logged-in users (and local mode) skip these and go to the app.
            element: <PublicOnly />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'signup', element: <SignupPage /> },
              { path: 'forgot-password', element: <ForgotPasswordPage /> },
            ],
          },
          // The reset email's link signs the user in, so this one isn't public-only.
          { path: 'reset-password', element: <ResetPasswordPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <UserData />,
            children: [
              { path: 'welcome', element: <WelcomePage /> },
              {
                element: <FirstRunGate />,
                children: [{ element: <AppShell />, children: appRoutes }],
              },
            ],
          },
        ],
      },
    ],
  },
];
