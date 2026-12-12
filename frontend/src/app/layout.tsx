import type { Metadata } from 'next';
import { DM_Sans, Instrument_Serif } from 'next/font/google';
import { AuthProvider } from '@/features/auth/auth-provider';
import { ToastProvider } from '@/components/toast-provider';
import './globals.css';

const dmSans = DM_Sans({ variable: '--font-dm-sans', subsets: ['latin'], weight: ['400', '500', '600', '700'] });
const instrumentSerif = Instrument_Serif({ variable: '--font-instrument-serif', subsets: ['latin'], weight: '400', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'ViralLens — Document intelligence', template: '%s · ViralLens' },
  description: 'Everything you need to know is already in your documents. Ask better questions and get answers grounded in your own information.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${dmSans.variable} ${instrumentSerif.variable}`}>
      <body>
        <AuthProvider><ToastProvider>{children}</ToastProvider></AuthProvider>
      </body>
    </html>
  );
}
