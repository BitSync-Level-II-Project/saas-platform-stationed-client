import React from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import App from '../App';
import AssignedTasksScreen from '../src/screens/AssignedTasksScreen';
import { station, tasksForStation } from '../src/station/demoStation';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@react-native-async-storage/async-storage', () => {
  const db = { getItem: jest.fn(), setItem: jest.fn() };
  return { createAsyncStorage: () => db };
});
const db = jest
  .requireMock('@react-native-async-storage/async-storage')
  .createAsyncStorage();
jest.setTimeout(60000);
let screen: ReactTestRenderer;
const labels = () =>
  screen.root.findAllByType(Text).map(item => item.props.children);
const input = () =>
  screen.root.findAllByProps({ accessibilityLabel: 'Station pairing code' })[0]
    .props;

async function mount(element = <App />) {
  await act(async () => {
    screen = create(element);
  });
}
async function press(label: string) {
  const button = screen.root
    .findAllByProps({ accessibilityRole: 'button' })
    .find(item => item.props.accessibilityLabel === label);
  expect(button).toBeDefined();
  await act(async () => {
    await button!.props.onPress();
  });
}
async function enter(code: string) {
  await act(async () => {
    input().onChangeText(code);
  });
}
beforeEach(() => {
  db.getItem.mockReset().mockResolvedValue(null);
  db.setItem.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => {
  await act(async () => {
    screen.unmount();
  });
});

test('setup can return to welcome and clears the code', async () => {
  await mount();
  expect(labels()).toContain('Welcome to SiteTrace Station');
  await press('Set up this station');
  await enter('A1');
  await press('Back to welcome');
  expect(labels()).toContain('Welcome to SiteTrace Station');
  await press('Set up this station');
  expect(input().value).toBe('');
});

test('empty, malformed and incorrect codes allow retry before a valid code', async () => {
  await mount();
  await press('Set up this station');
  for (const code of ['', 'A1', 'HX79KR7', 'HX79K!']) {
    await enter(code);
    await press('Pair station');
    expect(labels()).toContain(
      'Enter all 6 letters or digits from your station code.',
    );
  }
  await enter('ABC123');
  await press('Pair station');
  expect(labels()).toContain(
    'Incorrect pairing code. Check the code and try again.',
  );
  expect(labels()).not.toContain('Assigned tasks');
  expect(db.setItem).not.toHaveBeenCalled();
  await enter('hx79kr');
  expect(input().value).toBe('HX79KR');
  expect(labels()).not.toContain(
    'Incorrect pairing code. Check the code and try again.',
  );
  await press('Pair station');
  expect(db.setItem).toHaveBeenCalledWith('demo.station.v1', 'receiving-01');
  expect(labels()).toEqual(
    expect.arrayContaining([
      'Assigned tasks',
      'Receiving 01',
      'Dock A',
      'SHP-1842',
      'Photo required',
    ]),
  );
});

test('keyboard Done accepts pasted whitespace and prevents duplicate writes', async () => {
  await mount();
  await press('Set up this station');
  await enter(' hx79kr ');
  await act(async () => {
    const submit = input().onSubmitEditing;
    await Promise.all([submit(), submit()]);
  });
  expect(db.setItem).toHaveBeenCalledTimes(1);
  expect(labels()).toContain('Assigned tasks');
});

test('saved demo station skips pairing on restart', async () => {
  db.getItem.mockResolvedValueOnce('receiving-01');
  await mount();
  expect(labels()).toContain('SHP-1842');
  expect(labels()).not.toContain('Welcome to SiteTrace Station');
});

test('storage read can be retried and unknown IDs never open tasks', async () => {
  db.getItem
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce('different-id');
  await mount();
  expect(labels()).toContain('Could not read the saved station.');
  await press('Try again');
  expect(labels()).toContain('Welcome to SiteTrace Station');
});

test('failed save stays on setup until a successful retry', async () => {
  db.setItem.mockRejectedValueOnce(new Error());
  await mount();
  await press('Set up this station');
  await enter('HX79KR');
  await press('Pair station');
  expect(labels()).toContain('Could not save this station. Please try again.');
  expect(labels()).not.toContain('Assigned tasks');
  await press('Pair station');
  expect(labels()).toContain('Assigned tasks');
});

test('another station does not receive the sample shipment', async () => {
  const tasks = tasksForStation('different-id');
  expect(tasks).toEqual([]);
  await mount(<AssignedTasksScreen station={station} tasks={tasks} />);
  expect(labels()).toContain('Waiting for an assignment');
  expect(labels()).not.toContain('SHP-1842');
});
