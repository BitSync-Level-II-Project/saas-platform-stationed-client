import { useEffect, useReducer, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  NativeModules,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Station } from './src/station/engine';
import { api } from './src/station/api';
import Pair from './src/screens/Pair';
import Queue from './src/screens/Queue';

export default function App() {
  const [, redraw] = useReducer((value: number) => value + 1, 0);
  const [station] = useState(
    () => new Station(NativeModules.StationKit, api, redraw),
  );
  useEffect(() => {
    station.foreground(AppState.currentState === 'active');
    station.start();
    const listener = AppState.addEventListener('change', value =>
      station.foreground(value === 'active'),
    );
    const timer = setInterval(() => {
      station.tick();
    }, 100);
    return () => {
      clearInterval(timer);
      listener.remove();
      station.foreground(false);
    };
  }, [station]);
  return (
    <SafeAreaProvider>
      {station.fault ? (
        <View style={styles.center}>
          <Text style={styles.message}>{station.fault}</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.button}
            onPress={() => station.start()}
          >
            <Text style={styles.label}>Retry storage</Text>
          </Pressable>
        </View>
      ) : !station.ready ? (
        <View style={styles.center}>
          <ActivityIndicator
            color="#4F46E5"
            accessibilityLabel="Opening station"
          />
        </View>
      ) : station.session ? (
        <Queue station={station} />
      ) : (
        <Pair station={station} />
      )}
    </SafeAreaProvider>
  );
}
const styles = StyleSheet.create({
  center: {
    flex: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    backgroundColor: '#F6F7FB',
  },
  message: { fontSize: 17, color: '#20223D' },
  button: { backgroundColor: '#4F46E5', borderRadius: 14, padding: 16 },
  label: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});
