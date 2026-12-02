// Single place that knows the icon library. @expo/vector-icons is slated for deprecation;
// swap the implementation here when migrating.
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

export type IconName = ComponentProps<typeof Ionicons>['name'];
type IconColor = ComponentProps<typeof Ionicons>['color'];

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: IconColor }) {
  return <Ionicons name={name} size={size} color={color} />;
}
