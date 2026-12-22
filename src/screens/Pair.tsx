import { useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Station } from '../station/engine';

export default function Pair({ station }: { station: Station }) {
  const [pin, setPin] = useState('');
  const submit = () => {
    Keyboard.dismiss();
    station.pair(pin);
  };
  return (
    <SafeAreaView style={s.page}>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.top}>
          <Text style={s.brand}>SiteTrace</Text>
          <Text style={s.tag}>STATION</Text>
        </View>
        <View style={s.intro}>
          <Text accessibilityRole="header" style={s.title}>
            Pair this station
          </Text>
          <Text style={s.body}>
            Mount the phone upright with the rear camera facing the inspection
            area.
          </Text>
        </View>
        <View style={s.card}>
          <Text style={s.label}>Station pairing code</Text>
          <TextInput
            value={pin}
            onChangeText={v => {
              station.error = '';
              setPin(v);
            }}
            editable={!station.pairing}
            autoCorrect={false}
            autoComplete="off"
            secureTextEntry
            keyboardType="number-pad"
            textContentType="none"
            placeholder="000000"
            placeholderTextColor="#A0A6BB"
            onSubmitEditing={submit}
            returnKeyType="done"
            accessibilityLabel="Station pairing code"
            style={[s.input, !!station.error && s.invalid]}
          />
          <Text
            accessibilityLiveRegion="polite"
            style={[s.hint, !!station.error && s.error]}
          >
            {station.error ||
              'Enter the six digits supplied by your administrator.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={station.pairing}
            onPress={submit}
            style={[s.button, station.pairing && s.dim]}
          >
            <Text style={s.buttonText}>
              {station.pairing ? 'Connecting…' : 'Pair station'}
            </Text>
          </Pressable>
        </View>
        <Text style={s.foot}>
          Connect to the internet for setup. Once paired, allow camera access.
          Assigned inspections will start automatically.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F6F7FB' },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 26 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brand: {
    color: '#4F46E5',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -1,
  },
  tag: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4338CA',
    backgroundColor: '#E7E7FC',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 7,
    letterSpacing: 1,
  },
  intro: { gap: 10 },
  title: {
    color: '#20223D',
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  body: { color: '#515D73', fontSize: 16, lineHeight: 24 },
  card: {
    backgroundColor: 'white',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E4E6EF',
    padding: 20,
    gap: 12,
  },
  label: { color: '#20223D', fontWeight: '700', fontSize: 16 },
  input: {
    borderWidth: 1.5,
    borderColor: '#A6A9D4',
    borderRadius: 12,
    fontSize: 28,
    padding: 14,
    color: '#20223D',
    letterSpacing: 8,
    textAlign: 'center',
  },
  hint: { fontSize: 14, color: '#515D73', lineHeight: 20 },
  error: { color: '#B42318' },
  invalid: { borderColor: '#C43B32' },
  dim: { opacity: 0.7 },
  button: {
    backgroundColor: '#4F46E5',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 5,
  },
  buttonText: { color: 'white', fontSize: 17, fontWeight: '700' },
  foot: { color: '#515D73', fontSize: 14, lineHeight: 21 },
});
