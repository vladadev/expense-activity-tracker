import { isBadCode } from '../../utils/authForm';
import { refusal, slowDown } from '../../utils/household';

// Why the server did not take a password and a code, as errors for the form:
// { password }, { code } or { form }. The pause after too many wrong ones says
// `field`, since the server counts the two apart but answers them the same.
export function whyNot(err, t, { badCode, field = 'form' }) {
  if (err.response?.status === 401) return { password: t('password.wrongCurrent') };
  if (isBadCode(err)) return { code: badCode };
  const wait = slowDown(err);
  if (wait) return { [field]: t(wait.key, wait.params) };
  const { key, params } = refusal(err);
  return { form: t(err.response && key === 'toast.saveFailed' ? 'login.failedMessage' : key, params) };
}
