import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./editorial.css";
import SiteCanvas from "./components/SiteCanvas";
import NavBar from "./components/NavBar";
import Footer from "./components/Footer";
import { AddToHomeScreen } from "./components/AddToHomeScreen";
import AdAttribution from "./components/AdAttribution";
import OpsTracker from "./components/OpsTracker";
import { LarimerOnlyChat } from "./components/LarimerOnlyChat";
import { BOWTIE_KEYBOARD } from "@/lib/bowtieKeyboard";
// BOWTIE CLUB CHAT ACTIVATION (docs/bowtie-club-chat-activation.md):
// swap the import above for the line below, delete the inline "Bowtie AI
// Chat" script block further down, and replace <LarimerOnlyChat /> with
// <BowtieChat /> in the body.
// import { BowtieChat } from "./components/BowtieChat";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  // Allows relative canonicals + OG URLs
  metadataBase: new URL("https://swaywellnessspa.com"),

  // Site-wide defaults (intentionally generic)
  title: {
    default: "Sway Wellness Spa",
    template: "%s | Sway Wellness Spa",
  },
  description:
    "Sway Wellness Spa is a modern wellness club offering massage therapy, facials, recovery rituals, and technology-forward wellness experiences in Denver.",

  icons: {
    icon: "/favicon.ico",
    apple: "/assets/icon-192.png",
  },

  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Sway",
    statusBarStyle: "default",
  },

  openGraph: {
    type: "website",
    url: "/",
    siteName: "Sway Wellness Spa",
    title: "Sway Wellness Spa",
    description:
      "A modern wellness club offering massage therapy, facials, recovery rituals, and innovative wellness experiences in Denver.",
    images: [
      {
        url: "/assets/homepage_photo_outside.jpg",
        width: 1200,
        height: 630,
        alt: "Sway Wellness Spa",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "Sway Wellness Spa",
    description:
      "Modern wellness club offering massage therapy, facials, and recovery-focused wellness experiences in Denver.",
    images: [{ url: "/assets/homepage_photo_outside.jpg" }],
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
    },
  },
};

