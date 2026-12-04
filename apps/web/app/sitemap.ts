import type { MetadataRoute } from 'next'

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://retivox.vercel.app'
  const root = base.replace(/\/$/, '')
  const routes = ['', '/pricing', '/downloads', '/privacy', '/terms', '/account-deletion', '/support']
  return routes.map((path) => ({ url: `${root}${path}`, changeFrequency: path === '' ? 'weekly' : 'monthly', priority: path === '' ? 1 : 0.6 }))
}
