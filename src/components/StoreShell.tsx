import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { CartProvider } from "@/components/shop/CartProvider";
import SideCartDrawer from "@/shared/ui/SideCartDrawer";
import { StoreCategoriesProvider } from "@/components/catalog/useCategories";
import { loadStoreCategories } from "@/lib/store-categories";
export default async function StoreShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const categories = await loadStoreCategories();
  return (
    <StoreCategoriesProvider categories={categories}>
      <CartProvider>
        <a className="store-skip-link" href="#contenido">
          Saltar al contenido
        </a>
        <Header />
        <div className="outline-none" id="contenido" tabIndex={-1}>
          {children}
        </div>
        <Footer />
        <SideCartDrawer />
      </CartProvider>
    </StoreCategoriesProvider>
  );
}