// "cover" (12/10/2026, the Spavia site's 12/7 fix): without it iPhones report a 0 safe area, so the
// safe-area padding already on the bottom bars (gift, booking, membership checkouts) did nothing and
// the bars sat on Safari's shrunken bottom address bar. Sideways, globals.css keeps content clear of
// the notch. All insets are 0 on computers and Android.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#113D33",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="light">
      <head>
        {/* Organization schema (site-wide, non-location specific) */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Organization",
              name: "Sway Wellness Spa",
              url: "https://swaywellnessspa.com",
              logo: "https://swaywellnessspa.com/assets/swaylogo3.png",
              description:
                "Sway Wellness Spa is a modern wellness club offering massage therapy, advanced facials, sauna, cold plunge, compression therapy, LED light therapy, and AI-powered Aescape robot massage. Voted #4 Best Day Spa in America by USA Today 10Best.",
              foundingDate: "2025", // opened 2025 (2024 was construction)
              sameAs: [
                "https://www.instagram.com/swaywellnessclub/",
                "https://www.facebook.com/swaywellnessspa",
                "https://www.tiktok.com/@swaywellnessclub",
              ],
              contactPoint: {
                "@type": "ContactPoint",
                telephone: "+1-303-476-6150",
                contactType: "reservations",
                email: "contact@swaywellnessspa.com",
                areaServed: "US",
                availableLanguage: "English",
              },
              areaServed: [
                {
                  "@type": "City",
                  name: "Denver",
                  containedInPlace: { "@type": "State", name: "Colorado" },
                },
                {
                  "@type": "City",
                  name: "Union Market",
                  containedInPlace: {
                    "@type": "State",
                    name: "Washington, D.C.",
                  },
                },
                {
                  "@type": "City",
                  name: "Dallas",
                  containedInPlace: { "@type": "State", name: "Texas" },
                },
              ],
              award: [
                "USA Today 10Best: #4 Best Day Spa in the U.S. (2025 & 2026)",
                "TZR 2026 Readers' Choice Awards: Best U.S. Day Spa",
              ],
              knowsAbout: [
                "massage therapy",
                "facial treatments",
                "sauna",
                "cold plunge therapy",
                "compression therapy",
                "LED light therapy",
                "AI-powered robot massage",
                "wellness recovery",
                "spa memberships",
              ],
            }),
          }}
        />

        {process.env.NODE_ENV === "production" && (
          <>
            {/* Google Tag Manager */}
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
                  new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
                  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
                  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
                  })(window,document,'script','dataLayer','GTM-KW4TK2DL');
                `,
              }}
            />

            {/* Bowtie AI Chat (Larimer only, token sway_larimer_square).
                ACTIVATION: delete this whole script block when switching to
                the route-aware <BowtieChat /> component — it takes over
                loading for Larimer + RiNo + Central Park. */}
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  (function(t,i,o,n,w,a,e){
                    t["bowtieDataToken"]=w;
                    t[w]=t[w]||function(){
                      (t[w].i=t[w].i||[]).push(arguments)
                    };
                    t[w].o=1*new Date;
                    a=i.createElement(o);
                    e=i.getElementsByTagName(o)[0];
                    a.async=1;
                    a.src=n;
                    e.parentNode.insertBefore(a,e)
                  })(window,document,"script","https://s3.amazonaws.com/bowtie.ai/bowtieJS/bowtie_widget.js","sway_larimer_square");
                `,
              }}
            />

            {/* Google Ads */}
            <script async src="https://www.googletagmanager.com/gtag/js?id=AW-17421817568"></script>
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                  gtag('config', 'AW-17421817568');
                `,
              }}
            />

            {/* Attentive: where a page hides its sign-up pop-up (HideFloatingWidgets), it must not open at
                all. Opening locks page scroll (overflow hidden + position absolute on html/body, touchmove
                blocked) until it's closed, and a hidden pop-up can't be closed: guests got a frozen page
                (Emily + Nikaya, 12/16/2026; reproduced on the live site). Attentive's tag asks
                CUSTOM_DISABLE_OPEN_CREATIVE() before opening. A held open is counted as lead attentive-held. */}
            <script
              dangerouslySetInnerHTML={{
                __html: `window.__attentive_client_cfg=Object.assign(window.__attentive_client_cfg||{},{CUSTOM_DISABLE_OPEN_CREATIVE:function(){var h=!!document.querySelector('style[data-hide-floating-widgets]');if(h){try{window.dispatchEvent(new Event('sway:attentive-held'))}catch(e){}}return h}});`,
              }}
            />
            <script async src="https://cdn.attn.tv/swlasq/dtag.js"></script>
          </>
        )}
      </head>

      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-[#F7F4E9] text-black font-vance`}
      >
        {process.env.NODE_ENV === "production" && (
          <noscript>
            <iframe
              src="https://www.googletagmanager.com/ns.html?id=GTM-KW4TK2DL"
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        )}

        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:bg-[#113D33] focus:text-white focus:px-4 focus:py-2 focus:rounded-lg focus:text-sm focus:font-semibold"
        >
          Skip to main content
        </a>
        {/* ACTIVATION: replace with <BowtieChat /> (and delete
            LarimerOnlyChat.tsx — BowtieChat subsumes its hide logic). */}
        {/* Keyboard + screen-reader access for the Bowtie chat (ADA, lib/bowtieKeyboard.ts).
            In the body because it watches document.body for the widget. Keep it with
            <BowtieChat /> at activation. */}
        {process.env.NODE_ENV === "production" && (
          <script dangerouslySetInnerHTML={{ __html: BOWTIE_KEYBOARD }} />
        )}
        {/* Persists the Google Ads click id so bookings can be attributed to
            the ad that produced them (offline conversion upload). Renders
            nothing. */}
        <AdAttribution />
        {/* First-party page views + clicks (lib/ops, lib/ops/README.md).
            Renders nothing; only counts on the production domain. */}
        <OpsTracker />
        <LarimerOnlyChat />
        <NavBar />
        <SiteCanvas>{children}</SiteCanvas>
        <Footer />
        {/* Preview-only: shows the install card on any page with ?a2hs=1 (testing).
            Real traffic never sees this — the live prompt is the booking-done card. */}
        <AddToHomeScreen variant="card" previewOnly />
      </body>
    </html>
  );
}
