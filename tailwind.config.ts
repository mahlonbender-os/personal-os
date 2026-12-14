/**
 * Type scale (also mirrored as .t-* utilities in globals.css):
 * - display 28px Syne — page titles
 * - title 22px Syne — page titles on dense screens
 * - body 17 / body-sm 15 / caption 13 — DM Sans
 * - label 12px — caps, wide tracking
 * - micro 11px — minimum size
 * - num-hero 34 / num-card 22 — IBM Plex Mono
 * Syne is for page titles only. Numbers use Plex.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      padding: {
        safe: 'env(safe-area-inset-bottom)',
      },
      colors: {
        canvas: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        'surface-3': 'var(--surface-3)',
        hairline: 'var(--hairline)',
        amber: 'rgb(var(--amber-rgb) / <alpha-value>)',
        money: 'rgb(var(--green-rgb) / <alpha-value>)',
        debt: 'rgb(var(--red-rgb) / <alpha-value>)',
        transfer: 'var(--transfer)',
        secondary: 'var(--text-secondary)',
        muted: 'var(--text-muted)',
        nav: 'var(--nav-inactive)',
      },
      fontFamily: {
        sans: ['var(--font-dm)', 'sans-serif'],
        display: ['var(--font-syne)', 'sans-serif'],
        mono: ['var(--font-plex)', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        display: ['28px', { lineHeight: '1.15', fontWeight: '700' }],
        title: ['22px', { lineHeight: '1.2', fontWeight: '700' }],
        body: ['17px', { lineHeight: '1.45' }],
        'body-sm': ['15px', { lineHeight: '1.4' }],
        caption: ['13px', { lineHeight: '1.35' }],
        label: ['12px', { lineHeight: '1.2', letterSpacing: '0.14em', fontWeight: '600' }],
        micro: ['11px', { lineHeight: '1.3' }],
        'num-hero': ['34px', { lineHeight: '1', fontWeight: '500' }],
        'num-card': ['22px', { lineHeight: '1.1', fontWeight: '500' }],
      },
    },
  },
  plugins: [],
};
