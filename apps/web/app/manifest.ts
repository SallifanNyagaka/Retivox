import type { MetadataRoute } from 'next'

/** The login entry preserves the existing installed web app and PWA experience. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Retivox',
    short_name: 'Retivox',
    description: 'Retail operations, inventory, and sales for every store.',
    start_url: '/login',
    scope: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#0f766e',
    icons: [{ src: '/retivox-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' }],
  }
}
