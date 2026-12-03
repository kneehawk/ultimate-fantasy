'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Tabs({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="tabs">
      {items.map((t) => {
        const active = path === t.href || (t.href.split('/').length > 3 && path.startsWith(t.href));
        return (
          <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined}>{t.label}</Link>
        );
      })}
    </nav>
  );
}
