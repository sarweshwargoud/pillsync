import { useMemo, useState } from "react";
import { Check, ChevronDown, Globe, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LANGUAGES, getLanguageMeta } from "@/i18n/languages";
import { cn } from "@/utils/cn";

export function LanguageSelector({ value = "en", onChange, compact = false, align = "start", className }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = getLanguageMeta(value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LANGUAGES;
    return LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {compact ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            role="combobox"
            aria-expanded={open}
            aria-label={`Change language (${current.name})`}
            className={cn("gap-1.5 rounded-full text-xs font-medium", className)}
          >
            <Globe className="size-3.5 shrink-0 text-primary" />
            <span>{current.nativeName}</span>
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className={cn("w-full justify-between font-normal", className)}
          >
            <span className="flex items-center gap-2 truncate">
              <Globe className="size-4 shrink-0 text-primary" />
              <span className="font-medium">{current.name}</span>
              <span className="text-muted-foreground">– {current.nativeName}</span>
            </span>
            <Badge variant={current.uiSupported ? "secondary" : "outline"} className="ml-2 shrink-0 text-[10px]">
              {current.speechTested ? "Full Voice + UI" : current.uiSupported ? "UI Ready" : "Beta Fallback"}
            </Badge>
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-[min(340px,calc(100vw-1.5rem))] p-2" align={align}>
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 22 Indian languages & English..."
            className="pl-8"
          />
        </div>
        <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">No language matched "{query}".</p>
          ) : (
            filtered.map((lang) => {
              const selected = lang.code === value;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    onChange?.(lang.code);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent",
                    selected && "bg-primary-soft text-primary",
                  )}
                >
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{lang.name}</span>{" "}
                    <span className="text-muted-foreground">– {lang.nativeName}</span>
                  </span>
                  <span className="ml-2 flex shrink-0 items-center gap-1.5">
                    {!lang.uiSupported && (
                      <span className="text-[10px] text-muted-foreground">Fallback</span>
                    )}
                    {selected && <Check className="size-4 text-primary" />}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
