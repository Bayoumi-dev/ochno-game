import { Text } from 'react-native';

import { font } from '@/design/tokens';

/** Heavy card numeral ("7", "+2", "W"), tightly boxed so it centres on the shapes. */
export function CardText({
  children,
  size,
  color,
}: {
  children: string;
  size: number;
  color: string;
}) {
  return (
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      style={{
        fontFamily: font.display,
        fontSize: size,
        lineHeight: size * 1.12,
        color,
        // Pull "+2" / "+4" together so they fit the strip of an overlapped card.
        letterSpacing: children.length > 1 ? -size * 0.05 : 0,
        includeFontPadding: false,
        textAlign: 'center',
      }}
    >
      {children}
    </Text>
  );
}
