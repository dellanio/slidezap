export function operatorToken(
  jose: Pick<typeof import('jose'), 'importPKCS8' | 'SignJWT'>,
  account: { client_email: string; private_key: string },
  origin: string,
  roomId: string,
): Promise<string>;
