/** Which build this is: set per EAS build profile (see eas.json). */
export type AppVariant = 'development' | 'staging' | 'production';

const raw = process.env.EXPO_PUBLIC_APP_VARIANT;
export const APP_VARIANT: AppVariant =
  raw === 'staging' || raw === 'production' ? raw : 'development';
