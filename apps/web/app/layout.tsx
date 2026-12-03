import type { ReactNode } from 'react';
import Link from 'next/link';
import { currentUser } from '@/lib/session';
import { signOutAction } from '@/lib/actions';
import './globals.css';

export const metadata = {
  title: 'Ultimate Fantasy',
  description: 'One fantasy league across NFL, NHL, NBA and MLB',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="brand">Ultimate<span>Fantasy</span></Link>
            <div className="spacer" />
            {user ? (
              <>
                <span className="muted small">{user.displayName}</span>
                <form action={signOutAction}>
                  <button className="secondary small" type="submit">Sign out</button>
                </form>
              </>
            ) : (
              <Link href="/login" className="small">Sign in</Link>
            )}
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
