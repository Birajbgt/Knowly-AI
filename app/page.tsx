"use client";

import { FormEvent, useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

type DocumentInfo = {
  id: number;
  title: string;
  original_filename: string;
  status: string;
  chunk_count: number;
  processing_error: string | null;
  research_topic_id: number | null;
};
type DocumentChunkInfo = {
  id: number;
  chunk_index: number;
  text: string;
  token_count: number;
  page_number: number | null;
  section_title: string | null;
};
type DocumentContent = {
  document_id: number;
  title: string;
  original_filename: string;
  content: string;
};
type Citation = {
  chunk_id: number;
  document_id: number;
  document_name: string;
  page_number: number | null;
  excerpt: string;
};
type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
};
type Subtopic = {
  id: number;
  title: string;
  learning_objectives: string[];
  research_questions: string[];
  expected_outcomes: string[];
  sort_order: number;
  status: string;
};
type ResearchTopic = {
  id: number;
  title: string;
  objectives: { items: string[] } | null;
  status: string;
  progress_percent: number;
  iteration_count: number;
  processing_error: string | null;
  subtopics: Subtopic[];
};
type ResearchResource = {
  id: number;
  topic_id: number;
  document_id: number | null;
  title: string;
  original_url: string | null;
  source_type: string;
  author: string | null;
  publication_date: string | null;
  processing_status: string;
  credibility_score: number | null;
};

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("knowly_token");
  let response: Response;
  const fetchOptions = {
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
  };
  try {
    response = await fetch(`${API_URL}${path}`, fetchOptions);
  } catch {
    if (API_URL === "/api") {
      try {
        response = await fetch(`http://localhost:8000${path}`, fetchOptions);
      } catch {
        throw new Error(
          "Cannot reach the Knowly API. Check that Docker is running and that ports 3000 and 8000 are accessible.",
        );
      }
    } else {
      throw new Error(
        `Cannot reach the Knowly API at ${API_URL}. Check that Docker is running and port 8000 is accessible.`,
      );
    }
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: response.statusText }));
    throw new Error(body.detail || "Request failed");
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export default function Home() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : localStorage.getItem("knowly_token"),
  );
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [view, setView] = useState<"chat" | "documents" | "research" | "learning">("chat");
  const [chatId, setChatId] = useState<number | null>(null);
  const [selectedDocumentId, setSelectedDocumentId] = useState<number | null>(null);
  const [documentViewMode, setDocumentViewMode] = useState<"chunks" | "full">("chunks");
  const [chatDocumentId, setChatDocumentId] = useState<number | null>(null);
  const [chunkOffset, setChunkOffset] = useState(0);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [researchTitle, setResearchTitle] = useState("");
  const [researchObjectives, setResearchObjectives] = useState("");
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([]);

  const documents = useQuery({
    queryKey: ["documents"],
    queryFn: () => api<DocumentInfo[]>("/documents"),
    enabled: Boolean(token),
    refetchInterval: 2000,
  });
  const chats = useQuery({
    queryKey: ["chats"],
    queryFn: () => api<Array<{ id: number; title: string }>>("/chats"),
    enabled: Boolean(token),
  });
  const messages = useQuery({
    queryKey: ["messages", chatId],
    queryFn: () => api<Message[]>(`/chats/${chatId}/messages`),
    enabled: Boolean(token && chatId),
  });
  const researchTopics = useQuery({
    queryKey: ["researchTopics"],
    queryFn: () => api<ResearchTopic[]>("/research/topics"),
    enabled: Boolean(token),
  });
  const documentChunks = useQuery({
    queryKey: ["documentChunks", selectedDocumentId, chunkOffset],
    queryFn: () => api<DocumentChunkInfo[]>(
      `/documents/${selectedDocumentId}/chunks?offset=${chunkOffset}&limit=50`,
    ),
    enabled: Boolean(token && selectedDocumentId),
  });
  const documentContent = useQuery({
    queryKey: ["documentContent", selectedDocumentId],
    queryFn: () => api<DocumentContent>(`/documents/${selectedDocumentId}/content`),
    enabled: Boolean(token && selectedDocumentId && documentViewMode === "full"),
  });
  const researchResources = useQueries({
    queries: (researchTopics.data ?? []).map(topic => ({
      queryKey: ["researchResources", topic.id],
      queryFn: () => api<ResearchResource[]>(`/research/topics/${topic.id}/resources`),
      enabled: Boolean(token),
    })),
  });
  const selectedDocument = documents.data?.find(item => item.id === selectedDocumentId);

  async function createChat() {
    setError("");
    try {
      const chat = await api<{ id: number }>("/chats", {
        method: "POST",
        body: JSON.stringify({ title: "Document question" }),
      });
      setChatId(chat.id);
      await queryClient.invalidateQueries({ queryKey: ["chats"] });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    try {
      if (authMode === "register") {
        await api("/auth/register", {
          method: "POST",
          body: JSON.stringify({ email, password, full_name: String(form.get("full_name")) }),
        });
      }
      const result = await api<{ access_token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem("knowly_token", result.access_token);
      setToken(result.access_token);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("file") as HTMLInputElement;
    if (!input.files?.[0]) return;
    if (input.files[0].size > 50 * 1024 * 1024) {
      setError("The selected file exceeds the 50 MB upload limit.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", input.files[0]);
      await api("/documents/upload", { method: "POST", body: form });
      await queryClient.invalidateQueries({ queryKey: ["documents"] });
      event.currentTarget.reset();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }

  }

  async function createResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!researchTitle.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api("/research/topics", {
        method: "POST",
        body: JSON.stringify({
          title: researchTitle,
          objectives: researchObjectives
            .split("\n")
            .map(item => item.trim())
            .filter(Boolean),
        }),
      });
      setResearchTitle("");
      setResearchObjectives("");
      await queryClient.invalidateQueries({ queryKey: ["researchTopics"] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function startResearch(topicId: number) {
    setBusy(true);
    setError("");
    try {
      await api(`/research/topics/${topicId}/jobs`, { method: "POST" });
      await queryClient.invalidateQueries({ queryKey: ["researchTopics"] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatId || !question.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api(`/chats/${chatId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          content: question,
          knowledge_topic_ids: selectedTopicIds,
          document_id: chatDocumentId,
        }),
      });
      setQuestion("");
      await queryClient.invalidateQueries({ queryKey: ["messages", chatId] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }

  }

  async function deleteDocument(documentId: number) {
    if (!window.confirm("Delete this document and all of its chunks?")) return;
    setBusy(true);
    setError("");
    try {
      await api(`/documents/${documentId}`, { method: "DELETE" });
      if (selectedDocumentId === documentId) setSelectedDocumentId(null);
      if (chatDocumentId === documentId) setChatDocumentId(null);
      await queryClient.invalidateQueries({ queryKey: ["documents"] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }

  }

  async function deleteResearchResource(topicId: number, resource: ResearchResource) {
    if (!window.confirm(`Delete "${resource.title}" and its indexed content?`)) return;
    setBusy(true);
    setError("");
    try {
      await api(`/research/topics/${topicId}/resources/${resource.id}`, { method: "DELETE" });
      if (resource.document_id === selectedDocumentId) setSelectedDocumentId(null);
      if (resource.document_id === chatDocumentId) setChatDocumentId(null);
      await queryClient.invalidateQueries({ queryKey: ["researchResources", topicId] });
      await queryClient.invalidateQueries({ queryKey: ["documents"] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteChat(chatIdToDelete: number) {
    if (!window.confirm("Delete this chat and its messages?")) return;
    setBusy(true);
    setError("");
    try {
      await api(`/chats/${chatIdToDelete}`, { method: "DELETE" });
      if (chatId === chatIdToDelete) setChatId(null);
      await queryClient.invalidateQueries({ queryKey: ["chats"] });
      await queryClient.invalidateQueries({ queryKey: ["messages"] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/40">
          <div className="mb-8">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">K</div>
            <h1 className="text-2xl font-semibold">Knowly AI</h1>
            <p className="mt-1 text-sm text-slate-500">Answers grounded in your documents</p>
          </div>
          <form onSubmit={authenticate} className="space-y-4">
            {authMode === "register" && <input name="full_name" required placeholder="Full name" className="w-full rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-indigo-500" />}
            <input name="email" type="email" required placeholder="Email" className="w-full rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-indigo-500" />
            <input name="password" type="password" required minLength={8} placeholder="Password" className="w-full rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-indigo-500" />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button className="w-full rounded-lg bg-indigo-600 py-3 font-medium text-white">{authMode === "login" ? "Sign in" : "Create account"}</button>
          </form>
          <button onClick={() => setAuthMode(authMode === "login" ? "register" : "login")} className="mt-5 w-full text-sm text-indigo-600">
            {authMode === "login" ? "Create an account" : "Already have an account? Sign in"}
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">K</div><strong>Knowly AI</strong></div>
          <button onClick={() => {
            localStorage.removeItem("knowly_token");
            setToken(null);
            setChatDocumentId(null);
            setSelectedTopicIds([]);
          }} className="text-sm text-slate-500">Sign out</button>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl grid-cols-[220px_1fr] gap-6 p-6">
        <aside className="space-y-2">
          <button onClick={() => setView("chat")} className={`w-full rounded-lg px-4 py-3 text-left ${view === "chat" ? "bg-white shadow-sm" : "text-slate-600"}`}>AI Chat</button>
          <button onClick={() => setView("documents")} className={`w-full rounded-lg px-4 py-3 text-left ${view === "documents" ? "bg-white shadow-sm" : "text-slate-600"}`}>Documents</button>
          <button onClick={() => setView("research")} className={`w-full rounded-lg px-4 py-3 text-left ${view === "research" ? "bg-white shadow-sm" : "text-slate-600"}`}>Research Workspace</button>
          <button onClick={() => setView("learning")} className={`w-full rounded-lg px-4 py-3 text-left ${view === "learning" ? "bg-white shadow-sm" : "text-slate-600"}`}>My Learning</button>
          {view === "chat" && <button onClick={createChat} className="mt-4 w-full rounded-lg border border-indigo-200 px-4 py-2 text-sm text-indigo-600">+ New chat</button>}
          {view === "chat" && chats.data?.map(chat => (
            <div key={chat.id} className={`flex items-center rounded-lg ${chatId === chat.id ? "bg-indigo-50" : ""}`}>
              <button
                onClick={() => setChatId(chat.id)}
                className={`min-w-0 flex-1 truncate px-3 py-2 text-left text-sm ${chatId === chat.id ? "text-indigo-700" : "text-slate-600"}`}
              >
                {chat.title}
              </button>
              <button
                type="button"
                onClick={() => deleteChat(chat.id)}
                disabled={busy}
                aria-label={`Delete chat ${chat.title}`}
                className="mr-1 rounded px-2 py-1 text-xs text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                Delete
              </button>
            </div>
          ))}
        </aside>
        {view === "documents" ? (
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-xl font-semibold">Document library</h2>
            <form onSubmit={upload} className="mt-5 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-5">
              <input name="file" type="file" accept=".pdf,.docx,.txt,.md,.csv" className="min-w-0 text-sm" />
              <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">{busy ? "Uploading…" : "Upload"}</button>
            </form>
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            {selectedDocumentId !== null && (
              <section className="mt-6 rounded-xl border border-indigo-100 bg-indigo-50/40 p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold">
                      {documentViewMode === "full" ? "Full document" : "Chunks"} for{" "}
                      {selectedDocument?.title ?? `document ${selectedDocumentId}`}
                    </h3>
                    {documentViewMode === "chunks" && (
                      <p className="text-xs text-slate-500">
                        {selectedDocument?.chunk_count
                          ? `Showing ${chunkOffset + 1}–${chunkOffset + (documentChunks.data?.length ?? 0)} of ${selectedDocument.chunk_count} chunks`
                          : "No chunks"}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDocumentId(null)}
                    className="rounded-lg px-3 py-1 text-sm text-slate-600 hover:bg-white"
                  >
                    Close
                  </button>
                </div>
                {documentViewMode === "full" ? (
                  documentContent.isLoading ? (
                    <p className="mt-4 text-sm text-slate-500">Loading full document…</p>
                  ) : documentContent.error ? (
                    <p className="mt-4 text-sm text-red-600">{documentContent.error.message}</p>
                  ) : (
                    <pre className="mt-4 max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
                      {documentContent.data?.content || "No readable text was extracted from this document."}
                    </pre>
                  )
                ) : documentChunks.isLoading ? (
                  <p className="mt-4 text-sm text-slate-500">Loading chunks…</p>
                ) : documentChunks.error ? (
                  <p className="mt-4 text-sm text-red-600">{documentChunks.error.message}</p>
                ) : documentChunks.data?.length ? (
                  <div className="mt-4 space-y-3">
                    {documentChunks.data.map(chunk => (
                      <article key={chunk.id} className="rounded-lg border border-slate-200 bg-white p-4">
                        <div className="mb-2 flex flex-wrap gap-3 text-xs text-slate-500">
                          <span>Chunk {chunk.chunk_index + 1}</span>
                          <span>{chunk.token_count} words</span>
                          {chunk.page_number !== null && <span>Page {chunk.page_number}</span>}
                          {chunk.section_title && <span>{chunk.section_title}</span>}
                        </div>
                        <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{chunk.text}</p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">No chunks yet. Check that processing has completed.</p>
                )}
                {documentViewMode === "chunks" && (selectedDocument?.chunk_count ?? 0) > 50 && (
                  <div className="mt-4 flex items-center justify-between">
                    <button
                      type="button"
                      disabled={chunkOffset === 0}
                      onClick={() => setChunkOffset(offset => Math.max(0, offset - 50))}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40"
                    >
                      Previous chunks
                    </button>
                    <button
                      type="button"
                      disabled={
                        chunkOffset + 50 >=
                        (selectedDocument?.chunk_count ?? 0)
                      }
                      onClick={() => setChunkOffset(offset => offset + 50)}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40"
                    >
                      Next chunks
                    </button>
                  </div>
                )}
              </section>
            )}
            <div className="mt-6 space-y-3">
              {documents.data?.map(document => (
                <article key={document.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{document.title}</p>
                    <p className="text-xs text-slate-500">{document.original_filename} · {document.chunk_count} chunks</p>
                    {document.research_topic_id !== null && <p className="mt-1 text-xs text-indigo-600">Autonomous research document</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`rounded-full px-3 py-1 text-xs ${document.status === "completed" ? "bg-emerald-50 text-emerald-700" : document.status === "failed" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{document.status}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setChunkOffset(0);
                        if (selectedDocumentId === document.id && documentViewMode === "chunks") {
                          setSelectedDocumentId(null);
                        } else {
                          setDocumentViewMode("chunks");
                          setSelectedDocumentId(document.id);
                        }
                      }}
                      disabled={document.status !== "completed"}
                      className="rounded-lg border border-indigo-100 px-3 py-1.5 text-xs text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
                    >
                      {selectedDocumentId === document.id && documentViewMode === "chunks" ? "Hide chunks" : "View chunks"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedDocumentId === document.id && documentViewMode === "full") {
                          setSelectedDocumentId(null);
                        } else {
                          setDocumentViewMode("full");
                          setSelectedDocumentId(document.id);
                        }
                      }}
                      disabled={document.status !== "completed"}
                      className="rounded-lg border border-indigo-100 px-3 py-1.5 text-xs text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
                    >
                      {selectedDocumentId === document.id && documentViewMode === "full" ? "Hide full document" : "View full document"}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDocument(document.id)}
                      disabled={busy}
                      className="rounded-lg border border-red-100 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : view === "research" ? (
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-xl font-semibold">Research Workspace</h2>
            <p className="mt-1 text-sm text-slate-500">Create a topic and generate an editable learning plan.</p>
            <form onSubmit={createResearch} className="mt-5 grid gap-3 rounded-xl border border-slate-200 p-5">
              <input value={researchTitle} onChange={event => setResearchTitle(event.target.value)} required placeholder="Learning topic" className="rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-indigo-500" />
              <textarea value={researchObjectives} onChange={event => setResearchObjectives(event.target.value)} rows={3} placeholder={"Learning objectives, one per line"} className="rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-indigo-500" />
              <button disabled={busy} className="justify-self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">{busy ? "Planning…" : "Generate learning plan"}</button>
            </form>
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            <div className="mt-6 space-y-4">
              {researchTopics.data?.map((topic, topicIndex) => (
                <article key={topic.id} className="rounded-xl border border-slate-100 p-5">
                  <div className="flex items-center justify-between">
                    <div><h3 className="font-semibold">{topic.title}</h3><p className="text-xs text-slate-500">{topic.status} · {topic.progress_percent}%</p></div>
                    <button disabled={busy} onClick={() => startResearch(topic.id)} className="rounded-lg border border-indigo-200 px-3 py-2 text-sm text-indigo-600">Start research</button>
                  </div>
                  {topic.processing_error && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-700">{topic.processing_error}</p>}
                  <ol className="mt-4 space-y-2">
                    {topic.subtopics.map(subtopic => (
                      <li key={subtopic.id} className="rounded-lg bg-slate-50 p-3"><strong>{subtopic.sort_order + 1}. {subtopic.title}</strong><p className="mt-1 text-sm text-slate-600">{subtopic.expected_outcomes.join("; ")}</p></li>
                    ))}
                  </ol>
                  <div className="mt-5 border-t border-slate-100 pt-4">
                    <h4 className="text-sm font-semibold">Collected research sources</h4>
                    {researchResources[topicIndex]?.isLoading ? (
                      <p className="mt-2 text-xs text-slate-500">Loading sources…</p>
                    ) : researchResources[topicIndex]?.data?.length ? (
                      <div className="mt-3 space-y-2">
                        {researchResources[topicIndex].data?.map(resource => (
                          <div key={resource.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{resource.title}</p>
                              <p className="text-xs text-slate-500">
                                {resource.source_type} · {resource.processing_status}
                                {resource.document_id !== null ? " · indexed in Documents" : ""}
                              </p>
                              {resource.original_url && (
                                <a
                                  href={resource.original_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mt-1 block truncate text-xs text-indigo-600 hover:underline"
                                >
                                  {resource.original_url}
                                </a>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => deleteResearchResource(topic.id, resource)}
                              className="shrink-0 rounded-lg border border-red-100 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
                            >
                              Delete source
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">No research sources collected yet.</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : view === "learning" ? (
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-xl font-semibold">My Learning</h2>
            <div className="mt-6 space-y-4">
              {researchTopics.data?.map(topic => (
                <article key={topic.id} className="rounded-xl border border-slate-100 p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">{topic.title}</h3>
                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs text-indigo-700">{topic.status}</span>
                  </div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-indigo-600" style={{ width: `${topic.progress_percent}%` }} /></div>
                  <p className="mt-3 text-sm text-slate-500">{topic.subtopics.length} subtopics · {topic.iteration_count} research iterations</p>
                  {topic.processing_error && <p className="mt-3 text-sm text-amber-700">{topic.processing_error}</p>}
                </article>
              ))}
            </div>
          </section>
        ) : (
          <section className="flex h-[calc(100vh-120px)] flex-col rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 p-5">
              <h2 className="font-semibold">{chatId ? "Document conversation" : "Select or create a chat"}</h2>
              <label className="mt-3 flex max-w-xl flex-col gap-1 text-xs font-medium text-slate-600">
                Search in
                <select
                  value={chatDocumentId ?? ""}
                  onChange={event => {
                    setChatDocumentId(event.target.value ? Number(event.target.value) : null);
                    setSelectedTopicIds([]);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-700"
                >
                  <option value="">All documents</option>
                  {(documents.data ?? [])
                    .filter(document => document.status === "completed")
                    .map(document => (
                      <option key={document.id} value={document.id}>{document.title}</option>
                    ))}
                </select>
              </label>
              {researchTopics.data && researchTopics.data.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {researchTopics.data.map(topic => (
                    <label key={topic.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 px-3 py-1 text-xs">
                      <input
                        type="checkbox"
                        checked={selectedTopicIds.includes(topic.id)}
                        onChange={event => {
                          if (event.target.checked) {
                            setChatDocumentId(null);
                            setSelectedTopicIds(current => [...current, topic.id]);
                          } else {
                            setSelectedTopicIds(current => current.filter(id => id !== topic.id));
                          }
                        }}
                      />
                      {topic.title}
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              {!chatId ? <div className="mx-auto max-w-md py-16 text-center"><p className="text-slate-500">Create a chat to ask questions across your uploaded documents.</p></div> :
                messages.data?.map(message => (
                  <article key={message.id} className={`max-w-[85%] rounded-2xl px-5 py-4 ${message.role === "user" ? "ml-auto bg-indigo-600 text-white" : "bg-slate-100"}`}>
                    <p className="whitespace-pre-wrap">{message.content}</p>
                    {message.citations?.length > 0 && (
                      <details className="mt-3 rounded-lg bg-white/60 px-3 py-2 text-sm">
                        <summary className="cursor-pointer font-medium">Sources ({message.citations.length})</summary>
                        <div className="mt-2 space-y-2">{message.citations.map(citation => (
                          <div key={citation.chunk_id} className="border-t border-slate-200 pt-2"><strong>{citation.document_name}</strong>{citation.page_number ? ` · Page ${citation.page_number}` : ""}<p className="mt-1 text-slate-600">{citation.excerpt}</p></div>
                        ))}</div>
                      </details>
                    )}
                  </article>
                ))}
            </div>
            {error && <p className="px-6 pb-2 text-sm text-red-600">{error}</p>}
            <form onSubmit={send} className="border-t border-slate-100 p-4">
              <div className="flex gap-3"><input value={question} onChange={event => setQuestion(event.target.value)} disabled={!chatId || busy} placeholder="Ask about your documents…" className="flex-1 rounded-lg border border-slate-200 px-4 py-3 outline-none focus:border-indigo-500" /><button disabled={!chatId || busy} className="rounded-lg bg-indigo-600 px-5 py-3 text-sm font-medium text-white disabled:opacity-40">{busy ? "Thinking…" : "Send"}</button></div>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
