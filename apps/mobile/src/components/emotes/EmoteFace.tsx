import type { Emote } from '@ochno/protocol';
import { Image } from 'expo-image';
import { SvgXml } from 'react-native-svg';

import { motionReduced } from '@/feel/flights';

import { EMOTE_XML } from './emotes.generated';

/** Each reaction acting it out, once every 2.2 seconds (made by scripts/emotes). */
const ACTING: Record<Emote, number> = {
  laugh: require('../../../assets/emotes/laugh.webp') as number,
  love: require('../../../assets/emotes/love.webp') as number,
  wow: require('../../../assets/emotes/wow.webp') as number,
  cry: require('../../../assets/emotes/cry.webp') as number,
  angry: require('../../../assets/emotes/angry.webp') as number,
  clap: require('../../../assets/emotes/clap.webp') as number,
  fire: require('../../../assets/emotes/fire.webp') as number,
  cool: require('../../../assets/emotes/cool.webp') as number,
};

/** One of the club's reactions, still or acting it out with its face. */
export function EmoteFace({
  emote,
  size,
  acting = false,
}: {
  emote: Emote;
  size: number;
  acting?: boolean;
}) {
  if (!acting || motionReduced()) {
    return <SvgXml xml={EMOTE_XML[emote]} width={size} height={size} />;
  }
  return (
    <Image
      source={ACTING[emote]}
      style={{ width: size, height: size }}
      contentFit="contain"
      // Read afresh each time, so it always starts from the beginning.
      cachePolicy="none"
      accessible={false}
    />
  );
}
