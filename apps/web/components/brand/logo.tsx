// The MailPilot mark: a solid paper plane with a vermilion fold. Single source for the header and the login page.
// Uses currentColor, so it follows the surrounding text colour (light and dark themes). Keep in step with app/icon.svg.
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M3 11.5 21 3l-5.5 18-4-7.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M11.5 13.5 21 3" stroke="var(--signal)" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  );
}
