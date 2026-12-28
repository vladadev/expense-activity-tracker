import { whyOf } from './refused';

// What is asked of a new password: that it is long, and that it has not leaked
// from somewhere. The second only the server can tell. The numbers are the ones
// in backend/src/utils/credentials.js, and a test compares the two.
export const MIN_PASSWORD = 12;
const MAX_PASSWORD = 128;

// Why it cannot be used, as { key, params }, or null.
export function passwordProblem(password) {
  if (password.length < MIN_PASSWORD) return { key: 'invalid.short', params: { min: MIN_PASSWORD } };
  if (password.length > MAX_PASSWORD) return { key: 'invalid.long', params: { max: MAX_PASSWORD } };
  return null;
}

// The line under the field while it is being typed.
export function passwordProgress(password) {
  if (!password) return { key: 'password.rule', params: { min: MIN_PASSWORD }, enough: false };
  if (password.length < MIN_PASSWORD) return { key: 'password.more', params: { count: MIN_PASSWORD - password.length }, enough: false };
  const problem = passwordProblem(password);
  return problem ? { ...problem, enough: false } : { key: 'password.enough', enough: true };
}

// What the server had against the new password, in words, or null when it was
// refused for something else.
export function passwordRefused(err, t) {
  const body = err?.response?.data;
  if (body?.field !== 'password' && body?.field !== 'newPassword') return null;
  const known = whyOf(body);
  return known && t(`invalid.${known.why}`, { min: body.min, max: body.max });
}
