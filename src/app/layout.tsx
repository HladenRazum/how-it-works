import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import '@fontsource/schibsted-grotesk/700.css';
import '@fontsource/schibsted-grotesk/800.css';
import { APPLY_SAVED_THEME } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: 'How It Works?',
  description: 'Understand anything, one concept at a time.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    // The script adds data-theme before React starts, so React must not treat that as a mismatch.
    <html lang='en' className='h-full antialiased' suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPLY_SAVED_THEME }} />
      </head>
      <body className='flex min-h-full flex-col'>{children}</body>
    </html>
  );
}
