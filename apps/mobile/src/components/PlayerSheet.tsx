import { REPORT_REASONS, type ReportReason } from '@ochno/protocol';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { useAccount } from '@/game/account';
import { api, ApiError } from '@/net/api';

export type SheetPlayer = { id: string; name: string };

type Props = {
  /** The person tapped, or null when closed. */
  player: SheetPlayer | null;
  tableCode: string;
  onClose: () => void;
};

const REASON_TEXT: Record<ReportReason, string> = {
  cheating: 'Cheating or exploiting the game',
  offensiveName: 'Offensive name',
  abusiveReactions: 'Spamming or abusive reactions',
  other: 'Something else',
};

/** Block or report another player. */
export function PlayerSheet({ player, tableCode, onClose }: Props) {
  const blocked = useAccount((s) => (player ? s.blockedIds.has(player.id) : false));
  const [step, setStep] = useState<'menu' | 'report' | 'done'>('menu');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const close = () => {
    setStep('menu');
    setNote(null);
    onClose();
  };

  const run = async (what: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setNote(null);
    try {
      await what();
      setNote(done);
      setStep('done');
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const toggleBlock = () => {
    if (!player) return;
    const account = useAccount.getState();
    void run(
      () => (blocked ? account.unblock(player.id) : account.block(player.id, player.name)),
      blocked
        ? `${player.name} is unblocked.`
        : `${player.name} is blocked. You won't be seated with them again, and you won't see their reactions.`,
    );
  };

  const report = (reason: ReportReason) => {
    if (!player) return;
    void run(
      () => api.report({ playerId: player.id, name: player.name, tableCode, reason }),
      'Thanks. Someone will review this table.',
    );
  };

  return (
    <Modal
      visible={player !== null}
      transparent
      animationType="slide"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Text style={styles.title} accessibilityRole="header">
          {player?.name}
        </Text>

        {step === 'menu' && (
          <>
            <Button
              label={blocked ? `Unblock ${player?.name ?? ''}` : `Block ${player?.name ?? ''}`}
              variant="secondary"
              onPress={toggleBlock}
              busy={busy}
              style={styles.raised}
            />
            <Button
              label="Report"
              variant="secondary"
              onPress={() => setStep('report')}
              style={styles.raised}
            />
          </>
        )}

        {step === 'report' && (
          <>
            <Text style={styles.help}>What happened?</Text>
            {REPORT_REASONS.map((reason) => (
              <Pressable
                key={reason}
                onPress={() => report(reason)}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [styles.reason, pressed && styles.pressed]}
              >
                <Text style={styles.reasonText}>{REASON_TEXT[reason]}</Text>
              </Pressable>
            ))}
          </>
        )}

        {note && (
          <Text
            style={[styles.help, step !== 'done' && styles.error]}
            accessibilityLiveRegion="polite"
          >
            {note}
          </Text>
        )}

        <Button label={step === 'done' ? 'Done' : 'Cancel'} onPress={close} style={styles.close} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(8, 8, 12, 0.7)' },
  sheet: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: color.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: space.lg,
    paddingBottom: space.xl + space.md,
    gap: space.sm,
  },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 24, marginBottom: space.sm },
  help: { color: color.textMuted, fontFamily: font.ui, fontSize: 15, marginVertical: space.xs },
  error: { color: color.ember },
  reason: {
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surfaceRaised,
  },
  pressed: { opacity: 0.75 },
  reasonText: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  close: { marginTop: space.md },
  raised: { backgroundColor: color.surfaceRaised },
});
