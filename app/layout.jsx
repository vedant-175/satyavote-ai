import "./globals.css";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { SideIllustrations } from "@/components/SideIllustrations";
import { auth } from "@/auth";
import { LanguageProvider } from "@/lib/i18n/context";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "SatyaVote AI | Election Information Verification Platform",
  description:
    "AI-assisted election fact-checking and public information verification system with human-in-the-loop review, atomic claim extraction, and explainable multi-source evidence grounding.",
};

export default async function RootLayout({ children }) {
  const session = await auth();

  return (
    <html lang="en">
      <body className="min-h-screen bg-[#747D62] text-[#F1F0E8] flex flex-col font-sans selection:bg-[#454D3E] selection:text-[#F1F0E8]">
        <LanguageProvider>
          <SideIllustrations />
          <Navbar user={session?.user} />
          <main className="relative z-10 flex-1 flex flex-col">{children}</main>
          <Footer />
        </LanguageProvider>
      </body>
    </html>
  );
}
