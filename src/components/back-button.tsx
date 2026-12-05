import { useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export function BackButton({
  className,
  label = "Atrás",
}: {
  className?: string;
  label?: string;
}) {
  const router = useRouter();
  const handle = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.history.back();
    } else {
      router.navigate({ to: "/" });
    }
  };
  return (
    <button
      type="button"
      onClick={handle}
      className={
        "inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md border border-input bg-background text-sm font-medium text-foreground hover:bg-accent transition-colors " +
        (className ?? "")
      }
      aria-label="Volver a la pantalla anterior"
    >
      <ArrowLeft className="h-4 w-4" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}