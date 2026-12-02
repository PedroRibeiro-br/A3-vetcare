export const VALID_BR_DDDS = new Set([
  '11', '12', '13', '14', '15', '16', '17', '18', '19',
  '21', '22', '24', '27', '28',
  '31', '32', '33', '34', '35', '37', '38',
  '41', '42', '43', '44', '45', '46', '47', '48', '49',
  '51', '53', '54', '55',
  '61', '62', '63', '64', '65', '66', '67', '68', '69',
  '71', '73', '74', '75', '77', '79',
  '81', '82', '83', '84', '85', '86', '87', '88', '89',
  '91', '92', '93', '94', '95', '96', '97', '98', '99',
]);

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function formatTitleCasePt(value: string): string {
  const lowerConnectors = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
  const clean = normalizeWhitespace(value);
  if (!clean) return '';
  return clean
    .split(' ')
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && lowerConnectors.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Formats a numeric-only Brazilian CPF with up to 11 digits: 000.000.000-00
 */
export function formatCpfOrDoc(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/**
 * Formats a Brazilian 11-digit mobile phone number: (00) 90000-0000
 */
export function formatPhoneBr(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatHouseNumber(value: string): string {
  return onlyDigits(value).slice(0, 6);
}

function isAllSameDigit(digits: string): boolean {
  return /^(\d)\1+$/.test(digits);
}

function isSimpleSequence(digits: string): boolean {
  const ascending = '01234567890123456789';
  const descending = '98765432109876543210';
  return ascending.includes(digits) || descending.includes(digits);
}

export function isValidBrazilianCpf11(digits: string): boolean {
  if (!/^\d{11}$/.test(digits)) return false;
  if (isAllSameDigit(digits)) return false;

  const nums = digits.split('').map(Number);
  const sum1 = nums.slice(0, 9).reduce((acc, n, i) => acc + n * (10 - i), 0);
  let check1 = (sum1 * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== nums[9]) return false;

  const sum2 = nums.slice(0, 10).reduce((acc, n, i) => acc + n * (11 - i), 0);
  let check2 = (sum2 * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === nums[10];
}

export interface ValidationResult {
  valid: boolean;
  formatted: string;
  error?: string;
}

export function validateDocumentCpf(value: string): ValidationResult {
  const raw = value.trim();
  if (!raw) {
    return { valid: false, formatted: '', error: 'O CPF com 11 números é obrigatório.' };
  }

  const digits = onlyDigits(raw);
  if (digits.length !== 11) {
    return {
      valid: false,
      formatted: formatCpfOrDoc(digits),
      error: 'O CPF deve conter exatamente 11 números válidos (000.000.000-00).',
    };
  }

  if (isAllSameDigit(digits)) {
    return {
      valid: false,
      formatted: formatCpfOrDoc(digits),
      error: 'CPF inválido: não utilize dígitos repetidos.',
    };
  }

  if (isSimpleSequence(digits)) {
    return {
      valid: false,
      formatted: formatCpfOrDoc(digits),
      error: 'CPF inválido: não utilize sequências numéricas simples.',
    };
  }

  if (!isValidBrazilianCpf11(digits)) {
    return {
      valid: false,
      formatted: formatCpfOrDoc(digits),
      error: 'CPF inválido. Informe os 11 números de um CPF válido.',
    };
  }

  return {
    valid: true,
    formatted: formatCpfOrDoc(digits),
  };
}

export function validatePhoneBr11(value: string, required = true): ValidationResult {
  const digits = onlyDigits(value);
  if (!digits) {
    if (!required) return { valid: true, formatted: '' };
    return {
      valid: false,
      formatted: '',
      error: 'O número de telefone com 11 dígitos é obrigatório.',
    };
  }

  if (digits.length !== 11) {
    return {
      valid: false,
      formatted: formatPhoneBr(digits),
      error: 'O telefone deve conter exatamente 11 números (DDD + 9 dígitos).',
    };
  }

  const ddd = digits.slice(0, 2);
  if (!VALID_BR_DDDS.has(ddd)) {
    return {
      valid: false,
      formatted: formatPhoneBr(digits),
      error: `DDD (${ddd}) inválido. Informe um DDD brasileiro válido.`,
    };
  }

  if (digits[2] !== '9') {
    return {
      valid: false,
      formatted: formatPhoneBr(digits),
      error: 'Número de celular inválido: após o DDD, o telefone deve iniciar com 9.',
    };
  }

  const subscriberTail = digits.slice(3);
  if (isAllSameDigit(subscriberTail) || isSimpleSequence(subscriberTail)) {
    return {
      valid: false,
      formatted: formatPhoneBr(digits),
      error: 'Número de telefone inválido: informe um número real sem sequências fictícias.',
    };
  }

  return {
    valid: true,
    formatted: formatPhoneBr(digits),
  };
}

export function validateNomeCompleto(value: string): ValidationResult {
  const clean = normalizeWhitespace(value);
  if (!clean) {
    return { valid: false, formatted: '', error: 'O nome completo é obrigatório.' };
  }
  if (/\d/.test(clean)) {
    return { valid: false, formatted: clean, error: 'O nome não pode conter números.' };
  }
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ\s'.-]+$/.test(clean) || clean.length < 3) {
    return { valid: false, formatted: clean, error: 'Informe um nome válido (apenas letras).' };
  }
  const words = clean.split(' ').filter((w) => w.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '').length >= 2);
  if (words.length < 2) {
    return {
      valid: false,
      formatted: clean,
      error: 'Informe nome e sobrenome completos.',
    };
  }

  return {
    valid: true,
    formatted: formatTitleCasePt(clean),
  };
}

export function validateEmailAddress(value: string): ValidationResult {
  const clean = value.trim().toLowerCase();
  if (!clean) {
    return { valid: false, formatted: '', error: 'O e-mail é obrigatório.' };
  }
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean)) {
    return {
      valid: false,
      formatted: clean,
      error: 'Informe um endereço de e-mail válido (ex.: nome@clinica.com.br).',
    };
  }
  return { valid: true, formatted: clean };
}

