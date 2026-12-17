import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Assignment } from '../station/demoStation';

type Props = {
  station: { name: string; location: string };
  tasks: Assignment[];
};

export default function AssignedTasksScreen({ station, tasks }: Props) {
  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.row}>
          <Text style={styles.brand}>SiteTrace</Text>
          <Text style={styles.badge}>Demo</Text>
        </View>
        <View style={styles.station}>
          <Text style={styles.paired}>Station paired</Text>
          <Text style={styles.name}>{station.name}</Text>
          <Text style={styles.location}>{station.location}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.heading}>
          Assigned tasks
        </Text>
        {tasks.length === 0 && (
          <View style={styles.card}>
            <Text style={styles.title}>Waiting for an assignment</Text>
            <Text style={styles.detail}>
              This station has no assigned tasks.
            </Text>
          </View>
        )}
        {tasks.map(task => (
          <View key={task.id} style={styles.card}>
            <Text style={styles.status}>Assigned</Text>
            <Text style={styles.title}>{task.title}</Text>
            <Text style={styles.detail}>QR or barcode label</Text>
            <Text selectable style={styles.code}>
              {task.label}
            </Text>
            <Text style={styles.detail}>
              {task.photoRequired ? 'Photo required' : 'Photo optional'}
            </Text>
          </View>
        ))}
        <Text style={styles.note}>
          Sample tasks only. Web sync and automatic capture are off.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F6F7FB' },
  content: { padding: 24, gap: 18 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  brand: { fontSize: 22, fontWeight: '700', color: '#4F46E5' },
  badge: {
    color: '#4338CA',
    backgroundColor: '#E4E7FF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    fontWeight: '700',
  },
  station: {
    backgroundColor: '#20223D',
    borderRadius: 18,
    padding: 22,
    gap: 6,
  },
  paired: { color: '#86EFCD', fontWeight: '600', fontSize: 15 },
  name: { color: '#FFFFFF', fontSize: 30, fontWeight: '700' },
  location: { color: '#DFE4FA', fontSize: 18 },
  heading: { color: '#20223D', fontSize: 24, fontWeight: '700', marginTop: 6 },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E0E4EE',
    borderRadius: 16,
    padding: 20,
    gap: 10,
  },
  status: { color: '#4338CA', fontWeight: '700', fontSize: 15 },
  title: { color: '#20223D', fontSize: 21, fontWeight: '700' },
  detail: { color: '#515D73', fontSize: 16 },
  code: { color: '#20223D', fontSize: 26, fontWeight: '700', letterSpacing: 1 },
  note: { color: '#515D73', fontSize: 15, lineHeight: 22 },
});
