import { NextResponse } from 'next/server'
import { getLatestWindowsRelease } from '../../../../lib/public-site'
import { publicWindowsReleaseCacheControl } from '../../../../lib/public-release-cache'

export const dynamic = 'force-dynamic'

export async function GET() {
  const release = await getLatestWindowsRelease()
  return NextResponse.json({ success: true, release }, {
    headers: { 'Cache-Control': publicWindowsReleaseCacheControl },
  })
}
