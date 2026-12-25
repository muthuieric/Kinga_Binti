/**
 * A form with one file, as bytes. The phone app needs it to upload a recording that is only in
 * memory: React Native can send files, but the recording must not stay on the phone as one.
 */
export function fileForm(
  file: { field: string; name: string; type: string; bytes: Uint8Array },
  fields: Record<string, string>,
  boundary: string,
): { body: Uint8Array<ArrayBuffer>; contentType: string } {
  const text = new TextEncoder();
  const head = text.encode(
    Object.entries(fields)
      .map(
        ([name, value]) =>
          `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      )
      .join("") +
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.name}"\r\n` +
      `Content-Type: ${file.type}\r\n\r\n`,
  );
  const tail = text.encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + file.bytes.length + tail.length);
  body.set(head);
  body.set(file.bytes, head.length);
  body.set(tail, head.length + file.bytes.length);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}
