import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/lib/context/ThemeContext';
import { AuthProvider } from '@/lib/context/AuthContext';
import { CartProvider } from '@/lib/context/CartContext';
import { WishlistProvider } from '@/lib/context/WishlistContext';
import StoreLayoutWrapper from '@/components/layout/StoreLayoutWrapper';
import PwaSupport from '@/components/pwa/PwaSupport';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://vasanthamonline.com';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#8c1926' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'Vasantham Online',
  appleWebApp: {
    capable: true,
    title: 'Vasantham',
    statusBarStyle: 'default',
  },
  formatDetection: { telephone: true },
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
  openGraph: {
    type: 'website',
    siteName: 'Vasantham Online',
    title: 'Vasantham Online | Where elegance is woven with tradition',
    locale: 'en_IN',
  },
  title: 'Vasantham Online | Where elegance is woven with tradition | Mannarkkad, Palakkad',
  description:
    'Malabar’s premier textile and fashion network. Explore authentic Kanchipuram silk sarees, Kerala Kasavu drapes, festive kurtas, and family wear in Mannarkkad, Palakkad.',
  keywords: [
    'Vasantham Online',
    'Mannarkkad textile shop',
    'Palakkad silk sarees',
    'Kerala Kasavu sarees',
    'Malabar fashion',
    'South Indian wedding wear',
    'Set Mundu',
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Apply the saved light/dark theme before the first paint, so pages don't flash */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('vasantham_theme');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}",
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400..900;1,400..900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ThemeProvider>
          <AuthProvider>
            <CartProvider>
              <WishlistProvider>
                <StoreLayoutWrapper>{children}</StoreLayoutWrapper>
                <PwaSupport />
              </WishlistProvider>
            </CartProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
