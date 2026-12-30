import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { refusal, refusalShown, signInWithPassword } from '@/lib/data/sign-in';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { StandalonePage } from './standalone-page';

export function PasswordSignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const signIn = useMutation({
    meta: refusalShown,
    mutationFn: signInWithPassword,
  });

  return (
    <StandalonePage>
      <h1 className='text-xl font-semibold tracking-tight'>Sign in to Lab</h1>
      <form
        className='w-full text-left'
        onSubmit={(event) => {
          event.preventDefault();
          signIn.mutate({ email: email.trim(), password });
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor='sign-in-email'>Email</FieldLabel>
            <Input
              autoComplete='username'
              id='sign-in-email'
              onChange={(event) => setEmail(event.target.value)}
              type='email'
              value={email}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor='sign-in-password'>Password</FieldLabel>
            <Input
              autoComplete='current-password'
              id='sign-in-password'
              onChange={(event) => setPassword(event.target.value)}
              type='password'
              value={password}
            />
            <FieldError>{refusal(signIn.error)}</FieldError>
          </Field>
          <Button
            className='h-11 w-full rounded-xl'
            disabled={!email.trim() || !password || signIn.isPending}
            type='submit'
          >
            Sign in
          </Button>
          <FieldDescription>
            Forgot your password, or don’t have one yet? Ask the admin for a
            sign-in link.
          </FieldDescription>
        </FieldGroup>
      </form>
    </StandalonePage>
  );
}
