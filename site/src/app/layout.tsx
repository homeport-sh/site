import './styles.css'
import type { ReactNode } from 'react'
import type { Metadata } from '@rsc-kit/core/metadata'
import { env } from '@/env'

// APP_URL (homeport sets it to the app's main address) makes every relative
// share url absolute - og:url, og:image, twitter:image. Unset, they stay as
// written. A multi-tenant fork returns its own from a [domain] layout instead.
export const metadata: Metadata = { metadataBase: env.APP_URL }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // the admin's light/dark switch sets a class before React starts
    <html lang="en" suppressHydrationWarning>
      <body className="bg-background text-foreground antialiased">{children}</body>
    </html>
  )
}
