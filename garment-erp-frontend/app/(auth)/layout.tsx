// app/(auth)/layout.tsx
// Auth pages (login, register) use this layout — no sidebar, no header

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}