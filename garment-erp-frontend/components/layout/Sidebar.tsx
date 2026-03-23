'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/',          label: 'Dashboard' },
  { href: '/styles',    label: 'Styles' },   // ← your 3 files live here
  // add more as you build each module
];

export default function Sidebar() {
  const path = usePathname();
  return (
    <nav style={{ width:220, background:'var(--color-background-secondary)',
      borderRight:'1px solid var(--color-border-tertiary)', padding:'24px 12px' }}>
      {links.map(l => (
        <Link key={l.href} href={l.href} style={{
          display:'block', padding:'8px 12px', borderRadius:8, marginBottom:4,
          fontWeight: path === l.href ? 500 : 400,
          background: path.startsWith(l.href) && l.href !== '/'
            ? 'var(--color-background-info)' : 'transparent',
          color:'var(--color-text-primary)', textDecoration:'none', fontSize:14
        }}>{l.label}</Link>
      ))}
    </nav>
  );
}