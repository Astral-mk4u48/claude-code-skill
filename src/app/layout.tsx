import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "@/styles/theme.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://claude-code-skill.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "Claude Code Task Automation | Skill Compiler & Validator",
    template: "%s | Claude Code Task Automation",
  },
  description:
    "Design, validate, and export Claude Code skills with conditional multi-step workflows, iteration guards, cron schedules, and runnable Bash wrappers.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: appUrl,
    siteName: "Claude Code Task Automation",
    title: "Claude Code Task Automation | Skill Compiler & Validator",
    description:
      "Compile recurring developer workflows into standards-compliant SKILL.md specs, shell wrappers, and Claude hook schedules.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Claude Code Task Automation | Skill Compiler & Validator",
    description:
      "Compile recurring developer workflows into validated SKILL.md files, Bash runners, and hook schedules.",
  },
  authors: [{ name: "Pavan", url: "https://github.com/Astral-mk4u48" }],
};

export const viewport: Viewport = {
  themeColor: "#F7F8FA",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-[100svh] bg-canvas text-ink font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
