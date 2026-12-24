/**
 * TEMPORÁRIO — atalho de login de teste enquanto o Resend não envia e-mail.
 *
 * Em produção este desvio:
 * - não chama o Resend;
 * - aceita código de verificação só com zeros (`000000`, o tamanho que o app pede);
 * - aceita senha de teste só com zeros (mínimo 6 caracteres, ex.: `000000`).
 *
 * REMOVER este arquivo e todos os usos quando o envio de e-mail voltar.
 * Não registrar, devolver ou persistir o código OTP real.
 */

export const TEMPORARY_EMAIL_OUTAGE_AUTH_BYPASS_NOTE =
  'TEMPORÁRIO: atalho de login de teste. Remover quando o Resend voltar a enviar e-mail.';

/** Código OTP que o app pede: 6 dígitos. */
export const TEMPORARY_EMAIL_OUTAGE_OTP_CODE = '000000';

export function isTemporaryEmailOutageAuthBypassEnabled(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function isZerosOnlySecret(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.length > 0 && /^0+$/.test(value);
}

export function isTemporaryTestOtpCode(code: string | undefined | null): boolean {
  return code === TEMPORARY_EMAIL_OUTAGE_OTP_CODE;
}

export function isTemporaryTestPassword(password: string | undefined | null): boolean {
  return isZerosOnlySecret(password) && (password as string).length >= 6;
}
