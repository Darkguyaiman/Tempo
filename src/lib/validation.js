import { z } from 'zod';
export const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const optionalId = z.preprocess(v => (v === '' || v == null ? null : v), id.nullable());
export const text = (max = 180) => z.string().trim().min(1, 'Required.').max(max);
export const optionalText = (max = 180) => z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().trim().max(max).nullable().optional()).transform(v => v ?? null);
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date.').refine(v => {
  const d = new Date(v + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, 'Enter a real calendar date.');
export const creditValue = (min = 0, max = 40) => z.coerce.number({ message: 'Enter a number.' }).min(min).max(max).refine(v => Math.round(v * 100) === v * 100, 'Use at most two decimal places.');
export const optionalCredits = z.preprocess(v => (v === '' || v == null ? null : v), creditValue(0, 200).nullable());
export const checkbox = z.preprocess(v => v === 'on' || v === '1' || v === 'true' || v === true, z.boolean());
export const time = z.preprocess(v => (v === '' || v == null ? null : v), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM.').nullable());
export const idList = z.preprocess(v => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]), z.array(id).max(100));
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
export const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(190));
export const optionalEmail = z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? null : v), email.nullable());
