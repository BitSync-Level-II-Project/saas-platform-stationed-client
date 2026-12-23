import { NativeModules, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import App from '../App';
import Queue from '../src/screens/Queue';
import { api } from '../src/station/api';
import { HttpError, type Job } from '../src/station/contract';
import { Station } from '../src/station/engine';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.setTimeout(60000);
test('shows each task’s photo total, next interval and upload progress', async () => {
  const station = new Station(NativeModules.StationKit, api, jest.fn());
  function job(id: string, intervalsMs: number[], times: number[]): Job {
    return {
      task: {
        id,
        title: id,
        code: id,
        site: 'Site',
        location: 'Dock',
        status: 'ASSIGNED',
      },
      attempt: id,
      version: 'v1',
      photos: intervalsMs.map((_, i) => 'p' + i),
      dates: [],
      intervalsMs,
      times,
      keys: [],
    };
  }
  station.state.jobs = [
    { ...job('done', [1000], [1]), receipt: 'received', keys: ['key'] },
    { ...job('sync', [1000, 3000], [1, 3001]), keys: ['key'] },
    job('active', [2000, 9000, 4000], [1]),
    job('queued', Array(7).fill(3000), []),
  ];
  station.others = [
    {
      ...station.state.jobs[0].task,
      id: 'other',
      code: 'T1',
      title: 'Checklist',
      status: 'IN_PROGRESS',
    },
  ];
  let screen!: ReactTestRenderer;
  try {
    await act(async () => {
      screen = create(<Queue station={station} />);
    });
    const labels = screen.root
      .findAllByType(Text)
      .map(t => [t.props.children].flat().join(''));
    expect(labels).toEqual(
      expect.arrayContaining([
        '1 / 3 saved',
        '9 s gap before next photo · Keep this app open',
        'Waiting for camera · 0/7 saved',
        'Saved locally · 1/2 uploaded',
        '1 photo · Receipt received',
        'T1 · Checklist · In progress',
      ]),
    );
    const queued = station.state.jobs[3];
    queued.hold = 'Assignment removed or closed';
    station.state.jobs = [queued];
    await act(async () => {
      screen.update(<Queue station={station} />);
    });
    const held = screen.root.findAllByType(Text).map(t => t.props.children);
    expect(held).toContain('Assignment needs attention');
    expect(held).toContain('Assignment removed or closed · 0/7 saved');
    expect(held).not.toContain('Photos saved on this phone');
  } finally {
    await act(async () => {
      screen?.unmount();
    });
  }
});

test('shows pairing first, validates input and navigates directly to the automatic queue', async () => {
  const write = jest.fn().mockResolvedValue(undefined);
  NativeModules.StationKit = { read: jest.fn().mockResolvedValue(null), write };
  const pair = jest
    .spyOn(api, 'pair')
    .mockRejectedValueOnce(new HttpError(401))
    .mockResolvedValue({
      accessToken: 'fake',
      user: {
        id: 'receiving-01',
        name: 'Receiving 01',
        role: 'STATIONED_PHONE',
        organizationId: 'test',
      },
    });
  jest.spyOn(api, 'list').mockResolvedValue({ items: [] });
  let screen!: ReactTestRenderer;
  const labels = () =>
    screen.root.findAllByType(Text).map(t => t.props.children);
  async function submit(code: string) {
    await act(async () => {
      screen.root.findByType(TextInput).props.onChangeText(code);
    });
    await act(async () => {
      screen.root.findByType(TextInput).props.onSubmitEditing();
    });
  }
  try {
    await act(async () => {
      screen = create(<App />);
    });
    expect(labels()).toContain('Pair this station');
    expect(screen.root.findByType(TextInput).props.secureTextEntry).toBe(true);
    await submit('ABC123');
    expect(pair).not.toHaveBeenCalled();
    await submit('999999');
    expect(labels()).toContain('Incorrect pairing code. Try again.');
    await submit('012345');
    expect(write).toHaveBeenCalledTimes(1);
    expect(labels()).toEqual(
      expect.arrayContaining(['Assigned tasks', 'Receiving 01', 'Sign out']),
    );
    expect(screen.root.findAllByType(TextInput)).toHaveLength(0);
  } finally {
    await act(async () => {
      screen?.unmount();
    });
    jest.restoreAllMocks();
    delete NativeModules.StationKit;
  }
});
