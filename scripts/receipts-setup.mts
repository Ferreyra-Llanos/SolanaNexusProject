/**
 * npm run receipts:setup
 *
 * Prepara el programa on-chain `emprendechain_receipts` para tu entorno:
 *  1. Si falta RECEIPTS_AUTHORITY_SECRET en .env.local, genera la clave de la
 *     autoridad (la cuenta del servidor que firma los recibos) y la guarda ahí.
 *  2. Muestra su dirección y saldo de Devnet (necesita SOL de prueba para pagar
 *     el alquiler de cada recibo: cárgalo en https://faucet.solana.com).
 *  3. Si la cuenta `config` del programa no existe, ejecuta `initialize_config`
 *     con esa autoridad. Es una sola vez por programa desplegado.
 *
 * Requisitos: RECEIPTS_PROGRAM_ID en .env.local (dirección del programa
 * desplegado). No imprime claves secretas.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';

import { AccountRole, createSolanaRpc, getAddressDecoder, type Address } from '@solana/kit';

import {
  anchorDiscriminator,
  getConfigAddress,
  getReceiptsAuthority,
  getReceiptsProgramId,
  sendInstruction,
  SYSTEM_PROGRAM_ADDRESS,
} from '@/lib/receipts';
import { getRpcUrl } from '@/lib/solana';

const ENV_FILE = '.env.local';

if (!existsSync(ENV_FILE)) {
  console.error(`No existe ${ENV_FILE}. Cópialo desde .env.example.`);
  process.exit(1);
}
process.loadEnvFile(ENV_FILE);

// 1. Clave de la autoridad
if (!process.env.RECEIPTS_AUTHORITY_SECRET?.trim()) {
  const { privateKey, publicKey } = (await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as unknown as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', privateKey));
  const raw = new Uint8Array(await webcrypto.subtle.exportKey('raw', publicKey));
  const secret = [...pkcs8.slice(-32), ...raw]; // formato Solana CLI: 32 privados + 32 públicos

  const current = readFileSync(ENV_FILE, 'utf8');
  const prefix = current.endsWith('\n') ? '' : '\n';
  const line = `RECEIPTS_AUTHORITY_SECRET=${JSON.stringify(secret)}`;
  if (/^RECEIPTS_AUTHORITY_SECRET=\s*$/m.test(current)) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(ENV_FILE, current.replace(/^RECEIPTS_AUTHORITY_SECRET=\s*$/m, line));
  } else {
    appendFileSync(ENV_FILE, `${prefix}${line}\n`);
  }
  process.env.RECEIPTS_AUTHORITY_SECRET = JSON.stringify(secret);
  console.log('✓ Generé RECEIPTS_AUTHORITY_SECRET y la guardé en .env.local (no la compartas).');
}

const authority = await getReceiptsAuthority();
const programId = getReceiptsProgramId();
const rpc = createSolanaRpc(getRpcUrl());

const { value: lamports } = await rpc.getBalance(authority.address, { commitment: 'confirmed' }).send();
console.log(`\nAutoridad de recibos: ${authority.address}`);
console.log(`Saldo (Devnet): ${Number(lamports) / 1e9} SOL`);

if (!programId) {
  console.log('\nFalta RECEIPTS_PROGRAM_ID en .env.local (la dirección del programa desplegado).');
  process.exit(1);
}

// 2. Configuración del programa
const configAddress = await getConfigAddress(programId);
const { value: config } = await rpc.getAccountInfo(configAddress, { encoding: 'base64', commitment: 'confirmed' }).send();

if (config) {
  const data = Buffer.from(config.data[0], 'base64');
  const configAuthority = getAddressDecoder().decode(data.subarray(8, 40));
  const count = data.readBigUInt64LE(40);
  console.log(`\nConfig del programa: ${configAddress}`);
  console.log(`  autoridad: ${configAuthority}${configAuthority === authority.address ? ' (es la tuya ✓)' : ' (NO coincide con tu clave)'}`);
  console.log(`  recibos registrados: ${count}`);
  process.exit(configAuthority === authority.address ? 0 : 1);
}

if (lamports < 5_000_000n) {
  console.log(
    `\nLa autoridad necesita SOL de prueba para inicializar el programa.\nCarga SOL en ${authority.address} desde https://faucet.solana.com (Devnet) y vuelve a ejecutar.`,
  );
  process.exit(1);
}

const signature = await sendInstruction(authority, {
  programAddress: programId as Address,
  accounts: [
    { address: configAddress, role: AccountRole.WRITABLE },
    { address: authority.address, role: AccountRole.WRITABLE_SIGNER },
    { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
  ],
  data: anchorDiscriminator('initialize_config'),
});
console.log(`\n✓ Programa inicializado. Config: ${configAddress}`);
console.log(`  https://explorer.solana.com/tx/${signature}?cluster=devnet`);
