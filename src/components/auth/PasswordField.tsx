import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { ExaloTextInput } from '@/components/ui/TextInputField';
import { colors, fonts } from '@/theme';

type PasswordFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  errorText?: string;
  placeholder?: string;
  textContentType?: 'password' | 'newPassword';
  onSubmitEditing?: () => void;
};

/** Password entry with a show/hide control inside the single Exalo field boundary. */
export function PasswordField({
  label,
  value,
  onChangeText,
  errorText,
  placeholder = 'Password',
  textContentType = 'password',
  onSubmitEditing,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <ExaloTextInput
      label={label}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={textContentType === 'newPassword' ? 'password-new' : 'password'}
      textContentType={textContentType}
      errorText={errorText}
      returnKeyType="done"
      onSubmitEditing={onSubmitEditing}
      accessibilityLabel={label}
      rightAccessory={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? `Hide ${label}` : `Show ${label}`}
          onPress={() => setVisible((current) => !current)}
          hitSlop={8}
        >
          <Text
            style={{
              fontFamily: fonts.display,
              fontSize: 13,
              fontWeight: '700',
              color: colors.textSecondary,
            }}
          >
            {visible ? 'Hide' : 'Show'}
          </Text>
        </Pressable>
      }
    />
  );
}
