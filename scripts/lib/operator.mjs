// The token the Worker takes as the operator's: signed with the service account key, good for
// one room and for two minutes. `jose` is handed in, so this file imports nothing.
export async function operatorToken({ importPKCS8, SignJWT }, account, origin, roomId) {
  return new SignJWT({ room: roomId })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(account.client_email)
    .setAudience(`${origin}/api/admin`)
    .setIssuedAt()
    .setExpirationTime('2m')
    .sign(await importPKCS8(account.private_key, 'RS256'));
}
