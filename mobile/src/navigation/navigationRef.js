import { createNavigationContainerRef } from '@react-navigation/native';

// The navigator, reachable from outside a screen: a tapped push arrives
// before any screen asked for it.
export const navigationRef = createNavigationContainerRef();
