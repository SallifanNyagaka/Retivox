import { NextResponse } from 'next/server'
import { getLatestWindowsRelease } from '../../../../lib/public-site'

export const dynamic = 'force-dynamic'

export async function GET() {
  const release = await getLatestWindowsRelease()
  return NextResponse.json({ success: true, release }, {
    headers: { 'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' },
  })
}
