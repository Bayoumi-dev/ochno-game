/**
 * Pictures of the fighters, cut from their character sheets: full figures and expression heads.
 */
export type FighterName = 'dudu' | 'bubu';
export type Face =
  'neutral' | 'happy' | 'excited' | 'laughing' | 'surprised' | 'sad' | 'angry' | 'sleepy';

/** Who plays the two parts: the heavy one (`dudu`) and the quick one (`bubu`). */
export type Cast = 'bears' | 'cats';

export const FRONT: Record<Cast, Record<FighterName, number>> = {
  bears: {
    dudu: require('../../../assets/fight/dudu_front.png') as number,
    bubu: require('../../../assets/fight/bubu_front.png') as number,
  },
  cats: {
    dudu: require('../../../assets/fight/cat_front.png') as number,
    bubu: require('../../../assets/fight/caty_front.png') as number,
  },
};

export const FACES: Record<Cast, Record<FighterName, Record<Face, number>>> = {
  bears: {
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
  },
  cats: {
    dudu: {
      neutral: require('../../../assets/fight/cat_face_neutral.png') as number,
      happy: require('../../../assets/fight/cat_face_happy.png') as number,
      excited: require('../../../assets/fight/cat_face_excited.png') as number,
      laughing: require('../../../assets/fight/cat_face_laughing.png') as number,
      surprised: require('../../../assets/fight/cat_face_surprised.png') as number,
      sad: require('../../../assets/fight/cat_face_sad.png') as number,
      angry: require('../../../assets/fight/cat_face_angry.png') as number,
      sleepy: require('../../../assets/fight/cat_face_sleepy.png') as number,
    },
    bubu: {
      neutral: require('../../../assets/fight/caty_face_neutral.png') as number,
      happy: require('../../../assets/fight/caty_face_happy.png') as number,
      excited: require('../../../assets/fight/caty_face_excited.png') as number,
      laughing: require('../../../assets/fight/caty_face_laughing.png') as number,
      surprised: require('../../../assets/fight/caty_face_surprised.png') as number,
      sad: require('../../../assets/fight/caty_face_sad.png') as number,
      angry: require('../../../assets/fight/caty_face_angry.png') as number,
      sleepy: require('../../../assets/fight/caty_face_sleepy.png') as number,
    },
  },
};

export const FIGHTER_INFO: Record<
  Cast,
  Record<FighterName, { name: string; strength: string; card: string; dark: boolean }>
> = {
  bears: {
    dudu: { name: 'Dudu', strength: 'Heavy hitter', card: '#E7B48C', dark: true },
    bubu: { name: 'Bubu', strength: 'Quick on its feet', card: '#2A2C36', dark: false },
  },
  cats: {
    dudu: { name: 'Cat', strength: 'Heavy hitter', card: '#BFE3DF', dark: true },
    bubu: { name: 'Caty', strength: 'Quick on its feet', card: '#F7B9C4', dark: true },
  },
};
