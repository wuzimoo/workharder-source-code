import { systemPreferences } from 'electron';
import type { AppPermissionsStatus } from '../../shared/types';

export function getPermissionsStatus(): AppPermissionsStatus {
  const screenRecording = systemPreferences.getMediaAccessStatus('screen');
  const accessibilityTrusted = systemPreferences.isTrustedAccessibilityClient(false);

  return {
    screenRecording,
    accessibilityTrusted
  };
}
