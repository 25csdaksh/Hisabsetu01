import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { Link } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema } from '@hisabsetu/validation';
import type { z } from 'zod';
import { mobileAuthApi } from '@/services/authApi';

type ForgotForm = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordScreen() {
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotForm>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotForm) => {
    setServerError(null);
    try {
      await mobileAuthApi.forgotPassword(values);
      setSent(true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Request failed');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text variant="headlineMedium" style={styles.title}>
        Forgot Password
      </Text>
      <Text variant="bodyMedium" style={styles.subtitle}>
        Enter your email to receive a password reset link.
      </Text>

      {sent ? (
        <Text variant="bodyMedium" style={styles.success}>
          If an account exists for that email, a reset link has been sent.
        </Text>
      ) : (
        <>
          {serverError && <HelperText type="error">{serverError}</HelperText>}
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextInput
                label="Email"
                mode="outlined"
                keyboardType="email-address"
                autoCapitalize="none"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                style={styles.input}
              />
            )}
          />
          {errors.email && <HelperText type="error">{errors.email.message}</HelperText>}

          <Button
            mode="contained"
            onPress={handleSubmit(onSubmit)}
            loading={isSubmitting}
            disabled={isSubmitting}
            style={styles.button}
          >
            Send Reset Link
          </Button>
        </>
      )}

      <Link href="/(auth)/login" style={styles.link}>
        Back to Sign In
      </Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, backgroundColor: '#FAFAF9' },
  title: { color: '#111827', fontWeight: '700' },
  subtitle: { color: '#6B7280', marginBottom: 20 },
  input: { marginBottom: 8, backgroundColor: '#FFFFFF' },
  button: { marginTop: 12, backgroundColor: '#065F46' },
  success: { color: '#065F46', marginBottom: 16 },
  link: { marginTop: 20, textAlign: 'center', color: '#065F46', fontWeight: '600' },
});
