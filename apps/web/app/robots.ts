import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://retivox.vercel.app'
  return {
    rules: [{ userAgent: '*', allow: ['/', '/pricing', '/downloads', '/privacy', '/terms', '/account-deletion', '/support'], disallow: ['/app', '/login', '/register', '/dashboard', '/platform', '/api'] }],
    sitemap: `${base.replace(/\/$/, '')}/sitemap.xml`,
  }
}
