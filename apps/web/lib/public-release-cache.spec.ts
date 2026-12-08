import { expect, test } from '@playwright/test'
import {
  publicWindowsReleaseCacheControl,
  windowsReleaseRevalidateSeconds,
} from './public-release-cache'

test('Windows release metadata remains within the 15-minute freshness budget', () => {
  const directives = Object.fromEntries(
    publicWindowsReleaseCacheControl.split(',').map((directive) => {
      const [key, value] = directive.trim().split('=')
      return [key, value ?? '']
    }),
  )

  const sharedCacheWindow =
    Number(directives['s-maxage']) +
    Number(directives['stale-while-revalidate'])

  expect(windowsReleaseRevalidateSeconds).toBeLessThanOrEqual(10 * 60)
  expect(sharedCacheWindow).toBeLessThanOrEqual(3 * 60)
  expect(windowsReleaseRevalidateSeconds + sharedCacheWindow).toBeLessThanOrEqual(
    15 * 60,
  )
})
