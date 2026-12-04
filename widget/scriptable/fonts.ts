import bricolageExt from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-ext-wght-normal.woff2?inline';
import bricolage from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2?inline';
import figtree from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?inline';

/**
 * The website's fonts (Figtree, Bricolage Grotesque; OFL), built into the
 * widget script as data URLs, so the quick-add form looks like the app
 * without loading anything from the network, offline included.
 * The latin-ext Bricolage file only adds the ₹ sign.
 */
export const FONT_CSS = [
  `@font-face{font-family:'Figtree';font-style:normal;font-weight:300 900;font-display:block;src:url(${figtree}) format('woff2')}`,
  `@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:200 800;font-display:block;src:url(${bricolage}) format('woff2')}`,
  `@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:200 800;font-display:block;src:url(${bricolageExt}) format('woff2');unicode-range:U+20B9}`,
].join('');
