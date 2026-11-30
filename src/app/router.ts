import { createBrowserRouter } from 'react-router';
import { routes } from './routes';

/**
 * On GitHub Pages the app lives under /<repo-name>/. Vite exposes that as
 * BASE_URL (with a trailing slash); the router wants it without one.
 */
export const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

export const router = createBrowserRouter(routes, { basename });
