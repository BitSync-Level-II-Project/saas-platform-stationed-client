import React from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import App from '../App';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.setTimeout(60000);

test('Welcome opens setup, validates the code format and returns to Welcome', async () => {
  let screen!: ReactTestRenderer;
  await act(() => {
    screen = create(<App />);
  });
  const labels = () =>
    screen.root.findAllByType(Text).map(item => item.props.children);
  const pressButton = async () => {
    await act(() => {
      const button = screen.root.findAllByProps({
        accessibilityRole: 'button',
      })[0];
      button.props.onPress();
    });
  };

  expect(labels()).toContain('Welcome to SiteTrace Station');
  await pressButton();
  const input = screen.root.findAllByProps({
    accessibilityLabel: 'Station pairing code',
  })[0];
  await act(() => {
    input.props.onChangeText('A1');
    input.props.onBlur();
  });
  expect(labels()).toContain(
    'Enter all 6 letters or digits from your station code.',
  );
  await act(() => {
    input.props.onChangeText('abc123');
  });
  expect(input.props.value).toBe('ABC123');
  expect(labels()).toContain(
    'Use the code issued for this station in SiteTrace.',
  );
  await pressButton();
  expect(labels()).toContain('Welcome to SiteTrace Station');
  await act(() => {
    screen.unmount();
  });
});
