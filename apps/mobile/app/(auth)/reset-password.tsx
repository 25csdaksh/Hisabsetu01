import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema } from '@hisabsetu/validation';
import type { z } from 'zod';
import { mobileAuthApi } from '@/services/authApi';

type ResetForm = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token: params.token ?? '', password: '', confirmPassword: '' },
  });

  const onSubmit = async (values: ResetForm) => {
    setServerError(null);
    try {
      await mobileAuthApi.resetPassword(values);
      router.replace('/(auth)/login');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text variant="headlineMedium" style={styles.title}>
        Reset Password
      </Text>
      <Text variant="bodyMedium" style={styles.subtitle}>
        Enter your reset token and choose a strong new password.
      </Text>

      {serverError && <HelperText type="error">{serverError}</HelperText>}

      <Controller
        control={control}
        name="token"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextInput
            label="Reset Token"
            mode="outlined"
            value={value}
            onBlur={onBlur}
            onChangeText={onChange}
            style={styles.input}
          />
        )}
      />
      {errors.token && <HelperText type="error">{errors.token.message}</HelperText>}

      <Controller
        control={control}
        name="password"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextInput
            label="New Password"
            mode="outlined"
            secureTextEntry
            value={value}
            onBlur={onBlur}
            onChangeText={onChange}
            style={styles.input}
          />
        )}
      />
      {errors.password && <HelperText type="error">{errors.password.message}</HelperText>}

      <Controller
        control={control}
        name="confirmPassword"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextInput
            label="Confirm New Password"
            mode="outlined"
            secureTextEntry
            value={value ?? ''}
            onBlur={onBlur}
            onChangeText={onChange}
            style={styles.input}
          />
        )}
      />
      {errors.confirmPassword && (
        <HelperText type="error">{errors.confirmPassword.message}</HelperText>
      )}

      <Button
        mode="contained"
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
        disabled={isSubmitting}
        style={styles.button}
      >
        Reset Password
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, backgroundColor: '#FAFAF9' },
  title: { color: '#111827', fontWeight: '700' },
  subtitle: { color: '#6B7280', marginBottom: 20 },
  input: { marginBottom: 8, backgroundColor: '#FFFFFF' },
  button: { marginTop: 12, backgroundColor: '#065F46' },
});
