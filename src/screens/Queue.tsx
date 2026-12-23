import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  PermissionsAndroid,
  Pressable,
  requireNativeComponent,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Station } from '../station/engine';

const Preview = requireNativeComponent<ViewProps>('StationPreview');
const permission = PermissionsAndroid.PERMISSIONS.CAMERA;

export default function Queue({ station }: { station: Station }) {
  const [allowed, setAllowed] = useState<boolean>();
  const asked = useRef(false);
  const { visible, active, session, pending } = station;
  const done = station.state.jobs.filter(j => j.receipt).reverse();
  const waiting = pending.filter(j => j !== active);
  const needsReview = pending.some(j => j.hold);
  useEffect(() => {
    let alive = true;
    async function check() {
      let ok = await PermissionsAndroid.check(permission);
      if (!ok && !asked.current && alive) {
        asked.current = true;
        ok =
          (await PermissionsAndroid.request(permission)) ===
          PermissionsAndroid.RESULTS.GRANTED;
      }
      if (alive) {
        setAllowed(ok);
        station.camera = ok;
      }
    }
    if (visible)
      check().catch(() => {
        if (alive) setAllowed(false);
      });
    return () => {
      alive = false;
      station.camera = false;
    };
  }, [station, visible]);
  function leave() {
    if (!station.canLeave) {
      Alert.alert(
        'Station is busy',
        'Wait until all work has synced and refresh has finished. No photos will be discarded.',
      );
      return;
    }
    Alert.alert(
      'Sign out of this station?',
      'A new pairing code will be required to resume.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: () => station.signOut(),
        },
      ],
    );
  }
  const progress = active?.times.length ?? 0;
  return (
    <SafeAreaView style={s.page}>
      <ScrollView
        removeClippedSubviews={false}
        contentContainerStyle={s.content}
      >
        <View style={s.bar}>
          <Text style={s.brand}>SiteTrace</Text>
          <View style={s.spacer} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh tasks"
            onPress={() => station.refresh()}
            disabled={station.receiving}
            style={s.refresh}
          >
            <Text style={s.icon}>{station.receiving ? '…' : '↻'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={leave}
            style={s.action}
          >
            <Text style={s.link}>Sign out</Text>
          </Pressable>
        </View>
        <View style={s.heading}>
          <Text style={s.eyebrow}>
            {session?.user.name || session?.user.id}
          </Text>
          <Text accessibilityRole="header" style={s.title}>
            Assigned tasks
          </Text>
          <View style={s.status}>
            <View style={[s.dot, station.network !== 'Connected' && s.amber]} />
            <Text style={s.small}>{station.network}</Text>
          </View>
        </View>
        {allowed === false && (
          <View style={s.card}>
            <Text style={s.warn}>Camera permission needed</Text>
            <Text style={s.small}>
              Allow camera access while using the app, then return here. Your
              queue will resume automatically.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => Linking.openSettings()}
            >
              <Text style={s.link}>Open settings</Text>
            </Pressable>
          </View>
        )}
        {active ? (
          <View style={s.card}>
            <Text style={s.eyebrow}>
              {active.task.code} · {active.task.location}
            </Text>
            <Text style={s.name}>{active.task.title}</Text>
            {visible && allowed && <Preview style={s.preview} />}
            <View style={s.bar}>
              <Text style={s.bold}>
                {!allowed
                  ? 'Waiting for camera'
                  : station.capture || 'Auto capture'}
              </Text>
              <Text style={s.link} accessibilityLiveRegion="polite">
                {progress} / {active.photos.length} saved
              </Text>
            </View>
            <View
              style={s.track}
              accessibilityRole="progressbar"
              accessibilityValue={{
                min: 0,
                now: progress,
                max: active.photos.length,
              }}
            >
              <View
                style={[
                  s.filled,
                  { width: `${(100 * progress) / active.photos.length}%` },
                ]}
              />
            </View>
            <Text style={s.small}>
              {progress === 0
                ? 'First photo when camera is ready'
                : `${
                    active.intervalsMs[progress] / 1000
                  } s gap before next photo`}{' '}
              · Keep this app open
            </Text>
          </View>
        ) : (
          <View style={s.card}>
            <Text style={s.name}>
              {needsReview
                ? 'Assignment needs attention'
                : pending.length
                ? 'Photos saved on this phone'
                : station.receiving
                ? 'Checking assignments…'
                : 'Waiting for a timed photo task'}
            </Text>
            <Text style={s.small}>
              {needsReview
                ? 'Check the queue below and contact your supervisor.'
                : pending.length
                ? 'The queue below shows the sync status.'
                : 'The camera starts automatically when a matching task arrives.'}
            </Text>
          </View>
        )}
        {!!station.sync && (
          <Text style={s.warn} accessibilityLiveRegion="polite">
            {station.sync}
          </Text>
        )}
        {!!waiting.length && (
          <Text style={s.section}>Queue · {waiting.length}</Text>
        )}
        {waiting.map(j => (
          <View key={j.task.id} style={s.row}>
            <Text style={s.bold}>
              {j.task.code} · {j.task.title}
            </Text>
            <Text style={j.hold ? s.warn : s.small}>
              {j.hold
                ? `${j.hold} · ${j.times.length}/${j.photos.length} saved`
                : j.times.length === j.photos.length
                ? j.posting
                  ? 'Confirming submission'
                  : `Saved locally · ${j.keys.length}/${j.photos.length} uploaded`
                : `Waiting for camera · ${j.times.length}/${j.photos.length} saved`}
            </Text>
          </View>
        ))}
        {!!done.length && (
          <Text style={s.section}>Sent for review · {done.length}</Text>
        )}
        {done.slice(0, 3).map(j => (
          <View key={j.task.id} style={s.row}>
            <Text style={s.bold}>
              {j.task.code} · {j.task.title}
            </Text>
            <Text style={s.small}>
              {j.photos.length === 1 ? '1 photo' : `${j.photos.length} photos`}{' '}
              · Receipt {j.receipt?.slice(0, 8)}
            </Text>
          </View>
        ))}
        {!!station.others.length && (
          <Text style={s.section}>Other assignments · No auto capture</Text>
        )}
        {station.others.map(t => (
          <View key={t.id} style={s.row}>
            <Text style={s.small}>
              {t.code} · {t.title} ·{' '}
              {t.status === 'IN_PROGRESS' ? 'In progress' : 'Assigned'}
            </Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  page: { backgroundColor: '#F6F7FB', flex: 1 },
  content: { padding: 20, gap: 14, paddingBottom: 36 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brand: {
    color: '#4F46E5',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -1,
  },
  spacer: { flex: 1 },
  refresh: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E9E9FD',
  },
  icon: { fontSize: 25, color: '#4338CA' },
  action: { paddingVertical: 13, paddingHorizontal: 4 },
  link: { fontSize: 15, fontWeight: '700', color: '#4338CA' },
  heading: { gap: 6, marginBottom: 4 },
  eyebrow: { color: '#4338CA', fontWeight: '700', fontSize: 14 },
  title: {
    fontSize: 31,
    color: '#20223D',
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  status: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#168361' },
  amber: { backgroundColor: '#C77E09' },
  card: {
    backgroundColor: 'white',
    borderRadius: 19,
    borderWidth: 1,
    borderColor: '#E4E6EF',
    padding: 18,
    gap: 11,
  },
  preview: {
    height: 190,
    backgroundColor: '#17172A',
    borderRadius: 12,
    overflow: 'hidden',
  },
  name: { fontSize: 21, color: '#20223D', fontWeight: '700' },
  bold: { color: '#20223D', fontWeight: '600', fontSize: 16, flexShrink: 1 },
  small: { fontSize: 14, lineHeight: 20, color: '#515D73' },
  warn: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#904504' },
  track: { height: 7, borderRadius: 4, backgroundColor: '#E4E6F5' },
  filled: { height: '100%', borderRadius: 4, backgroundColor: '#4F46E5' },
  row: { backgroundColor: 'white', borderRadius: 14, padding: 15, gap: 5 },
  section: { fontSize: 16, fontWeight: '700', color: '#20223D', marginTop: 6 },
});
