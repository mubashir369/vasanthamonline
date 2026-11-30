'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LayoutGrid, Heart, ShoppingBag, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/lib/context/AuthContext';
import { useCart } from '@/lib/context/CartContext';
import { useWishlist } from '@/lib/context/WishlistContext';

/** Pages that have their own bottom action bar, so the tab bar would get in the way. */
const HIDDEN_ON = ['/checkout', '/product/'];

/** App-style tab bar shown on phones only (hidden from the md breakpoint up). */
export default function MobileBottomNav() {
  const pathname = usePathname() || '/';
  const { user } = useAuth();
  const { itemCount, setIsCartOpen } = useCart();
  const { items: wishlistItems } = useWishlist();

  if (HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;

  const accountHref = user ? '/account/orders' : '/login';
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href.split('?')[0]);

  const itemClass = (active: boolean) =>
    `flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[56px] text-[11px] font-semibold transition-colors ${
      active
        ? 'text-crimson-800 dark:text-gold-400'
        : 'text-neutral-500 dark:text-neutral-400 active:text-crimson-700'
    }`;

  const badge = (count: number) =>
    count > 0 ? (
      <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-crimson-700 text-white text-[10px] font-bold flex items-center justify-center">
        {count > 99 ? '99+' : count}
      </span>
    ) : null;

  return (
    <nav
      aria-label="Main"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex">
        <Link href="/" className={itemClass(isActive('/'))} aria-current={isActive('/') ? 'page' : undefined}>
          <Home className="w-5 h-5" />
          Home
        </Link>
        <Link
          href="/catalog"
          className={itemClass(isActive('/catalog'))}
          aria-current={isActive('/catalog') ? 'page' : undefined}
        >
          <LayoutGrid className="w-5 h-5" />
          Shop
        </Link>
        <Link
          href="/wishlist"
          className={itemClass(isActive('/wishlist'))}
          aria-current={isActive('/wishlist') ? 'page' : undefined}
        >
          <span className="relative">
            <Heart className="w-5 h-5" />
            {badge(wishlistItems.length)}
          </span>
          Wishlist
        </Link>
        <button type="button" onClick={() => setIsCartOpen(true)} className={itemClass(isActive('/cart'))}>
          <span className="relative">
            <ShoppingBag className="w-5 h-5" />
            {badge(itemCount)}
          </span>
          Bag
        </button>
        <Link
          href={accountHref}
          className={itemClass(isActive('/account') || isActive('/login'))}
          aria-current={isActive('/account') ? 'page' : undefined}
        >
          <UserIcon className="w-5 h-5" />
          {user ? 'Account' : 'Login'}
        </Link>
      </div>
    </nav>
  );
}
