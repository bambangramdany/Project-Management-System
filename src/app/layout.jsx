import './globals.css'
import { Plus_Jakarta_Sans } from 'next/font/google'
import Providers from '@/components/Providers'

// Font diunduh saat build dan disajikan dari domain sendiri; dipakai lewat fontFamily.sans di tailwind.config.js.
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', display: 'swap' })

export const metadata = {
  title: 'Watermark PM',
  description: 'Project Management System - Watermark',
  applicationName: 'Watermark PM',
  // iOS: dibuka dari home screen jadi layar penuh; status bar transparan di atas header navy.
  appleWebApp: {
    capable: true,
    title: 'Watermark PM',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
}

// viewportFit cover: env(safe-area-inset-*) baru berisi angka (notch, garis home iPhone) kalau ini dipasang.
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0C2532',
}

export default function RootLayout({ children }) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body className="bg-surface text-gray-900 antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
