import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import WelcomeScreen from './src/screens/WelcomeScreen';
import AssignedTasksScreen from './src/screens/AssignedTasksScreen';
import {
  restoreDemoStation,
  station,
  tasksForStation,
} from './src/station/demoStation';

type Stage = 'checking' | 'welcome' | 'paired' | 'error';

export default function App() {
  const [stage, setStage] = useState<Stage>('checking');

  useEffect(() => {
    if (stage !== 'checking') return;
    let active = true;
    restoreDemoStation().then(
      paired => {
        if (active) setStage(paired ? 'paired' : 'welcome');
      },
      () => {
        if (active) setStage('error');
      },
    );
    return () => {
      active = false;
    };
  }, [stage]);

  return (
    <SafeAreaProvider>
      {stage === 'checking' && (
        <View style={styles.center}>
          <ActivityIndicator
            accessibilityLabel="Checking station"
            color="#4F46E5"
          />
        </View>
      )}
      {stage === 'error' && (
        <View style={styles.center}>
          <Text style={styles.message}>Could not read the saved station.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={() => setStage('checking')}
            style={styles.button}
          >
            <Text style={styles.label}>Try again</Text>
          </Pressable>
        </View>
      )}
      {stage === 'welcome' && (
        <WelcomeScreen onPaired={() => setStage('paired')} />
      )}
      {stage === 'paired' && (
        <AssignedTasksScreen
          station={station}
          tasks={tasksForStation(station.id)}
        />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 18,
    backgroundColor: '#F6F7FB',
  },
  message: { color: '#20223D', fontSize: 18 },
  button: { backgroundColor: '#4F46E5', padding: 16, borderRadius: 12 },
  label: { color: 'white', fontWeight: '700', fontSize: 16 },
});
