import { CARD_ASPECT } from '@/design/tokens';

/**
 * Every card dimension is a ratio of the card width, taken from the approved card sheet
 * (a 118 dp wide card), so cards look identical from a fanned hand to the full-size gallery.
 */
export type CardMetrics = ReturnType<typeof cardMetrics>;

export function cardMetrics(width: number) {
  const height = width * CARD_ASPECT;
  const border = width * 0.034;
  const outerRadius = width * 0.11;
  return {
    width,
    height,
    /** The light rim. */
    border,
    outerRadius,
    /** Radius of the coloured body inside the rim. */
    innerRadius: Math.max(0, outerRadius - border),
    /** Hard drop shadow distance. */
    shadowOffset: Math.max(1, width * 0.025),

    /** Top-left index, measured from inside the rim. */
    indexLeft: width * 0.068,
    indexTop: width * 0.051,
    indexFontSize: width * 0.205,
    /** "+2", "+4": two characters must still fit the visible strip of an overlapped card. */
    indexFontSizeWide: width * 0.16,
    indexSkipSize: width * 0.23,
    indexReverseSize: width * 0.245,

    /** The centre group sits a little below the middle. */
    centerOffset: width * 0.085,
    shapeSize: width * 0.73,
    centerFontSize: width * 0.46,
    centerFontSizeWide: width * 0.34,
    centerSkipSize: width * 0.39,
    centerReverseSize: width * 0.425,
    /** Pushes the content into the wide part of the Ember triangle. */
    triangleLift: width * 0.15,
    /** Icons and "+2" on the triangle are drawn this much smaller so they fit its sides. */
    triangleShrink: 0.8,

    wheelSize: width * 0.66,
    wheelDrawFourSize: width * 0.71,
    drawFourFontSize: width * 0.205,

    wordmarkFontSize: width * 0.18,
    backShapeSize: width * 0.095,
    backShapeGap: width * 0.034,
    backGap: width * 0.068,
  };
}
