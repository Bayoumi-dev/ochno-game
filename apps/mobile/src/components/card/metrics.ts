import { CARD_ASPECT } from '@/design/tokens';

/**
 * Every card dimension is a ratio of the card width, measured from the design PDF,
 * so cards look identical from a tiny fanned hand to the full-size gallery.
 */
export type CardMetrics = ReturnType<typeof cardMetrics>;

export function cardMetrics(width: number) {
  const height = width * CARD_ASPECT;
  const bezel = width * 0.035;
  const bandHeight = width * 0.17;
  const faceWidth = width - bezel * 2;
  const faceHeight = height - bezel * 2 - bandHeight;
  return {
    width,
    height,
    bezel,
    outerRadius: width * 0.1,
    innerRadius: width * 0.072,
    bandHeight,
    faceWidth,
    faceHeight,
    indexInset: width * 0.075,
    indexFontSize: width * 0.17,
    indexShapeSize: width * 0.1,
    centerFontSize: width * 0.5,
    centerIconSize: width * 0.5,
    glyphShadowOffset: width * 0.035,
    bandFontSize: width * 0.062,
    bandLetterSpacing: width * 0.012,
  };
}
