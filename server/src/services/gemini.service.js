import { config } from '../config.js';
import { logger } from '../logger.js';
import { HttpError } from '../middleware/errors.js';

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models';

// Tanpa thinkingConfig: model Gemini 3.5 menolak thinkingBudget 0 dengan
// 400 INVALID_ARGUMENT, jadi request dikirim polos.
const GENERATION_CONFIG = {
  temperature: 0.4,
  maxOutputTokens: 700,
};

// Dua percobaan dengan jeda 2.5s: 25 + 2.5 + 25 = 52.5s, masih di bawah
// proxy_read_timeout 60s milik nginx. 429/500/503 dari Google sifatnya
// transien (kuota per menit, beban sesaat) dan memang disarankan di-retry
// dengan backoff; 400/404 kesalahan konfigurasi tidak ada gunanya di-retry.
const ATTEMPTS = 2;
const ATTEMPT_TIMEOUT_MS = 25_000;
const RETRY_DELAY_MS = 2_500;
const RETRYABLE_STATUS = new Set([429, 500, 503]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Riwayat datang dalam format API internal ({ role, content }); Gemini
// menuntut { role, parts: [{ text }] } dan menolak field `content`.
function toContents(history, message) {
  const turns = history.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.content }],
  }));
  return [...turns, { role: 'user', parts: [{ text: message }] }];
}

function buildPayload(systemInstruction, history, message) {
  return {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: toContents(history, message),
    generationConfig: GENERATION_CONFIG,
  };
}

function extractText(data) {
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  return parts
    .map((part) => part.text)
    .filter(Boolean)
    .join('\n')
    .trim();
}

function throwNetworkError(err) {
  logger.error({ err, model: config.gemini.model }, 'Gemini tidak merespons');
  const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
  throw new HttpError(
    timeout ? 504 : 502,
    timeout ? 'AI_TIMEOUT' : 'AI_UNREACHABLE',
    'Asisten tidak dapat dihubungi saat ini. Coba beberapa saat lagi.',
  );
}

async function throwUpstreamError(response) {
  const detail = await response.text().catch(() => '');
  logger.error(
    { status: response.status, detail: detail.slice(0, 500) },
    'Gemini menolak permintaan',
  );
  if (response.status === 429 || response.status === 503) {
    throw new HttpError(
      429,
      'AI_QUOTA',
      'Permintaan ke asisten sedang ramai. Tunggu sebentar lalu coba lagi.',
    );
  }
  // 400/403 dari Gemini hampir selalu berarti kunci atau model salah:
  // kesalahan konfigurasi server, bukan kesalahan pengguna.
  throw new HttpError(
    502,
    'AI_UPSTREAM_ERROR',
    'Layanan asisten sedang bermasalah. Coba beberapa saat lagi.',
  );
}

export async function askGemini({ systemInstruction, history, message }) {
  if (!config.gemini.apiKey) {
    throw new HttpError(
      503,
      'AI_NOT_CONFIGURED',
      'Asisten AI belum dikonfigurasi pada server ini. Isi GEMINI_API_KEY di .env terlebih dahulu.',
    );
  }

  const payload = buildPayload(systemInstruction, history, message);
  let lastNetworkError = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    if (attempt > 1) {
      await sleep(RETRY_DELAY_MS);
    }
    let response;
    try {
      response = await fetch(`${API_ROOT}/${config.gemini.model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.gemini.apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
    } catch (err) {
      lastNetworkError = err;
      continue;
    }

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      const text = extractText(data);
      if (!text) {
        const blockReason = data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason;
        logger.warn({ blockReason, model: config.gemini.model }, 'Gemini tidak mengembalikan teks');
        if (data.promptFeedback?.blockReason) {
          throw new HttpError(
            422,
            'AI_BLOCKED',
            'Pertanyaan diblokir filter keamanan. Ubah pertanyaan lalu coba lagi.',
          );
        }
        throw new HttpError(
          502,
          'AI_UPSTREAM_ERROR',
          'Asisten tidak mengirim balasan. Coba ulangi pertanyaanmu.',
        );
      }
      return text;
    }

    // Drain body agar socket kembali ke pool sebelum menunggu dan mengulang.
    await response.text().catch(() => '');
    if (RETRYABLE_STATUS.has(response.status) && attempt < ATTEMPTS) {
      continue;
    }
    await throwUpstreamError(response);
  }

  throwNetworkError(lastNetworkError);
}
