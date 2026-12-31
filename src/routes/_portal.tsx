import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { PortalShell } from "@/components/app/PortalShell";
import { NewBookingProvider } from "@/components/app/NewBookingProvider";
import { SetupGuide } from "@/components/app/SetupGuide";
import { sessionQuery } from "@/lib/data/queries";

// The portal reads demo data from this browser (and the Supabase session in production),
// so it renders on the client only.
export const Route = createFileRoute("/_portal")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery());
    if (!session) throw redirect({ to: "/" });
    if (session.platformAdmin && !session.restaurantId) throw redirect({ to: "/hq" });
    return { session };
  },
  pendingComponent: () => <div className="flex min-h-dvh items-center justify-center"><span className="brand animate-pulse text-4xl text-primary">Tabla</span></div>,
  component: PortalLayout,
});

function PortalLayout() {
  const { session } = Route.useRouteContext();
  return (
    <NewBookingProvider>
      <PortalShell session={session}>
        <Outlet />
      </PortalShell>
      {session.role !== "host" && <SetupGuide session={session} />}
    </NewBookingProvider>
  );
}
