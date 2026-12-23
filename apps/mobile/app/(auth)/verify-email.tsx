import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { OTP_RESEND_COOLDOWN_SECONDS } from '@hisabsetu/constants';
import { verifyEmailSchema } from '@hisabsetu/validation';
import type { z } from 'zod';
import { mobileAuthApi } from '@/services/authApi';

type VerifyForm = z.infer<typeof verifyEmailSchema>;

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [serverError, setServerError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<VerifyForm>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { email: params.email ?? '', otp: '' },
  });

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const onSubmit = async (values: VerifyForm) => {
    setServerError(null);
    try {
      await mobileAuthApi.verifyEmail(values);
      router.replace('/(auth)/login');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  const handleResend = async () => {
    setServerError(null);
    try {
      await mobileAuthApi.resendVerification({ email: getValues('email') });
      setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Resend failed');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text variant="headlineMedium" style={styles.title}>
        Verify Your Email
      </Text>
      <Text variant="bodyMedium" style={styles.subtitle}>
        Enter the 6-digit OTP sent to your email.
      </Text>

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

      <Controller
        control={control}
        name="otp"
        render={({ field: { onChange, onBlur, value } }) => (
          <TextInput
            label="6-Digit OTP"
            mode="outlined"
            keyboardType="number-pad"
            maxLength={6}
            value={value}
            onBlur={onBlur}
            onChangeText={onChange}
            style={styles.input}
          />
        )}
      />
      {errors.otp && <HelperText type="error">{errors.otp.message}</HelperText>}

      <Button
        mode="contained"
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
        disabled={isSubmitting}
        style={styles.button}
      >
        Verify Email
      </Button>

      <Button mode="text" disabled={cooldown > 0} onPress={handleResend} style={styles.resend}>
        {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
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
  resend: { marginTop: 12 },
});
