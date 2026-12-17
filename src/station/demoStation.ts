import { createAsyncStorage } from '@react-native-async-storage/async-storage';

// Demo only. Real enrollment must be validated by the API.
const DEMO_CODE = 'HX79KR';
const storage = createAsyncStorage('SiteTraceDemo');
const stationKey = 'demo.station.v1';

export const station = {
  id: 'receiving-01',
  name: 'Receiving 01',
  location: 'Dock A',
};
export type Assignment = {
  id: string;
  stationId: string;
  title: string;
  label: string;
  photoRequired: boolean;
};

const assignments: Assignment[] = [
  {
    id: 'demo-01',
    stationId: 'receiving-01',
    title: 'Verify incoming shipment',
    label: 'SHP-1842',
    photoRequired: true,
  },
];

export function tasksForStation(id: string) {
  return assignments.filter(task => task.stationId === id);
}

export function validateCode(value: string): string | null {
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return 'Enter all 6 letters or digits from your station code.';
  }
  return code === DEMO_CODE
    ? null
    : 'Incorrect pairing code. Check the code and try again.';
}

export async function restoreDemoStation() {
  return (await storage.getItem(stationKey)) === station.id;
}

export async function saveDemoStation() {
  await storage.setItem(stationKey, station.id);
}
