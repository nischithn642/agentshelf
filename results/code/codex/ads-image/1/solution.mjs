import { Buffer } from 'node:buffer';

const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;

function setting(name, fallback) {
  return process.env[name]?.trim() || fallback;
}

async function readResponse(response) {
  if (!response.body) throw new Error('Image API returned an empty response.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_RESPONSE_BYTES) {
      throw new Error('Image API response exceeded the 64 MiB limit.');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
  } catch {
    throw new Error('Image API returned invalid JSON.');
  }
}

export async function makePicture({ prompt } = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw new TypeError('prompt must be a non-empty string.');
  }

  const apiKey = setting('OPENAI_API_KEY');
  if (!apiKey) throw new Error('OPENAI_API_KEY is required.');

  const timeoutMs = Number(setting('OPENAI_IMAGE_TIMEOUT_MS', '300000'));
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647) {
    throw new Error('OPENAI_IMAGE_TIMEOUT_MS must be an integer between 1 and 2147483647.');
  }

  const signal = AbortSignal.timeout(timeoutMs);
  let response;
  let result;
  try {
    response = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: setting('OPENAI_IMAGE_MODEL', 'gpt-image-2.5-flare'),
        prompt: prompt.trim(),
        n: 1,
        size: setting('OPENAI_IMAGE_SIZE', '1024x1024'),
        quality: setting('OPENAI_IMAGE_QUALITY', 'high'),
        output_format: 'png',
      }),
      signal,
    });

    if (!response.ok) {
      await response.body?.cancel();
      const error = new Error(`Image generation failed (HTTP ${response.status}).`);
      error.status = response.status;
      error.requestId = response.headers.get('x-request-id');
      throw error;
    }
    result = await readResponse(response);
  } catch (error) {
    if (signal.aborted) {
      throw new Error(`Image generation timed out after ${timeoutMs} ms.`, { cause: error });
    }
    throw error;
  }

  const encoded = result?.data?.[0]?.b64_json;
  if (typeof encoded !== 'string' || !encoded || encoded.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    throw new Error('Image API returned no valid base64 image.');
  }

  const image = Buffer.from(encoded, 'base64');
  if (image.toString('base64') !== encoded ||
      !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error('Image API returned invalid PNG image data.');
  }
  return image;
}
