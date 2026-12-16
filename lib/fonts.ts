import localFont from "next/font/local";

/**
 * Latin display + body fonts (Tenor Sans, Manrope) and Georgian counterparts (Noto Serif/Sans
 * Georgian). The files are kept in lib/font-files (Google Fonts' latin / georgian subsets, all variable
 * except Tenor Sans) and loaded with next/font/local, so a build never has to reach Google —
 * a fetch that failed once on Netlify and took the whole deploy with it.
 *
 * Browsers fall through font-family stacks per-glyph: Latin chars render via Manrope/Tenor Sans
 * (which lack Georgian glyphs), Georgian chars fall through to the Noto pair. globals.css declares
 * the stacks via the CSS variables wired here.
 *
 * What is preloaded is the body text of each script, and nothing else. All six files used to be
 * preloaded on every page in both languages — 164 KB at the highest priority the browser has,
 * of which 107 KB was Georgian the English reader never renders, or Latin the Georgian reader
 * never renders. The display faces are two headings per page and can arrive with `swap`.
 */

export const manrope = localFont({
  src: "./font-files/manrope.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--font-latin-sans",
});

export const tenorSans = localFont({
  src: "./font-files/tenor-sans.woff2",
  weight: "400",
  display: "swap",
  // Display face: the wordmark and a few headings. Swapped in when it lands.
  preload: false,
  variable: "--font-latin-display",
});

export const notoSansGeorgian = localFont({
  src: "./font-files/noto-sans-georgian.woff2",
  weight: "400 700",
  display: "swap",
  variable: "--font-georgian-sans",
});

export const notoSerifGeorgian = localFont({
  src: "./font-files/noto-serif-georgian.woff2",
  weight: "400 500",
  display: "swap",
  // The largest file of the six, 65 KB, for headings only.
  preload: false,
  variable: "--font-georgian-display",
});
