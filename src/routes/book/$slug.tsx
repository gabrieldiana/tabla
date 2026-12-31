import { createFileRoute, notFound } from "@tanstack/react-router";
import { BookingPage, BookingUnavailable } from "@/components/app/BookingPage";
import { publicRestaurantQuery } from "@/lib/data/queries";

export const Route = createFileRoute("/book/$slug")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Book a table — Tabla" },
      { name: "description", content: "Book a table online in a few seconds. No account needed." },
      { property: "og:title", content: "Book a table" },
      { property: "og:description", content: "Book a table online in a few seconds. No account needed." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: async ({ context, params }) => {
    const pub = await context.queryClient.ensureQueryData(publicRestaurantQuery(params.slug));
    if (!pub) throw notFound();
    return pub;
  },
  errorComponent: () => <BookingUnavailable />,
  notFoundComponent: () => <BookingUnavailable />,
  component: RestaurantBooking,
});

function RestaurantBooking() {
  const { slug } = Route.useParams();
  return <BookingPage slug={slug} />;
}
