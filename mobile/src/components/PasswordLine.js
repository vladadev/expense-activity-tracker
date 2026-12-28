import { useSettings } from '../context/SettingsContext';
import { passwordProgress } from '../utils/passwordRule';
import FieldLine from './FieldLine';

// Under a new password: counts what is missing, so that nobody has to.
export default function PasswordLine({ password }) {
  const { t } = useSettings();
  const { key, params, enough } = passwordProgress(password);
  return <FieldLine text={t(key, params)} tone={enough ? 'good' : undefined} />;
}
