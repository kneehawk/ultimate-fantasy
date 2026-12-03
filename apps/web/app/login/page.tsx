import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { signInAction } from '@/lib/actions';

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = '/' } = await searchParams;
  return (
    <main style={{ maxWidth: 420 }}>
      <h1>Sign in</h1>
      <div className="card">
        <ActionForm action={signInAction} submit="Sign in" pending="Signing in…">
          <input type="hidden" name="next" value={next} />
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        </ActionForm>
      </div>
      <p className="muted">New here? <Link href={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link></p>
    </main>
  );
}
