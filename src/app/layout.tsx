import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { DM_Sans, IBM_Plex_Mono, Syne } from 'next/font/google';
import './globals.css';
import BottomNav from '@/components/BottomNav';
import Providers from '@/components/Providers';
import { authOptions } from '@/lib/auth';
import { isAllowedEmail } from '@/lib/allowedEmails';

const dmSans = DM_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-dm' });
const syne = Syne({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-syne' });
const plex = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-plex' });

export const metadata: Metadata = {
  title: 'Personal OS',
  description: 'Your personal operating system',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Personal OS',
  },
};

export const viewport: Viewport = {
  themeColor: '#000000',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  const blocked = Boolean(email) && !isAllowedEmail(email);
  const path = headers().get('x-pathname') || '';
  if (blocked && path && path !== '/auth/denied') redirect('/auth/denied');

  return (
    <html lang="en" className={`${dmSans.variable} ${syne.variable} ${plex.variable} bg-black`}>
      <body className={`${dmSans.className} bg-black text-white antialiased`}>
        <Providers blocked={blocked}>
          <main className="min-h-screen">
            {children}
          </main>
          <BottomNav />
        </Providers>
      </body>
    </html>
  );
}