export function validateBirthDate(
  value: string,
  required = true,
  minAgeYears = 12
): ValidationResult {
  const clean = value.trim();
  if (!clean) {
    if (!required) return { valid: true, formatted: '' };
    return { valid: false, formatted: '', error: 'A data de nascimento é obrigatória.' };
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) {
    return { valid: false, formatted: clean, error: 'Data de nascimento inválida.' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);

  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return { valid: false, formatted: clean, error: 'Data de nascimento inexistente no calendário.' };
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (parsed > today || year < 1900) {
    return { valid: false, formatted: clean, error: 'Informe uma data de nascimento válida.' };
  }

  let age = today.getFullYear() - year;
  const mDiff = today.getMonth() - (month - 1);
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < day)) {
    age--;
  }
  if (age < minAgeYears || age > 120) {
    return {
      valid: false,
      formatted: clean,
      error: `Informe uma data de nascimento válida (idade mínima de ${minAgeYears} anos).`,
    };
  }

  return { valid: true, formatted: clean };
}

export function validateAddressText(
  value: string,
  label: string,
  required = true,
  minLen = 3
): ValidationResult {
  const clean = formatTitleCasePt(value);
  if (!clean) {
    if (!required) return { valid: true, formatted: '' };
    return { valid: false, formatted: '', error: `O campo ${label} é obrigatório.` };
  }
  const lettersCount = (clean.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) ?? []).length;
  if (clean.length < minLen || lettersCount < 2) {
    return {
      valid: false,
      formatted: clean,
      error: `Informe um ${label.toLowerCase()} válido.`,
    };
  }
  return { valid: true, formatted: clean };
}

export function validateHouseNumber(value: string, required = true): ValidationResult {
  const digits = onlyDigits(value);
  if (!digits) {
    if (!required) return { valid: true, formatted: '' };
    return {
      valid: false,
      formatted: '',
      error: 'O número do endereço é obrigatório (somente números).',
    };
  }
  const numeric = Number(digits);
  if (!Number.isInteger(numeric) || numeric <= 0) {
    return {
      valid: false,
      formatted: digits,
      error: 'Informe um número de endereço válido maior que zero.',
    };
  }
  return { valid: true, formatted: String(numeric) };
}

