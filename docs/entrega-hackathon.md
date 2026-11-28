# Entrega Dev3pack Hackathon — EmprendeChain

Textos listos para copiar en el formulario **Submit project**
(app.dev3pack.xyz → Hackathon → Submit project). Cierre: domingo 29/11, ~02:00 (hora Argentina).

## Paso 1 — Submit project

**Project Name** (máx. 50)

```
EmprendeChain
```

**One-liner** (máx. 120)

```
Digital catalog and USDC payments for small businesses on Solana, with verifiable on-chain receipts and an AI assistant.
```

**Partner tracks** (marcar):

- Best App Overall on Solana
- Best Agentic App on Solana (Nex: IA que usa datos on-chain verificables)
- Best Solana app using Supabase

**Category:** Others (o DeFi / pagos si aparece)

**Have you vibecoded your project using NoahAI?** No

**When did you build this project?** I built this project before the hackathon and added features during it
(durante el hackathon se agregaron: programa Rust/Anchor de recibos, Nex para dueños y clientes, estadísticas y clientes anónimos)

**Smart Contract / Program Address**

```
DFBRGnNprceRoALs1vSevLDZzafiYt1HrKmLCanUoLfK
```

**Local hub:** Dev3pack Build Station (San Salvador de Jujuy) — si corresponde.

**Description** (máx. 300 palabras)

```
EmprendeChain helps small businesses and entrepreneurs in Latin America sell online and get paid in stablecoins on Solana.

A merchant creates a store in minutes, publishes a product catalog and shares a link. Shoppers add items to a cart and pay in USDC by scanning a Solana Pay QR code with their wallet: no bank account, no payment gateway, fees of a fraction of a cent.

Every sale is verifiable on-chain twice. First, the SHA-256 hash of the order is written in the Memo of the payment, and the server verifies recipient, amount, token, reference and memo before marking the order as paid. Second, our own Rust/Anchor program, emprendechain_receipts (deployed on devnet), stores an immutable receipt account (PDA derived from the order hash) with the store wallet, token, amount and payment signature. Only the authorized EmprendeChain server can register receipts, and each order can only be registered once, so anyone can audit a store's sales without trusting our database.

Nex is an AI assistant built with privacy in mind. For merchants, it answers questions about revenue, best-selling products and stock using tool calls over their own data. For shoppers, it searches the public catalog across stores and links to products. Nex only receives aggregated figures and public catalog data, never wallets, emails or internal IDs; secrets are redacted before calling the model, there are per-user rate limits, and the model provider runs with zero data retention.

Customer analytics use an anonymous per-store fingerprint (HMAC), so wallet addresses are never stored.

Stack: Next.js 16, Supabase (Postgres + RLS), @solana/kit, Solana Pay, Anchor (Rust), Vercel AI SDK with Groq. Open source under the MIT license.
```

**Tech Stack:** Solana, Rust, Anchor, Solana Pay, TypeScript, Next.js, React, Supabase, PostgreSQL, Vercel AI SDK, Groq, Tailwind CSS

## Paso 3 — Links & video

- **GitHub repo (público):** https://github.com/Ferreyra-Llanos/SolanaNexusProject
- **Live demo:** DEMO_URL_PENDIENTE
- **Video (< 3 min):** VIDEO_URL_PENDIENTE (YouTube no listado o Loom)

## Guion del video (máx. 3 minutos)

| Tiempo | Qué se muestra | Qué se dice |
|---|---|---|
| 0:00–0:20 | Portada de EmprendeChain | "Las pymes venden por redes y cobran en efectivo o transferencia: sin catálogo y sin registro confiable. EmprendeChain les da una tienda y cobros en USDC sobre Solana." |
| 0:20–0:50 | Panel: crear producto, configurar wallet | "El emprendedor crea su tienda, carga productos y configura la wallet donde cobra." |
| 0:50–1:30 | Tienda pública: carrito → QR → pagar con Phantom (Devnet) → comprobante | "El cliente paga en USDC escaneando un QR de Solana Pay. El servidor verifica on-chain destinatario, monto, token y el hash de la orden en el Memo." |
| 1:30–2:00 | /ventas → "Recibo on-chain" → Solana Explorer (cuenta del recibo) | "Además, nuestro programa en Rust/Anchor guarda un recibo inmutable por venta, en una cuenta derivada del hash de la orden. Cualquiera puede auditarlo." |
| 2:00–2:40 | Nex en el panel ("¿cuánto vendí?") y Nex para clientes ("busco algo dulce") | "Nex, nuestro asistente de IA, responde con datos reales y ayuda a los clientes a encontrar productos, sin ver datos privados." |
| 2:40–3:00 | README / código del programa | "Es código abierto, con licencia MIT. EmprendeChain: comercio verificable para las pymes, sobre Solana." |

## Checklist de requisitos (Best App Overall on Solana)

- [x] Project name and a short description
- [ ] Unique Solana program written in Rust (Anchor), deployed at least to devnet → `DFBRGnNprceRoALs1vSevLDZzafiYt1HrKmLCanUoLfK`
- [ ] Contract deployment address in the README
- [ ] Public GitHub repo (README + setup instructions)
- [ ] Demo video (< 3 min) & live demo link
