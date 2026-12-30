import { env, pipeline } from '@huggingface/transformers';

// Always load ONNX models from HuggingFace Hub & cache in browser storage
env.allowLocalModels = false;
env.useBrowserCache = true;

type AsrPipeline = Awaited<ReturnType<typeof pipeline<'automatic-speech-recognition'>>>;

let loadedModelId: string | null = null;
let transcriberPromise: Promise<AsrPipeline> | null = null;

async function getTranscriber(modelId: string): Promise<AsrPipeline> {
  if (transcriberPromise && loadedModelId === modelId) {
    return transcriberPromise;
  }
  loadedModelId = modelId;
  transcriberPromise = pipeline('automatic-speech-recognition', modelId, {
    dtype: 'q8',
    progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
      self.postMessage({
        type: 'model-progress',
        status: info.status || 'loading',
        file: info.file || '',
        progress: typeof info.progress === 'number' ? Math.round(info.progress) : undefined,
      });
    },
  });
  return transcriberPromise;
}

const LANG_NAME_MAP: Record<string, string> = {
  sv: 'swedish',
  en: 'english',
  no: 'norwegian',
  da: 'danish',
  fi: 'finnish',
};

self.onmessage = async (event: MessageEvent) => {
  const { type, pcm, modelId, language } = event.data as {
    type: string;
    pcm: Float32Array;
    modelId: string;
    language: string;
  };

  if (type !== 'transcribe') return;

  try {
    self.postMessage({ type: 'status', message: 'Laddar AI-modell för tal-till-text...' });
    const asr = await getTranscriber(modelId || 'Xenova/whisper-base');

    self.postMessage({ type: 'status', message: 'Transkriberar mötesinspelning...' });

    const langName = LANG_NAME_MAP[language] || 'swedish';
    const rawResult = await asr(pcm, {
      chunk_length_s: 30,
      stride_length_s: 5,
      language: langName,
      task: 'transcribe',
      return_timestamps: true,
    });

    const output = Array.isArray(rawResult) ? rawResult[0] : rawResult;
    const fullText = (output?.text || '').trim();
    const rawChunks = (output as { chunks?: Array<{ text: string; timestamp: [number, number | null] }> })?.chunks || [];

    const segments = rawChunks
      .map((c) => ({
        start: Number(c.timestamp?.[0] ?? 0),
        end: Number(c.timestamp?.[1] ?? c.timestamp?.[0] ?? 0),
        text: String(c.text || '').trim(),
      }))
      .filter((s) => s.text.length > 0);

    self.postMessage({
      type: 'done',
      text: fullText,
      segments,
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : 'Ett fel uppstod vid lokal transkribering.',
    });
  }
};

