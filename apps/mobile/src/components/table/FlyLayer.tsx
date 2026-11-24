import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Card } from '@/components/card';
import { CARD_ASPECT } from '@/design/tokens';
import { FLIGHT_MS } from '@/feel/choreography';
import { useFlights, type Flight } from '@/feel/flights';

type Origin = { x: number; y: number };

/**
 * Cards in the air, drawn over the whole table. Positions are in window coordinates,
 * so the layer measures where it sits itself.
 */
export function FlyLayer() {
  const flights = useFlights((s) => s.flights);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const ref = useRef<ComponentRef<typeof View>>(null);

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      ref={ref}
      onLayout={() => ref.current?.measureInWindow((x, y) => setOrigin({ x, y }))}
    >
      {origin && flights.map((f) => <FlyingCard key={f.id} flight={f} origin={origin} />)}
    </View>
  );
}

function FlyingCard({ flight, origin }: { flight: Flight; origin: Origin }) {
  const land = useFlights((s) => s.land);
  const progress = useSharedValue(0);
  const { from, to, delay, id, hold } = flight;
  const width = to.width;
  const height = width * CARD_ASPECT;

  useEffect(() => {
    progress.set(
      withDelay(
        delay,
        withTiming(1, { duration: FLIGHT_MS, easing: Easing.out(Easing.cubic) }, (done) => {
          if (done && !hold) scheduleOnRN(land, id);
        }),
      ),
    );
  }, [progress, delay, id, hold, land]);

  const style = useAnimatedStyle(() => {
    const v = progress.get();
    const cx = from.x + from.width / 2 + (to.x + to.width / 2 - (from.x + from.width / 2)) * v;
    const cy = from.y + from.height / 2 + (to.y + to.height / 2 - (from.y + from.height / 2)) * v;
    const w = from.width + (to.width - from.width) * v;
    // A little lift and spin on the way, like a card tossed onto the table.
    const lift = Math.sin(Math.PI * v) * 24;
    return {
      opacity: v === 0 ? 0 : 1,
      transform: [
        { translateX: cx - origin.x - width / 2 },
        { translateY: cy - origin.y - height / 2 - lift },
        { scale: w / width },
        { rotate: `${(1 - v) * -14}deg` },
      ],
    };
  });

  return (
    <Animated.View style={[styles.card, { width, height }, style]}>
      <Card card={flight.card ?? undefined} width={width} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: 0, top: 0 },
});
