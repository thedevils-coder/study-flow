import { Redirect } from 'expo-router';

export default function RecoverRemoved() {
  return <Redirect href="/(auth)/sign-in" />;
}
