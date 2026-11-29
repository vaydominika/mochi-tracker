export function Brand() {
  return (
    <a className="wordmark" href="/" aria-label="Mochi home">
      <svg className="brand-mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M6 25C6 14 12 7 20 7s14 7 14 18c0 6-6 9-14 9S6 31 6 25Z" fill="currentColor" />
        <path d="M14 25c3 3 9 3 12 0" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      mochi
    </a>
  );
}
