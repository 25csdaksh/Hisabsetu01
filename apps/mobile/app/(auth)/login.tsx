import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { Link, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@hisabsetu/validation';
import type { z } from 'zod';
import { useMobileAuth } from '@/context/AuthContext';
import { MobileApiError } from '@/services/apiClient';
import { mobileAuthApi } from '@/services/authApi';

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginScreen() {
  const router = useRouter();
  const { signInWithTokens } = useMobileAuth();
  const [hidePassword, setHidePassword] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginForm) => {
    setServerError(null);
    try {
      const res = await mobileAuthApi.login(values);
      await signInWithTokens(res.user, res.accessToken, res.refreshToken);
      router.replace('/');
    } catch (err) {
      if (err instanceof MobileApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        router.push({ pathname: '/(auth)/verify-email', params: { email: getValues('email') } });
        return;
      }
      setServerError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text variant="headlineMedium" style={styles.title}>
          Sign in to HisabSetu
        </Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          Your Money. Your Hisab. Your Control.
        </Text>

        {serverError && (
          <HelperText type="error" visible style={styles.serverError}>
            {serverError}
          </HelperText>
        )}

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
              error={Boolean(errors.email)}
              style={styles.input}
            />
          )}
        />
        {errors.email && <HelperText type="error">{errors.email.message}</HelperText>}

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextInput
              label="Password"
              mode="outlined"
              secureTextEntry={hidePassword}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={Boolean(errors.password)}
              right={
                <TextInput.Icon
                  icon={hidePassword ? 'eye' : 'eye-off'}
                  onPress={() => setHidePassword((p) => !p)}
                />
              }
              style={styles.input}
            />
          )}
        />
        {errors.password && <HelperText type="error">{errors.password.message}</HelperText>}

        <Button
          mode="contained"
          onPress={handleSubmit(onSubmit)}
          loading={isSubmitting}
          disabled={isSubmitting}
          style={styles.button}
        >
          Sign In
        </Button>

        <View style={styles.links}>
          <Link href="/(auth)/forgot-password" style={styles.link}>
            Forgot password?
          </Link>
          <Link href="/(auth)/register" style={styles.link}>
            Create account
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAFAF9' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  title: { color: '#111827', fontWeight: '700' },
  subtitle: { color: '#6B7280', marginBottom: 20 },
  input: { marginBottom: 8, backgroundColor: '#FFFFFF' },
  button: { marginTop: 12, backgroundColor: '#065F46' },
  serverError: { marginBottom: 8 },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  link: { color: '#065F46', fontWeight: '600' },
});
