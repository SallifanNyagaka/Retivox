import { redirect } from 'next/navigation'

// Stable entry point for the authenticated Retivox web application and installed PWA.
export default function ApplicationEntryPage() {
  redirect('/login')
}
