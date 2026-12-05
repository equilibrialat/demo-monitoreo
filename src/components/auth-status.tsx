import { useNavigate } from "@tanstack/react-router";
import { useAuth, type ProfileStatus } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";

interface Props {
  status: ProfileStatus;
  error?: string | null;
}

/**
 * Pantalla compartida para los estados del perfil al iniciar sesión.
 * Reemplaza los "Cargando perfil…" colgados que dejaban a usuarios sin
 * pista de qué hacer cuando la red estaba lenta o caída.
 */
export function AuthStatus({ status, error }: Props) {
  const { reloadUsuario, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  if (status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-sm text-muted-foreground">Cargando perfil…</p>
      </div>
    );
  }

  if (status === "missing") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md w-full text-center space-y-4">
          <h1 className="text-lg font-semibold text-foreground">Tu usuario no tiene perfil asignado</h1>
          <p className="text-sm text-muted-foreground">
            Contacta al administrador del programa para que active tu perfil. Si crees que es un
            error, cierra sesión y vuelve a entrar.
          </p>
          <Button variant="outline" onClick={handleSignOut}>Cerrar sesión</Button>
        </div>
      </div>
    );
  }

  // status === "error"
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="max-w-md w-full text-center space-y-4">
        <h1 className="text-lg font-semibold text-foreground">No pudimos cargar tu perfil</h1>
        <p className="text-sm text-muted-foreground">
          {error ?? "Hubo un problema al obtener tu información. Reintenta en un momento."}
        </p>
        <div className="flex items-center justify-center gap-2">
          <Button onClick={() => void reloadUsuario()}>Reintentar</Button>
          <Button variant="outline" onClick={handleSignOut}>Cerrar sesión</Button>
        </div>
      </div>
    </div>
  );
}