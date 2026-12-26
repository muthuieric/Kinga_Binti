/**
 * 16 characters without look-alikes such as O and 0, so it can be read out loud. Each app brings
 * its own secure source of random bytes.
 */
export function temporaryPassword(randomBytes: (count: number) => Uint8Array): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789"; // 31 characters
  // Bytes from 248 up would make the first letters more likely.
  return [...randomBytes(64)]
    .filter((b) => b < 248)
    .slice(0, 16)
    .map((b) => letters[b % 31])
    .join("");
}
