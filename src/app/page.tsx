import { ArrowRight, Bot, QrCode, ShieldCheck, Store } from 'lucide-react';
import Link from 'next/link';

import { T } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/messages';

import { BrandHeader } from './(public)/brand-header';

const FEATURES: { icon: typeof QrCode; title: MessageKey; text: MessageKey }[] = [
  { icon: QrCode, title: 'home.f1.title', text: 'home.f1.text' },
  { icon: ShieldCheck, title: 'home.f2.title', text: 'home.f2.text' },
  { icon: Bot, title: 'home.f3.title', text: 'home.f3.text' },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-[#fffdfb] text-[#211541]">
      <BrandHeader />
      <main>
        <section className="bg-[linear-gradient(180deg,#ffad57_0%,#ffe4c7_52%,#fffdfb_100%)]">
          <div className="mx-auto grid max-w-7xl items-center gap-8 px-5 py-16 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-[#24105b]/15 bg-white/70 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-[#492c7c]">
                <Store className="size-3.5" aria-hidden /> <T k="common.localCommerce" />
              </p>
              <h1 className="mt-5 max-w-3xl text-4xl font-black leading-[1.02] tracking-tight text-[#24105b] sm:text-6xl">
                <T k="home.h1a" /><br /><T k="home.h1b" /> <span className="text-[#f36f0b]">Solana.</span>
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-7 text-[#44375d] sm:text-lg">
                <T k="home.lead" />
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/tiendas" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#24105b] px-6 py-3 font-semibold text-white shadow-lg shadow-[#24105b]/20 transition hover:bg-[#392078]">
                  <T k="nav.explore" /> <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link href="/login" className="inline-flex items-center justify-center rounded-full border border-[#24105b]/20 bg-white/70 px-6 py-3 font-semibold text-[#24105b] hover:bg-white">
                  <T k="home.createStore" />
                </Link>
              </div>
            </div>

            <div className="relative mx-auto flex h-64 w-full max-w-lg items-center justify-center sm:h-80" aria-hidden="true">
              <div className="absolute right-6 top-4 size-64 rounded-full bg-[#ff8a16]/35 blur-2xl sm:size-80" />
              <div className="absolute left-8 top-10 w-[78%] rotate-[-5deg] rounded-[2rem] border-2 border-[#24105b]/15 bg-white/70 p-5 shadow-2xl backdrop-blur-sm sm:left-2 sm:p-7">
                <div className="flex items-center gap-3 border-b border-[#24105b]/10 pb-4">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-[#24105b] text-white"><Store className="size-5" /></span>
                  <div><div className="h-3 w-28 rounded-full bg-[#24105b]/20" /><div className="mt-2 h-2 w-20 rounded-full bg-[#24105b]/10" /></div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3">
                  <div className="h-20 rounded-xl bg-[linear-gradient(135deg,#ffe0ba,#ffad57)]" />
                  <div className="h-20 rounded-xl bg-[linear-gradient(135deg,#eee5ff,#c8b2f5)]" />
                  <div className="h-20 rounded-xl bg-[linear-gradient(135deg,#e1f4ee,#a8dfce)]" />
                </div>
              </div>
              <div className="absolute right-1 bottom-6 rounded-2xl bg-[#24105b] px-5 py-4 text-white shadow-xl sm:right-0">
                <div className="flex items-center gap-2 font-bold"><ShieldCheck className="size-5 text-[#ffaf55]" /> <T k="common.verifiablePayment" /></div>
                <p className="mt-1 pl-7 text-xs text-white/70"><T k="common.onSolana" /></p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-5 py-12 sm:grid-cols-3 lg:px-8">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <article key={title} className="rounded-[1.7rem] bg-[#24105b] p-6 text-white shadow-lg shadow-[#24105b]/10">
              <span className="flex size-12 items-center justify-center rounded-xl bg-white/10 text-[#ffaf55]"><Icon className="size-7" aria-hidden /></span>
              <h2 className="mt-4 font-bold"><T k={title} /></h2>
              <p className="mt-1 text-sm leading-5 text-white/75"><T k={text} /></p>
            </article>
          ))}
        </section>
      </main>
      <footer className="bg-[#24105b] px-5 py-5 text-center text-xs text-white/60"><T k="home.footer" /></footer>
    </div>
  );
}
