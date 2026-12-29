import full from '../assets/ogle-logo.svg?raw';
import wordmark from '../assets/ogle-wordmark.svg?raw';

/**
 * The OGLE logo (Open Gate Levi Edition), drawn in the logo color (Settings → Appearance; defaults to the
 * text color, so it's black in light mode and white in dark mode). `small` leaves out the two lines of small
 * print, for places where they'd be too tiny to read.
 */
export function Logo({ className = '', title = 'OGLE, Open Gate Levi Edition', small = false }: { className?: string; title?: string; small?: boolean }) {
  return <span className={`og-logo ${className}`} title={title} dangerouslySetInnerHTML={{ __html: small ? wordmark : full }} />;
}
