import type { Metadata } from 'next'
import Link from 'next/link'
import PublicSiteShell from '../../components/public/PublicSiteShell'
import styles from '../../components/public/public-site.module.css'
import { getGooglePlayUrl, getLatestWindowsRelease } from '../../lib/public-site'

export const metadata: Metadata = { title: 'Downloads', description: 'Use the Retivox web app and check current Windows and Android availability.' }
export const revalidate = 600

export default async function DownloadsPage() {
  const release = await getLatestWindowsRelease()
  const playUrl = getGooglePlayUrl()
  return <PublicSiteShell>
    <section className={styles.pageHero}><div className={styles.container}><p className={styles.eyebrow}>Install Retivox</p><h1>Choose how you work.</h1><p>Availability is shown from the current official distribution sources. We do not show placeholder download links.</p></div></section>
    <section className={styles.section}><div className={`${styles.container} ${styles.contactGrid}`}>
      <article className={styles.contactCard}><h2>Web application</h2><p>Use Retivox in a supported browser. The web app continues to support its installed PWA experience and offline workflows.</p><Link href="/app" className={styles.buttonPrimary}>Open Retivox web app</Link></article>
      <article className={styles.contactCard}><h2>Windows desktop</h2>{release?.asset ? <><p>Stable release {release.version}: {release.title}</p><p>{release.asset.name} · {release.asset.size ? `${(release.asset.size / 1024 / 1024).toFixed(1)} MB` : 'Size listed on GitHub'}</p><a className={styles.buttonPrimary} href={release.asset.url}>Download from GitHub Releases</a>{release.checksumAsset ? <p><a href={release.checksumAsset.url}>SHA-256 checksum file</a></p> : <p>Checksum details are available in the release notes when published.</p>}<p><a href={release.releaseUrl}>Read release notes</a></p></> : <><p>No stable Windows installer is currently published in the configured official release repository.</p><a href="https://github.com/SallifanNyagaka/Retivox/releases">Check official GitHub Releases</a></>}</article>
      <article className={styles.contactCard}><h2>Android</h2><p>Install Retivox from the official Google Play listing.</p><a className={styles.buttonPrimary} href={playUrl} target="_blank" rel="noreferrer">Get Retivox on Google Play</a></article>
    </div></section>
  </PublicSiteShell>
}
