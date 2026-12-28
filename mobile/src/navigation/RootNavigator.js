import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import ErrorBoundary from '../components/ErrorBoundary';
import PondTabBar from '../components/pond/PondTabBar';
import { IS_DESIGN } from '../theme/variant';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { CategoriesProvider } from '../context/CategoriesContext';
import { NotificationsProvider } from '../context/NotificationsContext';
import { WishlistItemsProvider } from '../context/WishlistItemsContext';
import { DataEventsProvider } from '../context/DataEventsContext';
import { OfflineQueueProvider } from '../context/OfflineQueueContext';
import UnsentStrip from '../components/unsent/UnsentStrip';
import UnsentScreen from '../screens/UnsentScreen';
import { SkeletonProvider } from '../components/Skeleton';
import { ToastProvider } from '../components/Toast';
import DuoLoader from '../components/duo/DuoLoader';
import { registerForPushNotifications } from '../utils/notifications';
import { navigationRef } from './navigationRef';
import NotificationTapHandler from '../components/NotificationTapHandler';
import NotificationsFeedScreen from '../screens/NotificationsFeedScreen';

import LoginScreen from '../screens/LoginScreen';
import LoginPondScreen from '../screens/LoginPondScreen';
import PendingNotice from '../components/PendingNotice';
import HouseholdNews from '../components/household/HouseholdNews';
import HomeScreen from '../screens/HomeScreen';
import CalendarScreen from '../screens/CalendarScreen';
import DayDetailScreen from '../screens/DayDetailScreen';
import ExpenseStatsScreen from '../screens/ExpenseStatsScreen';
import ExpenseFormScreen from '../screens/ExpenseFormScreen';
import EventFormScreen from '../screens/EventFormScreen';
import StatsScreen from '../screens/StatsScreen';
import SettingsScreen from '../screens/SettingsScreen';
import ActivityLogScreen from '../screens/ActivityLogScreen';
import ManageCategoriesScreen from '../screens/ManageCategoriesScreen';
import SavingsScreen from '../screens/SavingsScreen';
import SavingsFormScreen from '../screens/SavingsFormScreen';
import JarScreen from '../screens/JarScreen';
import FinancesScreen from '../screens/FinancesScreen';
import MoneyScreen from '../screens/MoneyScreen';
import IncomeFormScreen from '../screens/IncomeFormScreen';
import WishlistScreen from '../screens/WishlistScreen';
import ListsScreen from '../screens/ListsScreen';
import ListScreen from '../screens/ListScreen';
import WishlistFolderScreen from '../screens/WishlistFolderScreen';
import WishlistItemFormScreen from '../screens/WishlistItemFormScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import HouseholdScreen from '../screens/HouseholdScreen';
import HouseholdPondScreen from '../screens/HouseholdPondScreen';
import SettingsPondScreen from '../screens/SettingsPondScreen';
import ActivityLogPondScreen from '../screens/ActivityLogPondScreen';
import ChangePasswordScreen from '../screens/ChangePasswordScreen';
import DevicesScreen from '../screens/DevicesScreen';
import TwoStepScreen from '../screens/TwoStepScreen';
import OnboardingScreen, { onboardingKey } from '../screens/OnboardingScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

// Every screen renders its own header via the <Screen> component (see
// src/components/Screen.js) instead of the native stack header — the native
// header wasn't reserving status bar space correctly on this device for ANY
// pushed screen, not just stack roots.
//
// freezeOnBlur: a screen you are not looking at (another tab, or the screen
// under the one pushed on top) stops re-rendering until you come back to it,
// and then catches up in one render. Without it, changing the language or the
// currency re-rendered all five tabs at once.
const NO_HEADER = { headerShown: false, freezeOnBlur: true };

function HomeStack() {
  return (
    <Stack.Navigator screenOptions={NO_HEADER}>
      <Stack.Screen name="HomeMain" component={HomeScreen} />
      <Stack.Screen name="ExpenseForm" component={ExpenseFormScreen} />
      <Stack.Screen name="EventForm" component={EventFormScreen} />
      <Stack.Screen name="IncomeForm" component={IncomeFormScreen} />
      <Stack.Screen name="ManageCategories" component={ManageCategoriesScreen} />
    </Stack.Navigator>
  );
}

function CalendarStack() {
  return (
    <Stack.Navigator screenOptions={NO_HEADER}>
      <Stack.Screen name="CalendarHome" component={CalendarScreen} />
      <Stack.Screen name="DayDetail" component={DayDetailScreen} />
      <Stack.Screen name="ExpenseStats" component={ExpenseStatsScreen} />
      <Stack.Screen name="ExpenseForm" component={ExpenseFormScreen} />
      <Stack.Screen name="EventForm" component={EventFormScreen} />
      <Stack.Screen name="ManageCategories" component={ManageCategoriesScreen} />
    </Stack.Navigator>
  );
}

