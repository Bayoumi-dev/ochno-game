/**
 * Dudu and Bubu pictures, cut from the character sheet: full figures and expression heads.
 */
export type FighterName = 'dudu' | 'bubu';
export type Face =
  'neutral' | 'happy' | 'excited' | 'laughing' | 'surprised' | 'sad' | 'angry' | 'sleepy';

export const FRONT: Record<FighterName, number> = {
  dudu: require('../../../assets/fight/dudu_front.png') as number,
  bubu: require('../../../assets/fight/bubu_front.png') as number,
};

export const FACES: Record<FighterName, Record<Face, number>> = {
  dudu: {
    neutral: require('../../../assets/fight/dudu_face_neutral.png') as number,
    happy: require('../../../assets/fight/dudu_face_happy.png') as number,
    excited: require('../../../assets/fight/dudu_face_excited.png') as number,
    laughing: require('../../../assets/fight/dudu_face_laughing.png') as number,
    surprised: require('../../../assets/fight/dudu_face_surprised.png') as number,
    sad: require('../../../assets/fight/dudu_face_sad.png') as number,
    angry: require('../../../assets/fight/dudu_face_angry.png') as number,
    sleepy: require('../../../assets/fight/dudu_face_sleepy.png') as number,
  },
  bubu: {
    neutral: require('../../../assets/fight/bubu_face_neutral.png') as number,
    happy: require('../../../assets/fight/bubu_face_happy.png') as number,
    excited: require('../../../assets/fight/bubu_face_excited.png') as number,
    laughing: require('../../../assets/fight/bubu_face_laughing.png') as number,
    surprised: require('../../../assets/fight/bubu_face_surprised.png') as number,
    sad: require('../../../assets/fight/bubu_face_sad.png') as number,
    angry: require('../../../assets/fight/bubu_face_angry.png') as number,
    sleepy: require('../../../assets/fight/bubu_face_sleepy.png') as number,
  },
};

export const FIGHTER_INFO: Record<FighterName, { name: string; strength: string; tint: string }> = {
  dudu: { name: 'Dudu', strength: 'Heavy hitter', tint: '#E7B48C' },
  bubu: { name: 'Bubu', strength: 'Quick on its feet', tint: '#F4F1EA' },
};
