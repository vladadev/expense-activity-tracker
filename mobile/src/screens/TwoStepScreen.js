import { useCallback, useRef, useState } from 'react';
import { Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { freshGet } from '../api/cachedGet';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../components/Toast';
import ListSkeleton from '../components/ListSkeleton';
import LoadFailed from '../components/LoadFailed';
import Screen from '../components/Screen';
import BackupCodes from '../components/twostep/BackupCodes';
import Connect from '../components/twostep/Connect';
import StateOn from '../components/twostep/StateOn';
import TurnOn from '../components/twostep/TurnOn';
import { page } from '../components/twostep/page';

// Two-step sign-in, for the account that is signed in: off, being connected,
// the ten codes, or on.
//
// One screen with four faces rather than four screens: the key and the codes
// are kept in it alone, and are gone with it. Parameters handed from screen to
// screen are kept by the navigator and can end up in an error report.
export default function TwoStepScreen({ navigation }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const toast = useToast();
  const [status, setStatus] = useState(null);
  const [failed, setFailed] = useState(false);
  const [setup, setSetup] = useState(null);
  const [shown, setShown] = useState(null);

  // Always asked for, and never from the copy on the phone: what it says is
  // whether somebody else is turning this off. An answer that comes after a
  // later question is dropped.
  const asking = useRef(0);
  const load = useCallback(async () => {
    asking.current += 1;
    const turn = asking.current;
    try {
      const { data } = await freshGet('/auth/two-step', { noHousehold: true });
      if (turn === asking.current) {
        setStatus(data);
        setFailed(false);
      }
      return data;
    } catch {
      if (turn === asking.current) setFailed(true);
      return null;
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Turned on, and the codes were lost on the way here.
  async function onAfterAll() {
    if (!(await load())?.on) return false;
    setSetup(null);
    toast.info(t('twoStep.onNoCodes'));
    return true;
  }

  function face() {
    if (shown) {
      return (
        <BackupCodes
          codes={shown.codes}
          fresh={shown.fresh}
          navigation={navigation}
          onDone={() => {
            setStatus(null);
            setShown(null);
            load();
          }}
        />
      );
    }
    if (setup) {
      return (
        <Connect
          setup={setup}
          onUnsure={onAfterAll}
          onCodes={(codes) => {
            setSetup(null);
            setShown({ codes });
          }}
        />
      );
    }
    if (!status) return failed ? <LoadFailed onRetry={load} /> : <ListSkeleton cards={2} rows={2} />;
    if (status.on) return <StateOn status={status} navigation={navigation} onChanged={load} onCodes={(codes) => setShown({ codes, fresh: true })} />;
    if (!status.offered) return <Text style={[page.lead, page.content, { color: theme.textSecondary }]}>{t('twoStep.notOffered')}</Text>;
    return <TurnOn onStarted={setSetup} onAlready={load} />;
  }

  const title = shown ? t('twoStep.codesTitle') : setup ? t('twoStep.connect') : t('twoStep.title');
  return (
    <Screen title={title} showBell={false}>
      {face()}
    </Screen>
  );
}
