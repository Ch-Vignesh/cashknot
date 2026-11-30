import { defineConfig, loadEnv } from 'vite';

/**
 * Builds the iPhone widget for Scriptable: one plain script,
 * dist/widget/cashknot-widget.js, served next to the website. The loader the
 * user pastes into Scriptable downloads it, so widget fixes ship with every
 * deploy. The Supabase address and publishable key (public by design) are
 * baked in, as they are in the website.
 */
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  return {
    publicDir: false,
    define: {
      __CASHKNOT_SUPABASE_URL__: JSON.stringify(env.VITE_SUPABASE_URL ?? ''),
      __CASHKNOT_SUPABASE_KEY__: JSON.stringify(
        env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_ANON_KEY ?? '',
      ),
    },
    build: {
      outDir: 'dist/widget',
      emptyOutDir: false,
      minify: false,
      target: 'es2020',
      lib: {
        entry: 'widget/scriptable/main.ts',
        name: 'CashKnotWidget',
        formats: ['iife'],
        fileName: () => 'cashknot-widget.js',
      },
      rollupOptions: {
        output: {
          banner: '/* CASHKNOT_WIDGET v1 */',
          // Scriptable's importModule returns module.exports.
          footer: 'module.exports = CashKnotWidget;',
        },
      },
    },
  };
});
