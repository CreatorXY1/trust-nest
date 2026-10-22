import { Link } from 'react-router-dom';
import { BadgeCheck, Eye, ShieldCheck } from 'lucide-react';

const trustStats = [
    { value: 'Verified', label: 'seller checks and business accountability', Icon: BadgeCheck },
    { value: 'Protected', label: 'checkout flow with escrow-style confidence', Icon: ShieldCheck },
    { value: 'Transparent', label: 'communication and order tracking from start to finish', Icon: Eye },
];

const missionPillars = [
    {
        title: 'Built for trust',
        text: 'We designed Home Essential & Tools Portal to give buyers and sellers a safer way to transact online, with clarity at every step.',
    },
    {
        title: 'Made for everyday commerce',
        text: 'From home essentials to tools and practical products, our marketplace is focused on items people use every day.',
    },
    {
        title: 'Backed by accountability',
        text: 'Verified sellers, clear order status, and reliable support create a stronger experience for both sides of the transaction.',
    },
];

const principles = [
    'Verified business sellers and accountable storefronts',
    'Clear transaction flow from discovery to delivery',
    'Protected buyer confidence with secure, structured checkout',
    'Open communication, support, and dispute handling',
    'Fair, transparent seller and buyer expectations',
    'A marketplace experience designed around trust first',
];

const protections = [
    {
        title: 'Verified sellers',
        text: 'We prioritize seller visibility and trust signals so buyers can shop with better context.',
    },
    {
        title: 'Protected checkout',
        text: 'Orders move through a clear process built to reduce uncertainty and keep buyers informed.',
    },
    {
        title: 'Direct communication',
        text: 'Buyers and sellers can stay connected with real-time messaging and support workflows.',
    },
    {
        title: 'Dispute support',
        text: 'When issues arise, there is a structured path for evidence, review, and resolution.',
    },
];

