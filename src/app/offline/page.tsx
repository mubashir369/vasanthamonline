import Link from 'next/link';
import { WifiOff } from 'lucide-react';

export const metadata = { title: 'You are offline | Vasantham Online' };

/** Shown by the service worker when a page is opened without a connection. */
export default function OfflinePage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-6 py-16">
      <div className="max-w-sm text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-full bg-crimson-100 dark:bg-crimson-950 text-crimson-800 dark:text-gold-400 flex items-center justify-center">
          <WifiOff className="w-8 h-8" />
        </div>
        <h1 className="font-serif text-2xl font-bold">You are offline</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Check your internet connection and try again. Pages you opened recently are still available.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-xl bg-crimson-800 text-gold-300 font-semibold text-sm"
        >
          Try again
        </Link>
      </div>
    </div>
  );
}
