import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '🕯️ WSDL Necromancer',
  description: 'Raise legacy SOAP services from the dead as MCP, OpenAPI, and Apigee proxies.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
