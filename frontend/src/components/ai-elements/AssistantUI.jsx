import { useCallback, useMemo } from "react";
import { ArrowDownIcon, CornerDownLeftIcon, Loader2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/utils/cn";

export function Conversation({ className, ...props }) {
  return <StickToBottom className={cn("relative flex-1 overflow-y-hidden", className)} initial="smooth" resize="smooth" role="log" {...props} />;
}

export function ConversationContent({ className, ...props }) {
  return <StickToBottom.Content className={cn("flex flex-col gap-6 p-4", className)} {...props} />;
}

export function ConversationEmptyState({ className, title = "No messages yet", description, icon, children, ...props }) {
  return (
    <div className={cn("flex size-full flex-col items-center justify-center gap-3 p-8 text-center", className)} {...props}>
      {children ?? (
        <>
          {icon && <div className="text-muted-foreground">{icon}</div>}
          <div className="space-y-1">
            <h3 className="text-sm font-medium">{title}</h3>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
        </>
      )}
    </div>
  );
}

export function ConversationScrollButton({ className, ...props }) {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();
  const handleScrollToBottom = useCallback(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  if (isAtBottom) return null;
  return (
    <Button
      className={cn("absolute bottom-4 left-[50%] translate-x-[-50%] rounded-full", className)}
      onClick={handleScrollToBottom}
      size="icon"
      type="button"
      variant="outline"
      {...props}
    >
      <ArrowDownIcon className="size-4" />
    </Button>
  );
}

export function Message({ className, from, ...props }) {
  return (
    <div
      className={cn(
        "group flex w-full max-w-[95%] flex-col gap-2",
        from === "user" ? "is-user ml-auto justify-end" : "is-assistant",
        className,
      )}
      {...props}
    />
  );
}

export function MessageContent({ children, className, ...props }) {
  return (
    <div
      className={cn(
        "flex w-fit min-w-0 max-w-full flex-col gap-2 overflow-hidden text-sm",
        "group-[.is-user]:ml-auto group-[.is-user]:rounded-lg group-[.is-user]:bg-secondary group-[.is-user]:px-4 group-[.is-user]:py-3 group-[.is-user]:text-foreground",
        "group-[.is-assistant]:text-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function MessageResponse({ children, className }) {
  return <div className={cn("whitespace-pre-wrap leading-relaxed", className)}>{children}</div>;
}

export function Shimmer({ children, className, duration = 2, spread = 2 }) {
  const reducedMotion = useReducedMotion();
  const dynamicSpread = useMemo(() => (children?.length ?? 0) * spread, [children, spread]);
  if (reducedMotion) return <p className={cn("text-muted-foreground", className)}>{children}</p>;
  return (
    <motion.p
      animate={{ backgroundPosition: "0% center" }}
      className={cn(
        "relative inline-block bg-[length:250%_100%,auto] bg-clip-text text-transparent",
        "[--bg:linear-gradient(90deg,#0000_calc(50%-var(--spread)),var(--color-background),#0000_calc(50%+var(--spread)))] [background-repeat:no-repeat,padding-box]",
        className,
      )}
      initial={{ backgroundPosition: "100% center" }}
      style={{
        "--spread": `${dynamicSpread}px`,
        backgroundImage: "var(--bg), linear-gradient(var(--color-muted-foreground), var(--color-muted-foreground))",
      }}
      transition={{ duration, ease: "linear", repeat: Number.POSITIVE_INFINITY }}
    >
      {children}
    </motion.p>
  );
}

export function PromptInput({ onSubmit, children, className }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(e);
      }}
      className={cn("rounded-xl border bg-background p-2 shadow-sm", className)}
    >
      {children}
    </form>
  );
}

export function PromptInputTextarea({ value, onChange, placeholder, maxLength = 2000, onKeyDown }) {
  return (
    <Textarea
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      maxLength={maxLength}
      rows={2}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }
        onKeyDown?.(e);
      }}
      className="min-h-[44px] resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
    />
  );
}

export function PromptInputFooter({ children, className }) {
  return <div className={cn("mt-1 flex items-center justify-end gap-2", className)}>{children}</div>;
}

export function PromptInputSubmit({ status, disabled }) {
  return (
    <Button type="submit" size="icon-sm" disabled={disabled} aria-label="Send message">
      {status === "submitted" ? <Loader2 className="size-4 animate-spin" /> : <CornerDownLeftIcon className="size-4" />}
    </Button>
  );
}
