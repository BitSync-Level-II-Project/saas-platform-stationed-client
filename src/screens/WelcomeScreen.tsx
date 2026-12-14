import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function WelcomeScreen() {
  const [showSetup, setShowSetup] = useState(false);

  const [pairingCode, setPairingCode] = useState('');
  const [hasLeftCodeField, setHasLeftCodeField] = useState(false);

  const normalizedCode = pairingCode.trim().toUpperCase();
  const hasValidFormat = /^[A-Z0-9]{6}$/.test(normalizedCode);
  const showCodeError = hasLeftCodeField && !hasValidFormat;

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.brand}>SiteTrace</Text>
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.title}>
            {showSetup ? 'Set up this station' : 'Welcome to SiteTrace Station'}
          </Text>
          <Text style={styles.body}>
            {showSetup
              ? 'Mount the phone upright, point the camera toward the label area, and have the station pairing code ready.'
              : 'Pair this phone once. It will capture assigned checks and send them when connected.'}
          </Text>

          {showSetup && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Station pairing code</Text>

              <TextInput
                accessibilityLabel="Station pairing code"
                value={pairingCode}
                onChangeText={value => setPairingCode(value.toUpperCase())}
                onBlur={() => setHasLeftCodeField(true)}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="e.g. HX79KR"
                returnKeyType="done"
                style={[styles.input, showCodeError && styles.inputError]}
              />

              <Text
                accessibilityLiveRegion="polite"
                style={[styles.fieldHint, showCodeError && styles.errorText]}
              >
                {showCodeError
                  ? 'Enter all 6 letters or digits from your station code.'
                  : 'Use the code issued for this station in SiteTrace.'}
              </Text>
            </View>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setPairingCode('');
            setHasLeftCodeField(false);
            setShowSetup(!showSetup);
          }}
          style={styles.button}
        >
          <Text style={styles.buttonText}>
            {showSetup ? 'Back to welcome' : 'Set up this station'}
          </Text>
        </Pressable>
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
