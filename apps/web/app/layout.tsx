/**
 * This is the root layout for the Retivox web app.
 * It wraps every page in the application.
 * It sets up the HTML document, metadata, font loading and theme provider.
 * Dark mode class is managed here.
 */

import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import NavigationPendingProvider from '../components/navigation/NavigationPendingProvider'
import PwaRuntime from '../components/pwa/PwaRuntime'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://retivox.vercel.app'),
  title: {
    default: 'Retivox | Run your business smarter',
    template: '%s | Retivox',
  },
  description: 'Track sales, manage stock, monitor expenses and understand business performance with Retivox, online or offline.',
  keywords: ['retail', 'POS', 'inventory', 'multi-branch', 'Kenya', 'Africa'],
  authors: [{ name: 'Retivox' }],
  creator: 'Retivox',
  manifest: '/manifest.webmanifest',
  applicationName: 'Retivox',
  icons: {
    icon: [
      { url: '/favicon-16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48.png', sizes: '48x48', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Retivox',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      {/* Dark mode class is NOT added by default — user preference toggles it */}
      <body
        suppressHydrationWarning
        className="antialiased min-h-screen"
        style={{
          backgroundColor: 'var(--color-background)',
          color: 'var(--color-text-primary)',
        }}
      >
        <NavigationPendingProvider>
          <PwaRuntime />
          {children}
        </NavigationPendingProvider>
      </body>
    </html>
  )
}
