import { Bot, QrCode, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

const FEATURES = [
  { icon: QrCode, title: 'Cobros con Solana Pay', text: 'Tus clientes pagan escaneando un QR con su wallet.' },
  {
    icon: ShieldCheck,
    title: 'Historial verificable',
    text: 'Cada venta guarda el hash SHA-256 de la orden en el Memo de la transacción.',
  },
  { icon: Bot, title: 'Nex, tu asistente', text: 'Pregunta por tus ventas y stock; Nex responde con tus datos reales.' },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-16 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-sm font-bold tracking-widest text-violet-600">EMPRENDECHAIN</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
          Tu catálogo digital con pagos verificables on-chain
        </h1>
        <p className="mt-4 text-lg text-zinc-600 dark:text-zinc-400">
          Para emprendedores y pymes: publica tus productos, cobra con Solana Pay y lleva un registro auditable de cada
          venta.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/tiendas"
            className="inline-flex justify-center rounded-lg bg-violet-600 px-6 py-3 font-medium text-white hover:bg-violet-700"
          >
            Explorar tiendas
          </Link>
          <Link
            href="/login"
            className="inline-flex justify-center rounded-lg border border-zinc-300 px-6 py-3 font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Soy emprendedor: ingresar al panel
          </Link>
        </div>
      </div>
      <ul className="mx-auto mt-16 grid max-w-4xl gap-4 sm:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title} className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <Icon className="size-6 text-violet-600" aria-hidden />
            <h2 className="mt-3 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
