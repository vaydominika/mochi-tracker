import { Mochi } from "./mascot";

export function Brand() {
  return (
    <a className="wordmark" href="/" aria-label="Mochi home">
      <Mochi className="brand-mark" size={44} />
      mochi
    </a>
  );
}