export function validateEntityName(
  value: string,
  label: string,
  required = true,
  minLen = 2,
  maxLen = 100
): ValidationResult {
  const clean = normalizeWhitespace(value);
  if (!clean) {
    if (!required) return { valid: true, formatted: '' };
    return { valid: false, formatted: '', error: `O campo ${label} é obrigatório.` };
  }
  const lettersCount = (clean.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) ?? []).length;
  if (clean.length < minLen || lettersCount < 2) {
    return {
      valid: false,
      formatted: clean,
      error: `Informe um ${label.toLowerCase()} válido (mínimo ${minLen} caracteres com letras).`,
    };
  }
  if (clean.length > maxLen) {
    return {
      valid: false,
      formatted: clean.slice(0, maxLen),
      error: `O campo ${label} deve ter no máximo ${maxLen} caracteres.`,
    };
  }
  return { valid: true, formatted: clean };
}

export function formatWeightInput(value: string): string {
  const cleaned = value.replace(/[^\d.,]/g, '');
  const match = /^(\d{0,3})([.,]\d{0,2})?/.exec(cleaned);
  return match ? `${match[1]}${match[2] ?? ''}` : '';
}

export function validateAnimalWeightKg(value: string, required = false): ValidationResult {
  const clean = value.trim();
  if (!clean) {
    if (!required) return { valid: true, formatted: '' };
    return { valid: false, formatted: '', error: 'Informe o peso do animal em kg.' };
  }

  const normalized = clean.replace(/\s*kg$/i, '').replace(',', '.').trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(normalized)) {
    return {
      valid: false,
      formatted: clean,
      error: 'Informe um peso válido em kg usando apenas números (ex.: 12.5).',
    };
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0 || num > 500) {
    return {
      valid: false,
      formatted: clean,
      error: 'O peso do animal deve estar entre 0.1 kg e 500 kg.',
    };
  }

  return { valid: true, formatted: String(num) };
}

export function validateAnimalBirthDate(value: string, required = false): ValidationResult {
  const clean = value.trim();
  if (!clean) {
    if (!required) return { valid: true, formatted: '' };
    return { valid: false, formatted: '', error: 'A data de nascimento do animal é obrigatória.' };
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) {
    return { valid: false, formatted: clean, error: 'Data de nascimento inválida.' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);

  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return { valid: false, formatted: clean, error: 'Data inexistente no calendário.' };
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (parsed > today || year < 1990) {
    return {
      valid: false,
      formatted: clean,
      error: 'A data de nascimento do animal deve estar entre 1990 e a data de hoje.',
    };
  }

  return { valid: true, formatted: clean };
}

export function validateAppointmentDate(value: string): ValidationResult {
  const clean = value.trim();
  if (!clean) {
    return { valid: false, formatted: '', error: 'A data da consulta é obrigatória.' };
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) {
    return { valid: false, formatted: clean, error: 'Informe uma data válida para a consulta.' };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day ||
    year < 2020 ||
    year > 2035
  ) {
    return { valid: false, formatted: clean, error: 'Data da consulta inválida.' };
  }
  return { valid: true, formatted: clean };
}

export function validateAppointmentTime(value: string): ValidationResult {
  const clean = value.trim();
  if (!clean) {
    return { valid: false, formatted: '', error: 'O horário da consulta é obrigatório.' };
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) {
    return { valid: false, formatted: clean, error: 'Informe um horário válido (HH:MM).' };
  }
  return { valid: true, formatted: clean };
}

export function validateNonNegativeInt(
  value: string | number,
  label: string,
  max = 999999
): { valid: boolean; value: number; error?: string } {
  const raw = String(value).trim();
  if (!raw || !/^\d+$/.test(raw)) {
    return {
      valid: false,
      value: 0,
      error: `O campo ${label} é obrigatório (somente números inteiros válidos).`,
    };
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 0 || num > max) {
    return {
      valid: false,
      value: 0,
      error: `O campo ${label} deve estar entre 0 e ${max}.`,
    };
  }
  return { valid: true, value: num };
}

