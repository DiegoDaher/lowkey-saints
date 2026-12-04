import Link from "next/link";

export default function AnnouncementBar() {
  return (
    <div className="bg-ink text-paper px-4 text-center text-xs font-medium tracking-[0.1em]">
      <Link
        className="inline-flex min-h-9 items-center underline-offset-4 hover:underline focus-visible:underline"
        href="/envios"
      >
        Envíos a todo México <span aria-hidden="true">&nbsp;·&nbsp;</span> Nuevo
        drop disponible
      </Link>
    </div>
  );
}
