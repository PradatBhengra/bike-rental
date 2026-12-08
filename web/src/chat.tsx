import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api, getToken, refresh } from "./api";

type Citation = { n: number; slug: string; title: string; section_no: string; anchor: string };
type Card = {
  type: string;
  action_id: number;
  kind: string;
  preview: Record<string, string>;
  status: string;
  result?: any;
};
type Msg = {
  id?: number;
  role: string;
  content: string;
  citations: Citation[];
  cards: Card[];
  rating?: number | null;
  failed?: boolean;
};

/** Turns "[2]" into a chip that links to the cited help section; a number the server did not confirm is dropped. */
export function withCitations(text: string, citations: Citation[]): ReactNode[] {
  const byN = new Map(citations.map((c) => [c.n, c]));
  return text.split(/(\[\d+\])/).map((part, i) => {
    const match = part.match(/^\[(\d+)\]$/);
    if (!match) return part;
    const c = byN.get(Number(match[1]));
    return c ? (
      <Link key={i} to={`/help/${c.slug}#${c.anchor}`} className="chip mx-0.5 no-underline">
        {c.title} §{c.section_no}
      </Link>
    ) : null;
  });
}

/** Reads a server-sent event stream from a POST (EventSource can only GET). */
async function* events(response: Response) {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const name = block.match(/^event: (.*)$/m)?.[1] ?? "message";
      const data = block.match(/^data: (.*)$/m)?.[1];
      if (data) yield { name, data: JSON.parse(data) };
    }
  }
}

