import { useEffect, useMemo, useState } from 'react';
import { cachedGet, peekCache } from '../../api/cachedGet';
import { useHouseholds } from '../../context/HouseholdContext';
import { usePersonColor } from '../../context/PersonColorsContext';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { buildJars } from '../../utils/jars';

// The household's members, from memory first: the colours are worked out from
// the same list, so it is nearly always there already.
export function useMembers() {
  const { activeId } = useHouseholds();
  const [users, setUsers] = useState(() => peekCache('/auth/users')?.users || []);
  useEffect(() => {
    let live = true;
    cachedGet('/auth/users')
      .then((res) => live && setUsers(res.data.users || []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [activeId]);
  return users;
}

// The jars, each with the colour and the name it is shown with. A person's jar
// wears that person's colour; the shared one wears the household's green and
// shows everyone's initials.
export default function useJars(entries, currency, monthFrom, monthTo) {
  const members = useMembers();
  const personColor = usePersonColor();
  const { theme } = useTheme();
  const { t } = useSettings();
  return useMemo(() => {
    const people = members.map((m) => ({ name: m.name, color: personColor(m.name) }));
    const jars = buildJars(entries, members, currency, monthFrom, monthTo).map((j) =>
      j.key === 'together'
        ? { ...j, label: t('jar.together'), color: theme.primary, people }
        : { ...j, label: j.name || '?', color: personColor(j.name), people: [{ name: j.name, color: personColor(j.name) }] }
    );
    return { jars, members, people };
  }, [entries, members, currency, monthFrom, monthTo, personColor, theme.primary, t]);
}
