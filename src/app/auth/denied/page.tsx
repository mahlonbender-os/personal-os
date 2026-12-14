'use client';

import { signOut } from 'next-auth/react';

export default function DeniedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-black px-6 pb-24">
      <div className="w-full max-w-sm text-center">
        <h1 className="t-title text-white">Personal OS</h1>
        <p className="mt-3 text-sm text-secondary">This account isn&apos;t allowed to use Personal OS.</p>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: '/' })}
          className="mt-6 text-sm font-semibold text-amber"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
