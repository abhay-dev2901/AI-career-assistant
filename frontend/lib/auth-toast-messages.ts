export type AuthFlow = 'login' | 'signup'

export type AuthToastMessage = {
  title: string
  description?: string
  variant?: 'destructive' | 'default'
}

const GENERIC: AuthToastMessage = {
  title: 'Something went wrong',
  description: 'Please try again.',
  variant: 'destructive',
}

export function getAuthToastMessage(rawMessage: string, flow: AuthFlow): AuthToastMessage {
  const msg = (rawMessage || '').trim().toLowerCase()

  if (!msg) return GENERIC

  // Backend auth error messages (friendly but we still normalize here).
  if (msg.includes('invalid credentials')) {
    return {
      title: 'Incorrect password',
      description:
        flow === 'login'
          ? 'Please double-check your email and password, then try again.'
          : 'Please sign in with the correct credentials.',
      variant: 'destructive',
    }
  }

  if (msg.includes('email already registered')) {
    return {
      title: 'Email already in use',
      description: 'Try signing in instead.',
      variant: 'destructive',
    }
  }

  if (msg.includes('passwords do not match')) {
    return {
      title: 'Passwords do not match',
      description: 'Please re-enter the same password in both fields.',
      variant: 'destructive',
    }
  }

  if (msg.includes('password must be at least 6 characters') || msg.includes('at least 6 characters')) {
    return {
      title: 'Password is too short',
      description: 'Use at least 6 characters.',
      variant: 'destructive',
    }
  }

  if (msg.includes('please provide all required fields')) {
    return {
      title: 'Missing required information',
      description: 'Please fill in all required fields.',
      variant: 'destructive',
    }
  }

  if (msg.includes('please provide email and password')) {
    return {
      title: 'Email and password are required',
      description: 'Please enter your email and password.',
      variant: 'destructive',
    }
  }

  if (msg.includes('login failed') || msg.includes('signup failed')) {
    return GENERIC
  }

  // Never show raw backend/internal error details to the user.
  return GENERIC
}

