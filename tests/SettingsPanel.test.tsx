// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SettingsPanel } from '@/components/SettingsPanel';
import { DEFAULT_SETTINGS, type Settings } from '@/lib/settings';

let saved: Settings;
function Harness() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  return <SettingsPanel settings={settings} onChange={(s) => { saved = s; setSettings(s); }} />;
}

describe('SettingsPanel', () => {
  it('lets the busy threshold be emptied and retyped', () => {
    saved = DEFAULT_SETTINGS;
    render(<Harness />);
    const input = screen.getByLabelText('붐빔 기준(명)') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(saved.busyThreshold).toBe(10);
    fireEvent.change(input, { target: { value: '15' } });
    expect(input.value).toBe('15');
    expect(saved.busyThreshold).toBe(15);
  });

  it('goes back to the saved number when left empty', () => {
    render(<Harness />);
    const input = screen.getByLabelText('붐빔 기준(명)') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('10');
  });
});
