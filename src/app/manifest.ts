import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Vasantham Online',
    short_name: 'Vasantham',
    description:
      'Silk sarees, Kerala kasavu, kurtas and family wear from Vasantham, Mannarkkad, Palakkad.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fafafa',
    theme_color: '#8c1926',
    categories: ['shopping', 'lifestyle'],
    lang: 'en-IN',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Shop all collections', short_name: 'Shop', url: '/catalog' },
      { name: 'My bag', short_name: 'Bag', url: '/cart' },
      { name: 'Track an order', short_name: 'Track', url: '/track-order' },
    ],
  };
}
