import { t } from '../i18n';
import { z } from 'zod';

/** Same rules as the server (server/src/middleware/validate.ts); the server is authoritative. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .transform((v) => (v.startsWith('03') ? `+92${v.slice(1)}` : v.startsWith('92') ? `+${v}` : v))
  .refine((v) => /^\+?[0-9]{10,15}$/.test(v), t('Enter a valid mobile number (03XX-XXXXXXX)'));

export const cnicSchema = z.string().trim().regex(/^\d{5}-\d{7}-\d$/, t('CNIC must look like XXXXX-XXXXXXX-X'));

export const amountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, t('Enter a valid amount'))
  .refine((v) => Number(v) > 0, t('Amount must be more than 0'));

export const bankFieldsSchema = z.object({
  bank_name: z.string().trim().min(2, t('Bank name is too short')).max(60),
  account_number: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9 -]{6,34}$/, t('Account number / IBAN should be 6–34 letters or digits')),
  account_name: z.string().trim().min(2, t('Account title is too short')).max(80),
});

export const pinSchema = z.string().regex(/^\d{4,6}$/, t('PIN must be 4–6 digits'));

/** Auto-format CNIC while typing: 12345-1234567-1 */
export function formatCnicInput(raw: string) {
  const d = raw.replace(/\D/g, '').slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

/** Returns the first error message per field, or null when valid. */
export function fieldErrors<T>(schema: z.ZodType<T>, value: unknown): Record<string, string> | null {
  const r = schema.safeParse(value);
  if (r.success) return null;
  const out: Record<string, string> = {};
  for (const i of r.error.issues) {
    const k = i.path.join('.') || '_';
    out[k] ??= i.message;
  }
  return out;
}

export const uuid = () => crypto.randomUUID();

// ------------------------------------------------------------------ sign-up / sign-in
/** Letters (any script, incl. Urdu), spaces, dot, apostrophe, hyphen. Must start with a letter. */
export const personNameSchema = z
  .string()
  .trim()
  .min(1, t('Enter your name'))
  .min(2, t('Name must be at least 2 letters'))
  .max(60, t('Name must be 60 characters or fewer'))
  .refine((v) => !/\d/.test(v), t('Name cannot contain numbers'))
  .refine((v) => /^\p{L}[\p{L}\p{M} .'-]*$/u.test(v), t('Name can only contain letters and spaces'))
  .transform((v) => v.replace(/\s+/g, ' '));

export const emailSchema = z
  .string()
  .trim()
  .min(1, t('Enter your email address'))
  .max(254, t('Email is too long'))
  .refine((v) => !/\s/.test(v), t('Email cannot contain spaces'))
  .refine((v) => v.includes('@'), t('Email must include an @ (e.g. name@gmail.com)'))
  .refine((v) => /^[^@]+@[^@]+\.[a-z]{2,}$/i.test(v), t('Enter a complete email (e.g. name@gmail.com)'))
  .pipe(z.email(t('Enter a valid email address')))
  .transform((v) => v.toLowerCase());

const COMMON_DOMAINS = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'live.com'];

function editDistance(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}

/** "ali@gmial.com" → "ali@gmail.com" (null when it looks fine). */
export function suggestEmail(email: string): string | null {
  const [user, domain] = email.trim().toLowerCase().split('@');
  if (!user || !domain || COMMON_DOMAINS.includes(domain)) return null;
  const best = COMMON_DOMAINS.map((d) => ({ d, n: editDistance(domain, d) })).sort((x, y) => x.n - y.n)[0]!;
  return best.n > 0 && best.n <= 2 ? `${user}@${best.d}` : null;
}

// ------------------------------------------------------------------ usernames (mirror server rules)
const RESERVED_USERNAMES = new Set(['admin', 'administrator', 'owner', 'root', 'system', 'support', 'help', 'dukaanos', 'staff', 'cashier', 'manager', 'api', 'login', 'null', 'undefined']);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => v.length > 0, t('Enter a username'))
  .refine((v) => !/\s/.test(v), t('Usernames can’t contain spaces'))
  .refine((v) => v.length >= 3 && v.length <= 24, t('Username must be 3–24 characters'))
  .refine((v) => /^[a-z0-9._]+$/.test(v), t('Use only letters, numbers, dot (.) and underscore (_)'))
  .refine((v) => /^[a-z0-9]/.test(v) && /[a-z0-9]$/.test(v), t('Username must start and end with a letter or number'))
  .refine((v) => !/[._]{2}/.test(v), t('Don’t put two dots or underscores in a row'))
  .refine((v) => !RESERVED_USERNAMES.has(v), t('That username is reserved. Pick another'));

/** "Ali Raza" → "ali.raza" (a starting suggestion for the owner). */
export function suggestUsername(name: string) {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join('.')
    .slice(0, 24);
}

/** Strong random password meeting all 5 rules, avoiding look-alike characters. */
export function generatePassword(length = 12) {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%&*?'];
  const all = sets.join('');
  const pick = (chars: string) => chars[crypto.getRandomValues(new Uint32Array(1))[0]! % chars.length]!;
  const out = sets.map(pick);
  while (out.length < length) out.push(pick(all));
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out.join('');
}
