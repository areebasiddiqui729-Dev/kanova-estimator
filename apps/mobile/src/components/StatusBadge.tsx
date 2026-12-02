import { StyleSheet, Text } from 'react-native';
import type { QuoteStatus } from '../lib/quotes';

const STYLES: Record<QuoteStatus, { label: string; bg: string; fg: string }> = {
  draft: { label: 'Draft', bg: '#E8EDF1', fg: '#3E4C59' },
  sent: { label: 'Sent', bg: '#E1EFF7', fg: '#0B6E99' },
  accepted: { label: 'Accepted', bg: '#DCEFE3', fg: '#1D6B3A' },
  declined: { label: 'Declined', bg: '#F6E1DF', fg: '#B3261E' },
};

export function StatusBadge({ status }: { status: QuoteStatus }) {
  const s = STYLES[status];
  return <Text style={[styles.badge, { backgroundColor: s.bg, color: s.fg }]}>{s.label}</Text>;
}

const styles = StyleSheet.create({
  badge: { fontSize: 12, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
});
