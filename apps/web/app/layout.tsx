import type { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'Ultimate Fantasy',
  description: 'One fantasy league across NFL, NHL, NBA and MLB',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
