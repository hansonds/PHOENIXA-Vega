import React from 'react';
import { Text as RNText, TextProps } from 'react-native';
import { translateShown } from '../i18n';

/** Joins plain words and numbers inside a Text ("Season ", 2) into one line, to look up as a whole */
function plain(children: React.ReactNode): string | null {
  if (typeof children === 'string') return children;
  if (Array.isArray(children) && children.length && children.every(c => typeof c === 'string' || typeof c === 'number')) {
    return children.join('');
  }
  return null;
}

/** The app's Text: shows its words in the language chosen in Settings (raw = shown exactly as given, e.g. titles) */
export const Text = React.forwardRef<RNText, TextProps & { raw?: boolean }>(({ children, raw, ...rest }, ref) => {
  const s = raw ? null : plain(children);
  return (
    <RNText ref={ref} {...rest}>
      {s !== null ? translateShown(s) : children}
    </RNText>
  );
});
Text.displayName = 'Text';
