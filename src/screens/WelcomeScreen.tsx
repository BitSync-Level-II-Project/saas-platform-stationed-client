import { useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { saveDemoStation, validateCode } from '../station/demoStation';

type Props = { onPaired: () => void };

export default function WelcomeScreen({ onPaired }: Props) {
  const [showSetup, setShowSetup] = useState(false);
  const [pairingCode, setPairingCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  async function pairStation() {
    if (submitting.current) return;
    const problem = validateCode(pairingCode);
    setError(problem);
    if (problem) return;

    submitting.current = true;
    setSaving(true);
    Keyboard.dismiss();
    try {
      await saveDemoStation();
      onPaired();
    } catch {
      submitting.current = false;
      setSaving(false);
      setError('Could not save this station. Please try again.');
    }
  }

  function toggleSetup() {
    if (submitting.current) return;
    setPairingCode('');
    setError(null);
    setShowSetup(!showSetup);
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <Text style={styles.brand}>SiteTrace</Text>
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.title}>
            {showSetup ? 'Set up this station' : 'Welcome to SiteTrace Station'}
          </Text>
          <Text style={styles.body}>
            {showSetup
              ? 'Mount the phone upright, point the camera toward the label area, and have the station pairing code ready.'
              : 'Pair this phone once to see the tasks assigned to this station.'}
          </Text>

          {showSetup && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Station pairing code</Text>

              <TextInput
                accessibilityLabel="Station pairing code"
                value={pairingCode}
                onChangeText={value => {
                  setPairingCode(value.toUpperCase());
                  setError(null);
                }}
                onSubmitEditing={pairStation}
                editable={!saving}
                autoComplete="off"
                placeholderTextColor="#667085"
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="6 letters or digits"
                returnKeyType="done"
                style={[styles.input, !!error && styles.inputError]}
              />

              <Text
                accessibilityLiveRegion="polite"
                style={[styles.fieldHint, !!error && styles.errorText]}
              >
                {error ?? 'Enter the demo code for this station.'}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              showSetup ? 'Pair station' : 'Set up this station'
            }
            disabled={saving}
            onPress={showSetup ? pairStation : toggleSetup}
            style={styles.button}
          >
            <Text style={styles.buttonText}>
              {!showSetup
                ? 'Set up this station'
                : saving
                ? 'Pairing…'
                : 'Pair station'}
            </Text>
          </Pressable>
          {showSetup && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to welcome"
              onPress={toggleSetup}
              disabled={saving}
              style={styles.back}
            >
              <Text style={styles.backText}>Back to welcome</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F6F7FB' },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    padding: 24,
    gap: 32,
  },
  brand: { fontSize: 22, fontWeight: '700', color: '#4F46E5' },
  section: { gap: 16 },
  title: {
    fontSize: 36,
    fontWeight: '700',
    color: '#20223D',
    textAlign: 'center',
  },
  body: { fontSize: 18, lineHeight: 27, color: '#515D73' },
  actions: { gap: 6 },
  back: { alignItems: 'center', padding: 14 },
  backText: { color: '#4338CA', fontSize: 16, fontWeight: '600' },
  button: {
    alignItems: 'center',
    backgroundColor: '#4F46E5',
    borderRadius: 12,
    padding: 16,
  },
  buttonText: { fontSize: 16, fontWeight: '700', color: 'white' },
  fieldGroup: { gap: 8 },
  fieldLabel: { fontSize: 16, fontWeight: '600', color: '#20223D' },
  input: {
    minHeight: 52,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#667085',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    color: '#20223D',
    fontSize: 20,
    letterSpacing: 2,
  },
  inputError: { borderColor: '#B42318' },
  fieldHint: { fontSize: 14, color: '#515D73' },
  errorText: { color: '#B42318' },
});
