import type { Metadata } from "next";

// The Field App is its own installable app: its own manifest and scope, no
// dashboard chrome, nothing that needs the network to render.
export const metadata: Metadata = {
  title: "DCOS field — daily report",
  manifest: "/field/manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "DCOS field" },
};

export default function FieldLayout({ children }: { children: React.ReactNode }) {
  return <main className="min-h-screen bg-background">{children}</main>;
}
