export const SIGN_IN_REFUSALS = {
  not_allowed:
    'This account isn’t invited to Lab. Ask the admin for an invite.',
  removed:
    'You’re no longer part of Lab. Ask the admin if you want to come back.',
  suspended: 'Your access to Lab is suspended. Ask the admin to restore it.',
};

export type SignInRefusal = keyof typeof SIGN_IN_REFUSALS;