export default function AboutPage() {
    return (
        <main className="about-page w-full max-w-none mx-0 px-0 py-8 md:py-12">
            <section className="about-page-hero">
                <p className="tn-section-eyebrow">About Home Essential & Tools Portal</p>
                <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
                    <div>
                        <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.05em] text-slate-900 md:text-5xl">
                            A marketplace built around trust, transparency, and safer transactions.
                        </h1>
                        <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 md:text-lg">
                            Home Essential & Tools Portal helps buyers and sellers connect with confidence in a digital marketplace where security,
                            accountability, and clear communication matter as much as the products themselves.
                        </p>

                        <div className="mt-8 flex flex-wrap gap-3">
                            <Link to="/products" className="tn-cta tn-cta--gold">Shop with confidence</Link>
                            <Link to="/seller/register-guide" className="tn-cta tn-cta--outline">Become a seller</Link>
                        </div>
                    </div>

                    <div className="grid gap-4">
                        {trustStats.map((item) => (
                            <div key={item.label} className="about-page-stat-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                <item.Icon className="about-page-stat-icon" size={24} strokeWidth={1.8} aria-hidden="true" />
                                <p className="text-2xl font-bold text-slate-900">{item.value}</p>
                                <p className="mt-2 text-sm leading-6 text-slate-600">{item.label}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="about-page-story" aria-labelledby="about-story-title">
                <div className="about-page-story__intro">
                    <p className="tn-section-eyebrow">Trust in practice</p>
                    <h2 id="about-story-title">A marketplace made for real homes and real decisions.</h2>
                    <p>
                        From the first product search to the final handover, Home Essential & Tools Portal keeps the useful context close:
                        who is selling, what you are buying, and how your payment is protected.
                    </p>
                </div>
                <div className="about-page-story__images">
                    <figure className="about-page-story__image about-page-story__image--wide">
                        <img src="/images/auth/trustnest-living-room.webp" alt="A calm living room with everyday home essentials" loading="lazy" />
                        <figcaption>Everyday essentials, chosen with confidence.</figcaption>
                    </figure>
                    <figure className="about-page-story__image">
                        <img src="/images/auth/trustnest-dining-room.webp" alt="A dining room prepared for a shared meal" loading="lazy" />
                        <figcaption>Products that belong in everyday life.</figcaption>
                    </figure>
                    <figure className="about-page-story__image">
                        <img src="/images/auth/kitchen-tools-background.jpg" alt="Kitchen tools arranged on a work surface" loading="lazy" />
                        <figcaption>Clear details before you decide.</figcaption>
                    </figure>
                </div>
            </section>

            <section className="mt-12 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
                <div className="about-page-image-panel about-page-image-panel--mission">
                    <img className="about-page-image-panel__image" src="/images/about/trust-mission.png" alt="A person holding a glowing trust shield representing safer commerce" loading="lazy" />
                    <div className="about-page-image-panel__wash" aria-hidden="true" />
                    <div className="about-page-image-panel__content">
                        <p className="tn-section-eyebrow">Our mission</p>
                        <h2 className="text-3xl font-semibold tracking-[-0.04em]">We make online commerce feel safer and easier to trust.</h2>
                        <p className="mt-4 text-base leading-7">
                            We founded Home Essential & Tools Portal to solve a problem many online shoppers and sellers face: uncertainty. Buyers worry about
                            scams, unclear processes, and unreliable sellers. Sellers worry about trust, credibility, and transaction risk.
                        </p>
                        <p className="mt-4 text-base leading-7">
                            Home Essential & Tools Portal was built to bridge that gap by creating a marketplace where secure transactions, transparent order flow,
                            and verified commerce are part of the experience rather than an afterthought.
                        </p>
                    </div>
                </div>

                <div className="about-page-image-panel about-page-image-panel--why">
                    <img className="about-page-image-panel__image" src="/images/about/why-it-exists.png" alt="A shopper using a laptop with a connected online commerce storefront" loading="lazy" />
                    <div className="about-page-image-panel__wash" aria-hidden="true" />
                    <div className="about-page-image-panel__content">
                        <p className="text-xs font-bold uppercase tracking-[0.18em]">Why it exists</p>
                        <h3 className="mt-4 text-2xl font-semibold tracking-[-0.04em]">Trust should be part of the product.</h3>
                        <p className="mt-4 text-base leading-7">
                            In local and digital commerce, confidence is what turns interest into action. Home Essential & Tools Portal is designed to help people
                            make better decisions, feel informed, and complete transactions with less risk.
                        </p>
                    </div>
                </div>
            </section>

            <section className="mt-12">
                <div className="mb-5">
                    <p className="tn-section-eyebrow">What we stand for</p>
                    <h2 className="text-3xl font-semibold tracking-[-0.04em] text-slate-900">The values behind every transaction.</h2>
                </div>

                <div className="grid gap-5 md:grid-cols-3">
                    {missionPillars.map((item) => (
                        <article key={item.title} className="about-page-value-card rounded-[24px] border border-slate-200 bg-white p-6 shadow-[0_10px_30px_rgba(15,17,17,0.04)]">
                            <h3 className="text-xl font-semibold text-slate-900">{item.title}</h3>
                            <p className="mt-3 text-sm leading-7 text-slate-600">{item.text}</p>
                        </article>
                    ))}
                </div>
            </section>

            <section className="about-page-soft-panel mt-12 rounded-[28px] border border-slate-200 bg-slate-50 p-6 md:p-8">
                <p className="tn-section-eyebrow">How we protect buyers and sellers</p>
                <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
                    {protections.map((item) => (
                        <div key={item.title} className="about-page-protection-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                            <h3 className="text-lg font-semibold text-slate-900">{item.title}</h3>
                            <p className="mt-3 text-sm leading-6 text-slate-600">{item.text}</p>
                        </div>
                    ))}
                </div>
            </section>

            <section className="about-page-surface mt-12 rounded-[28px] border border-slate-200 bg-white p-6 md:p-8 shadow-[0_10px_30px_rgba(15,17,17,0.04)]">
                <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
                    <div>
                        <p className="tn-section-eyebrow">What makes us different</p>
                        <h2 className="text-3xl font-semibold tracking-[-0.04em] text-slate-900">Designed to create confidence before checkout.</h2>
                    </div>

                    <ul className="space-y-4">
                        {principles.map((item) => (
                            <li key={item} className="about-page-principle-item flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                                <span className="about-page-principle-check mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold">
                                    ✓
                                </span>
                                <span className="text-sm leading-7 text-slate-700">{item}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <section className="about-page-footer-cta mt-12 rounded-[28px] bg-gradient-to-r from-[#fff3df] via-white to-[#eefaf3] p-6 md:p-10 text-center shadow-[0_10px_30px_rgba(15,17,17,0.04)]">
                <p className="tn-section-eyebrow">Join the platform</p>
                <h2 className="text-3xl font-semibold tracking-[-0.04em] text-slate-900">Ready to explore a marketplace built on trust?</h2>
                <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600">
                    Whether you are shopping for essentials or growing your business, Home Essential & Tools Portal is designed to make every step feel clearer,
                    safer, and more reliable.
                </p>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                    <Link to="/products" className="tn-cta tn-cta--gold">Browse products</Link>
                    <Link to="/seller/register-guide" className="tn-cta tn-cta--outline">Register your business</Link>
                </div>
            </section>
        </main>
    );
}
