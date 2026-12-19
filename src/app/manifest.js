// Manifest PWA: supaya app bisa dipasang ke home screen dan terbuka layar penuh tanpa toolbar browser.
// Next.js otomatis menyajikan file ini di /manifest.webmanifest dan memasang <link rel="manifest">.
export default function manifest() {
  return {
    id: '/',
    name: 'Watermark PM',
    short_name: 'Watermark PM',
    description: 'Project Management System - Watermark',
    lang: 'id',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#F6F6F6',
    theme_color: '#0C2532',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
