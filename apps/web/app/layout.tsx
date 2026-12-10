import type { Metadata, Viewport } from "next";
import "./fonts/fonts.css";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PwaRegister } from "@/components/pwa-register";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: "DCOS system — construction project intelligence",
  description:
    "Next-generation construction project management platform",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "DCOS attendance",
  },
};

export const viewport: Viewport = {
  themeColor: "#171a1d",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster />
        </ThemeProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