function StatsStack() {
  return (
    <Stack.Navigator screenOptions={NO_HEADER}>
      <Stack.Screen name="StatsHome" component={StatsScreen} />
      <Stack.Screen name="ExpenseStats" component={ExpenseStatsScreen} />
      <Stack.Screen name="ExpenseForm" component={ExpenseFormScreen} />
    </Stack.Navigator>
  );
}

function FinancesStack() {
  return (
    <Stack.Navigator screenOptions={NO_HEADER}>
      {/* The route keeps its name. In the redesign what sits at it is Money,
          which holds Finances and Stats as its two faces — but every
          navigate('FinancesHome') in the app, and the wallet in the tab bar,
          are keyed on the name, and renaming it would be a rename for the
          sake of one. */}
      <Stack.Screen name="FinancesHome" component={IS_DESIGN ? MoneyScreen : FinancesScreen} />
      <Stack.Screen name="SavingsHome" component={SavingsScreen} />
      <Stack.Screen name="SavingsForm" component={SavingsFormScreen} />
      {/* One savings jar, opened from the row of jars on Money. */}
      {IS_DESIGN && <Stack.Screen name="Jar" component={JarScreen} />}
      <Stack.Screen name="IncomeForm" component={IncomeFormScreen} />
      {/* Reachable from the transactions list on Finances, where tapping an
          expense opens it for editing. */}
      <Stack.Screen name="ExpenseForm" component={ExpenseFormScreen} />
      {/* The day breakdown the Analysis face opens when a bar is tapped. It
          came in with Stats, which used to be a tab of its own. */}
      {IS_DESIGN && <Stack.Screen name="ExpenseStats" component={ExpenseStatsScreen} />}
    </Stack.Navigator>
  );
}

function WishlistStack() {
  return (
    <Stack.Navigator screenOptions={NO_HEADER}>
      {/* The redesign rebuilds Lists as its own screens; the real app keeps
          the folder screens until the redesign moves across. */}
      <Stack.Screen name="WishlistHome" component={IS_DESIGN ? ListsScreen : WishlistScreen} />
      <Stack.Screen name="WishlistFolder" component={IS_DESIGN ? ListScreen : WishlistFolderScreen} />
      <Stack.Screen name="WishlistItemForm" component={WishlistItemFormScreen} />
    </Stack.Navigator>
  );
}

function SettingsStack() {
  return (
    <Stack.Navigator screenOptions={NO_HEADER}>
      <Stack.Screen name="SettingsHome" component={IS_DESIGN ? SettingsPondScreen : SettingsScreen} />
      <Stack.Screen name="ActivityLog" component={IS_DESIGN ? ActivityLogPondScreen : ActivityLogScreen} />
      <Stack.Screen name="ManageCategories" component={ManageCategoriesScreen} />
      <Stack.Screen name="Household" component={IS_DESIGN ? HouseholdPondScreen : HouseholdScreen} />
      <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
      <Stack.Screen name="Devices" component={DevicesScreen} />
      <Stack.Screen name="TwoStep" component={TwoStepScreen} />
    </Stack.Navigator>
  );
}

// Each tab is wrapped on its own. A boundary around the whole navigator would
// work, but it would replace the tab bar too — and being able to step into
// another tab is the difference between a broken screen and a broken app.
function guarded(name, Component) {
  return function GuardedTab(props) {
    return (
      <ErrorBoundary name={name}>
        <Component {...props} />
      </ErrorBoundary>
    );
  };
}

const GUARDED = {
  Home: guarded('Home', HomeStack),
  Calendar: guarded('Calendar', CalendarStack),
  Stats: guarded('Stats', StatsStack),
  Finances: guarded('Finances', FinancesStack),
  Wishlist: guarded('Wishlist', WishlistStack),
  Settings: guarded('Settings', SettingsStack),
  Unsent: guarded('Unsent', UnsentScreen),
};

const TAB_ICONS = {
  Calendar: 'calendar-outline',
  Stats: 'stats-chart-outline',
  Finances: 'wallet-outline',
  Wishlist: 'heart-outline',
  Settings: 'settings-outline',
};

// The strip about unsent entries stands above the bar on a tab's own screen.
// Not on the ones pushed over it: there the bottom is the form's own buttons.
function TabBarWithStrip(props) {
  const { state, navigation } = props;
  const pushed = (state.routes[state.index].state?.index ?? 0) > 0;
  return (
    <>
      {!pushed && <UnsentStrip onOpen={() => navigation.navigate('Unsent')} />}
      <PondTabBar {...props} />
    </>
  );
}

