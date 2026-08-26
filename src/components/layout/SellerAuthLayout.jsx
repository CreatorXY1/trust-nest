import { Link, Outlet } from 'react-router-dom';
import BrandLogo from './BrandLogo';

export default function SellerAuthLayout() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 md:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl flex-col">
        <header className="flex items-center justify-between gap-4 pb-8">
          <BrandLogo
            to="/seller/login"
            subtitle="Seller Portal"
            className="inline-flex items-center gap-3"
            imageClassName="h-10 w-10 rounded-xl"
            nameClassName="font-display text-xl font-bold"
            textWrapperClassName="leading-tight"
            subtitleClassName="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-700"
          />
          <Link to="/login" className="text-sm font-medium text-slate-600 hover:text-slate-900">
            Buyer sign in
          </Link>
        </header>

        <div className="flex flex-1 items-center justify-center">
          <Outlet />
        </div>
      </div>
    </main>
  );
}
