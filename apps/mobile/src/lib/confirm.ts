import { Alert } from 'react-native';

/** Asks before a destructive action. Phone: the native alert with Cancel / <actionLabel>. Web: see confirm.web.ts. */
export function confirmDestructive(title: string, message: string, actionLabel: string, onConfirm: () => unknown): void {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: actionLabel, style: 'destructive', onPress: onConfirm },
  ]);
}
