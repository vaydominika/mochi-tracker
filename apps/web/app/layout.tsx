import type { Metadata } from "next";
import "@fontsource-variable/nunito";
import "@fontsource-variable/fredoka";
import "@mochi/ui/styles.css";

export const metadata: Metadata = { title: "Mochi · Your everyday, gently organised", description: "Life happens. Mochi remembers." };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
