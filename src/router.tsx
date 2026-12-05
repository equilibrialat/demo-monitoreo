import { QueryClient, QueryCache, MutationCache } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { registrarError } from "@/lib/registrar-error";

export const getRouter = () => {
  const queryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        registrarError({
          mensaje: error.message,
          stack: error.stack,
          contexto: { type: "QueryError", queryKey: query.queryKey },
        });
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, variables) => {
        registrarError({
          mensaje: error.message,
          stack: error.stack,
          contexto: { type: "MutationError", variables },
        });
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // TODO: cambiar a 30_000 para alinear con staleTime de Query (pendiente).
  });

  return router;
};
