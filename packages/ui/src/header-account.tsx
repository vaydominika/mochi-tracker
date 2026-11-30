export function HeaderAccount({ name, onSettings }: { name: string; onSettings: () => void }) {
  return <div className="header-account">
    <span className="header-account-name" title={name}>{name}</span>
    <button className="header-settings" type="button" aria-label="Settings" title="Settings" onClick={onSettings}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m9.4 3-.5 2-1.7 1-2-.6-2.6 4.5L4.2 11v2l-1.6 1.1 2.6 4.5 2-.6 1.7 1 .5 2h5.2l.5-2 1.7-1 2 .6 2.6-4.5-1.6-1.1v-2l1.6-1.1-2.6-4.5-2 .6-1.7-1-.5-2Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    </button>
  </div>;
}
