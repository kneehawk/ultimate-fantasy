import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { signUpAction } from '@/lib/actions';

export default async function Signup({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = '/' } = await searchParams;
  return (
    <main style={{ maxWidth: 420 }}>
      <h1>Create an account</h1>
      <div className="card">
        <ActionForm action={signUpAction} submit="Create account" pending="Creating…">
          <input type="hidden" name="next" value={next} />
          <label>Your name<input name="displayName" autoComplete="nickname" maxLength={40} required /></label>
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password (8+ characters)<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
        </ActionForm>
      </div>
      <p className="muted">Already have one? <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link></p>
    </main>
  );
}
