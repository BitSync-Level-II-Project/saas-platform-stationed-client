import { NativeModules, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import App from '../App';
import { api } from '../src/station/api';
import { HttpError } from '../src/station/contract';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.setTimeout(60000);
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
