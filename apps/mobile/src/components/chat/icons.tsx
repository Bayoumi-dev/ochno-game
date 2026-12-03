import Svg, { Path } from 'react-native-svg';

export function ChatIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path
        d="M4 5h16v11H10l-4.5 4V16H4z"
        fill="none"
        stroke="#F6F5EC"
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CloseIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path d="M6 6l12 12M18 6L6 18" stroke="#F6F5EC" strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}

export function SendIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path d="M3 11.2L20.5 3.5 14 21l-3.2-7z" fill="#2A1C00" />
    </Svg>
  );
}
