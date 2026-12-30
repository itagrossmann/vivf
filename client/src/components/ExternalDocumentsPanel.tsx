import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, formatDateSv, formatFileSize } from '../api';
import { useAuth } from '../context/AuthContext';
import type { DocumentItem } from '../types';

interface ExternalDocumentsPanelProps {
  onDocumentsChanged?: () => void;
}

export const ExternalDocumentsPanel: React.FC<ExternalDocumentsPanelProps> = ({
  onDocumentsChanged,
}) => {
  const { hasPermission } = useAuth();
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [selectedFolder, setSelectedFolder] = useState('Alla');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);

  // Upload form state
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [folder, setFolder] = useState('Stadgar');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ documents: DocumentItem[]; folders: string[] }>(
        '/api/documents'
      );
      setDocuments(res.documents.filter((d) => d.access_level === 'all'));
      setFolders(res.folders);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      for (const f of files) {
        const fd = new FormData();
        fd.append('file', f);
        const docTitle =
          files.length === 1 && title.trim()
            ? title.trim()
            : f.name.replace(/\.[^.]+$/, '');
        fd.append('title', docTitle);
        if (description.trim()) fd.append('description', description.trim());
        fd.append('folder', folder);
        fd.append('accessLevel', 'all');
        await apiRequest('/api/documents', { method: 'POST', body: fd });
      }
      setFiles([]);
      setTitle('');
      setDescription('');
      setShowUpload(false);
      await loadDocuments();
      onDocumentsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Uppladdningen misslyckades.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (doc: DocumentItem) => {
    if (!window.confirm(`Vill du permanent radera "${doc.title}"?`)) return;
    await apiRequest(`/api/documents/${doc.id}`, { method: 'DELETE' });
    await loadDocuments();
    onDocumentsChanged?.();
  };

  const openPreview = async (doc: DocumentItem) => {
    setPreviewDoc(doc);
    setPreviewText(null);
    if (doc.mime_type.startsWith('text/')) {
      const res = await fetch(`/api/documents/${doc.id}/download?inline=1`, {
        credentials: 'include',
      });
      if (res.ok) {
        setPreviewText(await res.text());
      }
    }
  };

  const filtered = documents.filter((d) => {
    if (selectedFolder !== 'Alla' && d.folder !== selectedFolder) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        d.title.toLowerCase().includes(q) ||
        d.file_name.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-lg text-slate-900">
            Externa dokument ({documents.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Filer tillgängliga för föreningens medlemmar och hemsidan (stadgar, årsstämma, ekonomi m.m.).
          </p>
        </div>

        {hasPermission('documents:upload') && (
          <button
            type="button"
            onClick={() => {
              setFolder(selectedFolder !== 'Alla' ? selectedFolder : 'Stadgar');
              setFiles([]);
              setTitle('');
              setDescription('');
              setError('');
              setShowUpload(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Ladda upp externt dokument
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Folders sidebar */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-xs h-fit space-y-1">
          <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Mappar
          </div>
          {['Alla', ...folders].map((f) => {
            const count = documents.filter((d) => f === 'Alla' || d.folder === f).length;
            const active = selectedFolder === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setSelectedFolder(f)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-900/10 text-[#0D2C2B] font-semibold'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  {active ? (
                    <FolderOpen className="h-4 w-4 text-emerald-700 shrink-0" />
                  ) : (
                    <Folder className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate">{f}</span>
                </span>
                <span className="text-xs text-slate-400 font-semibold">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Document List */}
        <div className="lg:col-span-3 space-y-4">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Sök på titel, filnamn eller beskrivning..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
            />
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Laddar dokument...</div>
            ) : filtered.length === 0 ? (
              <div className="p-12 text-center">
                <FileText className="h-10 w-10 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-700">
                  Inga externa dokument i denna mapp
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Ladda upp dokument som ska vara tillgängliga för medlemmar och hemsidan.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filtered.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-emerald-900/8 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-slate-900">{doc.title}</h3>
                        {doc.description && (
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                            {doc.description}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span>{doc.folder}</span>
                          <span>· {doc.file_name}</span>
                          <span>· {formatFileSize(doc.file_size)}</span>
                          <span>· Uppladdat {formatDateSv(doc.created_at)}</span>
                          {doc.uploaded_by_name && <span>av {doc.uploaded_by_name}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openPreview(doc)}
                        title="Förhandsgranska"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Visa
                      </button>
                      <a
                        href={`/api/documents/${doc.id}/download`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Hämta
                      </a>
                      {hasPermission('documents:delete') && (
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          title="Ta bort dokument"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Upload Modal */}
      {showUpload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <Upload className="h-5 w-5 text-emerald-700" />
                Ladda upp externt dokument
              </h2>
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="p-6 space-y-4">
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Välj fil(er) (max 50 MB per fil) *
                </label>
                <input
                  type="file"
                  multiple
                  required
                  onChange={(e) => {
                    const list = e.target.files ? Array.from(e.target.files) : [];
                    setFiles(list);
                    if (list.length === 1 && !title) {
                      setTitle(list[0].name.replace(/\.[^.]+$/, ''));
                    } else if (list.length > 1) {
                      setTitle('');
                    }
                  }}
                  className="w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-emerald-50 file:text-emerald-900 file:font-semibold hover:file:bg-emerald-100"
                />
              </div>

              {files.length <= 1 && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Dokumenttitel *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="t.ex. Årsredovisning 2026"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Beskrivning (valfritt)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Kort notering om innehållet..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Mapp</label>
                <select
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {folders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUpload(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  disabled={files.length === 0 || uploading}
                  className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] disabled:opacity-50 cursor-pointer"
                >
                  {uploading
                    ? 'Laddar upp...'
                    : files.length > 1
                      ? `Ladda upp ${files.length} filer`
                      : 'Ladda upp'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base text-slate-900 truncate">
                  {previewDoc.title}
                </h3>
                <p className="text-xs text-slate-500 truncate">{previewDoc.file_name}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/documents/${previewDoc.id}/download`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D2C2B] text-white text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Ladda ner
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6 bg-slate-50">
              {previewDoc.mime_type.startsWith('text/') ? (
                <pre className="whitespace-pre-wrap font-mono text-xs sm:text-sm text-slate-800 bg-white p-5 rounded-xl border border-slate-200">
                  {previewText ?? 'Läser in textfil...'}
                </pre>
              ) : previewDoc.mime_type.startsWith('image/') ? (
                <img
                  src={`/api/documents/${previewDoc.id}/download?inline=1`}
                  alt={previewDoc.title}
                  className="max-w-full mx-auto rounded-xl shadow-xs"
                />
              ) : previewDoc.mime_type === 'application/pdf' ? (
                <iframe
                  src={`/api/documents/${previewDoc.id}/download?inline=1`}
                  title={previewDoc.title}
                  className="w-full h-[65vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <div className="text-center py-12">
                  <FileText className="h-12 w-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-slate-600">
                    Förhandsgranskning stöds inte för filtypen ({previewDoc.mime_type}).
                  </p>
                  <a
                    href={`/api/documents/${previewDoc.id}/download`}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold"
                  >
                    <Download className="h-4 w-4" />
                    Ladda ner filen
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
