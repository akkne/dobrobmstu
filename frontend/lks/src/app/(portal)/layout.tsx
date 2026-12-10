import type { ReactElement, ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { PortalProvider } from "@/lib/store/PortalContext";

export default function PortalLayout({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  return (
    <PortalProvider>
      <AppShell>{children}</AppShell>
    </PortalProvider>
  );
}