async function post(conversationId: number, text: string, retry = true): Promise<Response> {
  const r = await fetch(`/api/v1/chat/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify({ text }),
  });
  if (r.status === 401 && retry && (await refresh())) return post(conversationId, text, false);
  return r;
}

function ConfirmCard({ card, onChange }: { card: Card; onChange: (c: Card) => void }) {
  const [busy, setBusy] = useState(false);
  const decide = async (yes: boolean) => {
    setBusy(true);
    try {
      const r = await api(`/chat/actions/${card.action_id}/${yes ? "confirm" : "reject"}`, { method: "POST" });
      onChange({ ...card, status: r.status, result: r.result });
    } catch (e: any) {
      onChange({ ...card, status: "failed", result: { error: e.message } });
    } finally {
      setBusy(false);
    }
  };
  const title = { book: "New booking", cancel: "Cancel booking", extend: "Extend booking" }[card.kind] ?? card.kind;
  return (
    <div className="mt-3 rounded-[12px] border border-line-2 bg-sunk p-3.5 text-sm whitespace-normal">
      <div className="mb-2 font-bold">{title}</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {Object.entries(card.preview).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-3 first-letter:uppercase">{k.replaceAll("_", " ")}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {card.status === "proposed" ? (
        <div className="mt-4 flex gap-3">
          <button
            className={`btn btn-sm btn-pri ${card.kind === "cancel" ? "btn-danger" : ""}`}
            disabled={busy}
            onClick={() => decide(true)}
          >
            {card.kind === "cancel" ? "Confirm cancel" : "Confirm"}
          </button>
          <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => decide(false)}>
            Not now
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
          <span
            className={`st first-letter:uppercase ${card.status === "executed" ? "st-ok" : card.status === "failed" ? "st-bad" : "st-off"}`}
          >
            {card.status === "executed" ? "Done" : card.status === "failed" ? "Didn't go through" : card.status}
          </span>
          {card.result?.error && <span className="text-bad"> {card.result.error}</span>}
          {card.status === "executed" && card.result?.pay && (
            <Link className="btn btn-sm btn-pri" to={`/bookings/${card.result.booking_id}/pay`}>
              Pay now
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export function ChatPanel({ conversationId: initial }: { conversationId?: number }) {
  const [conversationId, setConversationId] = useState<number | undefined>(initial);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setConversationId(initial);
    if (initial) api<Msg[]>(`/chat/conversations/${initial}/messages`).then(setMessages);
    else setMessages([]);
  }, [initial]);
  // block body: newer Chrome returns a Promise from scrollIntoView, and React would call it as the cleanup
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const patchLast = (change: (m: Msg) => Msg) =>
    setMessages((all) => [...all.slice(0, -1), change(all[all.length - 1])]);

  const send = async (asked: string) => {
    const question = asked.trim();
    if (!question || busy) return;
    setText("");
    setBusy(true);
    setMessages((all) => [
      ...all,
      { role: "user", content: question, citations: [], cards: [] },
      { role: "assistant", content: "", citations: [], cards: [] },
    ]);
    try {
      let id = conversationId;
      if (!id) {
        id = (await api("/chat/conversations", { method: "POST" })).id as number;
        setConversationId(id);
      }
      const r = await post(id, question);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? "The assistant is not available.");
      for await (const { name, data } of events(r)) {
        if (name === "status") setStatus(data.text + "…");
        if (name === "token") patchLast((m) => ({ ...m, content: m.content + data.text }));
        if (name === "card") patchLast((m) => ({ ...m, cards: [...m.cards, data] }));
        if (name === "citations") patchLast((m) => ({ ...m, citations: data }));
        if (name === "done") patchLast((m) => ({ ...m, id: data.message_id }));
        if (name === "error") patchLast((m) => ({ ...m, content: data.detail, failed: true }));
      }
    } catch (err: any) {
      patchLast((m) => ({ ...m, content: err.message, failed: true }));
    } finally {
      setStatus("");
      setBusy(false);
    }
  };

  const rate = async (m: Msg, rating: number) => {
    await api(`/chat/messages/${m.id}/feedback`, { method: "POST", json: { rating } });
    setMessages((all) => all.map((x) => (x === m ? { ...x, rating } : x)));
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-page">
      <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-3 text-sm text-ink-2">
            <p>Ask about your rides and spending, or about our rules, bikes and routes. Try:</p>
            <div className="flex flex-col items-start gap-2">
              {[
                "How much did I spend last month?",
                "If I cancel my Friday booking, how much do I get back?",
                "What licence do I need for the Classic 350?",
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => send(q)}
                  className="rounded-full border border-line-2 bg-surface px-3.5 py-2 text-left text-sm font-medium text-ink transition-colors hover:bg-sunk"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages
          .filter((m) => m.role !== "note")
          .map((m, i) => (
            <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
              <div
                className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === "user"
                    ? "max-w-[82%] rounded-br-[4px] bg-act text-on-act"
                    : "mr-auto max-w-[88%] rounded-bl-[4px] border border-line bg-surface text-ink"
                }`}
              >
                {m.failed ? (
                  <span className="block whitespace-normal">
                    <span className="font-semibold text-bad">{m.content}</span> The help pages answer most questions:{" "}
                    <Link to="/help" className="link">
                      open help
                    </Link>
                    .
                  </span>
                ) : m.role === "assistant" ? (
                  withCitations(m.content, m.citations)
                ) : (
                  m.content
                )}
                {m.cards.map((c) => (
                  <ConfirmCard
                    key={c.action_id}
                    card={c}
                    onChange={(next) =>
                      setMessages((all) =>
                        all.map((x) =>
                          x === m ? { ...x, cards: x.cards.map((y) => (y.action_id === c.action_id ? next : y)) } : x,
                        ),
                      )
                    }
                  />
                ))}
                {m.role === "assistant" && m.id && (
                  <div className="mt-2.5 flex gap-1 border-t border-line pt-2 text-[13px]">
                    <button
                      onClick={() => rate(m, 1)}
                      className={`rounded-md px-2 py-1 ${m.rating === 1 ? "bg-sel-soft font-semibold text-ink" : "text-ink-3 hover:bg-sunk hover:text-ink"}`}
                      aria-pressed={m.rating === 1}
                    >
                      Helpful
                    </button>
                    <button
                      onClick={() => rate(m, -1)}
                      className={`rounded-md px-2 py-1 ${m.rating === -1 ? "bg-bad-soft font-semibold text-bad" : "text-ink-3 hover:bg-sunk hover:text-ink"}`}
                      aria-pressed={m.rating === -1}
                    >
                      Not helpful
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        {status && (
          <div className="flex items-center gap-2 text-[13px] font-medium text-ink-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-sel" />
            {status}
          </div>
        )}
        <div ref={bottom} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="flex gap-2.5 border-t border-line bg-surface p-3"
      >
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask a question"
          aria-label="Your question"
          maxLength={2000}
        />
        <button className="btn btn-pri" disabled={busy}>
          Send
        </button>
      </form>
    </div>
  );
}

export function ChatPage() {
  const [list, setList] = useState<{ id: number; title: string }[]>([]);
  const [active, setActive] = useState<number | undefined>();
  useEffect(() => {
    api("/chat/conversations").then(setList);
  }, [active]);
  return (
    <div className="fit grid gap-5 md:grid-cols-[240px_1fr]">
      <aside className="panel hidden overflow-y-auto p-3 text-sm md:block">
        <button className="btn btn-pri mb-4 w-full" onClick={() => setActive(undefined)}>
          New chat
        </button>
        <div className="mb-1 px-3 text-[13px] font-semibold text-ink-3">Recent</div>
        {list.map((c) => (
          <button
            key={c.id}
            onClick={() => setActive(c.id)}
            aria-current={active === c.id ? "true" : undefined}
            className={`block w-full truncate rounded-lg px-3 py-2.5 text-left ${active === c.id ? "bg-sel-soft font-semibold text-ink" : "text-ink-2 hover:bg-sunk"}`}
          >
            {c.title}
          </button>
        ))}
      </aside>
      <div className="panel flex min-h-0 flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <h1 className="text-[17px] leading-normal">Saal assistant</h1>
          <span className="hidden text-[13px] text-ink-3 sm:inline">· answers cite the help pages</span>
          <select
            className="input ml-auto w-auto md:hidden"
            value={active ?? ""}
            onChange={(e) => setActive(e.target.value ? +e.target.value : undefined)}
            aria-label="Conversation"
          >
            <option value="">New chat</option>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
        <ChatPanel conversationId={active} />
      </div>
    </div>
  );
}
