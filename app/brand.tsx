/* FoBet: "football bet" and "faux bet". The "fo" is set light — the money is pretend; the "bet" is set bold — the football is real. */
export default function Brand() {
  return (
    <a href="/" className="brand" aria-label="FoBet home">
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="var(--pitch)" />
        <path d="M11 24 V9 H22 M11 16.5 H18.5" stroke="var(--lime)" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="22.5" cy="22.5" r="2.6" fill="var(--lime)" />
      </svg>
      <span><span className="fo">fo</span>bet<span className="dot">.</span></span>
    </a>
  );
}
