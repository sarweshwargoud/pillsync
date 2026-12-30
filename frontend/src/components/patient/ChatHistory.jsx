import { useState } from "react";
import { Check, Ellipsis, History, MessageSquare, Pencil, Search, SquarePen, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/utils/cn";

function groupName(iso) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const date = new Date(iso);
  if (date >= start) return "Today";
  start.setDate(start.getDate() - 1);
  if (date >= start) return "Yesterday";
  start.setDate(start.getDate() - 6);
  return date >= start ? "Previous 7 days" : "Earlier";
}

export function ChatHistory({ chats, selected, busy, loading, failed, onRetry, onSelect, onEdit, transcripts }) {
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState(null);
  const [showTranscripts, setShowTranscripts] = useState(false);
  const search = query.trim().toLowerCase();
  const filtered = chats.filter((c) => c.title.toLowerCase().includes(search) ||
    c.messages.some((m) => m.content.toLowerCase().includes(search)));
  const groups = new Map();
  for (const chat of filtered) {
    const group = groupName(chat.updated);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(chat);
  }

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <Button disabled={busy} onClick={() => { setEdit(null); setQuery(""); onSelect(null); }} className="justify-start rounded-xl px-3">
        <SquarePen /> New chat
      </Button>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
        <Input className="rounded-xl bg-background/70 pl-9 shadow-none" type="search" aria-label="Search chats" placeholder="Search chats" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto text-sm">
        {loading ? <p className="p-2 text-muted-foreground">Loading chats…</p> : failed ? (
          <Button variant="outline" onClick={onRetry}>Retry loading chats</Button>
        ) : !filtered.length && (
          <div className="px-2 py-4">
            <h2 className="text-sm font-semibold">{search ? "No matches" : "Chat history"}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{search ? "Try a different search." : "Your conversations will appear here."}</p>
          </div>
        )}
        {[...groups].map(([group, items]) => (
          <section key={group}>
            <h2 className="px-2 pt-4 pb-1.5 text-xs font-semibold text-muted-foreground">{group}</h2>
            {items.map((chat) => edit?.id === chat.id ? (
              <form key={chat.id} className="rounded-xl border bg-background p-2 text-xs" onSubmit={async (e) => {
                e.preventDefault();
                if (await onEdit(chat.id, edit.remove ? null : edit.title.trim())) setEdit(null);
              }}>
                {edit.remove ? <p className="leading-relaxed">Delete this chat? Dose records and voice logs stay unchanged.</p> :
                  <Input autoFocus aria-label="Chat title" value={edit.title} maxLength={80} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />}
                <div className="mt-2 flex justify-end gap-1">
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="Cancel" onClick={() => setEdit(null)}><X /></Button>
                  <Button type="submit" size="sm" variant={edit.remove ? "destructive" : "default"} disabled={busy || (!edit.remove && !edit.title.trim())}>
                    {edit.remove ? "Delete" : <><Check /> Save</>}
                  </Button>
                </div>
              </form>
            ) : (
              <div key={chat.id} className={cn("flex items-center rounded-xl hover:bg-accent/60", selected === chat.id && "bg-primary-soft text-primary")}>
                <button className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-3 pl-2 text-left" disabled={busy} onClick={() => onSelect(chat)} title={chat.title} aria-current={selected === chat.id}>
                  <MessageSquare className="size-3.5 shrink-0 opacity-75" /><span className="truncate">{chat.title}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" disabled={busy} aria-label={`Options for ${chat.title}`}><Ellipsis /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEdit({ id: chat.id, title: chat.title })}><Pencil className="mr-2 size-4" /> Rename</DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive" onSelect={() => setEdit({ id: chat.id, remove: true })}><Trash2 className="mr-2 size-4" /> Delete chat</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))}
          </section>
        ))}
        {transcripts.length > 0 && (
          <div className="mt-4 border-t pt-3">
            <Button variant="ghost" size="sm" aria-expanded={showTranscripts} onClick={() => setShowTranscripts(!showTranscripts)}><History /> Voice log</Button>
            {showTranscripts && transcripts.map((row) => (
              <p key={row.id} className="break-words px-2 py-2 text-xs">{row.transcript}<time className="mt-1 block text-muted-foreground">{new Date(row.created_at).toLocaleString()}</time></p>
            ))}
          </div>
        )}
      </div>
      <p className="px-2 pb-1 text-[11px] leading-normal text-muted-foreground">Up to 50 chats with the latest 50 replies in each. No audio saved in chat.</p>
    </div>
  );
}
