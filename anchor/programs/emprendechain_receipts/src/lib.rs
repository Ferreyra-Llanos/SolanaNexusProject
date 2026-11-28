//! EmprendeChain Receipts
//!
//! Registro on-chain de recibos de venta para EMPRENDECHAIN.
//!
//! Cada venta pagada con Solana Pay se confirma en el servidor (destinatario,
//! monto, token, referencia y memo con el hash SHA-256 de la orden). Después, el
//! servidor registra aquí un recibo inmutable en una PDA derivada del hash de la
//! orden. Así cualquiera puede comprobar, sin depender de nuestra base de datos:
//!   - que la orden existe y qué monto se cobró,
//!   - a qué tienda (wallet) se pagó y con qué token,
//!   - qué transacción de pago la respalda,
//!   - y que nadie la registró dos veces (la PDA es única por orden).
//!
//! Solo la autoridad configurada (el servidor de EMPRENDECHAIN) puede registrar
//! recibos, para que nadie publique recibos falsos a nombre de una tienda.

use anchor_lang::prelude::*;

declare_id!("DFBRGnNprceRoALs1vSevLDZzafiYt1HrKmLCanUoLfK");

#[program]
pub mod emprendechain_receipts {
    use super::*;

    /// Crea la configuración global y fija la autoridad que podrá registrar recibos.
    /// Solo se puede ejecutar una vez (la PDA `config` es única).
    pub fn initialize_config(ctx: Context<InitializeConfig>) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.authority = ctx.accounts.authority.key();
        config.receipt_count = 0;
        config.bump = ctx.bumps.config;
        Ok(())
    }

    /// Cambia la autoridad (p. ej. si se rota la clave del servidor).
    pub fn set_authority(ctx: Context<SetAuthority>, new_authority: Pubkey) -> Result<()> {
        require_keys_neq!(new_authority, Pubkey::default(), ReceiptError::InvalidAuthority);
        let config = &mut ctx.accounts.config;
        let previous = config.authority;
        config.authority = new_authority;
        emit!(AuthorityChanged { previous, new_authority });
        Ok(())
    }

    /// Registra el recibo de una venta ya pagada y verificada.
    ///
    /// - `order_hash`: SHA-256 de la orden (el mismo que va en el Memo del pago).
    /// - `store_wallet`: wallet de la tienda que recibió el pago.
    /// - `mint`: token cobrado (USDC); `Pubkey::default()` si se cobró en SOL.
    /// - `amount`: monto en unidades mínimas (micro-USDC o lamports).
    /// - `payment_signature`: firma de la transacción de pago.
    pub fn register_receipt(
        ctx: Context<RegisterReceipt>,
        order_hash: [u8; 32],
        store_wallet: Pubkey,
        mint: Pubkey,
        amount: u64,
        payment_signature: [u8; 64],
    ) -> Result<()> {
        require!(amount > 0, ReceiptError::InvalidAmount);
        require!(order_hash != [0u8; 32], ReceiptError::InvalidOrderHash);
        require_keys_neq!(store_wallet, Pubkey::default(), ReceiptError::InvalidStoreWallet);

        let registered_at = Clock::get()?.unix_timestamp;

        let receipt = &mut ctx.accounts.receipt;
        receipt.order_hash = order_hash;
        receipt.store_wallet = store_wallet;
        receipt.mint = mint;
        receipt.amount = amount;
        receipt.payment_signature = payment_signature;
        receipt.registered_at = registered_at;
        receipt.bump = ctx.bumps.receipt;

        let config = &mut ctx.accounts.config;
        config.receipt_count = config
            .receipt_count
            .checked_add(1)
            .ok_or(ReceiptError::Overflow)?;

        emit!(ReceiptRegistered {
            order_hash,
            store_wallet,
            mint,
            amount,
            registered_at,
        });
        Ok(())
    }
}

// ---------------------------------------------------------------------------
// Cuentas
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + Config::INIT_SPACE,
        seeds = [b"config"],
        bump
    )]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetAuthority<'info> {
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = authority)]
    pub config: Account<'info, Config>,
    pub authority: Signer<'info>,
}

#[derive(Accounts)]
#[instruction(order_hash: [u8; 32])]
pub struct RegisterReceipt<'info> {
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = authority)]
    pub config: Account<'info, Config>,
    /// Un recibo por orden: si ya existe, `init` falla y no se puede duplicar.
    #[account(
        init,
        payer = authority,
        space = 8 + Receipt::INIT_SPACE,
        seeds = [b"receipt", order_hash.as_ref()],
        bump
    )]
    pub receipt: Account<'info, Receipt>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub authority: Pubkey,
    pub receipt_count: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Receipt {
    pub order_hash: [u8; 32],
    pub store_wallet: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub payment_signature: [u8; 64],
    pub registered_at: i64,
    pub bump: u8,
}

// ---------------------------------------------------------------------------
// Eventos y errores
// ---------------------------------------------------------------------------

#[event]
pub struct ReceiptRegistered {
    pub order_hash: [u8; 32],
    pub store_wallet: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub registered_at: i64,
}

#[event]
pub struct AuthorityChanged {
    pub previous: Pubkey,
    pub new_authority: Pubkey,
}

#[error_code]
pub enum ReceiptError {
    #[msg("El monto debe ser mayor a cero")]
    InvalidAmount,
    #[msg("El hash de la orden no puede estar vacío")]
    InvalidOrderHash,
    #[msg("La wallet de la tienda no es válida")]
    InvalidStoreWallet,
    #[msg("La nueva autoridad no es válida")]
    InvalidAuthority,
    #[msg("Se superó el contador de recibos")]
    Overflow,
}
