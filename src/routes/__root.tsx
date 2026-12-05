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
      { title: "Monitoreo Secompetitivo app" },
      {
        name: "description",
        content:
          "SeCompetitivo Hub is a platform for managing, monitoring, and reporting on the SeCompetitivo program.",
      },
      { name: "author", content: "Lovable" },
      { property: "og:title", content: "Monitoreo Secompetitivo app" },
      {
        property: "og:description",
        content:
          "SeCompetitivo Hub is a platform for managing, monitoring, and reporting on the SeCompetitivo program.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@Lovable" },
      { name: "twitter:title", content: "Monitoreo Secompetitivo app" },
      {
        name: "twitter:description",
        content:
          "SeCompetitivo Hub is a platform for managing, monitoring, and reporting on the SeCompetitivo program.",
      },
      {
        property: "og:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/350ee7d0-2956-4bd8-974d-54166c4026d7/id-preview-d7287d2f--113c9336-3dd5-4b97-ba9f-d90bfc9779d5.lovable.app-1779576603935.png",
      },
      {
        name: "twitter:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/350ee7d0-2956-4bd8-974d-54166c4026d7/id-preview-d7287d2f--113c9336-3dd5-4b97-ba9f-d90bfc9779d5.lovable.app-1779576603935.png",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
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
