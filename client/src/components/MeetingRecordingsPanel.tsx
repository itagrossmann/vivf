import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  FileAudio,
  FileSignature,
  FileText,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, formatDateSv, formatDateTimeSv, formatFileSize } from '../api';
import type { AgendaItem, DocumentItem, MeetingRecording } from '../types';

interface Props {
  meetingId: string;
  agendaItems: AgendaItem[];
  documents: DocumentItem[];
  canEditMinutes: boolean;
  onMinutesUpdated: () => Promise<void>;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export const MeetingRecordingsPanel: React.FC<Props> = ({
  meetingId,
  documents,
  canEditMinutes,
  onMinutesUpdated,
  onNotify,
}) => {
  const [recordings, setRecordings] = useState<MeetingRecording[]>([]);
  const [loading, setLoading] = useState(true);

  const [dragZone, setDragZone] = useState<'audio' | 'transcript' | 'word' | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [importingTranscript, setImportingTranscript] = useState(false);
  const [uploadingWord, setUploadingWord] = useState(false);

  // Preview modal (for transcripts, Word protocols, or audio playback)
  const [previewItem, setPreviewItem] = useState<{
    title: string;
    subtitle: string;
    text?: string;
    audioUrl?: string;
    downloadUrl?: string;
    pdfUrl?: string;
    downloadTxtRec?: MeetingRecording;
  } | null>(null);

  const loadRecordings = useCallback(async () => {
    try {
      const res = await apiRequest<{
        recordings: MeetingRecording[];
      }>(`/api/meetings/${meetingId}/recordings`);
      setRecordings(res.recordings);
    } finally {
      setLoading(false);
    }
  }, [meetingId]);

  useEffect(() => {
    loadRecordings();
  }, [loadRecordings]);

  const wordProtocols = documents.filter(
    (d) => d.folder === 'Protokoll' || d.description === 'Färdig protokollfil (Word)'
  );

  const handleAudioFile = async (file: File) => {
    if (!canEditMinutes) return;
    setUploadingAudio(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', file.name.replace(/\.[^.]+$/, ''));
      fd.append('language', 'sv');
      fd.append('engine', 'uppladdad');

      const res = await apiRequest<{ recording: MeetingRecording }>(
        `/api/meetings/${meetingId}/recordings`,
        { method: 'POST', body: fd }
      );

      await loadRecordings();
      await onMinutesUpdated();
      onNotify('ok', `Ljudfilen "${res.recording.title}" har laddats upp och sparats i mötet.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Uppladdningen misslyckades.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleImportTranscriptFile = async (file: File) => {
    if (!canEditMinutes) return;
    setImportingTranscript(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiRequest<{ recording: MeetingRecording }>(
        `/api/meetings/${meetingId}/recordings/import-transcript`,
        { method: 'POST', body: fd }
      );
      await loadRecordings();
      await onMinutesUpdated();
      onNotify('ok', `Transkriberingen "${res.recording.title}" har sparats i mötet.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Kunde inte ladda upp transkriberingen.');
    } finally {
      setImportingTranscript(false);
    }
  };

  const handleUploadWordProtocol = async (file: File) => {
    if (!canEditMinutes) return;
    setUploadingWord(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiRequest<{ document: DocumentItem }>(
        `/api/meetings/${meetingId}/protocol-word`,
        { method: 'POST', body: fd }
      );
      await onMinutesUpdated();
      onNotify('ok', `Word-protokollet "${res.document.title}" har sparats i mötet!`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Kunde inte spara Word-protokollet.');
    } finally {
      setUploadingWord(false);
    }
  };

  const handleDeleteWordDoc = async (doc: DocumentItem) => {
    if (!window.confirm(`Ta bort protokollfilen "${doc.title}"?`)) return;
    try {
      await apiRequest(`/api/documents/${doc.id}`, { method: 'DELETE' });
      await onMinutesUpdated();
      onNotify('ok', 'Word-protokollet togs bort.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Kunde inte ta bort filen.');
    }
  };

  const handleDeleteRecording = async (rec: MeetingRecording) => {
    if (!window.confirm(`Ta bort "${rec.title}"?`)) return;
    await apiRequest(`/api/meetings/${meetingId}/recordings/${rec.id}`, { method: 'DELETE' });
    await loadRecordings();
    await onMinutesUpdated();
    onNotify('ok', 'Filen togs bort.');
  };

  const downloadTranscriptTxt = (rec: MeetingRecording) => {
    const blob = new Blob([`${rec.title}\n${'='.repeat(rec.title.length)}\n\n${rec.transcript_text}\n`], {
      type: 'text/plain; charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rec.title.replace(/[^a-z0-9åäö_-]+/gi, '_')}_transkribering.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* 3 Drag & Drop Upload Zones */}
      {canEditMinutes && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs space-y-5">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
              <Upload className="h-5 w-5 text-emerald-700" />
              Ladda upp färdigt Word-protokoll, ljudfil eller transkribering
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dra och släpp ett färdigt protokoll i Word-format (.docx), en ljudfil eller en transkriberingsfil för att spara filerna i mötet.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. Finished Word Protocol (.docx / .doc) */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragZone('word');
              }}
              onDragLeave={() => setDragZone(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragZone(null);
                const f = e.dataTransfer.files?.[0];
                if (f && !uploadingWord) handleUploadWordProtocol(f);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                uploadingWord
                  ? 'border-slate-200 bg-slate-50 cursor-wait opacity-70'
                  : dragZone === 'word'
                    ? 'border-sky-600 bg-sky-50/70 cursor-pointer'
                    : 'border-slate-300 hover:border-sky-500 hover:bg-sky-50/30 cursor-pointer'
              }`}
            >
              <input
                type="file"
                accept=".docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
                disabled={uploadingWord}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadWordProtocol(f);
                  e.target.value = '';
                }}
              />
              <div className="h-11 w-11 rounded-2xl bg-sky-100 text-sky-800 flex items-center justify-center mb-2.5">
                {uploadingWord ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <FileSignature className="h-5 w-5" />
                )}
              </div>
              <div className="font-display font-bold text-sm text-slate-900">
                Dra in färdigt protokoll (Word)
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Word-fil (.docx / .doc) · max 50 MB
              </div>
              <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-800">
                <Upload className="h-3 w-3" />
                {uploadingWord ? 'Sparar protokoll...' : 'Sparas i mötet & sökbart i Fråge chatt'}
              </span>
            </label>

            {/* 2. Audio File (upload only — no auto-transcription) */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragZone('audio');
              }}
              onDragLeave={() => setDragZone(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragZone(null);
                const f = e.dataTransfer.files?.[0];
                if (f && !uploadingAudio) handleAudioFile(f);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                uploadingAudio
                  ? 'border-slate-200 bg-slate-50 cursor-wait opacity-70'
                  : dragZone === 'audio'
                    ? 'border-emerald-600 bg-emerald-50/70 cursor-pointer'
                    : 'border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/30 cursor-pointer'
              }`}
            >
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac,.flac"
                disabled={uploadingAudio}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleAudioFile(f);
                  e.target.value = '';
                }}
              />
              <div className="h-11 w-11 rounded-2xl bg-emerald-900/8 text-emerald-800 flex items-center justify-center mb-2.5">
                {uploadingAudio ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <FileAudio className="h-5 w-5" />
                )}
              </div>
              <div className="font-display font-bold text-sm text-slate-900">
                Dra in ljudfil
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                MP3, M4A, WAV, OGG, WebM, FLAC · max 150 MB
              </div>
              <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                <Upload className="h-3 w-3" />
                {uploadingAudio ? 'Laddar upp ljudfil...' : 'Sparas i mötet'}
              </span>
            </label>

            {/* 3. Transcript File */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragZone('transcript');
              }}
              onDragLeave={() => setDragZone(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragZone(null);
                const f = e.dataTransfer.files?.[0];
                if (f && !importingTranscript) handleImportTranscriptFile(f);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                importingTranscript
                  ? 'border-slate-200 bg-slate-50 cursor-wait opacity-70'
                  : dragZone === 'transcript'
                    ? 'border-emerald-600 bg-emerald-50/70 cursor-pointer'
                    : 'border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/30 cursor-pointer'
              }`}
            >
              <input
                type="file"
                accept=".txt,.md,.srt,.vtt,.docx,.doc,text/plain"
                disabled={importingTranscript}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImportTranscriptFile(f);
                  e.target.value = '';
                }}
              />
              <div className="h-11 w-11 rounded-2xl bg-amber-100/80 text-amber-800 flex items-center justify-center mb-2.5">
                {importingTranscript ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <FileText className="h-5 w-5" />
                )}
              </div>
              <div className="font-display font-bold text-sm text-slate-900">
                Dra in transkribering
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                TXT, DOCX, MD, SRT, VTT · max 50 MB
              </div>
              <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                <Upload className="h-3 w-3" />
                {importingTranscript ? 'Laddar upp...' : 'Sparas i mötet & sökbar i Fråge chatt'}
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Compact List of Uploaded Audio, Transcripts & Word Protocols */}
      {!loading && (wordProtocols.length > 0 || recordings.length > 0) && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold uppercase tracking-wider text-slate-500">
            Sparade filer ({wordProtocols.length + recordings.length})
          </div>

          <div className="divide-y divide-slate-100">
            {/* Word Protocols */}
            {wordProtocols.map((doc) => (
              <div
                key={`word-${doc.id}`}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0 mt-0.5">
                    <FileSignature className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {doc.title}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                        Word-protokoll
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {doc.file_name} · {formatFileSize(doc.file_size)} · {formatDateSv(doc.created_at)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {/\.docx$/i.test(doc.file_name) && (
                    <a
                      href={`/api/documents/${doc.id}/pdf?inline=1`}
                      target="_blank"
                      rel="noreferrer"
                      title="Öppna som PDF"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      PDF
                    </a>
                  )}
                  <a
                    href={`/api/documents/${doc.id}/download`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs font-semibold text-sky-900"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Ladda ner
                  </a>
                  {canEditMinutes && (
                    <button
                      type="button"
                      onClick={() => handleDeleteWordDoc(doc)}
                      title="Ta bort"
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            {/* Audio Files & Transcripts */}
            {recordings.map((rec) => {
              const isAudio = Boolean(rec.audioUrl);
              return (
                <div
                  key={`rec-${rec.id}`}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        isAudio
                          ? 'bg-emerald-900/8 text-emerald-800'
                          : 'bg-amber-100/80 text-amber-800'
                      }`}
                    >
                      {isAudio ? (
                        <FileAudio className="h-4 w-4" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {rec.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isAudio
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {isAudio ? 'Ljudfil' : 'Transkribering'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {rec.file_name} · {formatFileSize(rec.file_size)} ·{' '}
                        {formatDateTimeSv(rec.created_at)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isAudio && (
                      <a
                        href={`${rec.audioUrl}?download=1`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Ladda ner
                      </a>
                    )}
                    {rec.transcript_text && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewItem({
                              title: rec.title,
                              subtitle: rec.file_name,
                              text: rec.transcript_text,
                              downloadTxtRec: rec,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Visa
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadTranscriptTxt(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Ladda ner
                        </button>
                      </>
                    )}
                    {canEditMinutes && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRecording(rec)}
                        title="Ta bort"
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base text-slate-900 truncate">
                  {previewItem.title}
                </h3>
                <p className="text-xs text-slate-500 truncate">{previewItem.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewItem.text && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(previewItem.text!);
                      onNotify('ok', 'Text kopierad till urklipp.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Kopiera
                  </button>
                )}
                {previewItem.pdfUrl && (
                  <a
                    href={previewItem.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    PDF
                  </a>
                )}
                {previewItem.downloadUrl && (
                  <a
                    href={previewItem.downloadUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D2C2B] text-white text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Hämta fil
                  </a>
                )}
                {previewItem.downloadTxtRec && (
                  <button
                    type="button"
                    onClick={() => downloadTranscriptTxt(previewItem.downloadTxtRec!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D2C2B] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Hämta .TXT
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6 bg-slate-50">
              {previewItem.audioUrl ? (
                <div className="bg-white p-6 rounded-xl border border-slate-200">
                  <audio controls autoPlay src={previewItem.audioUrl} className="w-full" />
                </div>
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 bg-white p-6 rounded-xl border border-slate-200 leading-relaxed">
                  {previewItem.text}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