function MainTabs() {
  const { t } = useSettings();
  const { theme } = useTheme();
  return (
    <Tab.Navigator
      // The pond bar replaces the stock one only in the design build, so the
      // app in daily use keeps the bar it has until the redesign is finished
      // and moved across deliberately.
      tabBar={IS_DESIGN ? (props) => <TabBarWithStrip {...props} /> : undefined}
      screenOptions={({ route }) => ({
        headerShown: false,
        freezeOnBlur: true,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textSecondary,
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.border },
        tabBarIcon: ({ color, size }) => (
          <Ionicons name={TAB_ICONS[route.name]} size={size} color={color} />
        ),
      })}
    >
      {/* Home exists only in the design build for now. It is the screen the
          redesign is built around, and the app in daily use keeps opening on
          the calendar until the whole thing moves across together. */}
      {IS_DESIGN && <Tab.Screen name="Home" component={GUARDED.Home} options={{ tabBarLabel: t('nav.home') }} />}
      <Tab.Screen name="Calendar" component={GUARDED.Calendar} options={{ tabBarLabel: t('nav.calendar') }} />
      {/* Statistics is a tab only in the app in daily use. In the redesign it
          is the Analysis face of Money: the answer to "how has it been"
          belongs beside "where do we stand", and two tabs apart meant one was
          opened daily and the other almost never. */}
      {!IS_DESIGN && <Tab.Screen name="Stats" component={GUARDED.Stats} options={{ tabBarLabel: t('nav.stats') }} />}
      <Tab.Screen
        name="Finances"
        component={GUARDED.Finances}
        options={{ tabBarLabel: IS_DESIGN ? t('nav.money') : t('nav.finances') }}
      />
      <Tab.Screen name="Wishlist" component={GUARDED.Wishlist} options={{ tabBarLabel: t('nav.wishlist') }} />
      {/* And settings is your own face in the header — see ProfileButton.
          Opened about once a month, it was taking the same room as the tabs
          opened every day. Four tabs left: Home, Calendar, Money, Lists. */}
      {!IS_DESIGN && (
        <Tab.Screen name="Settings" component={GUARDED.Settings} options={{ tabBarLabel: t('nav.settings') }} />
      )}
    </Tab.Navigator>
  );
}

// Wraps the tab navigator so the notification bell (rendered inside every
// screen's shared header) can navigate to "Notifications" from anywhere —
// React Navigation resolves that route by bubbling up to this outer stack,
// regardless of which tab/nested-stack the bell was tapped from.
function AppStack() {
  return (
    <OfflineQueueProvider>
    <CategoriesProvider>
      <DataEventsProvider>
      <WishlistItemsProvider>
        <NotificationsProvider>
          <SkeletonProvider>
          <ToastProvider>
          <Stack.Navigator screenOptions={NO_HEADER}>
            <Stack.Screen name="Tabs" component={MainTabs} />
            <Stack.Screen name="Notifications" component={IS_DESIGN ? NotificationsFeedScreen : NotificationsScreen} />
            {/* Settings sits here, beside Notifications, for the same reason:
                the gear is in the header of every tab, and a route on the
                outer stack is one any of them can reach by bubbling up. It is
                registered only in the design build, where the tab is gone —
                with both, the name would resolve to the tab instead. */}
            {IS_DESIGN && <Stack.Screen name="Settings" component={GUARDED.Settings} />}
            <Stack.Screen name="Unsent" component={GUARDED.Unsent} />
          </Stack.Navigator>
          <PendingNotice />
          <HouseholdNews />
          {/* Only the design build opens what a push is about, for now. */}
          {IS_DESIGN && <NotificationTapHandler />}
          </ToastProvider>
          </SkeletonProvider>
        </NotificationsProvider>
      </WishlistItemsProvider>
      </DataEventsProvider>
    </CategoriesProvider>
    </OfflineQueueProvider>
  );
}

export default function RootNavigator() {
  const { user, loading } = useAuth();
  const { theme } = useTheme();
  // null = still checking, true/false = whether this account saw the intro.
  const [onboarded, setOnboarded] = useState(null);

  useEffect(() => {
    if (user) {
      registerForPushNotifications();
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setOnboarded(null);
      return;
    }
    AsyncStorage.getItem(onboardingKey(user.id))
      .then((v) => setOnboarded(v === '1'))
      // If storage is unreadable, don't trap the user on the intro forever.
      .catch(() => setOnboarded(true));
  }, [user]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.background }}>
        <DuoLoader size={64} />
      </View>
    );
  }

  const navigationTheme = {
    ...(theme.isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(theme.isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: theme.background,
      card: theme.surface,
      text: theme.text,
      border: theme.border,
      primary: theme.primary,
    },
  };

  // Onboarding sits outside the navigator: it's a one-time gate, not a
  // destination you can navigate back to. Not in the redesign: the welcome
  // screen before sign-in already says what the app is for, and Home's first
  // three steps take over from the slides.
  if (!IS_DESIGN && user && onboarded === false) {
    return <OnboardingScreen onDone={() => setOnboarded(true)} />;
  }

  return (
    <NavigationContainer ref={navigationRef} theme={navigationTheme}>{user ? <AppStack /> : IS_DESIGN ? <LoginPondScreen /> : <LoginScreen />}</NavigationContainer>
  );
}
