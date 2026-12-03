/**
 * Máscaras progressivas: formatam o que já foi digitado, sem inventar o que falta, para que
 * apagar um caractere nunca deixe a pessoa presa num separador.
 */
export function onlyDigits(value: string) {
  return value.replace(/\D/g, "");
}

/** 000.000.000-00 */
export function formatCpf(value: string) {
  const digits = onlyDigits(value).slice(0, 11);
  let formatted = digits.slice(0, 3);
  if (digits.length > 3) formatted += `.${digits.slice(3, 6)}`;
  if (digits.length > 6) formatted += `.${digits.slice(6, 9)}`;
  if (digits.length > 9) formatted += `-${digits.slice(9)}`;
  return formatted;
}

/** 00.000.000/0000-00. Só o CNPJ numérico: é o que a API valida hoje. */
export function formatCnpj(value: string) {
  const digits = onlyDigits(value).slice(0, 14);
  let formatted = digits.slice(0, 2);
  if (digits.length > 2) formatted += `.${digits.slice(2, 5)}`;
  if (digits.length > 5) formatted += `.${digits.slice(5, 8)}`;
  if (digits.length > 8) formatted += `/${digits.slice(8, 12)}`;
  if (digits.length > 12) formatted += `-${digits.slice(12)}`;
  return formatted;
}

/** 00000-000 */
export function formatCep(value: string) {
  const digits = onlyDigits(value).slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}
