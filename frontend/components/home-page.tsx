"use client";

import { ConverterSection } from "./converter-section";
import { CtaBand } from "./cta-band";
import { DownloaderProvider } from "./downloader-provider";
import { DownloaderSection } from "./downloader-section";
import { FaqSection } from "./faq-section";
import { FeatureCards } from "./feature-cards";
import { Footer } from "./footer";
import { Hero } from "./hero";
import { HistorySection } from "./history-section";
import { HowItWorks } from "./how-it-works";
import { Navbar } from "./navbar";
import { HistoryProvider, ToastProvider } from "./providers";
import { TopTicker } from "./ticker";
import { ToolsMarquee } from "./tools-marquee";
import { TrimmerSection } from "./trimmer-section";

/**
 * Client shell for the single-page Unduhin experience. Providers wrap every
 * section so hero, preview card, converter, trimmer and history share toast,
 * history and downloader state.
 */
export function HomePage() {
  return (
    <ToastProvider>
      <HistoryProvider>
        <DownloaderProvider>
          <div id="top" className="relative flex min-h-screen flex-col overflow-x-clip">
            <TopTicker />
            <Navbar />
            <main id="konten" className="flex-1">
              <Hero />
              <FeatureCards />
              <DownloaderSection />
              <ToolsMarquee />
              <ConverterSection />
              <TrimmerSection />
              <HistorySection />
              <HowItWorks />
              <FaqSection />
              <CtaBand />
            </main>
            <Footer />
          </div>
        </DownloaderProvider>
      </HistoryProvider>
    </ToastProvider>
  );
}
