import { iniciarRenombrado } from "@/lib/demo-renombrar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { AuthProvider } from "@/lib/auth-context";
import { Toaster } from "@/components/ui/sonner";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

import { useEffect } from "react";
import { registrarError } from "@/lib/registrar-error";

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const mensaje =
    error instanceof Error
      ? error.message || "Error Desconocido UI"
      : String(error ?? "Error Desconocido UI");
  const stackTrace = error instanceof Error ? error.stack : undefined;

  useEffect(() => {
    registrarError({
      mensaje,
      stack: stackTrace,
      contexto: { type: "ReactRenderError", path: window.location.pathname },
    });
  }, [mensaje, stackTrace]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "DEMO · Plataforma de monitoreo (datos ficticios)" },
      {
        name: "description",
        content:
          "Versión de demostración de la plataforma de monitoreo. Todas las entidades, personas y montos son ficticios.",
      },
      { name: "robots", content: "noindex, nofollow" },
      { name: "theme-color", content: "#022F2E" },
      { property: "og:title", content: "DEMO · Plataforma de monitoreo (datos ficticios)" },
      { property: "og:type", content: "website" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/site.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-PE">
      <head>
        <HeadContent />
      </head>
      <body>
        <div
          className="aviso-demo-global"
          role="status"
          aria-label="Versión de demostración con datos ficticios"
          style={{
            position: "fixed",
            top: 6,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 2147483647,
            pointerEvents: "none",
            background: "#b45309",
            color: "#ffffff",
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: "0.02em",
            padding: "3px 12px",
            borderRadius: 999,
            boxShadow: "0 1px 4px rgba(0,0,0,0.25)",
            whiteSpace: "nowrap",
          }}
        >
          DEMO · datos ficticios
        </div>
        <AuthProvider>
          {children}
          <Toaster richColors position="top-right" closeButton />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => iniciarRenombrado(), []);

  useEffect(() => {
    const handleGlobalError = (event: ErrorEvent) => {
      registrarError({
        mensaje: event.message || "Error Global (Script/JS)",
        stack: event.error?.stack ?? null,
        origen: event.filename,
        contexto: { type: "WindowError", path: window.location.pathname },
      });
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      let mensaje = "Promesa rechazada globalmente";
      let stack = null;
      if (event.reason instanceof Error) {
        mensaje = event.reason.message;
        stack = event.reason.stack;
      } else if (typeof event.reason === "string") {
        mensaje = event.reason;
      }

      registrarError({
        mensaje,
        stack,
        contexto: { type: "UnhandledRejection", path: window.location.pathname },
      });
    };

    window.addEventListener("error", handleGlobalError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      window.removeEventListener("error", handleGlobalError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}
