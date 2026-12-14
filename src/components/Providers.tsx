'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { SessionProvider, useSession } from 'next-auth/react';

function SessionGate({
  blocked,
  children,
}: {
  blocked: boolean;
  children: React.ReactNode;
}) {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const signedOut = blocked || (status === 'authenticated' && !session?.user?.email);
  const onDeniedPage = pathname === '/auth/denied';

  useEffect(() => {
    if (signedOut && !onDeniedPage) router.replace('/auth/denied');
  }, [signedOut, onDeniedPage, router]);

  if (signedOut && !onDeniedPage) return null;
  return <>{children}</>;
}

export default function Providers({
  blocked = false,
  children,
}: {
  blocked?: boolean;
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <SessionGate blocked={blocked}>{children}</SessionGate>
    </SessionProvider>
  );
}
