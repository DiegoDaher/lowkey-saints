"use client";

import { ArrowUpRight, Menu, Search, ShoppingBag, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Logo from "@/components/Logo";
import SearchDialog from "@/components/SearchDialog";
import InstagramIcon from "@/components/icons/InstagramIcon";
import { useCart } from "@/components/shop/CartProvider";
import {
  useCategories,
  type StoreCategory,
} from "@/components/catalog/useCategories";
import { CATALOG_PATH, catalogHref } from "@/lib/catalog-url";
import { INSTAGRAM } from "@/lib/store-contact";

/** En el header caben pocas; el resto se encuentra en el catálogo. */
const MAX_NAV_CATEGORIES = 4;

const helpLinks = [
  { label: "Envíos y entregas", href: "/envios" },
  { label: "Preguntas frecuentes", href: "/preguntas-frecuentes" },
  { label: "Contacto", href: "/contacto" },
];

interface NavItem {
  label: string;
  href: string;
  /** `null` = la página de inicio; "" = el catálogo completo. */
  category: string | null;
}

function navItems(categories: StoreCategory[]): NavItem[] {
  return [
    { label: "Inicio", href: "/", category: null },
    { label: "Catálogo", href: CATALOG_PATH, category: "" },
    ...categories.slice(0, MAX_NAV_CATEGORIES).map((c) => ({
      label: c.name,
      href: catalogHref({ category: c.slug }),
      category: c.slug,
    })),
  ];
}

interface NavLinksProps {
  items: NavItem[];
  onNavigate: () => void;
  variant: "desktop" | "mobile";
}

function NavLinksView({
  current,
  items,
  onNavigate,
  variant,
}: NavLinksProps & { current: (item: NavItem) => boolean }) {
  return items.map((item, index) => (
    <li
      className={variant === "mobile" ? "border-b last:border-0" : undefined}
      key={item.href}
      style={
        variant === "mobile"
          ? ({ "--item-index": index } as CSSProperties)
          : undefined
      }
    >
      <Link
        aria-current={current(item) ? "page" : undefined}
        className={
          variant === "mobile"
            ? "store-link store-nav-link font-display w-full py-4 text-xl font-semibold tracking-[0.1em]"
            : "store-link store-nav-link font-display text-base font-semibold tracking-[0.12em]"
        }
        href={item.href}
        onNavigate={onNavigate}
      >
        {item.label}
      </Link>
    </li>
  ));
}

/** Marca el enlace activo; lee la URL, por eso va dentro de Suspense. */
function CurrentNavLinks(props: NavLinksProps) {
  const pathname = usePathname();
  const params = useSearchParams();
  const category = params.get("categoria") ?? "";
  const filtered = [...params.keys()].some((key) => key !== "categoria");
  return (
    <NavLinksView
      {...props}
      current={(item) =>
        item.category === null
          ? pathname === "/"
          : pathname === CATALOG_PATH &&
            !filtered &&
            item.category.toLowerCase() === category.toLowerCase()
      }
    />
  );
}

function NavLinks(props: NavLinksProps) {
  return (
    <Suspense fallback={<NavLinksView {...props} current={() => false} />}>
      <CurrentNavLinks {...props} />
    </Suspense>
  );
}

export default function Header() {
  const { count, openCart } = useCart();
  const categories = useCategories();
  const items = navItems(categories);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const menuPanel = menuPanelRef.current;
    const focusableElements = menuPanel?.querySelectorAll<HTMLElement>(
      "a[href], button:not([disabled])"
    );
    focusableElements?.[0]?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
        return;
      }

      if (event.key !== "Tab" || !focusableElements?.length) return;

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  function openSearch() {
    setMenuOpen(false);
    setSearchOpen(true);
  }

  function closeSearch() {
    setSearchOpen(false);
    window.requestAnimationFrame(() => searchButtonRef.current?.focus());
  }

  return (
    <header className="store-header border-line bg-paper sticky top-0 z-40 border-b">
      <div className="mx-auto flex h-[4.5rem] max-w-[1440px] items-center justify-between px-4 sm:px-8 lg:h-20 lg:px-12">
        <div className="flex w-[5.5rem] lg:hidden">
          <button
            ref={menuButtonRef}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
            aria-controls="mobile-category-navigation"
            className="store-icon flex size-11 items-center justify-center lg:hidden"
            onClick={() => setMenuOpen(!menuOpen)}
            type="button"
          >
            {menuOpen ? (
              <X aria-hidden="true" size={22} />
            ) : (
              <Menu aria-hidden="true" size={22} />
            )}
          </button>
        </div>

        <Logo onNavigate={closeMenu} />

        <nav aria-label="Categorías principales" className="hidden lg:block">
          <ul className="flex items-center gap-7 xl:gap-9">
            <NavLinks items={items} onNavigate={closeMenu} variant="desktop" />
          </ul>
        </nav>

        <div className="flex w-[5.5rem] items-center justify-end gap-0 lg:w-auto lg:gap-1">
          <button
            aria-haspopup="dialog"
            aria-label="Buscar productos"
            className="store-icon flex size-11 items-center justify-center"
            onClick={openSearch}
            ref={searchButtonRef}
            type="button"
          >
            <Search aria-hidden="true" size={20} strokeWidth={1.6} />
          </button>
          <button
            aria-haspopup="dialog"
            aria-label={
              count > 0
                ? `Bolsa, ${count} ${count === 1 ? "artículo" : "artículos"}`
                : "Bolsa"
            }
            className="store-icon relative flex size-11 items-center justify-center"
            onClick={openCart}
            type="button"
          >
            <ShoppingBag aria-hidden="true" size={20} strokeWidth={1.6} />
            {count > 0 && (
              <span aria-hidden="true" className="store-cart-badge">
                {count > 99 ? "99+" : count}
              </span>
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div
          ref={menuPanelRef}
          className="store-menu-panel absolute inset-x-0 top-full max-h-[calc(100svh-4.5rem)] overflow-y-auto border-b px-6 pt-5 pb-8 lg:hidden"
          id="mobile-category-navigation"
        >
          <button
            className="store-search-field text-muted flex min-h-12 w-full items-center gap-3 rounded-full border px-5 text-left text-sm"
            onClick={openSearch}
            type="button"
          >
            <Search aria-hidden="true" size={18} />
            Buscar productos
          </button>
          <nav aria-label="Categorías móviles" className="mt-3">
            <ul className="flex flex-col">
              <NavLinks items={items} onNavigate={closeMenu} variant="mobile" />
            </ul>
          </nav>
          <div className="border-line mt-5 grid gap-6 border-t pt-6 sm:grid-cols-2">
            <div>
              <p className="text-muted mb-2 text-xs font-semibold tracking-[0.14em] uppercase">
                Ayuda
              </p>
              <ul>
                {helpLinks.map((link) => (
                  <li key={link.href}>
                    <Link
                      className="store-link inline-flex min-h-11 items-center text-sm"
                      href={link.href}
                      onNavigate={closeMenu}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <a
              aria-label={`Lowkey Saints en Instagram (${INSTAGRAM.handle})`}
              className="store-link inline-flex min-h-11 items-center gap-2 self-start text-sm font-medium"
              href={INSTAGRAM.url}
              rel="noreferrer"
              target="_blank"
            >
              <InstagramIcon size={18} />
              {INSTAGRAM.handle}
              <ArrowUpRight aria-hidden="true" size={15} />
            </a>
          </div>
        </div>
      )}

      {searchOpen && <SearchDialog onClose={closeSearch} />}
    </header>
  );
}
