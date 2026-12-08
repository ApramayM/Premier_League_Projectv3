export default function Brand() {
  return (
    <a href="/" className="brand" aria-label="Touchline home">
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="var(--pitch)" />
        <path d="M6 22 L12 15 L17 19 L26 9" stroke="var(--lime)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>touchline<span className="dot">.</span></span>
    </a>
  );
}
