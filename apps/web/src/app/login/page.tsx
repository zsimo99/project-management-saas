import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = {
  title: 'Sign in | Project Management',
};

export default function LoginPage() {
  return <AuthForm mode="login" />;
}

