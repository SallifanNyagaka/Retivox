import Link from 'next/link'
import { Card, CardHeader } from '../../../../components/ui/Card'
import { getLatestWindowsRelease } from '../../../../lib/public-site'

export const metadata = { title: 'Application releases' }

export default async function ApplicationReleasesPage() {
  const release = await getLatestWindowsRelease()
  const repository = process.env.RETIVOX_PUBLIC_RELEASE_REPOSITORY?.trim() || 'SallifanNyagaka/Retivox'
  const playUrl = process.env.NEXT_PUBLIC_GOOGLE_PLAY_URL?.trim()
  const safePlayUrl = playUrl?.startsWith('https://play.google.com/store/apps/') ? playUrl : null
  return <div className="flex flex-col gap-5">
    <header><h1 className="m-0 text-2xl font-bold">Application releases</h1><p className="mt-2 text-sm text-muted-foreground">GitHub Releases is the version source of truth for the desktop updater and public downloads.</p></header>
    <div className="grid gap-4 lg:grid-cols-2">
      <Card padding="md"><CardHeader title="Windows distribution" /><dl className="grid grid-cols-[150px_1fr] gap-x-3 gap-y-3 text-sm"><dt className="text-muted-foreground">Repository</dt><dd className="m-0 break-all"><a href={`https://github.com/${repository}/releases`} target="_blank" rel="noreferrer">{repository}</a></dd><dt className="text-muted-foreground">Latest stable version</dt><dd className="m-0">{release?.version ?? 'No stable release found'}</dd><dt className="text-muted-foreground">Installer asset</dt><dd className="m-0 break-all">{release?.asset ? <a href={release.asset.url}>{release.asset.name}</a> : 'Not published'}</dd><dt className="text-muted-foreground">Checksum asset</dt><dd className="m-0">{release?.checksumAsset ? <a href={release.checksumAsset.url}>{release.checksumAsset.name}</a> : 'Not published'}</dd><dt className="text-muted-foreground">Public downloads</dt><dd className="m-0">{release?.asset ? 'Available' : 'Hidden until an installer is published'}</dd></dl><p className="mb-0 mt-4 text-xs text-muted-foreground">Only non-draft, non-prerelease releases with HTTPS GitHub installer assets are exposed.</p></Card>
      <Card padding="md"><CardHeader title="Android distribution" /><dl className="grid grid-cols-[150px_1fr] gap-x-3 gap-y-3 text-sm"><dt className="text-muted-foreground">Google Play</dt><dd className="m-0">{safePlayUrl ? <a href={safePlayUrl} target="_blank" rel="noreferrer">Listing available</a> : 'Not published or not configured'}</dd><dt className="text-muted-foreground">Current app access</dt><dd className="m-0">Android Play build is configured as access-only; subscription purchase options are excluded from that distribution build.</dd><dt className="text-muted-foreground">Release action</dt><dd className="m-0">Upload and publish through Play Console after signing and policy review.</dd></dl></Card>
    </div>
    <Card padding="md"><CardHeader title="Release notes" />{release?.notes ? <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-sm">{release.notes}</pre> : <p className="mb-0 text-sm text-muted-foreground">No published release notes are available.</p>}<div className="mt-4 flex flex-wrap gap-3"><Link href="/downloads" className="btn-outline">Open public downloads page</Link><a href={`https://github.com/${repository}/releases`} className="btn-outline" target="_blank" rel="noreferrer">Manage releases in GitHub</a></div></Card>
  </div>
}
