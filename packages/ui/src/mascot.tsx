export type MochiMood = "hello" | "happy" | "cheer" | "waiting" | "empty" | "sleepy";

const ink = "var(--mochi-ink)";

function Eyes({ mood }: { mood: MochiMood }) {
  if (mood === "cheer") {
    return <path d="M41 59q5-6 10 0M69 59q5-6 10 0" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />;
  }
  if (mood === "happy") {
    return <path d="M42 58q4-4 8 0M70 58q4-4 8 0" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />;
  }
  if (mood === "sleepy") {
    return <path d="M41 57q5 4 10 0M69 57q5 4 10 0" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />;
  }
  return <>
    <circle cx="46" cy="58" r="4" fill={ink} />
    <circle cx="74" cy="58" r="4" fill={ink} />
    {mood === "waiting" && <path d="M40 50l9 3M80 50l-9 3" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />}
  </>;
}

function Mouth({ mood }: { mood: MochiMood }) {
  if (mood === "cheer") {
    return <path d="M52 65q8 9 16 0z" fill="var(--primary)" stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />;
  }
  if (mood === "waiting") {
    return <path d="M55 67h10" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />;
  }
  if (mood === "empty") {
    return <ellipse cx="60" cy="68" rx="3" ry="3.5" fill={ink} />;
  }
  return <path d="M54 66q6 5 12 0" stroke={ink} strokeWidth="2.5" fill="none" strokeLinecap="round" />;
}

/** The decorative Mochi mascot. It never carries meaning on its own, so it is hidden from assistive technology. */
export function Mochi({ mood = "hello", size = 72, className }: { mood?: MochiMood; size?: number; className?: string }) {
  return (
    <svg className={`mochi-mascot${className ? ` ${className}` : ""}`} width={size} height={Math.round(size * 100 / 120)} viewBox="0 0 120 100" fill="none" aria-hidden="true" focusable="false">
      <path d="M12 70C12 38 34 18 60 18s48 20 48 52c0 16-20 22-48 22S12 86 12 70Z" fill="var(--mochi-body)" stroke="var(--mochi-outline)" strokeWidth="3" />
      <ellipse cx="38" cy="68" rx="8" ry="5" fill="var(--mochi-cheek)" />
      <ellipse cx="82" cy="68" rx="8" ry="5" fill="var(--mochi-cheek)" />
      <Eyes mood={mood} />
      <Mouth mood={mood} />
      <path d="M60 19c1-9 10-13 16-9-7 0-11 4-13 9" fill="var(--mochi-leaf)" />
      {mood === "cheer" && <path d="M14 24l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="var(--mochi-outline)" />}
      {mood === "sleepy" && <path d="M92 22h8l-8 9h8" stroke="var(--mochi-zz)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
